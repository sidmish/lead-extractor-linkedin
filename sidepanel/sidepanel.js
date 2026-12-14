import {
  getSettings,
  saveLocalLead,
  updateLocalLead,
  deleteLocalLead,
  clearLocalLeads
} from "../shared/storage.js";
import {
  findDuplicateLeads,
  formatCustomFieldValue,
  createLeadTask,
  addTaskComment,
  buildMarkdownDescription,
  normalizeUrlForMatch
} from "../shared/clickup.js";
import { downloadLeadsCsv } from "../shared/csv.js";
import {
  renderTemplate,
  checkBuiltInAIAvailability,
  generateAIDraft
} from "../shared/ai.js";

const els = {
  sourceBadge: document.getElementById("sourceBadge"),
  openLeadsViewerBtn: document.getElementById("openLeadsViewerBtn"),
  rescanBtn: document.getElementById("rescanBtn"),
  openSettingsBtn: document.getElementById("openSettingsBtn"),
  setupBanner: document.getElementById("setupBanner"),
  bannerSettingsBtn: document.getElementById("bannerSettingsBtn"),
  dismissSetupBtn: document.getElementById("dismissSetupBtn"),
  tabChangedBanner: document.getElementById("tabChangedBanner"),
  bannerRescanBtn: document.getElementById("bannerRescanBtn"),
  duplicateBanner: document.getElementById("duplicateBanner"),
  duplicateDetails: document.getElementById("duplicateDetails"),
  emailsFoundBox: document.getElementById("emailsFoundBox"),
  emailsCount: document.getElementById("emailsCount"),
  emailChips: document.getElementById("emailChips"),
  leadForm: document.getElementById("leadForm"),
  f_fullName: document.getElementById("f_fullName"),
  f_email: document.getElementById("f_email"),
  f_phone: document.getElementById("f_phone"),
  f_company: document.getElementById("f_company"),
  f_title: document.getElementById("f_title"),
  f_linkedinUrl: document.getElementById("f_linkedinUrl"),
  f_websiteUrl: document.getElementById("f_websiteUrl"),
  f_location: document.getElementById("f_location"),
  f_about: document.getElementById("f_about"),
  extraFieldsCount: document.getElementById("extraFieldsCount"),
  f_note: document.getElementById("f_note"),
  noteHint: document.getElementById("noteHint"),
  clickupCustomFieldsSection: document.getElementById("clickupCustomFieldsSection"),
  clickupListLabel: document.getElementById("clickupListLabel"),
  customFieldsContainer: document.getElementById("customFieldsContainer"),
  submitStatus: document.getElementById("submitStatus"),
  submitBtn: document.getElementById("submitBtn"),
  // Draft tab
  modeTemplateBtn: document.getElementById("modeTemplateBtn"),
  modeAiBtn: document.getElementById("modeAiBtn"),
  templateControls: document.getElementById("templateControls"),
  aiControls: document.getElementById("aiControls"),
  templateSelect: document.getElementById("templateSelect"),
  manageTemplatesLink: document.getElementById("manageTemplatesLink"),
  applyTemplateBtn: document.getElementById("applyTemplateBtn"),
  aiStatusPill: document.getElementById("aiStatusPill"),
  aiGoal: document.getElementById("aiGoal"),
  aiTone: document.getElementById("aiTone"),
  aiCustomInstruction: document.getElementById("aiCustomInstruction"),
  generateAiBtn: document.getElementById("generateAiBtn"),
  aiProgressText: document.getElementById("aiProgressText"),
  draftOutput: document.getElementById("draftOutput"),
  draftCharCount: document.getElementById("draftCharCount"),
  copyDraftBtn: document.getElementById("copyDraftBtn"),
  insertLinkedInBtn: document.getElementById("insertLinkedInBtn"),
  draftStatus: document.getElementById("draftStatus"),
  // Saved / CSV tab
  savedCountBadge: document.getElementById("savedCountBadge"),
  openLeadsPageFromTabBtn: document.getElementById("openLeadsPageFromTabBtn"),
  exportCsvBtn: document.getElementById("exportCsvBtn"),
  savedStatus: document.getElementById("savedStatus"),
  recentList: document.getElementById("recentList"),
  clearRecentBtn: document.getElementById("clearRecentBtn")
};

