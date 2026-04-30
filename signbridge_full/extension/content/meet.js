/**
 * SignBridge — Google Meet Integration (meet.js)
 * Injects subtitle overlay + control button into Google Meet.
 */

(function () {
  "use strict";

  let overlayEl = null, unsubscribe = null, fadeTimer = null;
  let injected = false, ttsEnabled = true;

  // Wait for Meet to load
  const readyInterval = setInterval(() => {
    if (document.querySelector('[data-meeting-title]') && !injected) {
      clearInterval(readyInterval);
      inject();
    }
    // Fallback: inject after 5s regardless
  }, 1500);

  setTimeout(() => {
    if (!injected) { clearInterval(readyInterval); inject(); }
  }, 6000);

  function inject() {
    injected = true;
    injectStyles();
    injectOverlay();
    injectButton();
    wire();
    console.log("[SignBridge] Google Meet injected ✓");
  }

  function injectStyles() {
    const style = document.createElement("style");
    style.textContent = `
      #sb-meet-overlay {
        position: fixed;
        bottom: 88px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483645;
        pointer-events: none;
        width: auto;
        max-width: 78vw;
        text-align: center;
        opacity: 0;
        transition: opacity 0.35s ease;
      }
      #sb-meet-overlay.sb-visible { opacity: 1; }
      #sb-inner {
        display: inline-flex;
        align-items: center;
        gap: 10px;
        background: rgba(10, 10, 10, 0.85);
        backdrop-filter: blur(14px);
        -webkit-backdrop-filter: blur(14px);
        border-radius: 14px;
        padding: 10px 22px;
        border: 1px solid rgba(255,255,255,0.10);
      }
      #sb-badge {
        font-size: 12px;
        font-weight: 700;
        letter-spacing: 0.05em;
        color: #4ade80;
        font-family: system-ui, sans-serif;
        white-space: nowrap;
        text-transform: uppercase;
      }
      #sb-text {
        font-size: 19px;
        font-weight: 500;
        color: #ffffff;
        font-family: system-ui, sans-serif;
        line-height: 1.45;
        max-width: 580px;
        word-break: break-word;
      }
      #sb-text.sb-preview {
        color: rgba(255,255,255,0.45);
        font-style: italic;
      }
      #sb-conf {
        font-size: 12px;
        color: rgba(255,255,255,0.35);
        font-family: monospace;
        white-space: nowrap;
      }
      #sb-meet-btn {
        position: fixed;
        bottom: 24px;
        right: 110px;
        z-index: 2147483646;
        width: 50px;
        height: 50px;
        border-radius: 50%;
        border: 2px solid rgba(255,255,255,0.2);
        background: rgba(10,10,10,0.75);
        color: white;
        font-size: 22px;
        cursor: pointer;
        display: flex;
        align-items: center;
        justify-content: center;
        backdrop-filter: blur(10px);
        transition: all 0.2s;
        box-shadow: 0 2px 12px rgba(0,0,0,0.4);
      }
      #sb-meet-btn:hover { transform: scale(1.08); }
      #sb-meet-btn.sb-active { background: rgba(74,222,128,0.25); border-color: #4ade80; }
      #sb-mock-badge {
        position: fixed;
        bottom: 80px;
        right: 16px;
        z-index: 2147483646;
        background: rgba(250,150,0,0.85);
        color: #fff;
        font-size: 11px;
        font-weight: 600;
        font-family: system-ui, sans-serif;
        padding: 3px 10px;
        border-radius: 20px;
        display: none;
      }
    `;
    document.head.appendChild(style);
  }

  function injectOverlay() {
    overlayEl = document.createElement("div");
    overlayEl.id = "sb-meet-overlay";
    overlayEl.innerHTML = `
      <div id="sb-inner">
        <span id="sb-badge">🤟 ISL</span>
        <span id="sb-text"></span>
        <span id="sb-conf"></span>
      </div>`;
    document.body.appendChild(overlayEl);
  }

  function injectButton() {
    const btn = document.createElement("button");
    btn.id    = "sb-meet-btn";
    btn.title = "SignBridge — Toggle ISL Subtitles";
    btn.innerHTML = "🤟";
    btn.addEventListener("click", toggle);
    document.body.appendChild(btn);

    // Mock mode badge
    const badge = document.createElement("div");
    badge.id = "sb-mock-badge";
    badge.textContent = "DEMO MODE";
    document.body.appendChild(badge);
  }

  function toggle() {
    const btn = document.getElementById("sb-meet-btn");
    if (window.SignBridge?.isRunning) {
      window.SignBridge.stop();
      if (unsubscribe) unsubscribe();
      btn?.classList.remove("sb-active");
      hide();
    } else {
      window.SignBridge?.start();
      btn?.classList.add("sb-active");
      if (window.SignBridge?.isMockMode) {
        const b = document.getElementById("sb-mock-badge");
        if (b) b.style.display = "block";
      }
    }
  }

  function wire() {
    const tryWire = () => {
      if (!window.SignBridge) { setTimeout(tryWire, 400); return; }
      unsubscribe = window.SignBridge.subscribe(({ text, confidence, isFinal, error, status }) => {
        if (status === "stopped") { hide(); return; }
        if (error)  { show("⚠ " + error, null, true); return; }
        if (!text)  return;
        show(text, confidence, isFinal);
        if (isFinal && ttsEnabled) speak(text);
      });
    };
    tryWire();
  }

  function show(text, conf, isFinal) {
    if (!overlayEl) return;
    const t = document.getElementById("sb-text");
    const c = document.getElementById("sb-conf");
    if (t) { t.textContent = text; t.className = isFinal ? "" : "sb-preview"; }
    if (c) { c.textContent = conf != null ? Math.round(conf * 100) + "%" : ""; }
    overlayEl.classList.add("sb-visible");
    if (isFinal) {
      clearTimeout(fadeTimer);
      fadeTimer = setTimeout(hide, 5000);
    }
  }

  function hide() {
    overlayEl?.classList.remove("sb-visible");
  }

  function speak(text) {
    if (!window.speechSynthesis || !text) return;
    window.speechSynthesis.cancel();
    const u   = new SpeechSynthesisUtterance(text);
    u.lang    = "en-IN"; u.rate = 0.9; u.volume = 1;
    const v   = window.speechSynthesis.getVoices();
    const ind = v.find(x => x.lang === "en-IN" || x.name.includes("India"));
    if (ind) u.voice = ind;
    window.speechSynthesis.speak(u);
  }

  chrome.storage.onChanged.addListener(ch => {
    if (ch.ttsEnabled) ttsEnabled = ch.ttsEnabled.newValue;
  });
})();
