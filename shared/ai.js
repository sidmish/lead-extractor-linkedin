export function renderTemplate(templateBody, lead, options = {}) {
  if (!templateBody) return "";
  const fullName = (lead.fullName || "").trim();
  const firstName = (lead.firstName || fullName.split(/\s+/)[0] || "there").trim();
  const lastName = (lead.lastName || fullName.split(/\s+/).slice(1).join(" ") || "").trim();
  const senderName = (options.senderName || "").trim() || "[Your Name]";

  const vars = {
    firstName,
    lastName,
    fullName: fullName || firstName,
    company: (lead.company || "your team").trim(),
    title: (lead.title || "").trim(),
    headline: (lead.title || "").trim(),
    location: (lead.location || "").trim(),
    email: (lead.email || "").trim(),
    linkedinUrl: (lead.linkedinUrl || "").trim(),
    websiteUrl: (lead.websiteUrl || "").trim(),
    about: (lead.about || "").trim().slice(0, 400),
    senderName
  };

  let output = templateBody;
  for (const [key, value] of Object.entries(vars)) {
    const regex = new RegExp(`\\{\\{\\s*${key}\\s*\\}\\}`, "gi");
    output = output.replace(regex, value);
  }
  return output.replace(/[ \t]+\n/g, "\n").trim();
}

export async function checkBuiltInAIAvailability() {
  // Modern Chrome Prompt API: global LanguageModel
  if (typeof globalThis.LanguageModel !== "undefined") {
    try {
      const status = await globalThis.LanguageModel.availability();
      const normalized = normalizeAvailability(status);
      return {
        supported: normalized !== "unavailable",
        status: normalized,
        rawStatus: status,
        api: "LanguageModel"
      };
    } catch (err) {
      return {
        supported: false,
        status: "unavailable",
        rawStatus: err.message,
        api: "LanguageModel"
      };
    }
  }

  // Legacy Chrome Prompt API: self.ai.languageModel
  if (globalThis.ai?.languageModel) {
    try {
      const caps = await globalThis.ai.languageModel.capabilities();
      const normalized = normalizeAvailability(caps?.available);
      return {
        supported: normalized !== "unavailable",
        status: normalized,
        rawStatus: caps?.available || "no",
        api: "ai.languageModel"
      };
    } catch (err) {
      return {
        supported: false,
        status: "unavailable",
        rawStatus: err.message,
        api: "ai.languageModel"
      };
    }
  }

  return {
    supported: false,
    status: "unavailable",
    rawStatus: "Prompt API not exposed in this Chrome version",
    api: null
  };
}

function normalizeAvailability(status) {
  if (!status) return "unavailable";
  const s = String(status).toLowerCase();
  if (s === "available" || s === "readily") return "available";
  if (s === "downloadable" || s === "after-download") return "downloadable";
  if (s === "downloading") return "downloading";
  return "unavailable";
}

function buildLeadPrompt({ lead, goal, tone, customInstruction, extraContext, senderName }) {
  const parts = [
    `Draft a personalized LinkedIn message for the following lead.`,
    `Goal: ${goal || "Start a genuine conversation / intro"}`,
    `Tone: ${tone || "Warm, concise, and natural"}`
  ];

  if (customInstruction?.trim()) {
    parts.push(`Specific instructions: ${customInstruction.trim()}`);
  }
  if (extraContext?.trim()) {
    parts.push(`Context / what I offer: ${extraContext.trim()}`);
  }
  if (senderName?.trim()) {
    parts.push(`Sender Name (use for sign-off if appropriate): ${senderName.trim()}`);
  }

  parts.push(
    "",
    "Lead Profile Details:",
    `- Name: ${lead.fullName || "Unknown"}`,
    `- Headline / Role: ${lead.title || "N/A"}`,
    `- Company: ${lead.company || "N/A"}`,
    `- Location: ${lead.location || "N/A"}`,
    lead.outreachStage && lead.outreachStage !== "Not Started"
      ? `- Current Outreach Stage: ${lead.outreachStage}`
      : "",
    lead.nextFollowUpDate ? `- Next Follow-Up Date: ${lead.nextFollowUpDate}` : "",
    `- About / Bio: ${(lead.about || "N/A").slice(0, 600)}`,
    lead.note ? `- My Note: ${lead.note}` : "",
    "",
    "Rules:",
    "- Output ONLY the message text ready to copy/send (no subject line unless relevant, no quotes around the message, no meta-commentary).",
    "- Keep it concise (50-95 words) and reference a real detail from their profile if available."
  );

  return parts.filter(Boolean).join("\n");
}

export async function generateAIDraft({
  lead,
  goal,
  tone,
  customInstruction,
  extraContext,
  senderName,
  systemPrompt,
  geminiFallbackKey,
  onProgress
}) {
  const userPrompt = buildLeadPrompt({
    lead,
    goal,
    tone,
    customInstruction,
    extraContext,
    senderName
  });

  const sysText =
    systemPrompt ||
    "You are a concise, thoughtful B2B outreach writer. Write natural, human LinkedIn messages without clichés.";

  const avail = await checkBuiltInAIAvailability();

  if (avail.supported && avail.api === "LanguageModel") {
    let session;
    try {
      session = await globalThis.LanguageModel.create({
        initialPrompts: [{ role: "system", content: sysText }],
        monitor(m) {
          m.addEventListener("downloadprogress", (e) => {
            if (typeof onProgress === "function" && e.total) {
              onProgress(Math.round((e.loaded / e.total) * 100));
            }
          });
        }
      });
      const text = await session.prompt(userPrompt);
      return { text: (text || "").trim(), provider: "Chrome Built-in AI (Gemini Nano)" };
    } finally {
      if (session?.destroy) session.destroy();
    }
  }

  if (avail.supported && avail.api === "ai.languageModel") {
    let session;
    try {
      session = await globalThis.ai.languageModel.create({
        systemPrompt: sysText,
        monitor(m) {
          m.addEventListener("downloadprogress", (e) => {
            if (typeof onProgress === "function" && e.total) {
              onProgress(Math.round((e.loaded / e.total) * 100));
            }
          });
        }
      });
      const text = await session.prompt(userPrompt);
      return { text: (text || "").trim(), provider: "Chrome Built-in AI" };
    } finally {
      if (session?.destroy) session.destroy();
    }
  }

  // Optional fallback if user added a Gemini API key in Settings
  if (geminiFallbackKey && geminiFallbackKey.trim()) {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(
        geminiFallbackKey.trim()
      )}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sysText }] },
          contents: [{ role: "user", parts: [{ text: userPrompt }] }]
        })
      }
    );
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data?.error?.message || `Gemini API error (${res.status})`);
    }
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text || "";
    return { text: text.trim(), provider: "Gemini API (Fallback)" };
  }

  throw new Error(
    "Chrome Built-in AI (Gemini Nano) is currently unavailable on this browser. You can use your Templates tab, enable Chrome's Prompt API flag (chrome://flags/#prompt-api-for-gemini-nano), or add an optional Gemini API key in Settings."
  );
}
