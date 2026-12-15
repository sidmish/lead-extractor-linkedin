import {
  DEFAULT_OUTREACH_STAGES,
  getSettings,
  saveLocalLead,
  updateLocalLead,
  deleteLocalLead,
  clearLocalLeads,
  addDaysToIsoDate,
  getFollowUpStatus
} from "../shared/storage.js";
import { buildLeadsCsv, downloadLeadsCsv } from "../shared/csv.js";
import {
  formatCustomFieldValue,
  createLeadTask,
  addTaskComment,
  buildMarkdownDescription
} from "../shared/clickup.js";

const els = {
  summaryText: document.getElementById("summaryText"),
  viewTableBtn: document.getElementById("viewTableBtn"),
  viewBoardBtn: document.getElementById("viewBoardBtn"),
  addLeadBtn: document.getElementById("addLeadBtn"),
  openSettingsBtn: document.getElementById("openSettingsBtn"),
  copyCsvBtn: document.getElementById("copyCsvBtn"),
  downloadCsvBtn: document.getElementById("downloadCsvBtn"),
  kpiOverdue: document.getElementById("kpiOverdue"),
  kpiToday: document.getElementById("kpiToday"),
  kpiUpcoming: document.getElementById("kpiUpcoming"),
  kpiActive: document.getElementById("kpiActive"),
  kpiTotal: document.getElementById("kpiTotal"),
  statusBanner: document.getElementById("statusBanner"),
  searchInput: document.getElementById("searchInput"),
  followUpFilter: document.getElementById("followUpFilter"),
  stageFilter: document.getElementById("stageFilter"),
  sourceFilter: document.getElementById("sourceFilter"),
  syncFilter: document.getElementById("syncFilter"),
  pushSelectedBtn: document.getElementById("pushSelectedBtn"),
  deleteSelectedBtn: document.getElementById("deleteSelectedBtn"),
  clearAllBtn: document.getElementById("clearAllBtn"),
  selectAllCheckbox: document.getElementById("selectAllCheckbox"),
  tableView: document.getElementById("tableView"),
  boardView: document.getElementById("boardView"),
  leadsBody: document.getElementById("leadsBody"),
  emptyState: document.getElementById("emptyState"),
  // Edit dialog
  editDialog: document.getElementById("editDialog"),
  modalTitle: document.getElementById("modalTitle"),
  saveModalBtn: document.getElementById("saveModalBtn"),
  editForm: document.getElementById("editForm"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  cancelModalBtn: document.getElementById("cancelModalBtn"),
  e_fullName: document.getElementById("e_fullName"),
  e_email: document.getElementById("e_email"),
  e_outreachStage: document.getElementById("e_outreachStage"),
  e_nextFollowUpDate: document.getElementById("e_nextFollowUpDate"),
  e_company: document.getElementById("e_company"),
  e_title: document.getElementById("e_title"),
  e_phone: document.getElementById("e_phone"),
  e_location: document.getElementById("e_location"),
  e_linkedinUrl: document.getElementById("e_linkedinUrl"),
  e_websiteUrl: document.getElementById("e_websiteUrl"),
  e_note: document.getElementById("e_note")
};

let settings = null;
let selectedIds = new Set();
let editingId = null;
let currentView = "table"; // "table" | "board"
let activeKpiFilter = null; // null | "active"

function getStagesList() {
  return settings?.outreachStages?.length ? settings.outreachStages : DEFAULT_OUTREACH_STAGES;
}

function isActiveOutreachStage(stage) {
  const s = String(stage || "Not Started").toLowerCase();
  if (!s || s === "not started") return false;
  if (s.includes("won") || s.includes("client") || s.includes("not interested") || s.includes("closed")) {
    return false;
  }
  return true;
}

function populateStageDropdowns() {
  const stages = getStagesList();
  const prevFilter = els.stageFilter.value;
  els.stageFilter.innerHTML = `<option value="all">All Stages</option>`;
  for (const st of stages) {
    const opt = document.createElement("option");
    opt.value = st;
    opt.textContent = st;
    els.stageFilter.appendChild(opt);
  }
  if (prevFilter && (prevFilter === "all" || stages.includes(prevFilter))) {
    els.stageFilter.value = prevFilter;
  }

  const prevModal = els.e_outreachStage.value;
  els.e_outreachStage.innerHTML = "";
  for (const st of stages) {
    const opt = document.createElement("option");
    opt.value = st;
    opt.textContent = st;
    els.e_outreachStage.appendChild(opt);
  }
  if (prevModal && stages.includes(prevModal)) {
    els.e_outreachStage.value = prevModal;
  }
}

async function init() {
  settings = await getSettings();
  populateStageDropdowns();
  render();
}

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === "local") {
    settings = await getSettings();
    populateStageDropdowns();
    render();
  }
});

