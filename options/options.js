import {
  LEAD_FIELD_SOURCES,
  DEFAULT_OUTREACH_STAGES,
  getSettings,
  saveSettings
} from "../shared/storage.js";
import {
  getWorkspaces,
  getSpaces,
  getFolders,
  getFolderlessLists,
  getFolderLists,
  getListDetails,
  getListFields
} from "../shared/clickup.js";
import { checkBuiltInAIAvailability } from "../shared/ai.js";

const els = {
  globalStatus: document.getElementById("globalStatus"),
  openLeadsPageBtn: document.getElementById("openLeadsPageBtn"),
  modeLocalRadio: document.getElementById("modeLocalRadio"),
  modeClickUpRadio: document.getElementById("modeClickUpRadio"),
  modeCardLocal: document.getElementById("modeCardLocal"),
  modeCardClickUp: document.getElementById("modeCardClickUp"),
  clickupConnectionSection: document.getElementById("clickupConnectionSection"),
  clickupMappingSection: document.getElementById("clickupMappingSection"),
  clickupToken: document.getElementById("clickupToken"),
  toggleTokenBtn: document.getElementById("toggleTokenBtn"),
  connectClickUpBtn: document.getElementById("connectClickUpBtn"),
  workspaceSelect: document.getElementById("workspaceSelect"),
  spaceSelect: document.getElementById("spaceSelect"),
  listSelect: document.getElementById("listSelect"),
  clickupListId: document.getElementById("clickupListId"),
  clickupListName: document.getElementById("clickupListName"),
  loadFieldsBtn: document.getElementById("loadFieldsBtn"),
  autoMatchBtn: document.getElementById("autoMatchBtn"),
  mappingEmpty: document.getElementById("mappingEmpty"),
  mappingTable: document.getElementById("mappingTable"),
  mappingBody: document.getElementById("mappingBody"),
  postNoteAsComment: document.getElementById("postNoteAsComment"),
  includeSummaryInDescription: document.getElementById("includeSummaryInDescription"),
  alsoSaveLocalOnSync: document.getElementById("alsoSaveLocalOnSync"),
  checkDuplicatesOnScan: document.getElementById("checkDuplicatesOnScan"),
  outreachStagesInput: document.getElementById("outreachStagesInput"),
  resetStagesBtn: document.getElementById("resetStagesBtn"),
  addTemplateBtn: document.getElementById("addTemplateBtn"),
  senderName: document.getElementById("senderName"),
  templatesContainer: document.getElementById("templatesContainer"),
  aiDiagStatus: document.getElementById("aiDiagStatus"),
  aiDiagHint: document.getElementById("aiDiagHint"),
  aiSystemPrompt: document.getElementById("aiSystemPrompt"),
  geminiFallbackKey: document.getElementById("geminiFallbackKey"),
  saveAllBtn: document.getElementById("saveAllBtn"),
  saveBottomBtn: document.getElementById("saveBottomBtn")
};

let state = null;

async function init() {
  state = await getSettings();
  const mode = state.storageMode === "clickup" ? "clickup" : "local";
  els.modeLocalRadio.checked = mode === "local";
  els.modeClickUpRadio.checked = mode === "clickup";
  applyStorageModeVisibility(mode);

  els.clickupToken.value = state.clickupToken || "";
  els.clickupListId.value = state.clickupListId || "";
  els.clickupListName.value = state.clickupListName || "";
  els.postNoteAsComment.checked = state.postNoteAsComment !== false;
  els.includeSummaryInDescription.checked = state.includeSummaryInDescription !== false;
  els.alsoSaveLocalOnSync.checked = state.alsoSaveLocalOnSync !== false;
  els.checkDuplicatesOnScan.checked = state.checkDuplicatesOnScan !== false;
  els.outreachStagesInput.value = (state.outreachStages || DEFAULT_OUTREACH_STAGES).join("\n");
  els.senderName.value = state.senderName || "";
  els.aiSystemPrompt.value = state.aiSystemPrompt || "";
  els.geminiFallbackKey.value = state.geminiFallbackKey || "";

  renderMappingTable();
  renderTemplates();
  await checkAI();
}