let settings = null;
let setupBannerDismissed = false;
let currentTabUrl = "";
let currentExtracted = {
  sourceType: "Web Page",
  firstName: "",
  lastName: "",
  emails: []
};
let customFieldInputs = new Map(); // fieldId -> input/select element

// --- Initialization ---
async function init() {
  settings = await getSettings();
  applyStorageModeUI();
  populateTemplatesSelect();
  renderRecentLeads();
  await refreshAIStatus();
  await scanActiveTab();
}

function isClickUpMode() {
  return settings?.storageMode === "clickup";
}

function applyStorageModeUI() {
  const clickupMode = isClickUpMode();
  const clickupReady = Boolean(settings.clickupToken?.trim() && settings.clickupListId?.trim());

  els.setupBanner.classList.toggle("hidden", !clickupMode || clickupReady || setupBannerDismissed);
  els.noteHint.textContent = clickupMode ? "Posted as ClickUp Task Comment" : "Saved with lead";
  els.submitBtn.textContent = clickupMode ? "Save to ClickUp" : "Save";
  els.submitBtn.title = clickupMode ? "Save lead to ClickUp" : "Save lead locally in browser";

  renderCustomFieldsForCrossCheck();
}

els.dismissSetupBtn.addEventListener("click", () => {
  setupBannerDismissed = true;
  els.setupBanner.classList.add("hidden");
});

const openLeadsViewer = () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("leads/leads.html") });
};
els.openLeadsViewerBtn.addEventListener("click", openLeadsViewer);
els.openLeadsPageFromTabBtn.addEventListener("click", openLeadsViewer);

// --- Tabs ---
document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.tab;
    document.querySelectorAll(".tab").forEach((t) => t.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach((p) => p.classList.remove("active"));
    btn.classList.add("active");
    document.getElementById(`tab-${target}`).classList.add("active");
  });
});

// Open Settings
const openOptions = () => chrome.runtime.openOptionsPage();
els.openSettingsBtn.addEventListener("click", openOptions);
els.bannerSettingsBtn.addEventListener("click", openOptions);
els.manageTemplatesLink.addEventListener("click", openOptions);

// Refresh settings automatically if user saves in Options page
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === "local") {
    settings = await getSettings();
    applyStorageModeUI();
    populateTemplatesSelect();
    renderRecentLeads();
  }
});

// Notify when active tab navigates
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "TAB_CHANGED" && msg.url && msg.url !== currentTabUrl) {
    els.tabChangedBanner.classList.remove("hidden");
  }
});

// --- Active Tab Extraction ---
async function getActiveTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function scanActiveTab() {
  els.tabChangedBanner.classList.add("hidden");
  els.duplicateBanner.classList.add("hidden");
  hideStatus(els.submitStatus);

  const tab = await getActiveTab();
  if (!tab || !tab.id || !tab.url) {
    setSourceBadge("No active tab", "neutral");
    return;
  }

  currentTabUrl = tab.url;

  if (!/^https?:\/\//i.test(tab.url)) {
    setSourceBadge("Unsupported page", "neutral");
    clearLeadForm();
    return;
  }

  const isLinkedIn = /linkedin\.com/i.test(tab.url);
  const scriptFile = isLinkedIn ? "content/linkedin.js" : "content/web.js";

  els.rescanBtn.disabled = true;
  els.rescanBtn.textContent = "Scanning...";

  try {
    const results = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      files: [scriptFile]
    });

    const data = results?.[0]?.result;
    if (!data) {
      setSourceBadge("Scan empty", "neutral");
      return;
    }

    currentExtracted = data;
    applyExtractedToForm(data);
    setSourceBadge(data.sourceType || "Web Page", isLinkedIn ? "linkedin" : "web");

    // Check duplicates in local storage and ClickUp
    if (settings.checkDuplicatesOnScan) {
      checkForDuplicates(data);
    }
  } catch (err) {
    setSourceBadge("Scan blocked", "neutral");
    showStatus(els.submitStatus, `Could not scan this page: ${err.message}`, "error");
  } finally {
    els.rescanBtn.disabled = false;
    els.rescanBtn.textContent = "↻ Re-scan";
  }
}

els.rescanBtn.addEventListener("click", scanActiveTab);
els.bannerRescanBtn.addEventListener("click", scanActiveTab);

