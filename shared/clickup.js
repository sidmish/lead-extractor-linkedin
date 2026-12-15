const CLICKUP_BASE = "https://api.clickup.com/api/v2";

async function clickupRequest(token, path, { method = "GET", body } = {}) {
  if (!token || !token.trim()) {
    throw new Error("ClickUp Personal API Token is not configured. Open Settings to add it.");
  }

  const headers = {
    Authorization: token.trim(),
    "Content-Type": "application/json"
  };

  const response = await fetch(`${CLICKUP_BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined
  });

  const text = await response.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch {
    data = { raw: text };
  }

  if (!response.ok) {
    const msg = data?.err || data?.error || data?.message || `HTTP ${response.status}`;
    throw new Error(`ClickUp API error (${response.status}): ${msg}`);
  }

  return data;
}

export async function getWorkspaces(token) {
  const data = await clickupRequest(token, "/team");
  return data.teams || [];
}

export async function getSpaces(token, teamId) {
  const data = await clickupRequest(token, `/team/${encodeURIComponent(teamId)}/space?archived=false`);
  return data.spaces || [];
}

export async function getFolders(token, spaceId) {
  const data = await clickupRequest(token, `/space/${encodeURIComponent(spaceId)}/folder?archived=false`);
  return data.folders || [];
}

export async function getFolderlessLists(token, spaceId) {
  const data = await clickupRequest(token, `/space/${encodeURIComponent(spaceId)}/list?archived=false`);
  return data.lists || [];
}

export async function getFolderLists(token, folderId) {
  const data = await clickupRequest(token, `/folder/${encodeURIComponent(folderId)}/list?archived=false`);
  return data.lists || [];
}

export async function getListDetails(token, listId) {
  return clickupRequest(token, `/list/${encodeURIComponent(listId)}`);
}

export async function getListFields(token, listId) {
  const data = await clickupRequest(token, `/list/${encodeURIComponent(listId)}/field`);
  return data.fields || [];
}

export async function getListTasks(token, listId, page = 0) {
  const data = await clickupRequest(
    token,
    `/list/${encodeURIComponent(listId)}/task?archived=false&include_closed=true&page=${page}`
  );
  return data.tasks || [];
}

export function normalizeUrlForMatch(url) {
  if (!url) return "";
  try {
    const u = new URL(url.startsWith("http") ? url : `https://${url}`);
    const host = u.hostname.replace(/^www\./i, "").toLowerCase();
    const path = u.pathname.replace(/\/+$/, "").toLowerCase();
    return `${host}${path}`;
  } catch {
    return String(url).trim().toLowerCase().replace(/\/+$/, "");
  }
}

function extractTaskTextValues(task) {
  const vals = [task.name || "", task.text_content || "", task.description || ""];
  for (const cf of task.custom_fields || []) {
    if (typeof cf.value === "string") {
      vals.push(cf.value);
    } else if (cf.value && typeof cf.value === "object") {
      vals.push(JSON.stringify(cf.value));
    }
  }
  return vals.join(" \n ").toLowerCase();
}

export async function findDuplicateLeads(token, listId, { email, linkedinUrl, websiteUrl }) {
  const cleanEmail = (email || "").trim().toLowerCase();
  const normLinkedin = normalizeUrlForMatch(linkedinUrl);
  const normWebsite = normalizeUrlForMatch(websiteUrl);

  if (!cleanEmail && !normLinkedin && !normWebsite) return [];

  const tasks = await getListTasks(token, listId, 0);
  const matches = [];

  for (const task of tasks) {
    const blob = extractTaskTextValues(task);
    const reasons = [];

    if (cleanEmail && blob.includes(cleanEmail)) {
      reasons.push(`Email (${cleanEmail})`);
    }
    if (normLinkedin && normLinkedin.includes("linkedin.com/in/") && blob.includes(normLinkedin)) {
      reasons.push("LinkedIn URL");
    }
    if (!normLinkedin && normWebsite && blob.includes(normWebsite)) {
      reasons.push("Website URL");
    }

    if (reasons.length > 0) {
      matches.push({
        id: task.id,
        name: task.name,
        url: task.url,
        status: task.status?.status || "",
        reasons
      });
    }
  }

  return matches;
}

