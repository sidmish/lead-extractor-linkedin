chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

// Ensure side panel behavior is set on service worker startup too
if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

function notifyActiveTabChanged(tab) {
  if (!tab || !tab.url) return;
  chrome.runtime
    .sendMessage({
      type: "TAB_CHANGED",
      tabId: tab.id,
      url: tab.url,
      title: tab.title || ""
    })
    .catch(() => {
      // Side panel may not be open; ignore
    });
}

chrome.tabs.onActivated.addListener(async ({ tabId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    notifyActiveTabChanged(tab);
  } catch {
    // Ignore transient tab errors
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (tab.active && (changeInfo.status === "complete" || changeInfo.url)) {
    notifyActiveTabChanged(tab);
  }
});
