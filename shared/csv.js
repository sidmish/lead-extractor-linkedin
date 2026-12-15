const CSV_COLUMNS = [
  { key: "fullName", label: "Full Name" },
  { key: "firstName", label: "First Name" },
  { key: "lastName", label: "Last Name" },
  { key: "email", label: "Email" },
  { key: "allEmails", label: "All Emails" },
  { key: "phone", label: "Phone" },
  { key: "company", label: "Company / Site" },
  { key: "title", label: "Role / Headline" },
  { key: "outreachStage", label: "Outreach Stage" },
  { key: "nextFollowUpDate", label: "Next Follow-Up Date" },
  { key: "lastContactedAt", label: "Last Touch Date" },
  { key: "education", label: "Education" },
  { key: "location", label: "Location" },
  { key: "followers", label: "Followers / Connections" },
  { key: "connectionDegree", label: "Connection Degree" },
  { key: "linkedinUrl", label: "LinkedIn URL" },
  { key: "websiteUrl", label: "Website / Page URL" },
  { key: "websiteLabel", label: "Website / CTA Label" },
  { key: "socialLinks", label: "Social Links" },
  { key: "sourceType", label: "Source" },
  { key: "lastPostDate", label: "Last Post Date" },
  { key: "lastPostSnippet", label: "Last Post Snippet" },
  { key: "experienceSummary", label: "Experience Summary" },
  { key: "volunteering", label: "Volunteering Causes" },
  { key: "isVerified", label: "Verified" },
  { key: "isPremium", label: "Premium" },
  { key: "hasPronunciation", label: "Name Pronunciation" },
  { key: "memberId", label: "LinkedIn Member ID" },
  { key: "profilePhotoUrl", label: "Profile Photo / OG Image URL" },
  { key: "coverPhotoUrl", label: "Cover Photo URL" },
  { key: "pageTitle", label: "Page Title" },
  { key: "note", label: "Custom Note" },
  { key: "about", label: "About / Summary" },
  { key: "syncedToClickUp", label: "Synced to ClickUp" },
  { key: "clickupUrl", label: "ClickUp Task URL" },
  { key: "createdAt", label: "Saved At" }
];

function escapeCsvCell(value) {
  if (value === null || value === undefined) return "";
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildLeadsCsv(leads) {
  const header = CSV_COLUMNS.map((c) => escapeCsvCell(c.label)).join(",");
  const rows = (leads || []).map((lead) =>
    CSV_COLUMNS.map((col) => {
      const val = col.key === "syncedToClickUp"
        ? (lead.syncedToClickUp ? "Yes" : "No")
        : lead[col.key];
      return escapeCsvCell(val);
    }).join(",")
  );
  // Prepend UTF-8 BOM so Excel preserves emojis/accents cleanly
  return "\uFEFF" + [header, ...rows].join("\r\n");
}

export function downloadLeadsCsv(leads, filename) {
  const csvContent = buildLeadsCsv(leads);
  const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const dateStamp = new Date().toISOString().slice(0, 10);
  a.href = url;
  a.download = filename || `leadbridge-leads-${dateStamp}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
