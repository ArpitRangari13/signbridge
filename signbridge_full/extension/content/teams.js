/**
 * SignBridge — Microsoft Teams Integration (teams.js)
 */

(function () {
  "use strict";

  let overlay = null, unsubscribe = null, fadeTimer = null;

  const interval = setInterval(() => {
    const ready = document.querySelector("[data-tid='calling-screen']")
               || document.querySelector(".ts-calling-screen")
               || document.querySelector("[id*='calling']");
    if (ready) { clearInterval(interval); inject(); }
  }, 2000);
  setTimeout(() => { clearInterval(interval); if (!overlay) inject(); }, 8000);

  function inject() {
    injectStyles();
    injectOverlay();
    injectButton();
    wire();
    console.log("[SignBridge] Teams injected ✓");
  }

  function injectStyles() {
    const s = document.createElement("style");
    s.textContent = `
      #sb-teams-overlay {
        position:fixed;bottom:80px;left:50%;transform:translateX(-50%);
        z-index:2147483645;background:rgba(10,10,10,0.88);
        backdrop-filter:blur(14px);border-radius:14px;
        padding:10px 24px;border:1px solid rgba(255,255,255,0.10);
        opacity:0;transition:opacity 0.35s;pointer-events:none;
        max-width:75vw;text-align:center;
      }
      #sb-teams-overlay.sb-show{opacity:1;}
      #sb-teams-text{font-size:18px;color:#fff;font-family:system-ui,sans-serif;font-weight:500;}
      #sb-teams-meta{font-size:12px;color:rgba(255,255,255,0.4);margin-top:4px;font-family:monospace;}
      #sb-teams-btn{
        position:fixed;bottom:18px;right:100px;z-index:2147483646;
        padding:9px 18px;background:rgba(10,10,10,0.8);color:#fff;
        border:1.5px solid rgba(255,255,255,0.25);border-radius:10px;
        font-size:14px;font-weight:600;cursor:pointer;font-family:system-ui,sans-serif;
        backdrop-filter:blur(10px);transition:all 0.2s;
      }
      #sb-teams-btn.sb-on{background:rgba(100,100,255,0.2);border-color:#7b7fe8;}
    `;
    document.head.appendChild(s);
  }

  function injectOverlay() {
    overlay = document.createElement("div");
    overlay.id = "sb-teams-overlay";
    overlay.innerHTML = `<div id="sb-teams-text"></div><div id="sb-teams-meta">🤟 SignBridge ISL</div>`;
    document.body.appendChild(overlay);
  }

  function injectButton() {
    const btn = document.createElement("button");
    btn.id = "sb-teams-btn"; btn.innerHTML = "🤟 ISL";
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
        document.getElementById("sb-teams-text").textContent = text;
        document.getElementById("sb-teams-meta").textContent =
          `🤟 ISL · ${confidence ? Math.round(confidence * 100) + "%" : ""}`;
        overlay.classList.add("sb-show");
        clearTimeout(fadeTimer);
        if (isFinal) {
          fadeTimer = setTimeout(() => overlay.classList.remove("sb-show"), 5000);
          if (window.speechSynthesis) {
            window.speechSynthesis.cancel();
            const u = new SpeechSynthesisUtterance(text); u.lang = "en-IN";
            window.speechSynthesis.speak(u);
          }
        }
      });
    };
    tryWire();
  }
})();
