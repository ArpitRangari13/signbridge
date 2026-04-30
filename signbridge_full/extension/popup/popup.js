/**
 * SignBridge — Popup Logic (popup.js)
 */

(async function () {
  "use strict";

  const store = await chrome.storage.local.get({
    ttsEnabled: true, cameraPreview: true, dynamicModel: true,
    confidenceThreshold: 75, sessionWords: 0, sessionConfidences: [],
  });

  // Apply saved settings to UI
  id("ttsToggle").checked  = store.ttsEnabled;
  id("camToggle").checked  = store.cameraPreview;
  id("dynToggle").checked  = store.dynamicModel;
  id("confSlider").value   = store.confidenceThreshold;
  id("confVal").textContent = store.confidenceThreshold + "%";
  id("statWords").textContent = store.sessionWords;
  updateConfStat(store.sessionConfidences);

  // Check current tab status
  const tab = await getActiveTab();
  if (tab) {
    const status = await send(tab.id, { action: "status" });
    if (status?.running) setStatus(true, status.mockMode);
    if (status?.mockMode) id("demoBanner").classList.add("show");
  }

  // ── Buttons ──────────────────────────────────────────────────────────────
  id("btnStart").onclick = async () => {
    const t = await getActiveTab();
    if (!t) { addLog("No active tab found."); return; }
    const res = await send(t.id, { action: "start" });
    setStatus(true, false);
    addLog("SignBridge started — detecting ISL signs…");
  };

  id("btnStop").onclick = async () => {
    const t = await getActiveTab();
    if (t) await send(t.id, { action: "stop" });
    setStatus(false, false);
    addLog("SignBridge stopped.");
  };

  id("btnClear").onclick = async () => {
    const t = await getActiveTab();
    if (t) await send(t.id, { action: "clearBuffer" });
    addLog("Word buffer cleared.");
  };

  id("btnReset").onclick = async () => {
    await chrome.storage.local.set({ sessionWords: 0, sessionConfidences: [] });
    id("statWords").textContent = "0";
    id("statConf").textContent  = "—";
    addLog("Session stats reset.");
  };

  // ── Settings ─────────────────────────────────────────────────────────────
  id("confSlider").oninput = e => {
    const v = +e.target.value;
    id("confVal").textContent = v + "%";
    save({ confidenceThreshold: v });
  };

  id("ttsToggle").onchange = e => {
    save({ ttsEnabled: e.target.checked });
    addLog(e.target.checked ? "TTS enabled." : "TTS disabled.");
  };

  id("camToggle").onchange = async e => {
    save({ cameraPreview: e.target.checked });
    const t = await getActiveTab();
    if (t) await send(t.id, { action: "setCameraPreview", visible: e.target.checked });
  };

  id("dynToggle").onchange = e => {
    save({ dynamicModel: e.target.checked });
    addLog(e.target.checked ? "Dynamic (word) model ON." : "Static-only mode.");
  };

  // ── Real-time prediction events ───────────────────────────────────────────
  chrome.runtime.onMessage.addListener(msg => {
    if (msg.type !== "prediction") return;
    const words = (store.sessionWords || 0) + 1;
    store.sessionWords = words;
    id("statWords").textContent = words;

    if (msg.confidence) {
      store.sessionConfidences = [...(store.sessionConfidences || []).slice(-49), msg.confidence];
      updateConfStat(store.sessionConfidences);
    }
    save({ sessionWords: store.sessionWords, sessionConfidences: store.sessionConfidences });
    addLog(`Detected: "${msg.text}" (${Math.round((msg.confidence || 0) * 100)}%)`);
  });

  // ── Helpers ───────────────────────────────────────────────────────────────
  function id(i) { return document.getElementById(i); }

  function setStatus(active, mock) {
    const dot = id("dot"); const lbl = id("statusLabel");
    dot.className = "dot" + (active ? (mock ? " demo" : " on") : "");
    lbl.textContent = active
      ? (mock ? "Running — DEMO MODE (no model)" : "Active — recognising ISL signs")
      : "Inactive — open a meeting and click Start";
  }

  function updateConfStat(arr) {
    if (!arr || arr.length === 0) { id("statConf").textContent = "—"; return; }
    const avg = arr.reduce((a, b) => a + b, 0) / arr.length;
    id("statConf").textContent = Math.round(avg * 100) + "%";
  }

  function save(data) { chrome.storage.local.set(data); }

  async function getActiveTab() {
    const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
    return t || null;
  }

  async function send(tabId, msg) {
    try { return await chrome.tabs.sendMessage(tabId, msg); } catch { return null; }
  }

  let logLines = [];
  function addLog(msg) {
    const time = new Date().toLocaleTimeString("en-IN", { hour12: false });
    logLines = [`${time}  ${msg}`, ...logLines].slice(0, 7);
    id("logBox").textContent = logLines.join("\n");
  }
})();