function applyStorageModeVisibility(mode) {
  const isClickUp = mode === "clickup";
  els.modeCardLocal.classList.toggle("selected", !isClickUp);
  els.modeCardClickUp.classList.toggle("selected", isClickUp);
  els.clickupConnectionSection.classList.toggle("hidden", !isClickUp);
  els.clickupMappingSection.classList.toggle("hidden", !isClickUp);
  document.querySelectorAll(".clickup-only-pref").forEach((el) => {
    el.classList.toggle("hidden", !isClickUp);
  });
}

[els.modeLocalRadio, els.modeClickUpRadio].forEach((radio) => {
  radio.addEventListener("change", () => {
    const mode = els.modeClickUpRadio.checked ? "clickup" : "local";
    applyStorageModeVisibility(mode);
  });
});

els.openLeadsPageBtn.addEventListener("click", () => {
  chrome.tabs.create({ url: chrome.runtime.getURL("leads/leads.html") });
});

function showStatus(msg, type = "info") {
  els.globalStatus.className = `status-box ${type}`;
  els.globalStatus.textContent = msg;
  els.globalStatus.classList.remove("hidden");
  window.scrollTo({ top: 0, behavior: "smooth" });
}

els.toggleTokenBtn.addEventListener("click", () => {
  const isPwd = els.clickupToken.type === "password";
  els.clickupToken.type = isPwd ? "text" : "password";
  els.toggleTokenBtn.textContent = isPwd ? "Hide" : "Show";
});

// --- ClickUp Workspace / Space / List Browser ---
els.connectClickUpBtn.addEventListener("click", async () => {
  const token = els.clickupToken.value.trim();
  if (!token) {
    showStatus("Enter your ClickUp Personal API Token first.", "error");
    return;
  }

  els.connectClickUpBtn.disabled = true;
  els.connectClickUpBtn.textContent = "Loading...";

  try {
    const teams = await getWorkspaces(token);
    els.workspaceSelect.innerHTML = `<option value="">— Select workspace —</option>`;
    for (const t of teams) {
      const opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.name;
      if (t.id === state.clickupWorkspaceId) opt.selected = true;
      els.workspaceSelect.appendChild(opt);
    }

    if (teams.length === 1) {
      els.workspaceSelect.value = teams[0].id;
      await loadSpacesForWorkspace(token, teams[0].id);
    }
    showStatus(`Connected! Found ${teams.length} workspace(s).`, "success");
  } catch (err) {
    showStatus(err.message, "error");
  } finally {
    els.connectClickUpBtn.disabled = false;
    els.connectClickUpBtn.textContent = "Load Workspaces";
  }
});

els.workspaceSelect.addEventListener("change", async () => {
  const token = els.clickupToken.value.trim();
  const teamId = els.workspaceSelect.value;
  if (token && teamId) {
    await loadSpacesForWorkspace(token, teamId);
  }
});

async function loadSpacesForWorkspace(token, teamId) {
  els.spaceSelect.innerHTML = `<option value="">Loading spaces...</option>`;
  els.listSelect.innerHTML = `<option value="">— Select space —</option>`;
  try {
    const spaces = await getSpaces(token, teamId);
    els.spaceSelect.innerHTML = `<option value="">— Select space —</option>`;
    for (const s of spaces) {
      const opt = document.createElement("option");
      opt.value = s.id;
      opt.textContent = s.name;
      els.spaceSelect.appendChild(opt);
    }
  } catch (err) {
    showStatus(err.message, "error");
  }
}

