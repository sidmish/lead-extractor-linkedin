# LeadBridge — LinkedIn Lead Extractor, Quick-Add & Mini CRM

> **About:** A privacy-first Chrome Side Panel extension to capture leads from LinkedIn profiles, search feeds, hovercards, and websites—track LinkedIn outreach stages & follow-up reminders in a built-in Mini CRM (with Table & Pipeline Kanban views), draft AI/template messages, export CSV, or sync directly to ClickUp.

---

## Screenshots

### 1. One-Click `+ Add Lead` on LinkedIn Feeds & Side Panel Outreach Tracker
![LinkedIn Feed Quick Add and Side Panel](docs/screenshots/linkedin-feed-sidepanel.jpg)

### 2. Mini CRM — Table View (Inline Stages, Follow-Ups & CSV)
![Mini CRM Table View](docs/screenshots/mini-crm-table.jpg)

### 3. Mini CRM — Pipeline Kanban Board
![Mini CRM Pipeline Kanban Board](docs/screenshots/mini-crm-pipeline.jpg)

---

## Features

- **LinkedIn Profile & Web Extraction:** Extracts structured details from `linkedin.com/in/...` profiles (name, role, company, education, location, followers, connection degree, about, experience, contact info) or emails, phone numbers, social links, and metadata from any webpage.
- **One-Click `+ Add Lead` on LinkedIn Feeds & Hovercards:** Adds a **`+ Add Lead`** button directly beside `+ Follow` / `...` on LinkedIn feed & search post cards (e.g. `linkedin.com/search/results/content/...`) and inside **profile hovercards**. Automatically extracts post snippets, emails, headlines, company, education, and followers, merges hovercard + post data, and marks saved contacts as **`✓ Added`**.
- **Outreach Stage Dropdown & Follow-Up Scheduler:** Track exactly where you are with each prospect (`Not Started`, `Liked Post`, `Commented on Post`, `Connection Request Sent`, `Connection Note Sent`, `Connected`, `Inline Message Sent`, `Follow-Up Sent`, `Replied / In Conversation`, `Meeting Booked`, `Won / Client`, `Not Interested` — fully customizable in **Settings**) and schedule follow-up dates with quick presets (`Today`, `+1d`, `+3d`, `+7d`). Revisiting a saved profile auto-loads their existing CRM stage and note so you can update in place.
- **Built-in Mini CRM (Side Panel + Full View):**
  - **Side Panel `CRM` Tab:** Shows live **Overdue + Due Today** badge counts, urgency filters (`Due & Overdue`, `Overdue`, `Today`, `Upcoming`, `All`), inline stage & follow-up date editing, `+3d` / `+7d` snooze, `✓ Done`, and 1-click jump to **Draft**.
  - **Full Mini CRM Page (`📊 CRM`):** Clickable KPI summary cards (**Overdue**, **Due Today**, **Upcoming**, **Active Outreach**, **Total Leads**), a **Table View** with inline stage & date pickers, a drag-and-drop **Pipeline Kanban Board**, manual **`+ Add Lead`** modal, and CSV export.
- **Local Storage + CSV Export (Default):** Save leads directly in your browser—no account or API key required. Search, filter, edit, and export to `.csv` (including outreach stage, follow-up date, and last touch date) anytime.
- **Optional ClickUp Sync:** Connect your ClickUp Personal API Token, auto-match or map ClickUp List custom fields (including Outreach Stage and Follow-Up Date), and create tasks with notes posted as task comments.
- **Outreach Drafting:** Fill customizable message templates (with `{{firstName}}`, `{{company}}`, `{{senderName}}`, etc.) or generate personalized drafts with **Chrome Built-in AI (Gemini Nano)** (with an optional Gemini API key fallback), then copy or insert directly into an open LinkedIn message box.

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
   - Under **LinkedIn Outreach Templates**, enter **Your Name / Sign-off**. This automatically fills `{{senderName}}` in templates and signs off AI-drafted messages.
2. **Customize Outreach Stages (Optional):**
   - Under **LinkedIn Outreach Stages (Mini CRM)**, edit or reorder the stages (one per line) to match your workflow.
3. **Choose Storage Mode:**
   - **Store Locally (Browser Storage & CSV)** *(default)*: Works out of the box with zero configuration.
   - **Sync to ClickUp**: Paste your ClickUp Personal API Token (`pk_...` from **ClickUp Avatar → Settings → Apps → API Token**), click **Load Workspaces**, select your **Workspace → Space → List**, click **Fetch List Custom Fields**, then **Auto-Match by Name**.
4. Click **Save Settings**.

---

## Using LeadBridge

### Option A: Quick-Add While Browsing LinkedIn Feeds & Search
1. Search LinkedIn (e.g. `"life coach"` → **Posts** → **Latest**) or browse your feed.
2. Hover over a person's profile picture/name to view their hovercard, or look at the top-right of any post card.
3. Click **`+ Add Lead`** to extract and save their details immediately—click **`Edit / Stage`** on the toast to set their outreach stage and next follow-up date.

### Option B: Extract & Manage from the Side Panel
1. Open any **LinkedIn profile** *(tip: open the "Contact info" modal first if you want visible email/website details)* or **any website**.
2. Click the **LeadBridge** toolbar icon to open the Side Panel and auto-scan the page.
3. Verify or edit extracted fields, select an **Outreach Stage** and **Next Follow-Up** date, and add an optional **Custom Note**.
4. Click **Save** (or **Update Lead** / **Save to ClickUp**).
5. Use the **CRM** tab in the Side Panel or click **📊 CRM** to work through overdue & due-today follow-ups in the **Table** or **Pipeline Board** view, or **Download CSV**.
6. Switch to the **Draft** tab to fill a template or click **✨ Generate AI Draft**, then **Copy Message** or **Insert in LinkedIn**.

---

## Chrome Built-in AI (Gemini Nano) Setup

LeadBridge uses Chrome's on-device `LanguageModel` Prompt API when available—no API key needed:

- **Gemini Nano Ready:** Works immediately.
- **Ready (Downloads on click):** Clicking **✨ Generate AI Draft** downloads the on-device model automatically.
- **Unavailable:** Either enable `chrome://flags/#prompt-api-for-gemini-nano`, restart Chrome, and check `chrome://components` (*Optimization Guide On Device Model*), **or** use **My Templates**, **or** optionally add your own Gemini API key in **Settings**.

---

## Privacy & Data Handling

- **100% client-side:** LeadBridge has no backend server and collects no analytics or telemetry.
- **Local storage:** Saved leads, outreach stages, follow-up dates, templates, and any API tokens you provide stay in `chrome.storage.local` on your own browser.
- **Direct requests only:** Network calls are made only to `api.clickup.com` (if you enable ClickUp sync) or `generativelanguage.googleapis.com` (only if you enter an optional fallback Gemini API key).

## Disclaimer

This project is provided for personal productivity and educational purposes under the [MIT License](LICENSE). Always respect the Terms of Service and privacy policies of the websites you visit, including LinkedIn.