function setSourceBadge(label, variant) {
  els.sourceBadge.textContent = label;
  els.sourceBadge.className = `source-badge ${variant}`;
}

const EXTRA_FIELD_KEYS = [
  "followers",
  "connectionDegree",
  "education",
  "websiteLabel",
  "lastPostDate",
  "lastPostSnippet",
  "experienceSummary",
  "volunteering",
  "allEmails",
  "socialLinks",
  "isVerified",
  "isPremium",
  "hasPronunciation",
  "memberId",
  "profilePhotoUrl",
  "coverPhotoUrl",
  "pageTitle"
];

function clearLeadForm() {
  els.f_fullName.value = "";
  els.f_email.value = "";
  els.f_phone.value = "";
  els.f_company.value = "";
  els.f_title.value = "";
  els.f_linkedinUrl.value = "";
  els.f_websiteUrl.value = "";
  els.f_location.value = "";
  els.f_about.value = "";
  els.f_note.value = "";
  for (const k of EXTRA_FIELD_KEYS) {
    const el = document.getElementById(`f_${k}`);
    if (el) el.value = "";
  }
  updateExtraFieldsCount();
  els.emailsFoundBox.classList.add("hidden");
  renderCustomFieldsForCrossCheck();
}

function updateExtraFieldsCount() {
  let count = 0;
  for (const k of EXTRA_FIELD_KEYS) {
    const el = document.getElementById(`f_${k}`);
    if (el && el.value.trim()) count++;
  }
  els.extraFieldsCount.textContent = String(count);
}

function applyExtractedToForm(data) {
  els.f_fullName.value = data.fullName || "";
  els.f_email.value = data.email || "";
  els.f_phone.value = data.phone || "";
  els.f_company.value = data.company || "";
  els.f_title.value = data.title || "";
  els.f_linkedinUrl.value = data.linkedinUrl || "";
  els.f_websiteUrl.value = data.websiteUrl || "";
  els.f_location.value = data.location || "";
  els.f_about.value = data.about || "";
  els.f_note.value = "";
  for (const k of EXTRA_FIELD_KEYS) {
    const el = document.getElementById(`f_${k}`);
    if (el) el.value = data[k] || "";
  }
  updateExtraFieldsCount();

  // Render email chips if >= 1 email was found
  const emails = Array.isArray(data.emails) ? data.emails : [];
  if (emails.length > 0) {
    els.emailsFoundBox.classList.remove("hidden");
    els.emailsCount.textContent = `${emails.length} detected`;
    els.emailChips.innerHTML = "";
    emails.forEach((email) => {
      const chip = document.createElement("button");
      chip.type = "button";
      chip.className = `chip ${email === els.f_email.value ? "selected" : ""}`;
      chip.textContent = email;
      chip.title = "Click to use this email";
      chip.addEventListener("click", () => {
        els.f_email.value = email;
        els.emailChips.querySelectorAll(".chip").forEach((c) => c.classList.remove("selected"));
        chip.classList.add("selected");
        syncCustomFieldsFromLead();
      });
      els.emailChips.appendChild(chip);
    });
  } else {
    els.emailsFoundBox.classList.add("hidden");
  }

  renderCustomFieldsForCrossCheck();
}

function getCurrentLeadSnapshot() {
  const fullName = els.f_fullName.value.trim();
  const parts = fullName.split(/\s+/).filter(Boolean);
  const snapshot = {
    sourceType: currentExtracted.sourceType || "Web Page",
    fullName,
    firstName: parts[0] || currentExtracted.firstName || "",
    lastName: parts.slice(1).join(" ") || currentExtracted.lastName || "",
    email: els.f_email.value.trim(),
    phone: els.f_phone.value.trim(),
    company: els.f_company.value.trim(),
    title: els.f_title.value.trim(),
    linkedinUrl: els.f_linkedinUrl.value.trim(),
    websiteUrl: els.f_websiteUrl.value.trim(),
    location: els.f_location.value.trim(),
    about: els.f_about.value.trim(),
    note: els.f_note.value.trim()
  };
  for (const k of EXTRA_FIELD_KEYS) {
    const el = document.getElementById(`f_${k}`);
    snapshot[k] = el ? el.value.trim() : "";
  }
  return snapshot;
}