els.openSettingsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

els.viewTableBtn.addEventListener("click", () => setView("table"));
els.viewBoardBtn.addEventListener("click", () => setView("board"));

function setView(view) {
  currentView = view;
  els.viewTableBtn.classList.toggle("active", view === "table");
  els.viewBoardBtn.classList.toggle("active", view === "board");
  render();
}

document.querySelectorAll(".kpi-card[data-kpi-filter]").forEach((card) => {
  card.addEventListener("click", () => {
    const key = card.dataset.kpiFilter;
    activeKpiFilter = null;
    if (key === "all") {
      els.followUpFilter.value = "all";
      els.stageFilter.value = "all";
    } else if (key === "active") {
      activeKpiFilter = "active";
      els.followUpFilter.value = "all";
    } else {
      els.followUpFilter.value = key;
    }
    render();
  });
});

function getFilteredLeads() {
  const all = settings?.localLeads || [];
  const q = els.searchInput.value.trim().toLowerCase();
  const fu = els.followUpFilter.value;
  const stageF = els.stageFilter.value;
  const src = els.sourceFilter.value;
  const sync = els.syncFilter.value;

  return all.filter((item) => {
    const fuStatus = getFollowUpStatus(item.nextFollowUpDate).state;
    const itemStage = item.outreachStage || "Not Started";

    if (activeKpiFilter === "active" && !isActiveOutreachStage(itemStage)) return false;
    if (fu === "actionable" && fuStatus !== "overdue" && fuStatus !== "today") return false;
    if (fu === "overdue" && fuStatus !== "overdue") return false;
    if (fu === "today" && fuStatus !== "today") return false;
    if (fu === "upcoming" && fuStatus !== "upcoming") return false;
    if (fu === "none" && fuStatus !== "none") return false;

    if (stageF !== "all" && itemStage !== stageF) return false;
    if (src === "linkedin" && !/linkedin/i.test(item.sourceType || "")) return false;
    if (src === "web" && /linkedin/i.test(item.sourceType || "")) return false;
    if (sync === "local" && item.syncedToClickUp) return false;
    if (sync === "synced" && !item.syncedToClickUp) return false;

    if (q) {
      const hay = [
        item.fullName,
        item.email,
        item.allEmails,
        item.company,
        item.title,
        itemStage,
        item.nextFollowUpDate,
        item.education,
        item.location,
        item.volunteering,
        item.note,
        item.about,
        item.linkedinUrl,
        item.websiteUrl
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

function getExportTargetLeads() {
  const filtered = getFilteredLeads();
  if (selectedIds.size > 0) {
    return filtered.filter((item) => selectedIds.has(item.id));
  }
  return filtered;
}

function renderKpis(all) {
  let overdue = 0;
  let today = 0;
  let upcoming = 0;
  let active = 0;

  for (const item of all) {
    const st = getFollowUpStatus(item.nextFollowUpDate).state;
    if (st === "overdue") overdue++;
    else if (st === "today") today++;
    else if (st === "upcoming") upcoming++;
    if (isActiveOutreachStage(item.outreachStage)) active++;
  }

  els.kpiOverdue.textContent = String(overdue);
  els.kpiToday.textContent = String(today);
  els.kpiUpcoming.textContent = String(upcoming);
  els.kpiActive.textContent = String(active);
  els.kpiTotal.textContent = String(all.length);

  document.querySelectorAll(".kpi-card[data-kpi-filter]").forEach((card) => {
    const key = card.dataset.kpiFilter;
    const isSelected =
      (key === "active" && activeKpiFilter === "active") ||
      (key !== "active" && !activeKpiFilter && els.followUpFilter.value === key && (key !== "all" || els.stageFilter.value === "all"));
    card.classList.toggle("active-filter", isSelected);
  });
}

function buildStageSelectElement(item) {
  const stages = getStagesList();
  const currentStage = item.outreachStage || "Not Started";
  const stageOptions = stages.includes(currentStage) ? stages : [currentStage, ...stages];

  const sel = document.createElement("select");
  sel.className = "stage-select-inline";
  for (const st of stageOptions) {
    const opt = document.createElement("option");
    opt.value = st;
    opt.textContent = st;
    if (st === currentStage) opt.selected = true;
    sel.appendChild(opt);
  }
  sel.addEventListener("change", async () => {
    settings.localLeads = await updateLocalLead(item.id, { outreachStage: sel.value });
    render();
    showStatus(`Updated "${item.fullName || "Lead"}" stage to "${sel.value}".`, "success");
  });
  return sel;
}

function render() {
  const all = settings?.localLeads || [];
  const filtered = getFilteredLeads();
  const clickupReady = Boolean(settings?.clickupToken?.trim() && settings?.clickupListId?.trim());

  renderKpis(all);

  els.summaryText.textContent = `${all.length} total saved in browser • ${filtered.length} shown`;
  els.downloadCsvBtn.disabled = filtered.length === 0;
  els.copyCsvBtn.disabled = filtered.length === 0;
  els.clearAllBtn.disabled = all.length === 0;

  // Prune stale selections
  const visibleIds = new Set(filtered.map((x) => x.id));
  for (const id of Array.from(selectedIds)) {
    if (!visibleIds.has(id)) selectedIds.delete(id);
  }

  const hasSelection = selectedIds.size > 0;
  els.deleteSelectedBtn.classList.toggle("hidden", !hasSelection);
  els.pushSelectedBtn.classList.toggle("hidden", !(hasSelection && clickupReady));
  els.selectAllCheckbox.checked = filtered.length > 0 && selectedIds.size === filtered.length;

  els.downloadCsvBtn.textContent = hasSelection
    ? `⬇ Download CSV (${selectedIds.size})`
    : "⬇ Download CSV";

  const isBoard = currentView === "board";
  els.tableView.classList.toggle("hidden", isBoard);
  els.boardView.classList.toggle("hidden", !isBoard);

  if (isBoard) {
    renderBoard(filtered);
    return;
  }

  els.leadsBody.innerHTML = "";
  els.emptyState.classList.toggle("hidden", filtered.length > 0);

  for (const item of filtered) {
    const fu = getFollowUpStatus(item.nextFollowUpDate);
    const tr = document.createElement("tr");
    if (fu.state === "overdue") tr.className = "row-overdue";
    else if (fu.state === "today") tr.className = "row-today";

    // Checkbox
    const tdCheck = document.createElement("td");
    tdCheck.className = "col-check";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = selectedIds.has(item.id);
    cb.addEventListener("change", () => {
      if (cb.checked) selectedIds.add(item.id);
      else selectedIds.delete(item.id);
      render();
    });
    tdCheck.appendChild(cb);
    tr.appendChild(tdCheck);

    // Name
    tr.appendChild(textCell(item.fullName || item.name || "", "cell-clip", true));

    // Outreach Stage (inline editable dropdown)
    const tdStage = document.createElement("td");
    tdStage.appendChild(buildStageSelectElement(item));
    tr.appendChild(tdStage);

    // Next Follow-Up (inline date + status pill + quick actions)
    const tdFollowUp = document.createElement("td");
    const fuWrap = document.createElement("div");
    fuWrap.className = "followup-cell";

    const fuRowTop = document.createElement("div");
    fuRowTop.className = "followup-cell-row";
    const dateInput = document.createElement("input");
    dateInput.type = "date";
    dateInput.value = item.nextFollowUpDate || "";
    dateInput.addEventListener("change", async () => {
      settings.localLeads = await updateLocalLead(item.id, { nextFollowUpDate: dateInput.value });
      render();
    });
    fuRowTop.appendChild(dateInput);

    const fuRowBottom = document.createElement("div");
    fuRowBottom.className = "followup-cell-row";
    if (fu.state !== "none") {
      const pill = document.createElement("span");
      pill.className = `followup-pill ${fu.state}`;
      pill.textContent = fu.label;
      fuRowBottom.appendChild(pill);
    }

    const plus3 = document.createElement("button");
    plus3.type = "button";
    plus3.className = "preset-chip";
    plus3.textContent = "+3d";
    plus3.title = "Schedule follow-up 3 days from today";
    plus3.addEventListener("click", async () => {
      settings.localLeads = await updateLocalLead(item.id, {
        nextFollowUpDate: addDaysToIsoDate(3)
      });
      render();
    });
    fuRowBottom.appendChild(plus3);

    if (item.nextFollowUpDate) {
      const doneBtn = document.createElement("button");
      doneBtn.type = "button";
      doneBtn.className = "preset-chip";
      doneBtn.textContent = "✓";
      doneBtn.title = "Mark follow-up done (clears date)";
      doneBtn.addEventListener("click", async () => {
        settings.localLeads = await updateLocalLead(item.id, {
          nextFollowUpDate: "",
          lastContactedAt: new Date().toISOString()
        });
        render();
      });
      fuRowBottom.appendChild(doneBtn);
    }

    fuWrap.append(fuRowTop, fuRowBottom);
    tdFollowUp.appendChild(fuWrap);
    tr.appendChild(tdFollowUp);

    // Last Touch
    tr.appendChild(
      textCell(
        item.lastContactedAt ? new Date(item.lastContactedAt).toLocaleDateString() : "",
        "cell-clip"
      )
    );

    // Email
    const tdEmail = document.createElement("td");
    tdEmail.className = "cell-clip";
    if (item.email) {
      const a = document.createElement("a");
      a.href = `mailto:${item.email}`;
      a.textContent = item.email;
      tdEmail.appendChild(a);
    }
    tr.appendChild(tdEmail);

    tr.appendChild(textCell(item.allEmails || "", "cell-clip"));
    tr.appendChild(textCell(item.company || "", "cell-clip"));
    tr.appendChild(textCell(item.title || "", "cell-clip"));
    tr.appendChild(textCell(item.education || "", "cell-clip"));
    tr.appendChild(textCell(item.followers || "", "cell-clip"));
    tr.appendChild(textCell(item.connectionDegree || "", "cell-clip"));
    tr.appendChild(textCell(item.phone || "", "cell-clip"));
    tr.appendChild(textCell(item.location || "", "cell-clip"));
    tr.appendChild(linkCell(item.linkedinUrl, "Profile"));
    tr.appendChild(linkCell(item.websiteUrl, cleanHost(item.websiteUrl)));
    tr.appendChild(textCell(item.websiteLabel || "", "cell-clip"));
    tr.appendChild(textCell(item.socialLinks || "", "cell-clip"));

    // Source badge
    const tdSrc = document.createElement("td");
    const isLi = /linkedin/i.test(item.sourceType || "");
    tdSrc.innerHTML = `<span class="pill ${isLi ? "linkedin" : "web"}">${escapeHtml(
      item.sourceType || "Web Page"
    )}</span>`;
    tr.appendChild(tdSrc);

    tr.appendChild(textCell(item.lastPostDate || "", "cell-clip"));
    tr.appendChild(textCell(item.isVerified || "", "cell-clip"));
    tr.appendChild(textCell(item.isPremium || "", "cell-clip"));
    tr.appendChild(textCell(item.volunteering || "", "cell-clip"));
    tr.appendChild(textCell(item.memberId || "", "cell-clip"));

    // Note
    tr.appendChild(textCell(item.note || "", "cell-note"));
    tr.appendChild(textCell(item.about || "", "cell-clip"));

    // Status
    const tdStatus = document.createElement("td");
    if (item.syncedToClickUp && item.clickupUrl) {
      tdStatus.innerHTML = `<a href="${escapeHtml(
        item.clickupUrl
      )}" target="_blank" class="pill synced" style="text-decoration:none;">ClickUp ↗</a>`;
    } else {
      tdStatus.innerHTML = `<span class="pill local">Local Only</span>`;
    }
    tr.appendChild(tdStatus);

    // Saved At
    tr.appendChild(
      textCell(item.createdAt ? new Date(item.createdAt).toLocaleString() : "", "cell-clip")
    );

    // Actions
    const tdActions = document.createElement("td");
    const wrap = document.createElement("div");
    wrap.className = "actions-cell";

    const editBtn = document.createElement("button");
    editBtn.type = "button";
    editBtn.className = "link-btn";
    editBtn.textContent = "Edit";
    editBtn.addEventListener("click", () => openEditModal(item));

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "link-btn danger";
    delBtn.textContent = "Delete";
    delBtn.addEventListener("click", async () => {
      selectedIds.delete(item.id);
      settings.localLeads = await deleteLocalLead(item.id);
      render();
    });

    wrap.append(editBtn, delBtn);
    tdActions.appendChild(wrap);
    tr.appendChild(tdActions);

    els.leadsBody.appendChild(tr);
  }
}

function renderBoard(filtered) {
  els.boardView.innerHTML = "";
  const stages = [...getStagesList()];
  // Include any legacy/custom stage values present on filtered leads
  for (const item of filtered) {
    const st = item.outreachStage || "Not Started";
    if (!stages.includes(st)) stages.push(st);
  }

  for (const stage of stages) {
    const items = filtered.filter((l) => (l.outreachStage || "Not Started") === stage);
    const col = document.createElement("div");
    col.className = "board-col";
    col.dataset.stage = stage;

    col.addEventListener("dragover", (e) => {
      e.preventDefault();
      col.classList.add("drag-over");
    });
    col.addEventListener("dragleave", () => {
      col.classList.remove("drag-over");
    });
    col.addEventListener("drop", async (e) => {
      e.preventDefault();
      col.classList.remove("drag-over");
      const leadId = e.dataTransfer?.getData("text/plain");
      if (!leadId) return;
      settings.localLeads = await updateLocalLead(leadId, { outreachStage: stage });
      render();
      showStatus(`Moved lead to "${stage}".`, "success");
    });

    const header = document.createElement("div");
    header.className = "board-col-header";
    header.innerHTML = `
      <span class="board-col-title">${escapeHtml(stage)}</span>
      <span class="board-col-count">${items.length}</span>
    `;
    col.appendChild(header);

    const cardsWrap = document.createElement("div");
    cardsWrap.className = "board-cards";

    for (const item of items) {
      const fu = getFollowUpStatus(item.nextFollowUpDate);
      const card = document.createElement("div");
      card.className = `board-card ${fu.state === "overdue" || fu.state === "today" ? fu.state : ""}`;
      card.draggable = true;
      card.addEventListener("dragstart", (e) => {
        e.dataTransfer?.setData("text/plain", item.id);
      });

      const top = document.createElement("div");
      top.className = "board-card-top";
      const nameEl = document.createElement("div");
      nameEl.className = "board-card-name";
      nameEl.textContent = item.fullName || item.name || "Unnamed Lead";
      top.appendChild(nameEl);

      if (item.linkedinUrl) {
        const li = document.createElement("a");
        li.href = item.linkedinUrl;
        li.target = "_blank";
        li.className = "link-btn";
        li.textContent = "in ↗";
        li.title = "Open LinkedIn profile";
        top.appendChild(li);
      }
      card.appendChild(top);

      const metaText = [item.title, item.company].filter(Boolean).join(" • ");
      if (metaText) {
        const metaEl = document.createElement("div");
        metaEl.className = "board-card-meta";
        metaEl.textContent = metaText;
        card.appendChild(metaEl);
      }

      if (fu.state !== "none") {
        const fuRow = document.createElement("div");
        fuRow.innerHTML = `<span class="followup-pill ${fu.state}">${escapeHtml(fu.label)} (${escapeHtml(
          item.nextFollowUpDate
        )})</span>`;
        card.appendChild(fuRow);
      }

      if (item.note) {
        const noteEl = document.createElement("div");
        noteEl.className = "board-card-note";
        noteEl.textContent = item.note;
        card.appendChild(noteEl);
      }

      const stageSel = buildStageSelectElement(item);
      stageSel.style.width = "100%";
      card.appendChild(stageSel);

      const footer = document.createElement("div");
      footer.className = "board-card-footer";

      const quickWrap = document.createElement("div");
      quickWrap.style.display = "flex";
      quickWrap.style.gap = "4px";

      const plus3 = document.createElement("button");
      plus3.type = "button";
      plus3.className = "preset-chip";
      plus3.textContent = "+3d";
      plus3.addEventListener("click", async () => {
        settings.localLeads = await updateLocalLead(item.id, {
          nextFollowUpDate: addDaysToIsoDate(3)
        });
        render();
      });
      quickWrap.appendChild(plus3);

      if (item.nextFollowUpDate) {
        const doneBtn = document.createElement("button");
        doneBtn.type = "button";
        doneBtn.className = "preset-chip";
        doneBtn.textContent = "✓ Done";
        doneBtn.addEventListener("click", async () => {
          settings.localLeads = await updateLocalLead(item.id, {
            nextFollowUpDate: "",
            lastContactedAt: new Date().toISOString()
          });
          render();
        });
        quickWrap.appendChild(doneBtn);
      }

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "link-btn";
      editBtn.textContent = "Edit";
      editBtn.addEventListener("click", () => openEditModal(item));

      footer.append(quickWrap, editBtn);
      card.appendChild(footer);
      cardsWrap.appendChild(card);
    }

    col.appendChild(cardsWrap);
    els.boardView.appendChild(col);
  }
}

function textCell(text, className = "", bold = false) {
  const td = document.createElement("td");
  if (className) td.className = className;
  td.title = text;
  if (bold) {
    const strong = document.createElement("strong");
    strong.textContent = text;
    td.appendChild(strong);
  } else {
    td.textContent = text;
  }
  return td;
}

function linkCell(url, label) {
  const td = document.createElement("td");
  td.className = "cell-clip";
  if (url) {
    const a = document.createElement("a");
    a.href = url;
    a.target = "_blank";
    a.textContent = label || url;
    a.title = url;
    td.appendChild(a);
  }
  return td;
}

function cleanHost(url) {
  if (!url) return "";
  try {
    return new URL(url).hostname.replace(/^www\./i, "");
  } catch {
    return url;
  }
}

// Filters & selection
els.searchInput.addEventListener("input", render);
els.followUpFilter.addEventListener("change", () => {
  activeKpiFilter = null;
  render();
});
els.stageFilter.addEventListener("change", render);
els.sourceFilter.addEventListener("change", render);
els.syncFilter.addEventListener("change", render);

els.selectAllCheckbox.addEventListener("change", () => {
  const filtered = getFilteredLeads();
  if (els.selectAllCheckbox.checked) {
    filtered.forEach((item) => selectedIds.add(item.id));
  } else {
    selectedIds.clear();
  }
  render();
});

// CSV Download & Copy
els.downloadCsvBtn.addEventListener("click", () => {
  const target = getExportTargetLeads();
  if (target.length === 0) return;
  downloadLeadsCsv(target);
  showStatus(`Downloaded CSV for ${target.length} lead(s).`, "success");
});

els.copyCsvBtn.addEventListener("click", async () => {
  const target = getExportTargetLeads();
  if (target.length === 0) return;
  const csv = buildLeadsCsv(target);
  await navigator.clipboard.writeText(csv);
  showStatus(`Copied CSV (${target.length} row(s)) to clipboard!`, "success");
});

// Delete selected & Clear All
els.deleteSelectedBtn.addEventListener("click", async () => {
  const count = selectedIds.size;
  if (!count || !confirm(`Delete ${count} selected lead(s)?`)) return;
  for (const id of Array.from(selectedIds)) {
    settings.localLeads = await deleteLocalLead(id);
  }
  selectedIds.clear();
  render();
  showStatus(`Deleted ${count} lead(s).`, "info");
});

els.clearAllBtn.addEventListener("click", async () => {
  const count = (settings?.localLeads || []).length;
  if (!count || !confirm(`Clear all ${count} saved leads from browser storage?`)) return;
  selectedIds.clear();
  settings.localLeads = await clearLocalLeads();
  render();
  showStatus("Cleared all saved leads.", "info");
});

// Push Selected to ClickUp
els.pushSelectedBtn.addEventListener("click", async () => {
  const toPush = getExportTargetLeads().filter((l) => !l.syncedToClickUp);
  if (toPush.length === 0) {
    showStatus("All selected leads are already synced to ClickUp.", "info");
    return;
  }

  els.pushSelectedBtn.disabled = true;
  els.pushSelectedBtn.textContent = `Pushing 0/${toPush.length}...`;
  let okCount = 0;

  try {
    for (let i = 0; i < toPush.length; i++) {
      const lead = toPush[i];
      els.pushSelectedBtn.textContent = `Pushing ${i + 1}/${toPush.length}...`;
      const customFields = [];
      for (const field of settings.clickupFields || []) {
        const mappedSource = settings.fieldMappings?.[field.id] || "";
        const defaultVal = settings.defaultFieldValues?.[field.id] ?? "";
        const raw = mappedSource ? lead[mappedSource] || defaultVal : defaultVal;
        const formatted = formatCustomFieldValue(field, raw);
        if (formatted !== undefined) {
          customFields.push({ id: field.id, value: formatted });
        }
      }
      const markdownDescription = settings.includeSummaryInDescription
        ? buildMarkdownDescription(lead)
        : "";
      const createdTask = await createLeadTask(settings.clickupToken, settings.clickupListId, {
        name: lead.fullName,
        markdownDescription,
        customFields
      });
      if (lead.note && settings.postNoteAsComment !== false) {
        await addTaskComment(settings.clickupToken, createdTask.id, lead.note);
      }
      settings.localLeads = await updateLocalLead(lead.id, {
        syncedToClickUp: true,
        clickupTaskId: createdTask.id,
        clickupUrl: createdTask.url
      });
      okCount++;
    }
    showStatus(`Synced ${okCount} lead(s) to ClickUp!`, "success");
    render();
  } catch (err) {
    showStatus(`Synced ${okCount}/${toPush.length}. Error: ${err.message}`, "error");
    render();
  } finally {
    els.pushSelectedBtn.disabled = false;
    els.pushSelectedBtn.textContent = "Push Selected to ClickUp";
  }
});

// Add / Edit Modal
els.addLeadBtn.addEventListener("click", () => openAddModal());

document.querySelectorAll(".modal-preset").forEach((btn) => {
  btn.addEventListener("click", () => {
    const val = btn.dataset.days;
    els.e_nextFollowUpDate.value = val === "clear" ? "" : addDaysToIsoDate(Number(val));
  });
});

function ensureStageInModal(stage) {
  const target = stage || "Not Started";
  const exists = Array.from(els.e_outreachStage.options).some((o) => o.value === target);
  if (!exists) {
    const opt = document.createElement("option");
    opt.value = target;
    opt.textContent = target;
    els.e_outreachStage.appendChild(opt);
  }
  els.e_outreachStage.value = target;
}

function openAddModal() {
  editingId = null;
  els.modalTitle.textContent = "Add New Lead";
  els.saveModalBtn.textContent = "Add Lead";
  els.e_fullName.value = "";
  els.e_email.value = "";
  ensureStageInModal(getStagesList()[0] || "Not Started");
  els.e_nextFollowUpDate.value = "";
  els.e_company.value = "";
  els.e_title.value = "";
  els.e_phone.value = "";
  els.e_location.value = "";
  els.e_linkedinUrl.value = "";
  els.e_websiteUrl.value = "";
  els.e_note.value = "";
  els.editDialog.showModal();
}

function openEditModal(item) {
  editingId = item.id;
  els.modalTitle.textContent = "Edit Saved Lead";
  els.saveModalBtn.textContent = "Save Changes";
  els.e_fullName.value = item.fullName || "";
  els.e_email.value = item.email || "";
  ensureStageInModal(item.outreachStage || "Not Started");
  els.e_nextFollowUpDate.value = item.nextFollowUpDate || "";
  els.e_company.value = item.company || "";
  els.e_title.value = item.title || "";
  els.e_phone.value = item.phone || "";
  els.e_location.value = item.location || "";
  els.e_linkedinUrl.value = item.linkedinUrl || "";
  els.e_websiteUrl.value = item.websiteUrl || "";
  els.e_note.value = item.note || "";
  els.editDialog.showModal();
}

const closeModal = () => {
  editingId = null;
  els.editDialog.close();
};
els.closeModalBtn.addEventListener("click", closeModal);
els.cancelModalBtn.addEventListener("click", closeModal);

els.editForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const fullName = els.e_fullName.value.trim();
  if (!fullName) return;
  const parts = fullName.split(/\s+/).filter(Boolean);
  const payload = {
    fullName,
    firstName: parts[0] || "",
    lastName: parts.slice(1).join(" "),
    email: els.e_email.value.trim(),
    outreachStage: els.e_outreachStage.value || "Not Started",
    nextFollowUpDate: els.e_nextFollowUpDate.value.trim(),
    company: els.e_company.value.trim(),
    title: els.e_title.value.trim(),
    phone: els.e_phone.value.trim(),
    location: els.e_location.value.trim(),
    linkedinUrl: els.e_linkedinUrl.value.trim(),
    websiteUrl: els.e_websiteUrl.value.trim(),
    note: els.e_note.value.trim()
  };

  if (editingId) {
    settings.localLeads = await updateLocalLead(editingId, payload);
    closeModal();
    render();
    showStatus("Lead updated.", "success");
  } else {
    const { localLeads } = await saveLocalLead({
      ...payload,
      sourceType: payload.linkedinUrl ? "LinkedIn" : "Manual Entry",
      syncedToClickUp: false
    });
    settings.localLeads = localLeads;
    closeModal();
    render();
    showStatus("Lead added to Mini CRM.", "success");
  }
});

function showStatus(msg, type = "info") {
  els.statusBanner.className = `status-box ${type}`;
  els.statusBanner.textContent = msg;
  els.statusBanner.classList.remove("hidden");
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

init();
