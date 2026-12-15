import { getSettings, saveLocalLead, updateLocalLead } from "../shared/storage.js";
import { normalizeUrlForMatch } from "../shared/clickup.js";

chrome.runtime.onInstalled.addListener(() => {
  if (chrome.sidePanel?.setPanelBehavior) {
    chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  }
});

// Ensure side panel behavior is set on service worker startup too
if (chrome.sidePanel?.setPanelBehavior) {
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
}

function findMatchingLead(localLeads, lead) {
  const normLi = normalizeUrlForMatch(lead.linkedinUrl);
  const cleanEmail = (lead.email || "").trim().toLowerCase();
  for (const item of localLeads || []) {
    if (
      normLi &&
      (normLi.includes("linkedin.com/in/") || normLi.includes("linkedin.com/company/")) &&
      normalizeUrlForMatch(item.linkedinUrl) === normLi
    ) {
      return item;
    }
    if (cleanEmail && (item.email || "").trim().toLowerCase() === cleanEmail) {
      return item;
    }
  }
  return null;
}

function mergeEnrichedFields(existing, incoming) {
  const patch = {};
  const enrichKeys = [
    "fullName",
    "firstName",
    "lastName",
    "title",
    "company",
    "education",
    "location",
    "followers",
    "connectionDegree",
    "email",
    "allEmails",
    "phone",
    "websiteUrl",
    "websiteLabel",
    "socialLinks",
    "experienceSummary",
    "lastPostDate",
    "lastPostSnippet",
    "profilePhotoUrl",
    "memberId"
  ];
  for (const k of enrichKeys) {
    const cur = String(existing[k] || "").trim();
    const next = String(incoming[k] || "").trim();
    if (!cur && next) {
      patch[k] = next;
    }
  }
  if ((existing.isPremium !== "Yes") && incoming.isPremium === "Yes") patch.isPremium = "Yes";
  if ((existing.isVerified !== "Yes") && incoming.isVerified === "Yes") patch.isVerified = "Yes";
  return patch;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg?.type === "QUICK_ADD_LEAD" && msg.lead) {
    (async () => {
      try {
        const { localLeads } = await getSettings();
        const existing = findMatchingLead(localLeads, msg.lead);

        let record;
        let action;
        if (existing) {
          const patch = mergeEnrichedFields(existing, msg.lead);
          const updatedList = Object.keys(patch).length > 0
            ? await updateLocalLead(existing.id, patch)
            : localLeads;
          record = updatedList.find((l) => l.id === existing.id) || existing;
          action = Object.keys(patch).length > 0 ? "updated" : "exists";
        } else {
          const res = await saveLocalLead({
            ...msg.lead,
            syncedToClickUp: false
          });
          record = res.record;
          action = "created";
        }

        chrome.runtime
          .sendMessage({ type: "QUICK_LEAD_ADDED", record, action })
          .catch(() => {});

        sendResponse({ ok: true, action, record });
      } catch (err) {
        sendResponse({ ok: false, error: err?.message || "Failed to save lead" });
      }
    })();
    return true;
  }

  if (msg?.type === "OPEN_SIDE_PANEL") {
    const windowId = sender?.tab?.windowId;
    if (msg.lead?.id) {
      chrome.storage.local.set({ pendingOpenLeadId: msg.lead.id }).catch(() => {});
    }
    if (chrome.sidePanel?.open && windowId !== undefined) {
      chrome.sidePanel.open({ windowId }).catch(() => {});
    }
    if (msg.lead) {
      chrome.runtime
        .sendMessage({ type: "LOAD_LEAD_IN_PANEL", lead: msg.lead })
        .catch(() => {});
    }
    sendResponse({ ok: true });
    return false;
  }
});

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
