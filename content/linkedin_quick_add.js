(() => {
  if (window.__leadBridgeQuickAddInit) return;
  window.__leadBridgeQuickAddInit = true;

  const hovercardCache = new Map(); // normalizedLinkedinUrl -> extracted object
  const savedUrls = new Set(); // normalizedLinkedinUrl set from storage
  let lastHovered = { url: "", postEl: null, ts: 0 };
  let toastTimer = null;

  const cleanStr = (s) => (s ? String(s).replace(/\s+/g, " ").trim() : "");
  const cleanText = (el) => (el ? cleanStr(el.innerText || el.textContent || "") : "");

  const normalizeLinkedInUrl = (rawUrl) => {
    if (!rawUrl) return "";
    try {
      const u = new URL(rawUrl, window.location.origin);
      const personMatch = u.pathname.match(/\/in\/([^/?#]+)/i);
      if (personMatch) {
        return `https://www.linkedin.com/in/${decodeURIComponent(personMatch[1]).toLowerCase()}/`;
      }
      const companyMatch = u.pathname.match(/\/company\/([^/?#]+)/i);
      if (companyMatch) {
        return `https://www.linkedin.com/company/${decodeURIComponent(companyMatch[1]).toLowerCase()}/`;
      }
      return "";
    } catch {
      return "";
    }
  };

  const unwrapLinkedInSafetyUrl = (href) => {
    if (!href) return "";
    try {
      const u = new URL(href, window.location.origin);
      if (u.hostname.includes("linkedin.com") && u.pathname.includes("/safety/go")) {
        const target = u.searchParams.get("url");
        if (target) return target;
      }
      if (!u.hostname.includes("linkedin.com") && /^https?:$/i.test(u.protocol)) {
        return u.href;
      }
    } catch {
      // ignore
    }
    return "";
  };

  const cleanAuthorName = (raw) => {
    let s = cleanStr(raw);
    if (!s) return "";
    s = s
      .replace(/^View\s+/i, "")
      .replace(/['’]s\s+profile$/i, "")
      .replace(/\s+\bVerified\s+Profile\b.*$/i, "")
      .replace(/\s*[•·]\s*(1st|2nd|3rd\+?|\d+\+?)\b.*$/i, "")
      .replace(/\s*\b(Verified|LinkedIn\s*Premium|is\s+reachable)\b.*$/i, "")
      .trim();
    const words = s.split(/\s+/);
    if (words.length >= 2 && words.length % 2 === 0) {
      const half = words.length / 2;
      const firstHalf = words.slice(0, half).join(" ");
      const secondHalf = words.slice(half).join(" ");
      if (firstHalf.toLowerCase() === secondHalf.toLowerCase()) {
        s = firstHalf;
      }
    }
    return s;
  };

  const inferCompanyFromRole = (text) => {
    const s = cleanStr(text);
    if (!s) return "";
    const m = s.match(/\b(?:at|@)\s+([^|,•·\n]+)$/i) || s.match(/\b(?:at|@)\s+([^|,•·\n]+)/i);
    if (m) {
      return cleanStr(m[1]).replace(/\s*\+\s*\d+\s+more$/i, "");
    }
    return "";
  };

  const extractEmailsFromText = (text) => {
    const regex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
    const found = new Set();
    for (const m of String(text || "").match(regex) || []) {
      if (!/\.(png|jpe?g|gif|svg|webp)$/i.test(m)) {
        found.add(m.toLowerCase());
      }
    }
    return Array.from(found);
  };

  const findBestProfileLink = (container, allowCompany = true) => {
    if (!container) return null;
    const selector = allowCompany
      ? 'a[href*="/in/"], a[href*="/company/"]'
      : 'a[href*="/in/"]';
    const links = Array.from(container.querySelectorAll(selector));

    // Prefer /in/ links over /company/ links
    links.sort((a, b) => {
      const aIsPerson = /\/in\//i.test(a.href) ? 0 : 1;
      const bIsPerson = /\/in\//i.test(b.href) ? 0 : 1;
      return aIsPerson - bIsPerson;
    });

    let fallback = null;
    for (const a of links) {
      const url = normalizeLinkedInUrl(a.href);
      if (!url) continue;
      const firstP = a.querySelector("p");
      const rawName = firstP ? cleanText(firstP) : cleanText(a);
      const name = cleanAuthorName(rawName) || cleanAuthorName(a.getAttribute("aria-label") || "");
      const isCompany = /\/company\//i.test(url);
      if (name && name.length >= 2) {
        return { el: a, url, name, isCompany };
      }
      if (!fallback) fallback = { el: a, url, name: "", isCompany };
    }
    return fallback;
  };

  const mergeLeadData = (base, extra) => {
    if (!extra) return base;
    const merged = { ...base };
    for (const [k, v] of Object.entries(extra)) {
      if (Array.isArray(v)) {
        const prev = Array.isArray(merged[k]) ? merged[k] : [];
        merged[k] = Array.from(new Set([...prev, ...v]));
      } else if (k === "title") {
        if (!merged.title || (v && v.length > merged.title.length)) {
          merged.title = v;
        }
      } else if (k === "isPremium" || k === "isVerified") {
        if (merged[k] !== "Yes" && v === "Yes") merged[k] = "Yes";
      } else if (!merged[k] && v) {
        merged[k] = v;
      }
    }
    if (Array.isArray(merged.emails) && merged.emails.length > 0) {
      merged.email = merged.email || merged.emails[0];
      merged.allEmails = merged.emails.join(", ");
    }
    if (merged.fullName && !merged.firstName && !merged.isCompany) {
      const parts = merged.fullName.split(/\s+/).filter(Boolean);
      merged.firstName = parts[0] || "";
      merged.lastName = parts.slice(1).join(" ");
    }
    return merged;
  };

  // --- Hovercard Extraction ---
  const isLikelyHovercard = (el) => {
    if (!el || el.nodeType !== 1) return false;
    if (el.hasAttribute("inert") || el.closest("[inert]")) return false;
    if (el.getAttribute("aria-hidden") === "true") return false;
    if (el.closest('[role="listitem"][componentkey*="update-card-focus"]')) return false;
    if (el.closest(".feed-shared-update-v2") && !el.matches(".artdeco-hoverable-content")) {
      return false;
    }
    if (el.closest('[componentkey*="Topcard"]')) return false;
    // Ignore global search typeahead or post text popovers
    if (el.querySelector('[data-testid="show-results-inline-container"], [role="search"], [data-testid="expandable-text-box"]')) {
      return false;
    }

    const style = window.getComputedStyle(el);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0") {
      return false;
    }

    // Check child wrapper opacity for SDUI Floating UI popovers
    const hiddenChild = el.firstElementChild;
    if (hiddenChild && window.getComputedStyle(hiddenChild).opacity === "0") {
      return false;
    }

    const rect = el.getBoundingClientRect();
    if (rect.width < 200 || rect.width > 580 || rect.height < 100 || rect.height > 680) {
      return false;
    }

    const isFloating =
      el.matches(
        '[data-testid="popover-floating"], [type="proto.sdui.components.core.Popover"], .artdeco-hoverable-content--visible, .artdeco-hoverable-content, [role="tooltip"], [data-test-hovercard], [class*="hovercard" i], [popover]'
      ) ||
      style.position === "fixed" ||
      style.position === "absolute";

    if (!isFloating) return false;

    const profileLink = el.querySelector('a[href*="/in/"]');
    if (!profileLink) return false;

    const txt = cleanText(el);
    return (
      /\b(followers|connections|follow|connect|message|1st|2nd|3rd)\b/i.test(txt) ||
      Boolean(el.querySelector('button, a[href*="/school/"], a[href*="/company/"]'))
    );
  };

  const extractFromHovercard = (cardEl) => {
    const profile = findBestProfileLink(cardEl, false);
    const linkedinUrl = profile?.url || (Date.now() - lastHovered.ts < 8000 ? lastHovered.url : "");
    let fullName = profile?.name || "";

    if (!fullName) {
      const heading = cardEl.querySelector("h1, h2, h3, strong, p, [class*='title' i], [class*='name' i]");
      fullName = cleanAuthorName(cleanText(heading));
    }

    const rawLines = (cardEl.innerText || "")
      .split(/\r?\n/)
      .map((l) => cleanStr(l))
      .filter(Boolean);

    const ariaBlob = Array.from(cardEl.querySelectorAll("[aria-label]"))
      .map((n) => n.getAttribute("aria-label") || "")
      .join(" ");

    const cardText = rawLines.join(" • ");
    const degMatch = `${cardText} ${ariaBlob}`.match(/\b(1st|2nd|3rd\+?)\b/i);
    const connectionDegree = degMatch ? degMatch[1] : "";

    const isPremium =
      Boolean(
        cardEl.querySelector(
          '[aria-label*="Premium" i], svg[data-test-icon*="premium" i], li-icon[type*="linkedin-bug"], [class*="premium" i]'
        )
      ) || /linkedin\s+premium/i.test(ariaBlob)
        ? "Yes"
        : "No";

    const isVerified =
      Boolean(
        cardEl.querySelector('[aria-label*="verified" i], svg[data-test-icon*="verified" i]')
      ) || /verified\s+profile/i.test(ariaBlob)
        ? "Yes"
        : "No";

    const followersMatch =
      cardText.match(/[\d,]+\+?\s+followers(?:\s*[·•]\s*[\d,]+\+?\s+connections)?/i) ||
      cardText.match(/[\d,]+\+?\s+connections/i);
    const followers = followersMatch ? cleanStr(followersMatch[0]) : "";

    let title = "";
    let company = "";
    let experienceSummary = "";
    let education = "";

    const expLink = cardEl.querySelector('a[href*="/company/"]');
    if (expLink) {
      company = cleanStr(cleanText(expLink)).replace(/\s*\+\s*\d+\s+more$/i, "");
    }
    const eduLink = cardEl.querySelector('a[href*="/school/"]');
    if (eduLink) {
      education = cleanStr(cleanText(eduLink));
    }

    const ignoredLineRe =
      /^(follow|following|connect|pending|message|more|add lead|✓ added|saving\.\.\.|[•·]\s*(1st|2nd|3rd\+?))$/i;

    const contentLines = [];
    for (const line of rawLines) {
      if (ignoredLineRe.test(line)) continue;
      if (fullName && line.startsWith(fullName) && line.length <= fullName.length + 14) continue;
      if (followers && line.includes(followers)) continue;
      if (/^[\d,]+\+?\s+(followers|connections)/i.test(line)) continue;
      contentLines.push(line);
    }

    for (const line of contentLines) {
      if (/\b(?:at|@)\s+\S+/i.test(line) && !experienceSummary && line.length < 140) {
        experienceSummary = line;
        if (!company) company = inferCompanyFromRole(line);
        continue;
      }
      if (
        !education &&
        /\b(university|college|institute|school|academy|polytechnic|mba|b\.?s\.?|ph\.?d)\b/i.test(line) &&
        line.length < 100 &&
        title
      ) {
        education = line;
        continue;
      }
      if (!title) {
        title = line;
      } else if (!education && experienceSummary && line.length < 90) {
        education = line;
      }
    }

    if (!company && title) {
      company = inferCompanyFromRole(title);
    }

    const img =
      cardEl.querySelector('img[src*="profile-displayphoto"]') ||
      cardEl.querySelector('img[src*="licdn.com"]');
    const profilePhotoUrl = img?.src || "";

    const emails = extractEmailsFromText(cardEl.innerText || "");
    const nameParts = fullName.split(/\s+/).filter(Boolean);

    const extracted = {
      sourceType: "LinkedIn Hovercard",
      isLinkedInProfile: true,
      fullName,
      firstName: nameParts[0] || "",
      lastName: nameParts.slice(1).join(" "),
      title,
      company,
      education,
      followers,
      connectionDegree,
      experienceSummary,
      isPremium,
      isVerified,
      profilePhotoUrl,
      linkedinUrl,
      email: emails[0] || "",
      emails,
      allEmails: emails.join(", ")
    };

    if (linkedinUrl) {
      const prev = hovercardCache.get(linkedinUrl);
      hovercardCache.set(linkedinUrl, mergeLeadData(extracted, prev));
    }

    return extracted;
  };

  // --- Post / Search Result Extraction ---
  const findHeaderRowAndAnchor = (postEl) => {
    const actionBtn = Array.from(postEl.querySelectorAll("button")).find((b) => {
      if (
        b.closest(
          ".feed-shared-social-actions, .feed-shared-social-action-bar, .social-details-social-counts, .comments-comment-box, [componentkey*='replaceableCommentTools']"
        )
      ) {
        return false;
      }
      const aria = (b.getAttribute("aria-label") || "").toLowerCase();
      const txt = cleanText(b).replace(/^\+\s*/, "").toLowerCase();
      return (
        aria.startsWith("follow ") ||
        aria.startsWith("open control menu") ||
        aria.includes("more actions") ||
        txt === "follow" ||
        txt === "following" ||
        txt === "connect" ||
        txt === "message"
      );
    });

    if (!actionBtn) return null;

    // Walk up from actionBtn to the visible flex header row (skipping display:contents wrappers)
    let cur = actionBtn.parentElement;
    while (cur && cur !== postEl.parentElement) {
      const hasProfileLink = Boolean(cur.querySelector('a[href*="/in/"], a[href*="/company/"]'));
      const includesBody = Boolean(cur.querySelector('[data-testid="expandable-text-box"]'));
      const display = window.getComputedStyle(cur).display;
      if (hasProfileLink && !includesBody && display !== "contents") {
        // Find direct child of cur that contains actionBtn
        let anchorChild = actionBtn;
        while (anchorChild && anchorChild.parentElement !== cur) {
          anchorChild = anchorChild.parentElement;
        }
        return { headerRow: cur, anchorChild: anchorChild || actionBtn };
      }
      cur = cur.parentElement;
    }

    return null;
  };

  const extractFromPostCard = (postEl, headerRow, fallbackProfile = null) => {
    const scope = headerRow || postEl;
    const profile = findBestProfileLink(scope, true) || fallbackProfile;
    const linkedinUrl = profile?.url || "";
    const isCompanyPage = Boolean(profile?.isCompany);
    let fullName = profile?.name || "";

    if (!fullName && scope) {
      const nameCandidate = scope.querySelector(
        ".update-components-actor__title span[aria-hidden='true'], .entity-result__title-text span[aria-hidden='true'], p span, strong"
      );
      fullName = cleanAuthorName(cleanText(nameCandidate));
    }

    const ariaBlob = Array.from(scope.querySelectorAll("[aria-label]"))
      .map((n) => n.getAttribute("aria-label") || "")
      .join(" ");
    const headerText = `${cleanText(scope)} ${ariaBlob}`;

    const degMatch = headerText.match(/\b(1st|2nd|3rd\+?)\b/i);
    const connectionDegree = degMatch ? degMatch[1] : "";

    const isPremium =
      Boolean(
        scope.querySelector(
          '[aria-label*="Premium" i], svg[data-test-icon*="premium" i], li-icon[type*="linkedin-bug"]'
        )
      ) || /linkedin\s+premium/i.test(ariaBlob)
        ? "Yes"
        : "No";

    const isVerified =
      Boolean(
        scope.querySelector('[aria-label*="verified" i], svg[data-test-icon*="verified" i]')
      ) || /verified\s+profile/i.test(ariaBlob)
        ? "Yes"
        : "No";

    // Extract Headline & Timestamp from SDUI <p> tags or classic selectors
    let title = "";
    let lastPostDate = "";

    const classicDesc =
      scope.querySelector(".update-components-actor__description") ||
      scope.querySelector(".feed-shared-actor__description") ||
      scope.querySelector(".entity-result__primary-subtitle");
    if (classicDesc) {
      title = cleanText(classicDesc);
    }

    const classicSub =
      scope.querySelector(".update-components-actor__sub-description") ||
      scope.querySelector(".feed-shared-actor__sub-description");
    if (classicSub) {
      const m = cleanText(classicSub).match(/\b(now|\d+\s*(?:m|min|h|hr|d|w|mo|yr)s?)\b/i);
      if (m) lastPostDate = cleanStr(m[1]);
    }

    // SDUI <p> scan inside headerRow
    const pElements = Array.from(scope.querySelectorAll("p"));
    for (const p of pElements) {
      const pTxt = cleanText(p);
      if (!pTxt) continue;
      if (p.closest('a[href*="/in/"], a[href*="/company/"]')) continue;
      if (/^[•·]?\s*(1st|2nd|3rd\+?)$/i.test(pTxt)) continue;

      const timeMatch = pTxt.match(/^(now|\d+\s*(?:m|min|h|hr|d|w|mo|yr)s?)(?:\s*[•·].*)?$/i);
      if (timeMatch) {
        if (!lastPostDate) lastPostDate = cleanStr(timeMatch[1]);
        continue;
      }

      if (!title && fullName && pTxt !== fullName && pTxt.length > 2) {
        title = pTxt;
      }
    }

    // Post body snippet (SDUI uses data-testid="expandable-text-box")
    let lastPostSnippet = "";
    const bodyEl =
      postEl.querySelector('[data-testid="expandable-text-box"]') ||
      postEl.querySelector(".update-components-text") ||
      postEl.querySelector(".feed-shared-update-v2__description") ||
      postEl.querySelector('[data-test-id="main-feed-activity-card__commentary"]');
    if (bodyEl) {
      lastPostSnippet = cleanText(bodyEl).slice(0, 400);
    } else {
      const ltr = Array.from(postEl.querySelectorAll('[dir="ltr"]')).find(
        (el) => !scope.contains(el) && cleanText(el).length > 25
      );
      if (ltr) lastPostSnippet = cleanText(ltr).slice(0, 400);
    }

    const postBodyText = bodyEl ? bodyEl.innerText || "" : postEl.innerText || "";
    const emails = extractEmailsFromText(postBodyText);

    const externalUrls = [];
    const socialUrls = [];
    for (const a of postEl.querySelectorAll('a[href^="http"]')) {
      const ext = unwrapLinkedInSafetyUrl(a.href);
      if (!ext) continue;
      if (/^https?:\/\/(www\.)?(x\.com|twitter\.com|instagram\.com|github\.com|youtube\.com|youtu\.be|facebook\.com)\//i.test(ext)) {
        socialUrls.push(ext);
      } else {
        externalUrls.push({ url: ext, label: cleanText(a) });
      }
    }

    const img =
      scope.querySelector('img[src*="profile-displayphoto"]') ||
      scope.querySelector('img[src*="company-logo"]') ||
      scope.querySelector("img.ivm-view-attr__img--centered") ||
      scope.querySelector("img");
    const profilePhotoUrl = img?.src || "";

    const company = isCompanyPage ? fullName : inferCompanyFromRole(title);
    const nameParts = isCompanyPage ? [] : fullName.split(/\s+/).filter(Boolean);

    const base = {
      sourceType: isCompanyPage ? "LinkedIn Company Post" : "LinkedIn Post",
      isLinkedInProfile: !isCompanyPage,
      isCompany: isCompanyPage,
      fullName,
      firstName: nameParts[0] || "",
      lastName: nameParts.slice(1).join(" "),
      title,
      company,
      connectionDegree,
      isPremium,
      isVerified,
      lastPostDate,
      lastPostSnippet,
      profilePhotoUrl,
      linkedinUrl,
      email: emails[0] || "",
      emails,
      allEmails: emails.join(", "),
      websiteUrl: externalUrls[0]?.url || "",
      websiteLabel: externalUrls[0]?.label || "",
      socialLinks: Array.from(new Set(socialUrls)).join(", ")
    };

    const cachedHover = linkedinUrl ? hovercardCache.get(linkedinUrl) : null;
    return mergeLeadData(base, cachedHover);
  };

  // --- UI Injection Helpers ---
  const updateAllButtonsForUrl = (linkedinUrl) => {
    if (!linkedinUrl) return;
    const isSaved = savedUrls.has(linkedinUrl);
    document.querySelectorAll(".lb-quick-add-btn").forEach((btn) => {
      if (btn.dataset.lbUrl === linkedinUrl) {
        btn.classList.toggle("lb-saved", isSaved);
        btn.textContent = isSaved ? "✓ Added" : "+ Add Lead";
      }
    });
  };

  const showToast = (message, record) => {
    const existing = document.querySelector(".lb-toast");
    if (existing) existing.remove();
    if (toastTimer) clearTimeout(toastTimer);

    const toast = document.createElement("div");
    toast.className = "lb-toast";

    const msgSpan = document.createElement("span");
    msgSpan.className = "lb-toast-msg";
    msgSpan.textContent = message;
    toast.appendChild(msgSpan);

    if (record) {
      const openBtn = document.createElement("button");
      openBtn.type = "button";
      openBtn.className = "lb-toast-btn";
      openBtn.textContent = "Edit / Stage";
      openBtn.addEventListener("click", () => {
        chrome.runtime.sendMessage({ type: "OPEN_SIDE_PANEL", lead: record }).catch(() => {});
        toast.remove();
      });
      toast.appendChild(openBtn);
    }

    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lb-toast-close";
    closeBtn.textContent = "×";
    closeBtn.addEventListener("click", () => toast.remove());
    toast.appendChild(closeBtn);

    document.body.appendChild(toast);
    toastTimer = setTimeout(() => toast.remove(), 4500);
  };

  const createQuickAddButton = (linkedinUrl, getLeadFn) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lb-quick-add-btn";
    if (linkedinUrl) btn.dataset.lbUrl = linkedinUrl;

    const alreadySaved = linkedinUrl && savedUrls.has(linkedinUrl);
    btn.classList.toggle("lb-saved", Boolean(alreadySaved));
    btn.textContent = alreadySaved ? "✓ Added" : "+ Add Lead";
    btn.title = "Extract & add this lead to LeadBridge Mini CRM";

    btn.addEventListener("click", async (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (btn.disabled) return;

      const lead = getLeadFn();
      if (!lead || (!lead.fullName && !lead.linkedinUrl)) {
        showToast("Could not extract profile details from this card.", null);
        return;
      }

      const prevText = btn.textContent;
      btn.disabled = true;
      btn.textContent = "Saving...";

      try {
        const res = await chrome.runtime.sendMessage({ type: "QUICK_ADD_LEAD", lead });
        if (res?.ok && res.record) {
          if (res.record.linkedinUrl) {
            const norm = normalizeLinkedInUrl(res.record.linkedinUrl);
            if (norm) {
              savedUrls.add(norm);
              btn.dataset.lbUrl = norm;
              updateAllButtonsForUrl(norm);
            }
          } else {
            btn.classList.add("lb-saved");
            btn.textContent = "✓ Added";
          }

          const name = res.record.fullName || "Lead";
          const verb =
            res.action === "created"
              ? "Added"
              : res.action === "updated"
                ? "Updated"
                : "Already in CRM:";
          showToast(`${verb} ${name}`, res.record);
        } else {
          btn.textContent = prevText;
          showToast(res?.error || "Could not save lead.", null);
        }
      } catch {
        btn.textContent = prevText;
        showToast("Extension reloaded — refresh tab to reconnect.", null);
      } finally {
        btn.disabled = false;
      }
    });

    return btn;
  };

  // --- Injection into Hovercards ---
  const injectIntoHovercard = (cardEl) => {
    const data = extractFromHovercard(cardEl);
    if (!data.fullName && !data.linkedinUrl) return;

    const existingWrap = cardEl.querySelector(".lb-hovercard-actions");
    if (existingWrap && cardEl.dataset.lbHoverUrl === (data.linkedinUrl || "")) {
      return;
    }
    if (existingWrap) existingWrap.remove();

    cardEl.dataset.lbHoverUrl = data.linkedinUrl || "";

    const btn = createQuickAddButton(data.linkedinUrl, () => {
      const freshHover = extractFromHovercard(cardEl);
      const postEl =
        (lastHovered.postEl && document.contains(lastHovered.postEl) ? lastHovered.postEl : null) ||
        findPostCardByProfileUrl(freshHover.linkedinUrl);
      if (postEl) {
        const found = findHeaderRowAndAnchor(postEl);
        const postData = extractFromPostCard(postEl, found?.headerRow, {
          url: freshHover.linkedinUrl,
          name: freshHover.fullName
        });
        return mergeLeadData(freshHover, postData);
      }
      return freshHover;
    });

    const wrap = document.createElement("div");
    wrap.className = "lb-hovercard-actions";
    wrap.appendChild(btn);

    const actionBtn = Array.from(cardEl.querySelectorAll("button, a")).find((b) =>
      /^(follow|following|connect|message|pending)$/i.test(cleanText(b).replace(/^\+\s*/, ""))
    );
    if (actionBtn && actionBtn.parentElement && actionBtn.parentElement !== cardEl) {
      let container = actionBtn.parentElement;
      while (container && container.parentElement !== cardEl && window.getComputedStyle(container).display === "contents") {
        container = container.parentElement;
      }
      if (container && container !== cardEl) {
        container.insertAdjacentElement("afterend", wrap);
      } else {
        cardEl.appendChild(wrap);
      }
    } else {
      cardEl.appendChild(wrap);
    }
  };

  const findPostCardByProfileUrl = (normUrl) => {
    if (!normUrl) return null;
    for (const card of document.querySelectorAll("[data-lb-post-card='1']")) {
      if (card.dataset.lbAuthorUrl === normUrl) return card;
    }
    return null;
  };

  // --- Injection into Feed Posts & Search Results ---
  const findCandidateCards = () => {
    const set = new Set();
    const selectors = [
      '[role="listitem"][componentkey*="update-card-focus"]',
      ".feed-shared-update-v2",
      '[data-urn*="urn:li:activity"]',
      '[data-id*="urn:li:activity"]',
      '[data-view-name="feed-full-update"]',
      "[data-chameleon-result-urn]",
      "li.reusable-search__result-container",
      '[data-view-name="search-entity-result-universal-template"]'
    ];
    for (const sel of selectors) {
      document.querySelectorAll(sel).forEach((el) => set.add(el));
    }

    const mainEl = document.querySelector("main");
    if (mainEl) {
      mainEl
        .querySelectorAll(
          'button[aria-label^="Follow " i], button[aria-label^="Open control menu" i], button[aria-label*="More actions" i], button.follow'
        )
        .forEach((btn) => {
          const card =
            btn.closest('[role="listitem"]') ||
            btn.closest(".feed-shared-update-v2, article, li");
          if (card && card !== mainEl && card.querySelector('a[href*="/in/"], a[href*="/company/"]')) {
            set.add(card);
          }
        });
    }

    return Array.from(set);
  };

  const injectIntoPostCard = (postEl) => {
    if (!postEl || postEl.dataset.lbPostInjected === "1") return;
    if (postEl.closest('[componentkey*="Topcard"]') || postEl.closest(".pv-top-card")) return;

    const found = findHeaderRowAndAnchor(postEl);
    if (!found) return;

    const { headerRow, anchorChild } = found;
    if (headerRow.querySelector(".lb-quick-add-btn")) {
      postEl.dataset.lbPostInjected = "1";
      return;
    }

    // Skip promoted ads
    if (/\bPromoted\b/.test(cleanText(headerRow))) {
      postEl.dataset.lbPostInjected = "1";
      return;
    }

    const profile = findBestProfileLink(headerRow, true);
    if (!profile?.url) return;

    postEl.dataset.lbPostInjected = "1";
    postEl.dataset.lbPostCard = "1";
    postEl.dataset.lbAuthorUrl = profile.url;

    const btn = createQuickAddButton(profile.url, () =>
      extractFromPostCard(postEl, headerRow, profile)
    );
    anchorChild.insertAdjacentElement("beforebegin", btn);
  };

  const scanPage = () => {
    for (const card of findCandidateCards()) {
      injectIntoPostCard(card);
    }

    const hoverCandidates = document.querySelectorAll(
      '[data-testid="popover-floating"], [type="proto.sdui.components.core.Popover"], .artdeco-hoverable-content--visible, .artdeco-hoverable-content, [role="tooltip"], [data-test-hovercard], [class*="hovercard" i], [popover], body > div'
    );
    for (const el of hoverCandidates) {
      if (isLikelyHovercard(el)) {
        injectIntoHovercard(el);
      }
    }
  };

  document.addEventListener(
    "mouseover",
    (e) => {
      const link = e.target?.closest?.('a[href*="/in/"]');
      if (!link) return;
      const url = normalizeLinkedInUrl(link.href);
      if (!url) return;
      const postEl = link.closest("[data-lb-post-card='1'], [role='listitem'], .feed-shared-update-v2, li");
      lastHovered = { url, postEl, ts: Date.now() };
      setTimeout(scanPage, 180);
      setTimeout(scanPage, 450);
    },
    true
  );

  const refreshSavedUrls = async () => {
    try {
      const { localLeads } = await chrome.storage.local.get("localLeads");
      savedUrls.clear();
      for (const item of localLeads || []) {
        const norm = normalizeLinkedInUrl(item.linkedinUrl);
        if (norm) savedUrls.add(norm);
      }
      document.querySelectorAll(".lb-quick-add-btn").forEach((btn) => {
        const u = btn.dataset.lbUrl;
        if (!u) return;
        const isSaved = savedUrls.has(u);
        btn.classList.toggle("lb-saved", isSaved);
        btn.textContent = isSaved ? "✓ Added" : "+ Add Lead";
      });
    } catch {
      // ignore if extension context invalidated
    }
  };

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.localLeads) {
      refreshSavedUrls();
    }
  });

  let scheduled = false;
  const scheduleScan = () => {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      scanPage();
    });
  };

  const observer = new MutationObserver(scheduleScan);
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["inert", "aria-hidden", "class"]
  });

  refreshSavedUrls().then(scanPage);
})();