els.spaceSelect.addEventListener("change", async () => {
  const token = els.clickupToken.value.trim();
  const spaceId = els.spaceSelect.value;
  if (!token || !spaceId) return;

  els.listSelect.innerHTML = `<option value="">Loading lists...</option>`;
  try {
    const [folderless, folders] = await Promise.all([
      getFolderlessLists(token, spaceId),
      getFolders(token, spaceId)
    ]);

    const allLists = [];
    for (const l of folderless) {
      allLists.push({ id: l.id, name: l.name });
    }
    for (const f of folders) {
      const fLists = f.lists?.length ? f.lists : await getFolderLists(token, f.id);
      for (const l of fLists) {
        allLists.push({ id: l.id, name: `${f.name} / ${l.name}` });
      }
    }

    els.listSelect.innerHTML = `<option value="">— Select list —</option>`;
    for (const l of allLists) {
      const opt = document.createElement("option");
      opt.value = l.id;
      opt.textContent = l.name;
      if (l.id === els.clickupListId.value.trim()) opt.selected = true;
      els.listSelect.appendChild(opt);
    }
  } catch (err) {
    showStatus(err.message, "error");
  }
});

els.listSelect.addEventListener("change", async () => {
  const listId = els.listSelect.value;
  if (!listId) return;
  const label = els.listSelect.options[els.listSelect.selectedIndex]?.textContent || "";
  els.clickupListId.value = listId;
  els.clickupListName.value = label;
  await fetchAndRenderListFields();
});

els.loadFieldsBtn.addEventListener("click", fetchAndRenderListFields);

async function fetchAndRenderListFields() {
  const token = els.clickupToken.value.trim();
  const listId = els.clickupListId.value.trim();
  if (!token || !listId) {
    showStatus("Provide both ClickUp API Token and List ID.", "error");
    return;
  }

  els.loadFieldsBtn.disabled = true;
  els.loadFieldsBtn.textContent = "Fetching...";

  try {
    const [details, fields] = await Promise.all([
      getListDetails(token, listId).catch(() => null),
      getListFields(token, listId)
    ]);

    if (details?.name && !els.clickupListName.value.trim()) {
      els.clickupListName.value = details.name;
    }

    state.clickupFields = fields;
    // Auto-match any newly discovered unmapped fields
    autoMatchMappings(false);
    renderMappingTable();
    showStatus(`Loaded ${fields.length} custom field(s) from ClickUp List.`, "success");
  } catch (err) {
    showStatus(err.message, "error");
  } finally {
    els.loadFieldsBtn.disabled = false;
    els.loadFieldsBtn.textContent = "Fetch List Custom Fields";
  }
}

// --- Custom Field Mapping Table ---
function autoMatchMappings(overwriteExisting = true) {
  const fields = state.clickupFields || [];
  for (const field of fields) {
    if (!overwriteExisting && state.fieldMappings[field.id]) continue;
    const name = (field.name || "").toLowerCase();

    if (field.type === "email" || name.includes("email")) {
      state.fieldMappings[field.id] = "email";
    } else if (name.includes("linkedin")) {
      state.fieldMappings[field.id] = "linkedinUrl";
    } else if (name.includes("website") || name.includes("domain") || name === "url" || name.includes("page")) {
      state.fieldMappings[field.id] = "websiteUrl";
    } else if (name.includes("company") || name.includes("organization") || name.includes("account")) {
      state.fieldMappings[field.id] = "company";
    } else if (name.includes("role") || name.includes("title") || name.includes("position") || name.includes("headline")) {
      state.fieldMappings[field.id] = "title";
    } else if (field.type === "phone" || name.includes("phone") || name.includes("mobile")) {
      state.fieldMappings[field.id] = "phone";
    } else if (name.includes("location") || name.includes("city") || name.includes("country")) {
      state.fieldMappings[field.id] = "location";
    } else if (name === "source" || name.includes("lead source")) {
      state.fieldMappings[field.id] = "sourceType";
    } else if (name.includes("stage") || name.includes("outreach") || name.includes("pipeline")) {
      state.fieldMappings[field.id] = "outreachStage";
    } else if (name.includes("follow-up") || name.includes("followup") || name.includes("follow up") || name.includes("next contact")) {
      state.fieldMappings[field.id] = "nextFollowUpDate";
    } else if (name.includes("note") || name.includes("comment")) {
      state.fieldMappings[field.id] = "note";
    } else if (name.includes("about") || name.includes("bio") || name.includes("summary")) {
      state.fieldMappings[field.id] = "about";
    }
  }
}