// --- ClickUp Custom Fields Preview / Cross-Check ---
function renderCustomFieldsForCrossCheck() {
  const fields = settings.clickupFields || [];
  customFieldInputs.clear();
  els.customFieldsContainer.innerHTML = "";

  if (!isClickUpMode() || !fields.length || !settings.clickupListId) {
    els.clickupCustomFieldsSection.classList.add("hidden");
    return;
  }

  els.clickupCustomFieldsSection.classList.remove("hidden");
  els.clickupListLabel.textContent = settings.clickupListName || `List ${settings.clickupListId}`;

  const lead = getCurrentLeadSnapshot();

  // Show mapped fields first, plus dropdown/label/date/checkbox/text fields user may want to set manually
  const supportedTypes = new Set([
    "email",
    "url",
    "short_text",
    "text",
    "phone",
    "number",
    "currency",
    "drop_down",
    "date",
    "checkbox"
  ]);

  const visibleFields = fields.filter((f) => supportedTypes.has(f.type));
  if (visibleFields.length === 0) {
    els.clickupCustomFieldsSection.classList.add("hidden");
    return;
  }

  for (const field of visibleFields) {
    const mappedSource = settings.fieldMappings?.[field.id] || "";
    const defaultVal = settings.defaultFieldValues?.[field.id] ?? "";
    const initialVal = mappedSource ? lead[mappedSource] || defaultVal : defaultVal;

    const row = document.createElement("div");
    row.className = "cf-row";

    const header = document.createElement("div");
    header.className = "cf-header";

    const nameSpan = document.createElement("span");
    nameSpan.className = "field-label";
    nameSpan.textContent = field.name + (mappedSource ? ` (← ${mappedSource})` : "");

    const typeBadge = document.createElement("span");
    typeBadge.className = "cf-type-badge";
    typeBadge.textContent = field.type;

    header.append(nameSpan, typeBadge);
    row.appendChild(header);

    let inputEl;
    if (field.type === "drop_down") {
      inputEl = document.createElement("select");
      const emptyOpt = document.createElement("option");
      emptyOpt.value = "";
      emptyOpt.textContent = "— Select option —";
      inputEl.appendChild(emptyOpt);

      for (const opt of field.type_config?.options || []) {
        const optionEl = document.createElement("option");
        optionEl.value = opt.id;
        optionEl.textContent = opt.name;
        if (
          initialVal &&
          (initialVal === opt.id || opt.name?.toLowerCase() === String(initialVal).toLowerCase())
        ) {
          optionEl.selected = true;
        }
        inputEl.appendChild(optionEl);
      }
    } else if (field.type === "checkbox") {
      inputEl = document.createElement("input");
      inputEl.type = "checkbox";
      inputEl.style.width = "auto";
      inputEl.checked = initialVal === true || initialVal === "true";
    } else if (field.type === "text") {
      inputEl = document.createElement("textarea");
      inputEl.rows = 2;
      inputEl.value = initialVal || "";
      inputEl.placeholder = `Value for ${field.name}`;
    } else {
      inputEl = document.createElement("input");
      inputEl.type = field.type === "number" || field.type === "currency" ? "number" : "text";
      inputEl.value = initialVal || "";
      inputEl.placeholder = `Value for ${field.name}`;
    }

    inputEl.dataset.fieldId = field.id;
    inputEl.dataset.mappedSource = mappedSource;
    row.appendChild(inputEl);
    els.customFieldsContainer.appendChild(row);
    customFieldInputs.set(field.id, { schema: field, el: inputEl, mappedSource });
  }
}

function syncCustomFieldsFromLead() {
  const lead = getCurrentLeadSnapshot();
  for (const { el, mappedSource } of customFieldInputs.values()) {
    if (!mappedSource) continue;
    if (el.type === "checkbox") {
      el.checked = Boolean(lead[mappedSource]);
    } else {
      el.value = lead[mappedSource] || "";
    }
  }
}

// Keep mapped custom fields live-synced when user edits top inputs
[
  els.f_fullName,
  els.f_email,
  els.f_phone,
  els.f_company,
  els.f_title,
  els.f_linkedinUrl,
  els.f_websiteUrl,
  els.f_location,
  els.f_about,
  els.f_note
].forEach((input) => {
  input.addEventListener("input", syncCustomFieldsFromLead);
});

