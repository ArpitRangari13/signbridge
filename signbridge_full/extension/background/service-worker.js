/**
 * SignBridge — Service Worker (service-worker.js)
 */

chrome.runtime.onInstalled.addListener(({ reason }) => {
  if (reason === "install") {
    chrome.storage.local.set({
      ttsEnabled:           true,
      cameraPreview:        true,
      dynamicModel:         true,
      confidenceThreshold:  75,
      sessionWords:         0,
      sessionConfidences:   [],
    });
    console.log("[SignBridge] Installed ✓");
  }
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === "prediction") {
    chrome.runtime.sendMessage(msg).catch(() => {});
  }
  sendResponse({ ok: true });
  return true;
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const isMeeting = tab.url?.includes("meet.google.com")
                 || tab.url?.includes("zoom.us")
                 || tab.url?.includes("teams.microsoft.com");
  if (isMeeting && changeInfo.status === "complete") {
    chrome.action.setBadgeText({ text: "ISL", tabId });
    chrome.action.setBadgeBackgroundColor({ color: "#4ade80", tabId });
  } else if (changeInfo.status === "complete") {
    chrome.action.setBadgeText({ text: "", tabId });
  }
});