els.autoMatchBtn.addEventListener("click", () => {
  autoMatchMappings(true);
  renderMappingTable();
  showStatus("Auto-matched custom fields by name. Review below and click Save Settings.", "info");
});

function renderMappingTable() {
  const fields = state.clickupFields || [];
  els.mappingBody.innerHTML = "";

  if (fields.length === 0) {
    els.mappingEmpty.classList.remove("hidden");
    els.mappingTable.classList.add("hidden");
    return;
  }

  els.mappingEmpty.classList.add("hidden");
  els.mappingTable.classList.remove("hidden");

  for (const field of fields) {
    const tr = document.createElement("tr");

    // 1. Name
    const tdName = document.createElement("td");
    tdName.textContent = field.name;

    // 2. Type
    const tdType = document.createElement("td");
    tdType.innerHTML = `<span class="type-pill">${field.type}</span>`;

    // 3. Lead source dropdown
    const tdMap = document.createElement("td");
    const mapSelect = document.createElement("select");
    mapSelect.innerHTML = `<option value="">— Manual / None —</option>`;
    for (const src of LEAD_FIELD_SOURCES) {
      const opt = document.createElement("option");
      opt.value = src.key;
      opt.textContent = src.label;
      if (state.fieldMappings[field.id] === src.key) opt.selected = true;
      mapSelect.appendChild(opt);
    }
    mapSelect.addEventListener("change", () => {
      if (mapSelect.value) {
        state.fieldMappings[field.id] = mapSelect.value;
      } else {
        delete state.fieldMappings[field.id];
      }
    });
    tdMap.appendChild(mapSelect);

    // 4. Default value input
    const tdDef = document.createElement("td");
    const existingDefault = state.defaultFieldValues[field.id] ?? "";
    if (field.type === "drop_down") {
      const defSelect = document.createElement("select");
      defSelect.innerHTML = `<option value="">— No default —</option>`;
      for (const optItem of field.type_config?.options || []) {
        const opt = document.createElement("option");
        opt.value = optItem.id;
        opt.textContent = optItem.name;
        if (existingDefault === optItem.id) opt.selected = true;
        defSelect.appendChild(opt);
      }
      defSelect.addEventListener("change", () => {
        if (defSelect.value) state.defaultFieldValues[field.id] = defSelect.value;
        else delete state.defaultFieldValues[field.id];
      });
      tdDef.appendChild(defSelect);
    } else {
      const defInput = document.createElement("input");
      defInput.type = "text";
      defInput.placeholder = "Optional default";
      defInput.value = existingDefault;
      defInput.addEventListener("input", () => {
        if (defInput.value.trim()) state.defaultFieldValues[field.id] = defInput.value;
        else delete state.defaultFieldValues[field.id];
      });
      tdDef.appendChild(defInput);
    }

    tr.append(tdName, tdType, tdMap, tdDef);
    els.mappingBody.appendChild(tr);
  }
}

// --- Templates Manager ---
function renderTemplates() {
  els.templatesContainer.innerHTML = "";
  const templates = state.templates || [];

  templates.forEach((tpl, idx) => {
    const card = document.createElement("div");
    card.className = "template-card";

    const head = document.createElement("div");
    head.className = "template-head";

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.placeholder = "Template Name";
    nameInput.value = tpl.name;
    nameInput.addEventListener("input", () => {
      state.templates[idx].name = nameInput.value;
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "btn btn-danger btn-sm";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", () => {
      state.templates.splice(idx, 1);
      renderTemplates();
    });

    head.append(nameInput, delBtn);

    const bodyArea = document.createElement("textarea");
    bodyArea.rows = 4;
    bodyArea.placeholder = "Hi {{firstName}}, ...";
    bodyArea.value = tpl.body;
    bodyArea.addEventListener("input", () => {
      state.templates[idx].body = bodyArea.value;
    });

    card.append(head, bodyArea);
    els.templatesContainer.appendChild(card);
  });
}