// --- Duplicate Check (Local + ClickUp) ---
function findLocalDuplicates(data) {
  const cleanEmail = (data.email || "").trim().toLowerCase();
  const normLinkedin = normalizeUrlForMatch(data.linkedinUrl);
  const normWebsite = normalizeUrlForMatch(data.websiteUrl);
  if (!cleanEmail && !normLinkedin && !normWebsite) return [];

  const matches = [];
  for (const item of settings.localLeads || []) {
    const reasons = [];
    if (cleanEmail && (item.email || "").trim().toLowerCase() === cleanEmail) {
      reasons.push(`Email (${cleanEmail})`);
    }
    if (
      normLinkedin &&
      normLinkedin.includes("linkedin.com/in/") &&
      normalizeUrlForMatch(item.linkedinUrl) === normLinkedin
    ) {
      reasons.push("LinkedIn URL");
    }
    if (!normLinkedin && normWebsite && normalizeUrlForMatch(item.websiteUrl) === normWebsite) {
      reasons.push("Website URL");
    }
    if (reasons.length > 0) {
      matches.push({
        name: item.fullName,
        url: item.clickupUrl || "",
        sourceLabel: item.syncedToClickUp ? "ClickUp + Local" : "Saved Locally",
        reasons
      });
    }
  }
  return matches;
}

async function checkForDuplicates(data) {
  const lines = [];
  const localMatches = findLocalDuplicates(data);
  for (const m of localMatches.slice(0, 2)) {
    const linkPart = m.url
      ? `<a href="${escapeHtml(m.url)}" target="_blank">${escapeHtml(m.name)}</a>`
      : `<strong>${escapeHtml(m.name)}</strong>`;
    lines.push(`<div>• [${escapeHtml(m.sourceLabel)}] ${linkPart} (${escapeHtml(m.reasons.join(", "))})</div>`);
  }

  if (isClickUpMode() && settings.clickupToken?.trim() && settings.clickupListId?.trim()) {
    try {
      const clickupMatches = await findDuplicateLeads(settings.clickupToken, settings.clickupListId, {
        email: data.email,
        linkedinUrl: data.linkedinUrl,
        websiteUrl: data.websiteUrl
      });
      for (const m of clickupMatches.slice(0, 3)) {
        lines.push(
          `<div>• [ClickUp] <a href="${escapeHtml(m.url)}" target="_blank">${escapeHtml(
            m.name
          )}</a> (${escapeHtml(m.reasons.join(", "))})</div>`
        );
      }
    } catch {
      // Non-blocking check
    }
  }

  if (lines.length > 0) {
    els.duplicateBanner.classList.remove("hidden");
    els.duplicateDetails.innerHTML = lines.join("");
  }
}

function buildCustomFieldsFromInputs() {
  const payload = [];
  for (const { schema, el } of customFieldInputs.values()) {
    const raw = el.type === "checkbox" ? el.checked : el.value;
    if (el.type === "checkbox" && !raw) continue;
    const formatted = formatCustomFieldValue(schema, raw);
    if (formatted !== undefined) {
      payload.push({ id: schema.id, value: formatted });
    }
  }
  return payload;
}

function buildDefaultCustomFieldsFromLead(lead) {
  const payload = [];
  for (const field of settings.clickupFields || []) {
    const mappedSource = settings.fieldMappings?.[field.id] || "";
    const defaultVal = settings.defaultFieldValues?.[field.id] ?? "";
    const raw = mappedSource ? lead[mappedSource] || defaultVal : defaultVal;
    const formatted = formatCustomFieldValue(field, raw);
    if (formatted !== undefined) {
      payload.push({ id: field.id, value: formatted });
    }
  }
  return payload;
}

async function pushLeadToClickUp(lead, customFieldsPayload) {
  const markdownDescription = settings.includeSummaryInDescription
    ? buildMarkdownDescription(lead)
    : "";

  const createdTask = await createLeadTask(settings.clickupToken, settings.clickupListId, {
    name: lead.fullName,
    markdownDescription,
    customFields: customFieldsPayload
  });

  let commentPosted = false;
  if (lead.note && settings.postNoteAsComment !== false) {
    await addTaskComment(settings.clickupToken, createdTask.id, lead.note);
    commentPosted = true;
  }
  return { createdTask, commentPosted };
}

