import {
  DEFAULT_OUTREACH_STAGES,
  getSettings,
  saveLocalLead,
  updateLocalLead,
  deleteLocalLead,
  clearLocalLeads,
  addDaysToIsoDate,
  getFollowUpStatus,
  getStageTone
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
  matchedLeadBanner: document.getElementById("matchedLeadBanner"),
  matchedLeadDetails: document.getElementById("matchedLeadDetails"),
  saveAsNewBtn: document.getElementById("saveAsNewBtn"),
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
  f_outreachStage: document.getElementById("f_outreachStage"),
  f_nextFollowUpDate: document.getElementById("f_nextFollowUpDate"),
  leadFollowUpBadge: document.getElementById("leadFollowUpBadge"),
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
  // CRM tab
  crmBadge: document.getElementById("crmBadge"),
  openCrmPageBtn: document.getElementById("openCrmPageBtn"),
  crmFilterPills: document.getElementById("crmFilterPills"),
  crmCountActionable: document.getElementById("crmCountActionable"),
  crmCountOverdue: document.getElementById("crmCountOverdue"),
  crmCountToday: document.getElementById("crmCountToday"),
  crmCountUpcoming: document.getElementById("crmCountUpcoming"),
  crmCountAll: document.getElementById("crmCountAll"),
  crmSearchInput: document.getElementById("crmSearchInput"),
  crmStageFilter: document.getElementById("crmStageFilter"),
  crmStatus: document.getElementById("crmStatus"),
  crmList: document.getElementById("crmList"),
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
let matchedLocalLeadId = null;
let crmFilter = "actionable";

// --- Initialization ---
async function init() {
  settings = await getSettings();
  populateOutreachStagesSelects();
  applyStorageModeUI();
  populateTemplatesSelect();
  renderCrmView();
  renderRecentLeads();
  await refreshAIStatus();

  const { pendingOpenLeadId } = await chrome.storage.local.get("pendingOpenLeadId");
  if (pendingOpenLeadId) {
    await chrome.storage.local.remove("pendingOpenLeadId");
    const target = (settings.localLeads || []).find((l) => l.id === pendingOpenLeadId);
    if (target) {
      loadLeadIntoEditor(target, "lead");
      return;
    }
  }

  await scanActiveTab();
}

function getStagesList() {
  return settings?.outreachStages?.length ? settings.outreachStages : DEFAULT_OUTREACH_STAGES;
}

function populateOutreachStagesSelects() {
  const stages = getStagesList();
  const prevLeadStage = els.f_outreachStage.value;
  els.f_outreachStage.innerHTML = "";
  for (const st of stages) {
    const opt = document.createElement("option");
    opt.value = st;
    opt.textContent = st;
    els.f_outreachStage.appendChild(opt);
  }
  if (prevLeadStage && stages.includes(prevLeadStage)) {
    els.f_outreachStage.value = prevLeadStage;
  }

  const prevCrmStage = els.crmStageFilter.value;
  els.crmStageFilter.innerHTML = `<option value="all">All Stages</option>`;
  for (const st of stages) {
    const opt = document.createElement("option");
    opt.value = st;
    opt.textContent = st;
    els.crmStageFilter.appendChild(opt);
  }
  if (prevCrmStage && (prevCrmStage === "all" || stages.includes(prevCrmStage))) {
    els.crmStageFilter.value = prevCrmStage;
  }
}

function updateLeadFollowUpBadge() {
  const status = getFollowUpStatus(els.f_nextFollowUpDate.value);
  if (status.state === "none") {
    els.leadFollowUpBadge.className = "followup-pill none hidden";
    els.leadFollowUpBadge.textContent = "";
    return;
  }
  els.leadFollowUpBadge.className = `followup-pill ${status.state}`;
  els.leadFollowUpBadge.textContent = status.label;
}

function updateSubmitButtonLabel() {
  const clickupMode = isClickUpMode();
  if (matchedLocalLeadId) {
    const existing = (settings?.localLeads || []).find((l) => l.id === matchedLocalLeadId);
    if (!clickupMode) {
      els.submitBtn.textContent = "Update Lead";
      els.submitBtn.title = "Update existing CRM lead";
    } else if (existing?.syncedToClickUp) {
      els.submitBtn.textContent = "Update Local CRM";
      els.submitBtn.title = "Update stage, follow-up, and details in local CRM";
    } else {
      els.submitBtn.textContent = "Update & Save to ClickUp";
      els.submitBtn.title = "Update local lead and sync to ClickUp";
    }
    return;
  }
  els.submitBtn.textContent = clickupMode ? "Save to ClickUp" : "Save";
  els.submitBtn.title = clickupMode ? "Save lead to ClickUp" : "Save lead locally in browser";
}

function isClickUpMode() {
  return settings?.storageMode === "clickup";
}

function applyStorageModeUI() {
  const clickupMode = isClickUpMode();
  const clickupReady = Boolean(settings.clickupToken?.trim() && settings.clickupListId?.trim());

  els.setupBanner.classList.toggle("hidden", !clickupMode || clickupReady || setupBannerDismissed);
  els.noteHint.textContent = clickupMode ? "Posted as ClickUp Task Comment" : "Saved with lead";
  updateSubmitButtonLabel();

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
els.openCrmPageBtn.addEventListener("click", openLeadsViewer);

// --- Tabs ---
function switchToTab(target) {
  document.querySelectorAll(".tab").forEach((t) => {
    t.classList.toggle("active", t.dataset.tab === target);
  });
  document.querySelectorAll(".tab-panel").forEach((p) => {
    p.classList.toggle("active", p.id === `tab-${target}`);
  });
}

document.querySelectorAll(".tab").forEach((btn) => {
  btn.addEventListener("click", () => switchToTab(btn.dataset.tab));
});

// Open Settings
const openOptions = () => chrome.runtime.openOptionsPage();
els.openSettingsBtn.addEventListener("click", openOptions);
els.bannerSettingsBtn.addEventListener("click", openOptions);
els.manageTemplatesLink.addEventListener("click", openOptions);

// Refresh settings automatically if user saves in Options page or CRM tab
chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === "local") {
    settings = await getSettings();
    populateOutreachStagesSelects();
    applyStorageModeUI();
    populateTemplatesSelect();
    renderCrmView();
    renderRecentLeads();
  }
});

