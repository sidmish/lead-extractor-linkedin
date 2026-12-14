import {
  getSettings,
  updateLocalLead,
  deleteLocalLead,
  clearLocalLeads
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
  openSettingsBtn: document.getElementById("openSettingsBtn"),
  copyCsvBtn: document.getElementById("copyCsvBtn"),
  downloadCsvBtn: document.getElementById("downloadCsvBtn"),
  statusBanner: document.getElementById("statusBanner"),
  searchInput: document.getElementById("searchInput"),
  sourceFilter: document.getElementById("sourceFilter"),
  syncFilter: document.getElementById("syncFilter"),
  pushSelectedBtn: document.getElementById("pushSelectedBtn"),
  deleteSelectedBtn: document.getElementById("deleteSelectedBtn"),
  clearAllBtn: document.getElementById("clearAllBtn"),
  selectAllCheckbox: document.getElementById("selectAllCheckbox"),
  leadsBody: document.getElementById("leadsBody"),
  emptyState: document.getElementById("emptyState"),
  // Edit dialog
  editDialog: document.getElementById("editDialog"),
  editForm: document.getElementById("editForm"),
  closeModalBtn: document.getElementById("closeModalBtn"),
  cancelModalBtn: document.getElementById("cancelModalBtn"),
  e_fullName: document.getElementById("e_fullName"),
  e_email: document.getElementById("e_email"),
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

async function init() {
  settings = await getSettings();
  render();
}

chrome.storage.onChanged.addListener(async (changes, area) => {
  if (area === "local") {
    settings = await getSettings();
    render();
  }
});

els.openSettingsBtn.addEventListener("click", () => {
  chrome.runtime.openOptionsPage();
});

function getFilteredLeads() {
  const all = settings?.localLeads || [];
  const q = els.searchInput.value.trim().toLowerCase();
  const src = els.sourceFilter.value;
  const sync = els.syncFilter.value;

  return all.filter((item) => {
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

function render() {
  const all = settings?.localLeads || [];
  const filtered = getFilteredLeads();
  const clickupReady = Boolean(settings?.clickupToken?.trim() && settings?.clickupListId?.trim());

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

  els.leadsBody.innerHTML = "";
  els.emptyState.classList.toggle("hidden", filtered.length > 0);

  for (const item of filtered) {
    const tr = document.createElement("tr");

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

// Edit Modal
function openEditModal(item) {
  editingId = item.id;
  els.e_fullName.value = item.fullName || "";
  els.e_email.value = item.email || "";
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
  if (!editingId) return;
  const fullName = els.e_fullName.value.trim();
  if (!fullName) return;
  const parts = fullName.split(/\s+/).filter(Boolean);

  settings.localLeads = await updateLocalLead(editingId, {
    fullName,
    firstName: parts[0] || "",
    lastName: parts.slice(1).join(" "),
    email: els.e_email.value.trim(),
    company: els.e_company.value.trim(),
    title: els.e_title.value.trim(),
    phone: els.e_phone.value.trim(),
    location: els.e_location.value.trim(),
    linkedinUrl: els.e_linkedinUrl.value.trim(),
    websiteUrl: els.e_websiteUrl.value.trim(),
    note: els.e_note.value.trim()
  });

  closeModal();
  render();
  showStatus("Lead updated.", "success");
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