// --- Save Lead (Local Mode or ClickUp Mode) ---
els.leadForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  hideStatus(els.submitStatus);

  const lead = getCurrentLeadSnapshot();
  if (!lead.fullName) {
    showStatus(els.submitStatus, "Lead / Task Name is required.", "error");
    return;
  }

  // Mode 1: Store Locally in Browser Storage
  if (!isClickUpMode()) {
    els.submitBtn.disabled = true;
    els.submitBtn.textContent = "Saving...";
    try {
      const { localLeads } = await saveLocalLead({
        ...lead,
        syncedToClickUp: false
      });
      settings.localLeads = localLeads;
      renderRecentLeads();
      showStatus(
        els.submitStatus,
        `Saved locally (${localLeads.length} total)! <a href="#" id="inlineOpenCsvLink">Open CSV Table ↗</a>`,
        "success"
      );
      document.getElementById("inlineOpenCsvLink")?.addEventListener("click", (ev) => {
        ev.preventDefault();
        openLeadsViewer();
      });
    } catch (err) {
      showStatus(els.submitStatus, err.message || "Failed to save lead locally.", "error");
    } finally {
      els.submitBtn.disabled = false;
      els.submitBtn.textContent = "Save";
    }
    return;
  }

  // Mode 2: Sync to ClickUp
  if (!settings.clickupToken?.trim() || !settings.clickupListId?.trim()) {
    showStatus(
      els.submitStatus,
      "ClickUp mode is selected, but API Token or List ID is missing. Open Settings to configure ClickUp or switch to Local mode.",
      "error"
    );
    return;
  }

  els.submitBtn.disabled = true;
  els.submitBtn.textContent = "Saving to ClickUp...";

  try {
    const customFieldsPayload = buildCustomFieldsFromInputs();
    const { createdTask, commentPosted } = await pushLeadToClickUp(lead, customFieldsPayload);
    const commentNote = commentPosted ? " + Note posted as task comment" : "";

    if (settings.alsoSaveLocalOnSync !== false) {
      const { localLeads } = await saveLocalLead({
        ...lead,
        syncedToClickUp: true,
        clickupTaskId: createdTask.id,
        clickupUrl: createdTask.url
      });
      settings.localLeads = localLeads;
      renderRecentLeads();
    }

    showStatus(
      els.submitStatus,
      `Lead saved to ClickUp${commentNote}! <a href="${escapeHtml(
        createdTask.url
      )}" target="_blank">Open Task ↗</a>`,
      "success"
    );
  } catch (err) {
    showStatus(els.submitStatus, err.message || "Failed to create ClickUp task.", "error");
  } finally {
    els.submitBtn.disabled = false;
    els.submitBtn.textContent = "Save to ClickUp";
  }
});

// --- Draft Message Tab ---
els.modeTemplateBtn.addEventListener("click", () => setDraftMode("template"));
els.modeAiBtn.addEventListener("click", () => setDraftMode("ai"));

function setDraftMode(mode) {
  const isTemplate = mode === "template";
  els.modeTemplateBtn.classList.toggle("active", isTemplate);
  els.modeAiBtn.classList.toggle("active", !isTemplate);
  els.templateControls.classList.toggle("hidden", !isTemplate);
  els.aiControls.classList.toggle("hidden", isTemplate);
}

function populateTemplatesSelect() {
  const templates = settings.templates || [];
  els.templateSelect.innerHTML = "";
  templates.forEach((tpl) => {
    const opt = document.createElement("option");
    opt.value = tpl.id;
    opt.textContent = tpl.name;
    els.templateSelect.appendChild(opt);
  });
}

els.applyTemplateBtn.addEventListener("click", () => {
  hideStatus(els.draftStatus);
  const selectedId = els.templateSelect.value;
  const tpl = (settings.templates || []).find((t) => t.id === selectedId);
  if (!tpl) return;
  const lead = getCurrentLeadSnapshot();
  els.draftOutput.value = renderTemplate(tpl.body, lead, {
    senderName: settings.senderName
  });
  updateDraftCharCount();
});