export function formatCustomFieldValue(fieldSchema, rawValue) {
  if (rawValue === undefined || rawValue === null) return undefined;
  const type = fieldSchema.type;

  if (type === "checkbox") {
    if (typeof rawValue === "boolean") return rawValue;
    const s = String(rawValue).trim().toLowerCase();
    if (!s) return undefined;
    return s === "true" || s === "1" || s === "yes";
  }

  const str = String(rawValue).trim();
  if (!str) return undefined;

  switch (type) {
    case "number":
    case "currency": {
      const n = Number(str.replace(/[^0-9.-]/g, ""));
      return Number.isFinite(n) ? n : undefined;
    }
    case "date": {
      const ms = Date.parse(str);
      return Number.isFinite(ms) ? ms : undefined;
    }
    case "drop_down": {
      const options = fieldSchema.type_config?.options || [];
      const found = options.find(
        (o) =>
          o.id === str ||
          String(o.orderindex) === str ||
          o.name?.toLowerCase() === str.toLowerCase()
      );
      return found ? found.id : str;
    }
    case "labels": {
      if (Array.isArray(rawValue)) return rawValue;
      const options = fieldSchema.type_config?.options || [];
      const parts = str.split(",").map((p) => p.trim()).filter(Boolean);
      const ids = parts
        .map((part) => {
          const found = options.find(
            (o) => o.id === part || o.label?.toLowerCase() === part.toLowerCase()
          );
          return found ? found.id : part;
        })
        .filter(Boolean);
      return ids.length > 0 ? ids : undefined;
    }
    case "url": {
      return /^https?:\/\//i.test(str) ? str : `https://${str}`;
    }
    case "phone": {
      // ClickUp phone fields expect E.164 or clean phone string
      const cleaned = str.replace(/[^\d+]/g, "");
      return cleaned || undefined;
    }
    default:
      return str;
  }
}

export async function createLeadTask(token, listId, { name, markdownDescription, customFields }) {
  const payload = {
    name: name.trim(),
    markdown_description: markdownDescription || ""
  };

  if (Array.isArray(customFields) && customFields.length > 0) {
    payload.custom_fields = customFields;
  }

  return clickupRequest(token, `/list/${encodeURIComponent(listId)}/task`, {
    method: "POST",
    body: payload
  });
}

export async function addTaskComment(token, taskId, commentText) {
  return clickupRequest(token, `/task/${encodeURIComponent(taskId)}/comment`, {
    method: "POST",
    body: {
      comment_text: commentText,
      notify_all: false
    }
  });
}

export function buildMarkdownDescription(lead) {
  const lines = [];
  if (lead.sourceType) lines.push(`**Source:** ${lead.sourceType}`);
  if (lead.outreachStage) lines.push(`**Outreach Stage:** ${lead.outreachStage}`);
  if (lead.nextFollowUpDate) lines.push(`**Next Follow-Up:** ${lead.nextFollowUpDate}`);
  if (lead.title) lines.push(`**Role / Headline:** ${lead.title}`);
  if (lead.company) lines.push(`**Company / Site:** ${lead.company}`);
  if (lead.education) lines.push(`**Education:** ${lead.education}`);
  if (lead.email) lines.push(`**Email:** ${lead.email}`);
  if (lead.allEmails && lead.allEmails !== lead.email) lines.push(`**All Emails:** ${lead.allEmails}`);
  if (lead.phone) lines.push(`**Phone:** ${lead.phone}`);
  if (lead.location) lines.push(`**Location:** ${lead.location}`);
  if (lead.followers) lines.push(`**Followers / Connections:** ${lead.followers}`);
  if (lead.connectionDegree) lines.push(`**Connection Degree:** ${lead.connectionDegree}`);
  if (lead.linkedinUrl) lines.push(`**LinkedIn:** ${lead.linkedinUrl}`);
  if (lead.websiteUrl) {
    const label = lead.websiteLabel ? ` (${lead.websiteLabel})` : "";
    lines.push(`**Website / Page URL:** ${lead.websiteUrl}${label}`);
  }
  if (lead.socialLinks) lines.push(`**Social Links:** ${lead.socialLinks}`);
  if (lead.lastPostDate) lines.push(`**Last Post:** ${lead.lastPostDate}`);
  if (lead.lastPostSnippet) lines.push(`**Last Post Snippet:** ${lead.lastPostSnippet}`);
  if (lead.volunteering) lines.push(`**Volunteering:** ${lead.volunteering}`);
  if (lead.isVerified) lines.push(`**Verified:** ${lead.isVerified}`);
  if (lead.isPremium) lines.push(`**Premium:** ${lead.isPremium}`);
  if (lead.memberId) lines.push(`**Member ID:** ${lead.memberId}`);
  if (lead.experienceSummary) {
    lines.push("", "### Experience", lead.experienceSummary);
  }
  if (lead.about) {
    lines.push("", "### Summary / About", lead.about);
  }
  return lines.join("\n");
}
