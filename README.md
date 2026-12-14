# LeadBridge — LinkedIn & Web Lead Extractor

A lightweight, privacy-friendly Manifest V3 Chrome Side Panel extension to capture leads from **LinkedIn profiles** and **websites**, draft outreach messages, and save leads **locally (CSV)** or directly to **ClickUp**.

## Features

- **LinkedIn & Web Extraction:** Extracts profile details from `linkedin.com/in/...` pages (name, role, company, education, location, followers, about, experience, contact info) or emails, phone numbers, social links, and metadata from any webpage.
- **Cross-Check Before Saving:** Review, edit, pick from multiple discovered emails, detect duplicates, and add a custom note.
- **Local Storage + CSV Export (Default):** Save leads directly in your browser—no account or API key required. Search, filter, edit, and export to `.csv` anytime from the **Saved Leads & CSV Viewer**.
- **Optional ClickUp Sync:** Connect your ClickUp Personal API Token, map ClickUp List custom fields, and create tasks with notes posted as task comments.
- **Outreach Drafting:** Fill customizable message templates (with `{{firstName}}`, `{{company}}`, `{{senderName}}`, etc.) or draft messages with **Chrome Built-in AI (Gemini Nano)** (with an optional Gemini API key fallback), then copy or insert directly into an open LinkedIn message box.

---

## Quick Start (Install in Chrome)

1. **Get the code:**
   - Click **Code → Download ZIP** on GitHub and unzip it, **or** clone the repository:
     ```bash
     git clone https://github.com/sidmish/lead-extractor-linkedin.git
     ```
2. **Load into Chrome:**
   - Open Chrome and go to `chrome://extensions`
   - Turn **Developer mode** ON (top right)
   - Click **Load unpacked** and select the downloaded/cloned project folder (the folder containing `manifest.json`)
3. **Pin the extension:**
   - Click the puzzle icon in Chrome's toolbar and pin **LeadBridge** for quick access.

---

## First-Time Setup (Optional, 1 Minute)

Click the **⚙ Settings** button in the LeadBridge Side Panel (or right-click the extension icon → **Options**):

1. **Your Name / Sign-off (for Templates & AI):**
   - Under **4. LinkedIn Outreach Templates**, enter **Your Name / Sign-off**. This automatically fills `{{senderName}}` in templates and signs off AI-drafted messages.
2. **Choose Storage Mode:**
   - **Store Locally (Browser Storage & CSV)** *(default)*: Works out of the box with zero configuration.
   - **Sync to ClickUp**: Paste your ClickUp Personal API Token (`pk_...` from **ClickUp Avatar → Settings → Apps → API Token**), click **Load Workspaces**, select your **Workspace → Space → List**, click **Fetch List Custom Fields**, then **Auto-Match by Name**.
3. Click **Save Settings**.

---

## Using LeadBridge

1. Open any **LinkedIn profile** *(tip: open the "Contact info" modal first if you want visible email/website details)* or **any website**.
2. Click the **LeadBridge** toolbar icon to open the Side Panel and auto-scan the page.
3. Verify or edit extracted fields, choose an email chip if multiple emails were found, and add an optional **Custom Note**.
4. Click **Save** (or **Save to ClickUp** if ClickUp mode is enabled).
5. Open the **Saved** tab or click **📊 CSV** to view, edit, push local leads to ClickUp, or **Download CSV**.
6. Switch to the **Draft Message** tab to fill a template or click **✨ Generate AI Draft**, then **Copy Message** or **Insert in LinkedIn**.

---

## Chrome Built-in AI (Gemini Nano) Setup

LeadBridge uses Chrome's on-device `LanguageModel` Prompt API when available—no API key needed:

- **Gemini Nano Ready:** Works immediately.
- **Ready (Downloads on click):** Clicking **✨ Generate AI Draft** downloads the on-device model automatically.
- **Unavailable:** Either enable `chrome://flags/#prompt-api-for-gemini-nano`, restart Chrome, and check `chrome://components` (*Optimization Guide On Device Model*), **or** use **My Templates**, **or** optionally add your own Gemini API key in **Settings**.

---

## Privacy & Data Handling

- **100% client-side:** LeadBridge has no backend server and collects no analytics or telemetry.
- **Local storage:** Saved leads, templates, and any API tokens you provide stay in `chrome.storage.local` on your own browser.
- **Direct requests only:** Network calls are made only to `api.clickup.com` (if you enable ClickUp sync) or `generativelanguage.googleapis.com` (only if you enter an optional fallback Gemini API key).

## Disclaimer

This project is provided for personal productivity and educational purposes under the [MIT License](LICENSE). Always respect the Terms of Service and privacy policies of the websites you visit, including LinkedIn.