async function refreshAIStatus() {
  const avail = await checkBuiltInAIAvailability();
  els.aiStatusPill.className = "pill";
  if (avail.status === "available") {
    els.aiStatusPill.textContent = "Gemini Nano Ready";
    els.aiStatusPill.classList.add("ready");
  } else if (avail.status === "downloadable" || avail.status === "downloading") {
    els.aiStatusPill.textContent = "Ready (Downloads on click)";
    els.aiStatusPill.classList.add("downloadable");
  } else if (settings.geminiFallbackKey?.trim()) {
    els.aiStatusPill.textContent = "Gemini API Fallback";
    els.aiStatusPill.classList.add("ready");
  } else {
    els.aiStatusPill.textContent = "Unavailable";
    els.aiStatusPill.classList.add("unavailable");
  }
}

els.generateAiBtn.addEventListener("click", async () => {
  hideStatus(els.draftStatus);
  els.aiProgressText.classList.add("hidden");
  els.generateAiBtn.disabled = true;
  els.generateAiBtn.textContent = "Generating...";

  try {
    const lead = getCurrentLeadSnapshot();
    const res = await generateAIDraft({
      lead,
      goal: els.aiGoal.value,
      tone: els.aiTone.value,
      customInstruction: els.aiCustomInstruction.value,
      senderName: settings.senderName,
      systemPrompt: settings.aiSystemPrompt,
      geminiFallbackKey: settings.geminiFallbackKey,
      onProgress: (pct) => {
        els.aiProgressText.classList.remove("hidden");
        els.aiProgressText.textContent = `Downloading Chrome Gemini Nano model: ${pct}%`;
      }
    });

    els.draftOutput.value = res.text;
    updateDraftCharCount();
    showStatus(els.draftStatus, `Drafted with ${res.provider}.`, "info");
    await refreshAIStatus();
  } catch (err) {
    showStatus(els.draftStatus, err.message || "AI draft failed.", "error");
  } finally {
    els.aiProgressText.classList.add("hidden");
    els.generateAiBtn.disabled = false;
    els.generateAiBtn.textContent = "✨ Generate AI Draft";
  }
});

function updateDraftCharCount() {
  els.draftCharCount.textContent = `${els.draftOutput.value.length} chars`;
}
els.draftOutput.addEventListener("input", updateDraftCharCount);

els.copyDraftBtn.addEventListener("click", async () => {
  const text = els.draftOutput.value;
  if (!text.trim()) return;
  await navigator.clipboard.writeText(text);
  showStatus(els.draftStatus, "Message copied to clipboard!", "success");
});

els.insertLinkedInBtn.addEventListener("click", async () => {
  hideStatus(els.draftStatus);
  const text = els.draftOutput.value;
  if (!text.trim()) {
    showStatus(els.draftStatus, "Write or generate a message first.", "error");
    return;
  }

  const tab = await getActiveTab();
  if (!tab?.id || !/linkedin\.com/i.test(tab.url || "")) {
    showStatus(
      els.draftStatus,
      "Open a LinkedIn tab and open the Message box first (or click Copy Message).",
      "error"
    );
    return;
  }

  try {
    const res = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      args: [text],
      func: (messageText) => {
        const editors = Array.from(
          document.querySelectorAll(
            'div.msg-form__contenteditable[contenteditable="true"], div[role="textbox"][contenteditable="true"], textarea[name="message"]'
          )
        );
        const visibleEditor = editors.find((el) => el.offsetParent !== null);
        if (!visibleEditor) {
          return { ok: false, reason: "No open LinkedIn message box found on this page." };
        }

        visibleEditor.focus();
        if (visibleEditor.tagName === "TEXTAREA") {
          visibleEditor.value = messageText;
          visibleEditor.dispatchEvent(new Event("input", { bubbles: true }));
        } else {
          // Use execCommand/input event so LinkedIn's React/Ember state picks up the text
          document.execCommand("selectAll", false, null);
          document.execCommand("insertText", false, messageText);
          visibleEditor.dispatchEvent(new InputEvent("input", { bubbles: true }));
        }
        return { ok: true };
      }
    });

    const result = res?.[0]?.result;
    if (result?.ok) {
      showStatus(els.draftStatus, "Inserted into LinkedIn message box!", "success");
    } else {
      showStatus(
        els.draftStatus,
        result?.reason || "Could not find LinkedIn message input. Use Copy Message instead.",
        "error"
      );
    }
  } catch (err) {
    showStatus(els.draftStatus, `Insert failed: ${err.message}`, "error");
  }
});