// Notify when active tab navigates or quick lead is opened
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === "TAB_CHANGED" && msg.url && msg.url !== currentTabUrl) {
    els.tabChangedBanner.classList.remove("hidden");
  }
  if (msg?.type === "LOAD_LEAD_IN_PANEL" && msg.lead) {
    chrome.storage.local.remove("pendingOpenLeadId").catch(() => {});
    loadLeadIntoEditor(msg.lead, "lead");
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
  els.matchedLeadBanner.classList.add("hidden");
  matchedLocalLeadId = null;
  updateSubmitButtonLabel();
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
  els.f_outreachStage.value = getStagesList()[0] || "Not Started";
  els.f_nextFollowUpDate.value = "";
  updateLeadFollowUpBadge();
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
  els.f_outreachStage.value = data.outreachStage || getStagesList()[0] || "Not Started";
  els.f_nextFollowUpDate.value = data.nextFollowUpDate || "";
  updateLeadFollowUpBadge();
  els.f_about.value = data.about || "";
  els.f_note.value = data.note || "";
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
    outreachStage: els.f_outreachStage.value || "Not Started",
    nextFollowUpDate: els.f_nextFollowUpDate.value.trim(),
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
      inputEl.type =
        field.type === "number" || field.type === "currency"
          ? "number"
          : field.type === "date"
            ? "date"
            : "text";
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
  for (const { schema, el, mappedSource } of customFieldInputs.values()) {
    if (!mappedSource) continue;
    if (el.type === "checkbox") {
      el.checked = Boolean(lead[mappedSource]);
    } else if (schema.type === "drop_down") {
      const val = String(lead[mappedSource] || "").toLowerCase();
      const matchedOpt = (schema.type_config?.options || []).find(
        (o) => o.id === lead[mappedSource] || o.name?.toLowerCase() === val
      );
      el.value = matchedOpt ? matchedOpt.id : "";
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
  els.f_outreachStage,
  els.f_nextFollowUpDate,
  els.f_about,
  els.f_note
].forEach((input) => {
  input.addEventListener("input", syncCustomFieldsFromLead);
  input.addEventListener("change", syncCustomFieldsFromLead);
});

els.f_nextFollowUpDate.addEventListener("change", updateLeadFollowUpBadge);

document.querySelectorAll(".preset-chip").forEach((btn) => {
  btn.addEventListener("click", () => {
    const val = btn.dataset.days;
    els.f_nextFollowUpDate.value = val === "clear" ? "" : addDaysToIsoDate(Number(val));
    updateLeadFollowUpBadge();
    syncCustomFieldsFromLead();
  });
});

els.saveAsNewBtn.addEventListener("click", () => {
  matchedLocalLeadId = null;
  els.matchedLeadBanner.classList.add("hidden");
  updateSubmitButtonLabel();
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
        id: item.id,
        record: item,
        name: item.fullName,
        url: item.clickupUrl || "",
        sourceLabel: item.syncedToClickUp ? "ClickUp + Local" : "Saved Locally",
        reasons
      });
    }
  }
  return matches;
}

