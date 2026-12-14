export const LEAD_FIELD_SOURCES = [
  { key: "email", label: "Email" },
  { key: "allEmails", label: "All Emails" },
  { key: "linkedinUrl", label: "LinkedIn URL" },
  { key: "websiteUrl", label: "Website / Page URL" },
  { key: "websiteLabel", label: "Website / CTA Label" },
  { key: "company", label: "Company / Site Name" },
  { key: "title", label: "Role / Headline" },
  { key: "education", label: "Education / School" },
  { key: "followers", label: "Followers / Connections" },
  { key: "connectionDegree", label: "Connection Degree" },
  { key: "phone", label: "Phone" },
  { key: "location", label: "Location" },
  { key: "firstName", label: "First Name" },
  { key: "lastName", label: "Last Name" },
  { key: "fullName", label: "Full Name" },
  { key: "sourceType", label: "Source (LinkedIn / Website)" },
  { key: "lastPostDate", label: "Last Post Date" },
  { key: "lastPostSnippet", label: "Last Post Snippet" },
  { key: "experienceSummary", label: "Experience Summary" },
  { key: "volunteering", label: "Volunteering Causes" },
  { key: "socialLinks", label: "Social Links" },
  { key: "isVerified", label: "Verified Badge" },
  { key: "isPremium", label: "LinkedIn Premium" },
  { key: "hasPronunciation", label: "Name Pronunciation" },
  { key: "memberId", label: "LinkedIn Member ID" },
  { key: "profilePhotoUrl", label: "Profile Photo / OG Image" },
  { key: "coverPhotoUrl", label: "Cover Photo URL" },
  { key: "pageTitle", label: "Page Title" },
  { key: "about", label: "About / Summary" },
  { key: "note", label: "Custom Note" }
];

export const DEFAULT_TEMPLATES = [
  {
    id: "tpl-warm-intro",
    name: "Warm Intro (LinkedIn)",
    body: "Hi {{firstName}},\n\nCame across your profile and loved seeing your work as {{title}} at {{company}}. I'd love to connect and keep in touch!\n\nBest,\n{{senderName}}"
  },
  {
    id: "tpl-value-outreach",
    name: "Direct Value Outreach",
    body: "Hey {{firstName}},\n\nHope you're having a great week! I noticed what you're building at {{company}} and had a quick idea that might help your team save time.\n\nOpen to a quick 10-min chat sometime next week?\n\nCheers,\n{{senderName}}"
  },
  {
    id: "tpl-follow-up",
    name: "Quick Follow-Up",
    body: "Hi {{firstName}},\n\nJust floating this back to the top of your inbox—would love to connect and learn more about what you're focusing on at {{company}} right now."
  }
];

export const DEFAULT_SETTINGS = {
  storageMode: "local",    // "local" | "clickup"
  clickupToken: "",
  clickupWorkspaceId: "",
  clickupListId: "",
  clickupListName: "",
  clickupFields: [],       // Cached schema from GET /list/{id}/field
  fieldMappings: {},       // { [clickupFieldId]: leadSourceKey }
  defaultFieldValues: {},  // { [clickupFieldId]: staticValue } for unmapped dropdowns/defaults
  includeSummaryInDescription: true,
  postNoteAsComment: true,
  alsoSaveLocalOnSync: true,
  checkDuplicatesOnScan: true,
  templates: DEFAULT_TEMPLATES,
  senderName: "",
  aiSystemPrompt:
    "You are a thoughtful, concise B2B outreach assistant. Write natural, human-sounding LinkedIn messages without fluff, buzzwords, or overly salesy clichés. Keep messages under 90 words unless asked otherwise.",
  geminiFallbackKey: "",
  localLeads: [],
  recentLeads: []
};

export async function getSettings() {
  const stored = await chrome.storage.local.get(Object.keys(DEFAULT_SETTINGS));
  const inferredMode =
    stored.storageMode ||
    (stored.clickupToken && stored.clickupListId ? "clickup" : "local");
  return {
    ...DEFAULT_SETTINGS,
    ...stored,
    storageMode: inferredMode === "clickup" ? "clickup" : "local",
    templates: Array.isArray(stored.templates) && stored.templates.length > 0
      ? stored.templates
      : DEFAULT_TEMPLATES,
    clickupFields: Array.isArray(stored.clickupFields) ? stored.clickupFields : [],
    fieldMappings: stored.fieldMappings && typeof stored.fieldMappings === "object"
      ? stored.fieldMappings
      : {},
    defaultFieldValues: stored.defaultFieldValues && typeof stored.defaultFieldValues === "object"
      ? stored.defaultFieldValues
      : {},
    localLeads: Array.isArray(stored.localLeads) ? stored.localLeads : [],
    recentLeads: Array.isArray(stored.recentLeads) ? stored.recentLeads : []
  };
}

export async function saveSettings(partial) {
  await chrome.storage.local.set(partial);
  return getSettings();
}

export async function saveLocalLead(leadEntry) {
  const { localLeads } = await getSettings();
  const record = {
    id: leadEntry.id || `lead-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    createdAt: leadEntry.createdAt || new Date().toISOString(),
    syncedToClickUp: Boolean(leadEntry.syncedToClickUp),
    clickupTaskId: leadEntry.clickupTaskId || "",
    clickupUrl: leadEntry.clickupUrl || "",
    ...leadEntry
  };
  const updated = [record, ...localLeads];
  await chrome.storage.local.set({ localLeads: updated });
  return { record, localLeads: updated };
}

export async function updateLocalLead(id, patch) {
  const { localLeads } = await getSettings();
  const updated = localLeads.map((item) => (item.id === id ? { ...item, ...patch } : item));
  await chrome.storage.local.set({ localLeads: updated });
  return updated;
}

export async function deleteLocalLead(id) {
  const { localLeads } = await getSettings();
  const updated = localLeads.filter((item) => item.id !== id);
  await chrome.storage.local.set({ localLeads: updated });
  return updated;
}

export async function clearLocalLeads() {
  await chrome.storage.local.set({ localLeads: [] });
  return [];
}

export async function addRecentLead(entry) {
  const { recentLeads } = await getSettings();
  const updated = [entry, ...recentLeads].slice(0, 25);
  await chrome.storage.local.set({ recentLeads: updated });
  return updated;
}
