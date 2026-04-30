/**
 * SignBridge — Zoom Web Integration (zoom.js)
 */

(function () {
  "use strict";

  let overlay = null, unsubscribe = null, fadeTimer = null;

  const interval = setInterval(() => {
    const ready = document.querySelector(".footer-button__button")
               || document.querySelector("[aria-label='Meeting controls']")
               || document.querySelector(".meeting-app");
    if (ready) { clearInterval(interval); inject(); }
  }, 2000);
  setTimeout(() => { clearInterval(interval); if (!overlay) inject(); }, 8000);

  function inject() {
    injectStyles();
    injectOverlay();
    injectButton();
    wire();
    console.log("[SignBridge] Zoom injected ✓");
  }

  function injectStyles() {
    const s = document.createElement("style");
    s.textContent = `
      #sb-zoom-overlay {
        position:fixed;bottom:82px;left:50%;transform:translateX(-50%);
        z-index:2147483645;background:rgba(10,10,10,0.85);
        backdrop-filter:blur(14px);border-radius:14px;
        padding:10px 24px;border:1px solid rgba(255,255,255,0.10);
        opacity:0;transition:opacity 0.35s;pointer-events:none;
        max-width:75vw;text-align:center;
      }
      #sb-zoom-overlay.sb-show{opacity:1;}
      #sb-zoom-text{font-size:18px;color:#fff;font-family:system-ui,sans-serif;font-weight:500;}
      #sb-zoom-meta{font-size:12px;color:rgba(255,255,255,0.4);margin-top:4px;font-family:monospace;}
      #sb-zoom-btn{
        position:fixed;bottom:18px;right:100px;z-index:2147483646;
        padding:9px 18px;background:rgba(10,10,10,0.8);color:#fff;
        border:1.5px solid rgba(255,255,255,0.25);border-radius:10px;
        font-size:14px;font-weight:600;cursor:pointer;font-family:system-ui,sans-serif;
        backdrop-filter:blur(10px);transition:all 0.2s;
      }
      #sb-zoom-btn.sb-on{background:rgba(74,222,128,0.2);border-color:#4ade80;}
    `;
    document.head.appendChild(s);
  }

  function injectOverlay() {
    overlay = document.createElement("div");
    overlay.id = "sb-zoom-overlay";
    overlay.innerHTML = `<div id="sb-zoom-text"></div><div id="sb-zoom-meta">🤟 SignBridge ISL</div>`;
    document.body.appendChild(overlay);
  }

  function injectButton() {
    const btn = document.createElement("button");
    btn.id = "sb-zoom-btn"; btn.innerHTML = "🤟 ISL";
    btn.addEventListener("click", () => {
      if (window.SignBridge?.isRunning) {
        window.SignBridge.stop(); if (unsubscribe) unsubscribe();
        btn.classList.remove("sb-on"); btn.innerHTML = "🤟 ISL";
      } else {
        window.SignBridge?.start();
        btn.classList.add("sb-on"); btn.innerHTML = "🟢 ISL";
      }
    });
    document.body.appendChild(btn);
  }

  function wire() {
    const tryWire = () => {
      if (!window.SignBridge) { setTimeout(tryWire, 400); return; }
      unsubscribe = window.SignBridge.subscribe(({ text, confidence, isFinal }) => {
        if (!text || !overlay) return;
        document.getElementById("sb-zoom-text").textContent = text;
        document.getElementById("sb-zoom-meta").textContent =
          `🤟 ISL · ${confidence ? Math.round(confidence * 100) + "% confidence" : ""}`;
        overlay.classList.add("sb-show");
        clearTimeout(fadeTimer);
        if (isFinal) {
          fadeTimer = setTimeout(() => overlay.classList.remove("sb-show"), 5000);
          if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(text);
            u.lang = "en-IN"; u.rate = 0.9;
            window.speechSynthesis.speak(u);
          }
        }
      });
    };
    tryWire();
  }
})();