function showMatchedLeadBanner(record) {
  if (!record) return;
  matchedLocalLeadId = record.id;
  const stage = record.outreachStage || "Not Started";
  const fu = getFollowUpStatus(record.nextFollowUpDate);
  const fuText = fu.state === "none" ? "No follow-up" : `${fu.label} (${record.nextFollowUpDate})`;
  els.matchedLeadDetails.textContent = `Stage: ${stage} • Follow-up: ${fuText}`;
  els.matchedLeadBanner.classList.remove("hidden");
  updateSubmitButtonLabel();
}

async function checkForDuplicates(data) {
  const lines = [];
  const localMatches = findLocalDuplicates(data);
  if (localMatches.length > 0) {
    const rec = localMatches[0].record;
    // Pre-fill CRM stage, follow-up date, and saved note when revisiting an existing lead
    if (rec.outreachStage) els.f_outreachStage.value = rec.outreachStage;
    if (rec.nextFollowUpDate) els.f_nextFollowUpDate.value = rec.nextFollowUpDate;
    if (!els.f_note.value.trim() && rec.note) els.f_note.value = rec.note;
    updateLeadFollowUpBadge();
    syncCustomFieldsFromLead();
    showMatchedLeadBanner(rec);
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

  // Updating an existing local CRM lead directly (when in Local mode or already synced to ClickUp)
  const existingMatch = matchedLocalLeadId
    ? (settings.localLeads || []).find((l) => l.id === matchedLocalLeadId)
    : null;

  if (!isClickUpMode()) {
    els.submitBtn.disabled = true;
    els.submitBtn.textContent = existingMatch ? "Updating..." : "Saving...";
    try {
      let localLeads;
      let savedRecord;
      if (existingMatch) {
        localLeads = await updateLocalLead(existingMatch.id, lead);
        savedRecord = localLeads.find((l) => l.id === existingMatch.id);
      } else {
        const res = await saveLocalLead({
          ...lead,
          syncedToClickUp: false
        });
        localLeads = res.localLeads;
        savedRecord = res.record;
      }
      settings.localLeads = localLeads;
      if (savedRecord) showMatchedLeadBanner(savedRecord);
      renderCrmView();
      renderRecentLeads();
      showStatus(
        els.submitStatus,
        `${existingMatch ? "Updated in CRM" : "Saved locally"} (${localLeads.length} total)! <a href="#" id="inlineOpenCsvLink">Open Mini CRM ↗</a>`,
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
      updateSubmitButtonLabel();
    }
    return;
  }

  // ClickUp mode: if matched lead is already synced to ClickUp, update local CRM tracking cleanly
  if (existingMatch?.syncedToClickUp) {
    els.submitBtn.disabled = true;
    els.submitBtn.textContent = "Updating...";
    try {
      const localLeads = await updateLocalLead(existingMatch.id, lead);
      settings.localLeads = localLeads;
      const updatedRec = localLeads.find((l) => l.id === existingMatch.id);
      if (updatedRec) showMatchedLeadBanner(updatedRec);
      renderCrmView();
      renderRecentLeads();
      showStatus(
        els.submitStatus,
        `Updated local CRM record! <a href="${escapeHtml(existingMatch.clickupUrl || "#")}" target="_blank">Open ClickUp Task ↗</a>`,
        "success"
      );
    } catch (err) {
      showStatus(els.submitStatus, err.message || "Failed to update local CRM record.", "error");
    } finally {
      els.submitBtn.disabled = false;
      updateSubmitButtonLabel();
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

    if (existingMatch) {
      settings.localLeads = await updateLocalLead(existingMatch.id, {
        ...lead,
        syncedToClickUp: true,
        clickupTaskId: createdTask.id,
        clickupUrl: createdTask.url
      });
      const updatedRec = settings.localLeads.find((l) => l.id === existingMatch.id);
      if (updatedRec) showMatchedLeadBanner(updatedRec);
      renderCrmView();
      renderRecentLeads();
    } else if (settings.alsoSaveLocalOnSync !== false) {
      const { record, localLeads } = await saveLocalLead({
        ...lead,
        syncedToClickUp: true,
        clickupTaskId: createdTask.id,
        clickupUrl: createdTask.url
      });
      settings.localLeads = localLeads;
      showMatchedLeadBanner(record);
      renderCrmView();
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
    updateSubmitButtonLabel();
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

// --- Mini CRM & Follow-Ups Tab ---
function loadLeadIntoEditor(item, targetTab = "lead") {
  currentExtracted = {
    sourceType: item.sourceType || "Web Page",
    firstName: item.firstName || "",
    lastName: item.lastName || "",
    emails: item.email ? [item.email] : []
  };
  applyExtractedToForm(item);
  showMatchedLeadBanner(item);
  switchToTab(targetTab);
}

els.crmFilterPills.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-crm-filter]");
  if (!btn) return;
  crmFilter = btn.dataset.crmFilter;
  els.crmFilterPills.querySelectorAll(".crm-pill").forEach((p) => {
    p.classList.toggle("active", p === btn);
  });
  renderCrmView();
});

els.crmSearchInput.addEventListener("input", renderCrmView);
els.crmStageFilter.addEventListener("change", renderCrmView);

function sortLeadsByUrgency(a, b) {
  const fa = getFollowUpStatus(a.nextFollowUpDate);
  const fb = getFollowUpStatus(b.nextFollowUpDate);
  const rank = { overdue: 0, today: 1, upcoming: 2, none: 3 };
  if (rank[fa.state] !== rank[fb.state]) return rank[fa.state] - rank[fb.state];
  if (fa.diffDays !== null && fb.diffDays !== null && fa.diffDays !== fb.diffDays) {
    return fa.diffDays - fb.diffDays;
  }
  return new Date(b.updatedAt || b.createdAt || 0) - new Date(a.updatedAt || a.createdAt || 0);
}

function renderCrmView() {
  const list = settings?.localLeads || [];
  const stages = getStagesList();

  let overdueCount = 0;
  let todayCount = 0;
  let upcomingCount = 0;

  for (const item of list) {
    const st = getFollowUpStatus(item.nextFollowUpDate).state;
    if (st === "overdue") overdueCount++;
    else if (st === "today") todayCount++;
    else if (st === "upcoming") upcomingCount++;
  }

  const actionableCount = overdueCount + todayCount;
  els.crmCountActionable.textContent = String(actionableCount);
  els.crmCountOverdue.textContent = String(overdueCount);
  els.crmCountToday.textContent = String(todayCount);
  els.crmCountUpcoming.textContent = String(upcomingCount);
  els.crmCountAll.textContent = String(list.length);

  els.crmBadge.textContent = String(actionableCount);
  els.crmBadge.classList.toggle("hidden", actionableCount === 0);

  const q = els.crmSearchInput.value.trim().toLowerCase();
  const stageFilter = els.crmStageFilter.value;

  const filtered = list
    .filter((item) => {
      const fuState = getFollowUpStatus(item.nextFollowUpDate).state;
      if (crmFilter === "actionable" && fuState !== "overdue" && fuState !== "today") return false;
      if (crmFilter === "overdue" && fuState !== "overdue") return false;
      if (crmFilter === "today" && fuState !== "today") return false;
      if (crmFilter === "upcoming" && fuState !== "upcoming") return false;

      const itemStage = item.outreachStage || "Not Started";
      if (stageFilter !== "all" && itemStage !== stageFilter) return false;

      if (q) {
        const hay = [item.fullName, item.company, item.title, item.email, item.note, itemStage]
          .filter(Boolean)
          .join(" ")
          .toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    })
    .sort(sortLeadsByUrgency);

  els.crmList.innerHTML = "";
  if (filtered.length === 0) {
    const emptyMsg =
      list.length === 0
        ? "No saved leads yet. Scan a LinkedIn profile and click Save."
        : crmFilter === "actionable"
          ? "You're all caught up! No overdue or due-today follow-ups."
          : "No leads match this filter.";
    els.crmList.innerHTML = `<div class="card muted-xs">${emptyMsg}</div>`;
    return;
  }

  for (const item of filtered) {
    const fu = getFollowUpStatus(item.nextFollowUpDate);
    const stage = item.outreachStage || "Not Started";

    const card = document.createElement("div");
    card.className = `recent-item crm-card ${fu.state === "overdue" || fu.state === "today" ? fu.state : ""}`;

    const topRow = document.createElement("div");
    topRow.className = "card-label-row";

    const titleWrap = document.createElement("div");
    titleWrap.style.display = "flex";
    titleWrap.style.alignItems = "center";
    titleWrap.style.gap = "6px";
    titleWrap.style.minWidth = "0";

    const titleEl = document.createElement("div");
    titleEl.className = "recent-title";
    titleEl.textContent = item.fullName || item.name || "Unnamed Lead";
    titleWrap.appendChild(titleEl);

    if (item.linkedinUrl) {
      const liLink = document.createElement("a");
      liLink.href = item.linkedinUrl;
      liLink.target = "_blank";
      liLink.className = "link-btn";
      liLink.textContent = "in ↗";
      liLink.title = "Open LinkedIn profile";
      titleWrap.appendChild(liLink);
    }

    const fuPill = document.createElement("span");
    fuPill.className = `followup-pill ${fu.state}`;
    fuPill.textContent = fu.label;

    topRow.append(titleWrap, fuPill);
    card.appendChild(topRow);

    const meta = [item.title, item.company].filter(Boolean).join(" • ");
    if (meta) {
      const metaEl = document.createElement("div");
      metaEl.className = "recent-meta";
      metaEl.textContent = meta;
      card.appendChild(metaEl);
    }

    // Inline Stage + Follow-Up Date controls
    const controls = document.createElement("div");
    controls.className = "crm-card-controls";

    const stageSel = document.createElement("select");
    const stageOptions = stages.includes(stage) ? stages : [stage, ...stages];
    for (const st of stageOptions) {
      const opt = document.createElement("option");
      opt.value = st;
      opt.textContent = st;
      if (st === stage) opt.selected = true;
      stageSel.appendChild(opt);
    }
    stageSel.title = "Outreach Stage";
    stageSel.addEventListener("change", async () => {
      settings.localLeads = await updateLocalLead(item.id, { outreachStage: stageSel.value });
      renderCrmView();
      renderRecentLeads();
    });

    const dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.value = item.nextFollowUpDate || "";
    dateInput.title = "Next Follow-Up Date";
    dateInput.addEventListener("change", async () => {
      settings.localLeads = await updateLocalLead(item.id, {
        nextFollowUpDate: dateInput.value
      });
      renderCrmView();
      renderRecentLeads();
    });

    controls.append(stageSel, dateInput);
    card.appendChild(controls);

    if (item.note) {
      const noteEl = document.createElement("div");
      noteEl.className = "recent-note";
      noteEl.textContent = item.note;
      card.appendChild(noteEl);
    }

    // Quick follow-up + Draft/Load actions
    const footer = document.createElement("div");
    footer.className = "crm-quick-actions";

    const quickBtns = document.createElement("div");
    quickBtns.className = "crm-quick-btns";

    [
      { label: "+3d", days: 3 },
      { label: "+7d", days: 7 }
    ].forEach(({ label, days }) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "preset-chip";
      b.textContent = label;
      b.title = `Snooze follow-up by ${days} days`;
      b.addEventListener("click", async () => {
        const nextDate = addDaysToIsoDate(days);
        settings.localLeads = await updateLocalLead(item.id, { nextFollowUpDate: nextDate });
        renderCrmView();
        renderRecentLeads();
      });
      quickBtns.appendChild(b);
    });

    if (item.nextFollowUpDate) {
      const doneBtn = document.createElement("button");
      doneBtn.type = "button";
      doneBtn.className = "preset-chip";
      doneBtn.textContent = "✓ Done";
      doneBtn.title = "Clear follow-up date";
      doneBtn.addEventListener("click", async () => {
        settings.localLeads = await updateLocalLead(item.id, {
          nextFollowUpDate: "",
          lastContactedAt: new Date().toISOString()
        });
        renderCrmView();
        renderRecentLeads();
      });
      quickBtns.appendChild(doneBtn);
    }

    const cardLinks = document.createElement("div");
    cardLinks.className = "crm-quick-btns";
    cardLinks.style.gap = "8px";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "link-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => loadLeadIntoEditor(item, "lead"));

    const draftBtn = document.createElement("button");
    draftBtn.type = "button";
    draftBtn.className = "link-btn";
    draftBtn.textContent = "Draft ✉";
    draftBtn.addEventListener("click", () => loadLeadIntoEditor(item, "draft"));

    cardLinks.append(editBtn, draftBtn);
    footer.append(quickBtns, cardLinks);
    card.appendChild(footer);

    els.crmList.appendChild(card);
  }
}

// --- Saved Leads & CSV Export Tab ---
function renderRecentLeads() {
  const list = settings.localLeads || [];
  els.savedCountBadge.textContent = String(list.length);
  els.exportCsvBtn.disabled = list.length === 0;
  els.recentList.innerHTML = "";

  if (list.length === 0) {
    els.recentList.innerHTML = `<div class="muted-xs">No saved leads yet. Use <strong>Save</strong> or <strong>Save to ClickUp</strong> on any page.</div>`;
    return;
  }

  const clickupReady = Boolean(settings.clickupToken?.trim() && settings.clickupListId?.trim());

  for (const item of list) {
    const card = document.createElement("div");
    card.className = "recent-item";
    const when = new Date(item.createdAt).toLocaleString();
    const meta = [item.title, item.company, item.email, item.sourceType].filter(Boolean).join(" • ");
    const stage = item.outreachStage || "Not Started";
    const stageTone = getStageTone(stage);
    const fu = getFollowUpStatus(item.nextFollowUpDate);

    card.innerHTML = `
      <div class="card-label-row">
        <div class="recent-title">${escapeHtml(item.fullName || item.name)}</div>
        <span class="status-pill ${item.syncedToClickUp ? "synced" : "local"}">
          ${item.syncedToClickUp ? "ClickUp Synced" : "Local Only"}
        </span>
      </div>
      <div style="display:flex; flex-wrap:wrap; gap:5px; margin-top:5px;">
        <span class="stage-pill ${stageTone}">${escapeHtml(stage)}</span>
        ${fu.state !== "none" ? `<span class="followup-pill ${fu.state}">${escapeHtml(fu.label)}</span>` : ""}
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

    const loadBtn = document.createElement("button");
    loadBtn.type = "button";
    loadBtn.className = "link-btn";
    loadBtn.textContent = "Edit / Stage";
    loadBtn.addEventListener("click", () => loadLeadIntoEditor(item, "lead"));
    leftActions.appendChild(loadBtn);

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
      if (matchedLocalLeadId === item.id) {
        matchedLocalLeadId = null;
        els.matchedLeadBanner.classList.add("hidden");
        updateSubmitButtonLabel();
      }
      renderCrmView();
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
  matchedLocalLeadId = null;
  els.matchedLeadBanner.classList.add("hidden");
  updateSubmitButtonLabel();
  renderCrmView();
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