els.addTemplateBtn.addEventListener("click", () => {
  state.templates.push({
    id: `tpl-${Date.now()}`,
    name: "New Outreach Template",
    body: "Hi {{firstName}},\n\n"
  });
  renderTemplates();
});

// --- Chrome Built-in AI Diagnostics ---
async function checkAI() {
  const avail = await checkBuiltInAIAvailability();
  if (avail.status === "available") {
    els.aiDiagStatus.textContent = `Available (${avail.api})`;
    els.aiDiagStatus.style.color = "#065f46";
    els.aiDiagHint.textContent =
      "Chrome's on-device Gemini Nano model is downloaded and ready to draft messages locally.";
  } else if (avail.status === "downloadable" || avail.status === "downloading") {
    els.aiDiagStatus.textContent = `Downloadable (${avail.api})`;
    els.aiDiagStatus.style.color = "#92400e";
    els.aiDiagHint.textContent =
      "Gemini Nano is supported and will download automatically the first time you click Generate AI Draft in the side panel.";
  } else {
    els.aiDiagStatus.textContent = "Unavailable on this Chrome profile";
    els.aiDiagStatus.style.color = "#991b1b";
    els.aiDiagHint.textContent =
      "To enable Chrome Built-in AI: open chrome://flags/#prompt-api-for-gemini-nano (set to Enabled), restart Chrome, and check chrome://components ('Optimization Guide On Device Model'). Alternatively, you can add a Gemini API key below as fallback.";
  }
}

els.resetStagesBtn.addEventListener("click", () => {
  els.outreachStagesInput.value = DEFAULT_OUTREACH_STAGES.join("\n");
});

// --- Save All Settings ---
async function handleSave() {
  const cleanTemplates = (state.templates || []).filter(
    (t) => t.name.trim() || t.body.trim()
  );
  const parsedStages = els.outreachStagesInput.value
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const cleanStages = parsedStages.length > 0 ? Array.from(new Set(parsedStages)) : DEFAULT_OUTREACH_STAGES;

  await saveSettings({
    storageMode: els.modeClickUpRadio.checked ? "clickup" : "local",
    clickupToken: els.clickupToken.value.trim(),
    clickupWorkspaceId: els.workspaceSelect.value || state.clickupWorkspaceId || "",
    clickupListId: els.clickupListId.value.trim(),
    clickupListName: els.clickupListName.value.trim(),
    clickupFields: state.clickupFields || [],
    fieldMappings: state.fieldMappings || {},
    defaultFieldValues: state.defaultFieldValues || {},
    postNoteAsComment: els.postNoteAsComment.checked,
    includeSummaryInDescription: els.includeSummaryInDescription.checked,
    alsoSaveLocalOnSync: els.alsoSaveLocalOnSync.checked,
    checkDuplicatesOnScan: els.checkDuplicatesOnScan.checked,
    outreachStages: cleanStages,
    templates: cleanTemplates,
    senderName: els.senderName.value.trim(),
    aiSystemPrompt: els.aiSystemPrompt.value.trim(),
    geminiFallbackKey: els.geminiFallbackKey.value.trim()
  });

  state = await getSettings();
  els.outreachStagesInput.value = state.outreachStages.join("\n");
  showStatus("All settings saved! You can now use the LeadBridge side panel.", "success");
}

els.saveAllBtn.addEventListener("click", handleSave);
els.saveBottomBtn.addEventListener("click", handleSave);

init();
