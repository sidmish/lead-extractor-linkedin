(() => {
  const cleanText = (el) => (el ? el.innerText.replace(/\s+/g, " ").trim() : "");
  const cleanStr = (s) => (s ? String(s).replace(/\s+/g, " ").trim() : "");

  const normalizeLinkedInUrl = (rawUrl) => {
    try {
      const u = new URL(rawUrl);
      const match = u.pathname.match(/\/in\/([^/?#]+)/i);
      if (match) {
        return `https://www.linkedin.com/in/${match[1]}/`;
      }
      return `${u.origin}${u.pathname}`;
    } catch {
      return rawUrl;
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
      // Ignore malformed URLs
    }
    return "";
  };

  const cleanCompanyName = (raw) =>
    cleanStr(raw)
      .replace(/\s*·.*$/, "")
      .replace(/\s*\+\s*\d+\s+more$/i, "")
      .trim();

  const url = normalizeLinkedInUrl(window.location.href);
  const isProfile = /linkedin\.com\/in\//i.test(window.location.href);
  const mainEl = document.querySelector("main") || document.body;

  // Locate Topcard in either new SDUI DOM or classic LinkedIn DOM
  const sduiTopcard =
    mainEl.querySelector('[componentkey*="Topcard"]') ||
    mainEl.querySelector('section[componentkey]');

  const classicH1 =
    mainEl.querySelector("h1.text-heading-xlarge") ||
    mainEl.querySelector("section h1") ||
    mainEl.querySelector("h1");

  const topSection =
    sduiTopcard || (classicH1 ? classicH1.closest("section") : mainEl.querySelector("section"));

  // 1. Full Name & Connection Degree
  let fullName = "";
  let nameEl = classicH1 || null;
  if (classicH1) {
    fullName = cleanText(classicH1);
  }
  if (!fullName && topSection) {
    const h2 = topSection.querySelector("h2");
    if (h2) {
      fullName = cleanText(h2);
      nameEl = h2;
    }
  }
  if (!fullName && document.title) {
    fullName = document.title
      .replace(/\s*\|\s*LinkedIn.*$/i, "")
      .replace(/\s*-\s*LinkedIn.*$/i, "")
      .split(" - ")[0]
      .replace(/^\(\d+\)\s*/, "")
      .trim();
  }

  const nameParts = fullName.split(/\s+/).filter(Boolean);
  const firstName = nameParts[0] || "";
  const lastName = nameParts.slice(1).join(" ");

  let connectionDegree = "";
  let isVerified = "No";
  if (topSection) {
    const nameRow = nameEl ? nameEl.closest("div")?.parentElement?.parentElement || topSection : topSection;
    const degMatch = cleanText(nameRow).match(/·\s*(1st|2nd|3rd|\d+\+?)\b/i);
    if (degMatch) {
      connectionDegree = degMatch[1];
    }
    if (!connectionDegree) {
      for (const el of topSection.querySelectorAll("p, span")) {
        const m = cleanText(el).match(/^·\s*(1st|2nd|3rd|\d+\+?)$/i);
        if (m) {
          connectionDegree = m[1];
          break;
        }
      }
    }

    const verifiedNode = nameRow.querySelector(
      'svg[aria-label*="verified" i], [aria-label*="verified" i], use[href*="verified" i]'
    );
    if (verifiedNode) isVerified = "Yes";
  }

  // 2. Headline / Role, Company, Education, Location
  let title = "";
  let location = "";
  let company = "";
  let education = "";

  if (topSection) {
    // Strategy A: New LinkedIn SDUI Topcard (uses Contact info anchor as landmark)
    const contactInfoLink = topSection.querySelector('a[href*="/overlay/contact-info"]');
    if (contactInfoLink) {
      const locRow = contactInfoLink.closest("div");
      if (locRow) {
        const locParts = Array.from(locRow.querySelectorAll("p, span"))
          .map((el) => cleanText(el))
          .filter((t) => t && t !== "·" && !/^contact info$/i.test(t));
        if (locParts.length > 0) {
          location = locParts[0];
        }

        const profileInfoBlock = locRow.parentElement;
        if (profileInfoBlock) {
          const rows = Array.from(profileInfoBlock.children)
            .map((el) => cleanText(el))
            .filter(Boolean);

          for (let i = 0; i < rows.length; i++) {
            const row = rows[i];
            if (row.includes(fullName)) continue;
            if (row === cleanText(locRow)) continue;
            if (/^·\s*(1st|2nd|3rd|\d+\+?)$/i.test(row)) continue;

            if (!title) {
              title = row;
            } else if (!company && i < rows.length - 1) {
              // Format is often "Company + 2 more · University of South Carolina"
              const parts = row.split("·").map((p) => p.trim()).filter(Boolean);
              if (parts[0]) company = cleanCompanyName(parts[0]);
              if (parts[1]) education = cleanStr(parts[1]);
            }
          }
        }
      }
    }

    // Strategy B: Classic LinkedIn DOM selectors (fallback)
    if (!title) {
      const headlineEl =
        topSection.querySelector(".text-body-medium.break-words") ||
        topSection.querySelector("[data-generated-suggestion-target]");
      title = cleanText(headlineEl);

      if (!title) {
        const candidates = Array.from(topSection.querySelectorAll("div.text-body-medium, p"));
        for (const c of candidates) {
          const txt = cleanText(c);
          if (
            txt &&
            txt !== fullName &&
            !/^·\s*(1st|2nd|3rd)/i.test(txt) &&
            !/^\d[\d,]*\s+(followers|connections)$/i.test(txt) &&
            txt.length > 8
          ) {
            title = txt;
            break;
          }
        }
      }
    }

    if (!location) {
      const locEl =
        topSection.querySelector("span.text-body-small.inline.t-black--light.break-words") ||
        topSection.querySelector(".pv-text-details__left-panel--mt2 span.text-body-small");
      location = cleanText(locEl);
    }

    if (!company) {
      const companyBtn =
        topSection.querySelector('button[aria-label*="Current company"]') ||
        topSection.querySelector('a[href*="/company/"] span') ||
        topSection.querySelector('a[href="#"]') ||
        topSection.querySelector("ul li button span.t-14");
      if (companyBtn) {
        const aria = companyBtn.getAttribute("aria-label") || "";
        if (aria && aria.toLowerCase().includes("current company")) {
          company = cleanCompanyName(aria.replace(/^current company:\s*/i, "").replace(/\.$/, ""));
        } else {
          company = cleanCompanyName(cleanText(companyBtn));
        }
      }
    }

    if (!education) {
      const eduBtn = topSection.querySelector('button[aria-label*="Education"]');
      if (eduBtn) {
        const aria = eduBtn.getAttribute("aria-label") || "";
        education = cleanStr(aria.replace(/^education:\s*/i, "").replace(/\.$/, "")) || cleanText(eduBtn);
      }
    }
  }

  // 3. Followers / Connections, Volunteering, Premium, Member ID, Pronunciation, Photos
  let followers = "";
  let volunteering = "";
  let isPremium = "No";
  let hasPronunciation = "No";
  let memberId = "";
  let profilePhotoUrl = "";
  let coverPhotoUrl = "";

  if (topSection) {
    const topText = cleanText(topSection);

    // Followers or Connections
    for (const el of topSection.querySelectorAll("p, span, li, a")) {
      const t = cleanText(el);
      if (/^[\d,]+\+?\s+(followers|connections)$/i.test(t)) {
        followers = t;
        break;
      }
    }
    if (!followers) {
      const m = topText.match(/([\d,]+\+?\s+(?:followers|connections))/i);
      if (m) followers = m[1];
    }

    // Premium
    if (
      /profile enhanced with premium/i.test(topText) ||
      topSection.querySelector('[aria-label*="Premium" i][href]')
    ) {
      isPremium = "Yes";
    }

    // Name Pronunciation
    if (topSection.querySelector('button[data-testid="play-toggle-btn"], button[aria-label*="pronunciation" i]')) {
      hasPronunciation = "Yes";
    }

    // Volunteering causes
    const volLink = topSection.querySelector('a[href*="/opportunities/volunteering/"]');
    if (volLink) {
      const vText = cleanText(volLink)
        .replace(/^Open to volunteer for these causes\s*/i, "")
        .replace(/\s*Show details$/i, "")
        .trim();
      volunteering = vText;
    }

    // Member ID
    const ck = topSection.getAttribute("componentkey") || "";
    const ckMatch = ck.match(/ref([A-Za-z0-9_-]+)Topcard/);
    if (ckMatch) {
      memberId = ckMatch[1];
    }
    if (!memberId) {
      const msgLink = topSection.querySelector('a[href*="/messaging/compose/"]');
      if (msgLink) {
        try {
          const u = new URL(msgLink.href);
          memberId = u.searchParams.get("recipient") || "";
        } catch {
          // ignore
        }
      }
    }

    // Profile & Cover photos
    const coverImg = topSection.querySelector('img[alt*="Cover photo" i], img[src*="profile-displaybackgroundimage"]');
    if (coverImg?.src) coverPhotoUrl = coverImg.src;

    const profImg =
      topSection.querySelector('a[aria-label*="Profile photo" i] img') ||
      topSection.querySelector('img[src*="profile-displayphoto"]') ||
      topSection.querySelector("img.pv-top-card-profile-picture__image--show");
    if (profImg?.src) profilePhotoUrl = profImg.src;
  }

  // Helper to find a section by heading text (works in both classic #id and SDUI h2/p headings)
  const findSectionByHeading = (headingName) => {
    const byId = document.getElementById(headingName.toLowerCase());
    if (byId) return byId.closest("section");

    const sections = Array.from(mainEl.querySelectorAll("section, [componentkey*='profileCards']"));
    const lowerTarget = headingName.toLowerCase();
    for (const sec of sections) {
      const headings = Array.from(sec.querySelectorAll("h2, h3, span[aria-hidden='true'], p"));
      for (const h of headings.slice(0, 6)) {
        if (cleanText(h).toLowerCase() === lowerTarget) {
          return sec;
        }
      }
    }
    return null;
  };

  // 4. Experience Summary (if loaded in DOM)
  let experienceSummary = "";
  const expSection = findSectionByHeading("Experience");
  if (expSection) {
    const items = Array.from(expSection.querySelectorAll("li.artdeco-list__item"));
    const roles = [];
    for (const item of items.slice(0, 4)) {
      const spans = Array.from(item.querySelectorAll('span[aria-hidden="true"]'))
        .map((s) => cleanText(s))
        .filter(Boolean);
      if (spans.length >= 2) {
        const second = spans[1].split("·")[0].trim();
        const first = spans[0].split("·")[0].trim();
        if (!company) {
          company = /\b\d+\s*(yr|yrs|mo|mos)\b/i.test(second) ? first : second;
        }
        roles.push(`${first} (${second})`);
      } else if (spans[0]) {
        roles.push(spans[0]);
      }
    }
    if (roles.length > 0) {
      experienceSummary = roles.join(" | ");
    } else {
      const fallbackExp = cleanText(expSection).replace(/^Experience\s*/i, "");
      if (fallbackExp) experienceSummary = fallbackExp.slice(0, 400);
    }
  }

  if (!company && title) {
    const atMatch = title.match(/\b(?:at|@)\s+([^|,•·\n🔹]+)/i);
    if (atMatch) {
      company = cleanCompanyName(atMatch[1]);
    }
  }

  // Fallback Education from #education section if not in Topcard
  if (!education) {
    const eduSection = findSectionByHeading("Education");
    if (eduSection) {
      const firstEdu = eduSection.querySelector('li.artdeco-list__item span[aria-hidden="true"]');
      if (firstEdu) education = cleanText(firstEdu);
    }
  }

  // 5. About / Bio Section
  let about = "";
  const aboutSection = findSectionByHeading("About");
  if (aboutSection) {
    const aboutEl =
      aboutSection.querySelector('.inline-show-more-text span[aria-hidden="true"]') ||
      aboutSection.querySelector(".pv-shared-text-with-see-more span[aria-hidden='true']") ||
      aboutSection.querySelector(".display-flex.ph5.pv3 span[aria-hidden='true']");
    about = cleanText(aboutEl);
    if (!about) {
      about = cleanText(aboutSection)
        .replace(/^About\s*/i, "")
        .replace(/\s*(…|\.\.\.)?\s*see more$/i, "")
        .slice(0, 1500);
    }
  }

  // 6. Activity / Last Post Date & Snippet (if loaded in DOM)
  let lastPostDate = "";
  let lastPostSnippet = "";
  const actContainer =
    mainEl.querySelector('[componentkey*="profileCardsActivity"]') ||
    findSectionByHeading("Activity");

  if (actContainer) {
    const actText = cleanText(actContainer);
    if (actText) {
      const timeMatch = actText.match(
        /(?:posted|reposted|commented|liked)[^•·\n]{0,30}[•·]\s*(\d+\s*(?:m|min|h|hr|d|w|mo|yr)s?\b)/i
      ) || actText.match(/\b(\d+\s*(?:m|h|d|w|mo|yr))\s*•/i);
      if (timeMatch) {
        lastPostDate = timeMatch[1].trim();
      }
      const postBody = actContainer.querySelector(
        '.update-components-text, .feed-shared-text, [dir="ltr"]'
      );
      if (postBody) {
        lastPostSnippet = cleanText(postBody).slice(0, 200);
      }
    }
  }

  // 7. Contact Info, Websites, Social Links & Emails
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const emailSet = new Set();
  const websiteItems = []; // { url, label }
  const seenUrls = new Set();
  const socialSet = new Set();
  let phone = "";

  const addExternalUrl = (rawHref, label = "") => {
    const external = unwrapLinkedInSafetyUrl(rawHref);
    if (!external) return;
    const norm = external.replace(/\/+$/, "");
    if (/^https?:\/\/(www\.)?(x\.com|twitter\.com|instagram\.com|github\.com|youtube\.com|youtu\.be|facebook\.com)\//i.test(norm)) {
      socialSet.add(external);
    }
    if (!seenUrls.has(norm)) {
      seenUrls.add(norm);
      websiteItems.push({ url: external, label: cleanStr(label) });
    }
  };

  const scanContainer = document.querySelector(".artdeco-modal, dialog[open]") || mainEl;
  for (const a of document.querySelectorAll('a[href^="mailto:"]')) {
    const e = (a.getAttribute("href") || "").replace(/^mailto:/i, "").split("?")[0].trim();
    if (e) emailSet.add(e.toLowerCase());
  }

  const modal = document.querySelector(".artdeco-modal, dialog[open]");
  if (modal) {
    const modalText = modal.innerText || "";
    for (const e of modalText.match(emailRegex) || []) {
      emailSet.add(e.toLowerCase());
    }
    const phoneSection = modal.querySelector('.ci-phone span.t-14, a[href^="tel:"]');
    if (phoneSection) phone = cleanText(phoneSection);

    for (const a of modal.querySelectorAll('a[href^="http"]')) {
      addExternalUrl(a.href, cleanText(a));
    }
  }

  if (topSection) {
    for (const a of topSection.querySelectorAll('a[href^="http"]')) {
      addExternalUrl(a.href, cleanText(a));
    }
  }

  const visibleEmails = (scanContainer?.innerText || "").match(emailRegex) || [];
  for (const e of visibleEmails) {
    if (!/\.(png|jpe?g|gif|svg|webp)$/i.test(e)) {
      emailSet.add(e.toLowerCase());
    }
  }

  const emails = Array.from(emailSet);
  const primarySite = websiteItems[0] || { url: "", label: "" };

  return {
    sourceType: isProfile ? "LinkedIn Profile" : "LinkedIn Page",
    isLinkedInProfile: isProfile,
    fullName,
    firstName,
    lastName,
    title,
    company,
    education,
    location,
    followers,
    connectionDegree,
    about,
    experienceSummary,
    lastPostDate,
    lastPostSnippet,
    email: emails[0] || "",
    emails,
    allEmails: emails.join(", "),
    phone,
    linkedinUrl: url,
    websiteUrl: primarySite.url,
    websiteLabel: primarySite.label,
    socialLinks: Array.from(socialSet).join(", "),
    isVerified,
    isPremium,
    hasPronunciation,
    volunteering,
    memberId,
    profilePhotoUrl,
    coverPhotoUrl,
    pageTitle: document.title || ""
  };
})();