// --- Saved Leads & CSV Export Tab ---
function renderRecentLeads() {
  const list = settings.localLeads || [];
  els.savedCountBadge.textContent = String(list.length);
  els.exportCsvBtn.disabled = list.length === 0;
  els.recentList.innerHTML = "";

  if (list.length === 0) {
    els.recentList.innerHTML = `<div class="muted-xs">No saved leads yet. Use <strong>Save Locally</strong> or <strong>Submit to ClickUp</strong> on any page.</div>`;
    return;
  }

  const clickupReady = Boolean(settings.clickupToken?.trim() && settings.clickupListId?.trim());

  for (const item of list) {
    const card = document.createElement("div");
    card.className = "recent-item";
    const when = new Date(item.createdAt).toLocaleString();
    const meta = [item.title, item.company, item.email, item.sourceType].filter(Boolean).join(" • ");

    card.innerHTML = `
      <div class="card-label-row">
        <div class="recent-title">${escapeHtml(item.fullName || item.name)}</div>
        <span class="status-pill ${item.syncedToClickUp ? "synced" : "local"}">
          ${item.syncedToClickUp ? "ClickUp Synced" : "Local Only"}
        </span>
      </div>
      ${meta ? `<div class="recent-meta">${escapeHtml(meta)}</div>` : ""}
      <div class="recent-meta">${escapeHtml(when)}</div>
      ${item.note ? `<div class="recent-note">${escapeHtml(item.note)}</div>` : ""}
    `;

    const actions = document.createElement("div");
    actions.className = "recent-actions";

    const leftActions = document.createElement("div");
    leftActions.style.display = "flex";
    leftActions.style.gap = "10px";
    leftActions.style.alignItems = "center";

    if (item.syncedToClickUp && item.clickupUrl) {
      const link = document.createElement("a");
      link.href = item.clickupUrl;
      link.target = "_blank";
      link.textContent = "Open in ClickUp ↗";
      leftActions.appendChild(link);
    } else if (clickupReady) {
      const pushBtn = document.createElement("button");
      pushBtn.type = "button";
      pushBtn.className = "link-btn";
      pushBtn.textContent = "Push to ClickUp";
      pushBtn.addEventListener("click", async () => {
        hideStatus(els.savedStatus);
        pushBtn.disabled = true;
        pushBtn.textContent = "Pushing...";
        try {
          const cf = buildDefaultCustomFieldsFromLead(item);
          const { createdTask } = await pushLeadToClickUp(item, cf);
          settings.localLeads = await updateLocalLead(item.id, {
            syncedToClickUp: true,
            clickupTaskId: createdTask.id,
            clickupUrl: createdTask.url
          });
          renderRecentLeads();
          showStatus(
            els.savedStatus,
            `Synced "${escapeHtml(item.fullName)}" to ClickUp!`,
            "success"
          );
        } catch (err) {
          showStatus(els.savedStatus, err.message || "ClickUp sync failed.", "error");
          pushBtn.disabled = false;
          pushBtn.textContent = "Push to ClickUp";
        }
      });
      leftActions.appendChild(pushBtn);
    }

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "link-btn danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", async () => {
      settings.localLeads = await deleteLocalLead(item.id);
      renderRecentLeads();
    });

    actions.append(leftActions, delBtn);
    card.appendChild(actions);
    els.recentList.appendChild(card);
  }
}

els.exportCsvBtn.addEventListener("click", () => {
  hideStatus(els.savedStatus);
  const list = settings.localLeads || [];
  if (list.length === 0) return;
  downloadLeadsCsv(list);
  showStatus(els.savedStatus, `Exported ${list.length} lead(s) to CSV.`, "success");
});

els.clearRecentBtn.addEventListener("click", async () => {
  const list = settings.localLeads || [];
  if (list.length === 0) return;
  if (!confirm(`Delete all ${list.length} locally saved leads? Make sure you exported CSV first.`)) {
    return;
  }
  settings.localLeads = await clearLocalLeads();
  renderRecentLeads();
  showStatus(els.savedStatus, "Cleared all locally saved leads.", "info");
});

// --- Helpers ---
function showStatus(el, htmlMessage, type) {
  el.className = `status-box ${type}`;
  el.innerHTML = htmlMessage;
  el.classList.remove("hidden");
}

function hideStatus(el) {
  el.classList.add("hidden");
  el.innerHTML = "";
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

init();
