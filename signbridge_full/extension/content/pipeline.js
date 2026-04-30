/**
 * SignBridge — Core Inference Pipeline (pipeline.js)
 * Runs entirely in-browser. No server needed.
 * MediaPipe hand landmarks → ONNX model inference → pub/sub predictions
 */

(function () {
  "use strict";

  // ── Config ────────────────────────────────────────────────────────────────
  const CFG = {
    SEQUENCE_LENGTH:      60,
    CONFIDENCE_THRESHOLD: 0.72,
    DEBOUNCE_MS:          850,
    FPS:                  30,
    CAM_W:                640,
    CAM_H:                480,
    MEDIAPIPE_CDN: "https://cdn.jsdelivr.net/npm/@mediapipe/holistic@0.5/",
    ONNX_CDN:      "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.17.0/dist/ort.min.js",
  };

  // ── Labels ────────────────────────────────────────────────────────────────
  const STATIC_LABELS = [
    "A","B","C","D","E","F","G","H","I","J","K","L","M",
    "N","O","P","Q","R","S","T","U","V","W","X","Y","Z",
    "0","1","2","3","4","5","6","7","8","9"
  ];

  const DYNAMIC_LABELS = [
    "hello","thank you","please","sorry","yes","no","help","water",
    "food","home","school","work","name","how are you","good morning",
    "good night","I love you","see you later","where","what","when",
    "who","why","how","come","go","sit","stand","eat","drink",
    "sleep","wake up","open","close","hot","cold","good","bad",
    "happy","sad","sick","doctor","police","emergency","stop","start",
    "wait","understand","repeat","slow down"
  ];

  // ── State ─────────────────────────────────────────────────────────────────
  const S = {
    running:       false,
    mpReady:       false,
    onnxReady:     false,
    mockMode:      false,     // true when ONNX models not found → demo mode
    frameBuffer:   [],
    wordBuffer:    [],
    lastEmitted:   "",
    debounceTimer: null,
    videoEl:       null,
    canvasEl:      null,
    ctx:           null,
    holistic:      null,
    staticSess:    null,
    dynamicSess:   null,
    subscribers:   [],
    ttsEnabled:    true,
    dynamicEnabled:true,
    confThreshold: CFG.CONFIDENCE_THRESHOLD,
    loopTimer:     null,
  };

  // ── Initialise ────────────────────────────────────────────────────────────
  async function init() {
    console.log("[SignBridge] Initialising pipeline…");
    try {
      await loadMediaPipe();
      await loadONNX();
      buildVideoElements();
      wireStorageSettings();
      console.log("[SignBridge] Pipeline ready ✓  mockMode:", S.mockMode);
    } catch (err) {
      console.error("[SignBridge] Init error:", err);
    }
  }

  // ── MediaPipe ─────────────────────────────────────────────────────────────
  function loadMediaPipe() {
    return new Promise((resolve, reject) => {
      if (window.Holistic) { buildHolistic(); resolve(); return; }
      const s = document.createElement("script");
      s.src = CFG.MEDIAPIPE_CDN + "holistic.js";
      s.crossOrigin = "anonymous";
      s.onload = () => { buildHolistic(); resolve(); };
      s.onerror = () => {
        console.warn("[SignBridge] MediaPipe CDN failed — using mock mode");
        S.mockMode = true; resolve();
      };
      document.head.appendChild(s);
    });
  }

  function buildHolistic() {
    try {
      S.holistic = new window.Holistic({
        locateFile: f => CFG.MEDIAPIPE_CDN + f,
      });
      S.holistic.setOptions({
        modelComplexity:        1,
        smoothLandmarks:        true,
        enableSegmentation:     false,
        refineFaceLandmarks:    false,
        minDetectionConfidence: 0.6,
        minTrackingConfidence:  0.6,
      });
      S.holistic.onResults(onMPResults);
      S.holistic.initialize().then(() => { S.mpReady = true; });
    } catch(e) {
      console.warn("[SignBridge] Holistic build failed:", e);
      S.mockMode = true;
    }
  }

  // ── ONNX Runtime ──────────────────────────────────────────────────────────
  function loadONNX() {
    return new Promise((resolve) => {
      const s = document.createElement("script");
      s.src = CFG.ONNX_CDN;
      s.crossOrigin = "anonymous";
      s.onload = async () => {
        try {
          window.ort.env.wasm.numThreads = navigator.hardwareConcurrency || 4;
          window.ort.env.wasm.simd = true;

          const staticUrl  = chrome.runtime.getURL("models/isl_static.onnx");
          const dynamicUrl = chrome.runtime.getURL("models/isl_dynamic.onnx");

          // Try loading models — gracefully fall to mock if not found
          try {
            S.staticSess  = await window.ort.InferenceSession.create(staticUrl,  { executionProviders:["wasm"] });
            S.dynamicSess = await window.ort.InferenceSession.create(dynamicUrl, { executionProviders:["wasm"] });
            S.onnxReady   = true;
            console.log("[SignBridge] ONNX models loaded ✓");
          } catch {
            console.warn("[SignBridge] ONNX models not found — running in DEMO mode (random predictions)");
            S.mockMode = true;
          }
        } catch(e) {
          console.warn("[SignBridge] ONNX Runtime failed:", e);
          S.mockMode = true;
        }
        resolve();
      };
      s.onerror = () => { S.mockMode = true; resolve(); };
      document.head.appendChild(s);
    });
  }

  // ── DOM Elements ──────────────────────────────────────────────────────────
  function buildVideoElements() {
    if (document.getElementById("sb-video")) return;

    S.videoEl = document.createElement("video");
    S.videoEl.id = "sb-video";
    S.videoEl.setAttribute("playsinline","");
    S.videoEl.width  = CFG.CAM_W;
    S.videoEl.height = CFG.CAM_H;
    S.videoEl.style.cssText = `
      position:fixed;bottom:90px;right:16px;width:180px;height:135px;
      border-radius:10px;z-index:2147483640;object-fit:cover;
      border:2px solid rgba(255,255,255,0.25);display:none;
    `;

    S.canvasEl = document.createElement("canvas");
    S.canvasEl.id     = "sb-canvas";
    S.canvasEl.width  = CFG.CAM_W;
    S.canvasEl.height = CFG.CAM_H;
    S.canvasEl.style.display = "none";
    S.ctx = S.canvasEl.getContext("2d");

    document.body.appendChild(S.videoEl);
    document.body.appendChild(S.canvasEl);
  }

  // ── Camera ────────────────────────────────────────────────────────────────
  async function startCamera() {
    if (S.running) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width:CFG.CAM_W, height:CFG.CAM_H, frameRate:CFG.FPS, facingMode:"user" },
      });
      S.videoEl.srcObject = stream;
      await S.videoEl.play();
      S.videoEl.style.display = "block";
      S.running = true;
      if (S.mockMode) {
        startMockLoop();
      } else {
        processLoop();
      }
      notify({ status:"started" });
    } catch(err) {
      console.error("[SignBridge] Camera error:", err);
      notify({ error: "Camera permission required. Please allow camera access." });
    }
  }

  function stopCamera() {
    S.running = false;
    clearTimeout(S.loopTimer);
    if (S.videoEl?.srcObject) {
      S.videoEl.srcObject.getTracks().forEach(t => t.stop());
      S.videoEl.style.display = "none";
    }
    notify({ status:"stopped" });
  }

  // ── Main Loop ─────────────────────────────────────────────────────────────
  async function processLoop() {
    if (!S.running) return;
    if (S.mpReady && S.holistic) {
      S.ctx.drawImage(S.videoEl, 0, 0, CFG.CAM_W, CFG.CAM_H);
      try { await S.holistic.send({ image: S.canvasEl }); } catch {}
    }
    S.loopTimer = setTimeout(processLoop, 1000 / CFG.FPS);
  }

  // ── Mock loop (demo without trained models) ───────────────────────────────
  let _mockIdx = 0;
  function startMockLoop() {
    if (!S.running) return;
    const labels = [...STATIC_LABELS, ...DYNAMIC_LABELS];
    const label  = labels[_mockIdx % labels.length];
    _mockIdx++;
    const conf = 0.75 + Math.random() * 0.22;
    handlePrediction(label, conf, _mockIdx % 4 === 0);
    S.loopTimer = setTimeout(startMockLoop, 2200);
  }

  // ── MediaPipe Results ─────────────────────────────────────────────────────
  async function onMPResults(results) {
    const lm = extractLandmarks(results);
    if (!lm) return;

    // Static (per-frame)
    if (S.onnxReady && S.staticSess) {
      const p = await runStatic(lm);
      if (p && p.conf >= S.confThreshold) handlePrediction(p.label, p.conf, false);
    }

    // Dynamic (sequence)
    if (S.dynamicEnabled) {
      S.frameBuffer.push(lm);
      if (S.frameBuffer.length > CFG.SEQUENCE_LENGTH) S.frameBuffer.shift();
      if (S.onnxReady && S.dynamicSess && S.frameBuffer.length === CFG.SEQUENCE_LENGTH) {
        const p = await runDynamic(S.frameBuffer);
        if (p && p.conf >= S.confThreshold) handlePrediction(p.label, p.conf, true);
      }
    }
  }

  // ── Landmark Extraction ───────────────────────────────────────────────────
  function extractLandmarks(results) {
    const L = results.leftHandLandmarks;
    const R = results.rightHandLandmarks;
    if (!L && !R) return null;

    const zero  = { x:0, y:0, z:0 };
    const fill  = (arr, n) => arr ? arr.slice(0,n) : Array(n).fill(zero);
    const right = fill(R, 21);
    const left  = fill(L, 21);
    const POSE_IDX = [11,12,13,14,15,16,23,24,25,26,27,28];
    const pose  = results.poseLandmarks
      ? POSE_IDX.map(i => results.poseLandmarks[i] || zero)
      : Array(12).fill(zero);

    const out = new Float32Array(162);
    let i = 0;
    for (const p of [...right, ...left, ...pose]) {
      out[i++] = p.x; out[i++] = p.y; out[i++] = p.z ?? 0;
    }
    return out;
  }

  // ── Model Inference ───────────────────────────────────────────────────────
  async function runStatic(lm) {
    try {
      const t    = new window.ort.Tensor("float32", lm, [1, lm.length]);
      const feed = { [S.staticSess.inputNames[0]]: t };
      const out  = await S.staticSess.run(feed);
      const prob = out[S.staticSess.outputNames[0]].data;
      const idx  = argmax(prob);
      return { label: STATIC_LABELS[idx] || "?", conf: prob[idx] };
    } catch { return null; }
  }

  async function runDynamic(buf) {
    try {
      const flat = new Float32Array(buf.flatMap(f => Array.from(f)));
      const t    = new window.ort.Tensor("float32", flat, [1, CFG.SEQUENCE_LENGTH, buf[0].length]);
      const feed = { [S.dynamicSess.inputNames[0]]: t };
      const out  = await S.dynamicSess.run(feed);
      const prob = out[S.dynamicSess.outputNames[0]].data;
      const idx  = argmax(prob);
      return { label: DYNAMIC_LABELS[idx] || "?", conf: prob[idx] };
    } catch { return null; }
  }

  // ── Prediction + Debounce ─────────────────────────────────────────────────
  function handlePrediction(label, conf, isFinal) {
    notify({ text: label, confidence: conf, isFinal: false });
    clearTimeout(S.debounceTimer);
    S.debounceTimer = setTimeout(() => {
      if (label !== S.lastEmitted) {
        S.lastEmitted = label;
        S.wordBuffer.push(label);
        const sentence = buildSentence();
        notify({ text: sentence, confidence: conf, isFinal: true });
        if (S.ttsEnabled) speakText(sentence);
        chrome.runtime.sendMessage({ type:"prediction", text:label, confidence:conf }).catch(()=>{});
      }
    }, CFG.DEBOUNCE_MS);
  }

  // ── NLP: sentence builder ─────────────────────────────────────────────────
  function buildSentence() {
    const words = S.wordBuffer.slice(-10);
    if (!words.length) return "";
    let s = words.join(" ");
    s = s.charAt(0).toUpperCase() + s.slice(1);
    if (words.length > 3) s += ".";
    return s;
  }

  // ── TTS ───────────────────────────────────────────────────────────────────
  function speakText(text) {
    if (!("speechSynthesis" in window) || !text) return;
    window.speechSynthesis.cancel();
    const u   = new SpeechSynthesisUtterance(text);
    u.lang    = "en-IN";
    u.rate    = 0.92;
    u.pitch   = 1.0;
    u.volume  = 1.0;
    const vs  = window.speechSynthesis.getVoices();
    const ind = vs.find(v => v.lang === "en-IN" || v.name.toLowerCase().includes("india"));
    if (ind) u.voice = ind;
    window.speechSynthesis.speak(u);
  }

  // ── Pub/Sub ───────────────────────────────────────────────────────────────
  function subscribe(cb) {
    S.subscribers.push(cb);
    return () => { S.subscribers = S.subscribers.filter(s => s !== cb); };
  }

  function notify(payload) {
    S.subscribers.forEach(cb => { try { cb(payload); } catch {} });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────
  function argmax(arr) {
    let max = -Infinity, idx = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] > max) { max = arr[i]; idx = i; }
    return idx;
  }

  function wireStorageSettings() {
    chrome.storage.local.get({ ttsEnabled:true, dynamicModel:true, confidenceThreshold:75 }, v => {
      S.ttsEnabled     = v.ttsEnabled;
      S.dynamicEnabled = v.dynamicModel;
      S.confThreshold  = v.confidenceThreshold / 100;
    });
    chrome.storage.onChanged.addListener(changes => {
      if (changes.ttsEnabled)           S.ttsEnabled     = changes.ttsEnabled.newValue;
      if (changes.dynamicModel)         S.dynamicEnabled = changes.dynamicModel.newValue;
      if (changes.confidenceThreshold)  S.confThreshold  = changes.confidenceThreshold.newValue / 100;
    });
  }

  // ── Message listener from popup ───────────────────────────────────────────
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg.action === "start")        { startCamera(); }
    if (msg.action === "stop")         { stopCamera();  }
    if (msg.action === "clearBuffer")  { S.wordBuffer = []; S.lastEmitted = ""; }
    if (msg.action === "status")       { sendResponse({ running: S.running, mockMode: S.mockMode }); return true; }
    if (msg.action === "setCameraPreview") {
      if (S.videoEl) S.videoEl.style.display = msg.visible && S.running ? "block" : "none";
    }
    sendResponse({ ok: true });
    return true;
  });

  // ── Public API ────────────────────────────────────────────────────────────
  window.SignBridge = {
    init, start: startCamera, stop: stopCamera, subscribe,
    get isRunning() { return S.running; },
    get isMockMode() { return S.mockMode; },
  };

  init();
})();
