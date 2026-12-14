(() => {
  const emailRegex = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
  const blockedDomains = new Set([
    "example.com",
    "domain.com",
    "email.com",
    "sentry.io",
    "sentry-next.wixpress.com",
    "wixpress.com",
    "w3.org",
    "schema.org",
    "googleapis.com"
  ]);
  const noisyLocalParts = ["noreply", "no-reply", "donotreply", "do-not-reply", "mailer-daemon"];

  const isValidEmail = (email) => {
    if (!email || email.length > 120) return false;
    const lower = email.toLowerCase().trim();
    if (/\.(png|jpe?g|gif|svg|webp|ico|css|js|woff2?|ttf|pdf|mp4)$/i.test(lower)) {
      return false;
    }
    const parts = lower.split("@");
    if (parts.length !== 2) return false;
    const [local, domain] = parts;
    if (!local || !domain || !domain.includes(".")) return false;
    if (blockedDomains.has(domain)) return false;
    if (/^\d+x\d+/.test(local)) return false;
    return true;
  };

  const scoreEmail = (email, isMailto) => {
    const lower = email.toLowerCase();
    const local = lower.split("@")[0];
    let score = isMailto ? 10 : 0;
    if (noisyLocalParts.some((n) => local.includes(n))) score -= 20;
    if (/^(info|hello|contact|sales|team|hi|support)@/.test(lower)) score += 1;
    else score += 5;
    return score;
  };

  const foundMap = new Map();

  // 1. Scan mailto: links (highest confidence)
  for (const a of document.querySelectorAll('a[href^="mailto:"]')) {
    const raw = (a.getAttribute("href") || "").replace(/^mailto:/i, "").split("?")[0].trim();
    if (isValidEmail(raw)) {
      const lower = raw.toLowerCase();
      foundMap.set(lower, Math.max(foundMap.get(lower) ?? -99, scoreEmail(lower, true)));
    }
  }

  // 2. Scan visible body text
  const bodyText = document.body?.innerText || "";
  for (const match of bodyText.match(emailRegex) || []) {
    if (isValidEmail(match)) {
      const lower = match.toLowerCase();
      if (!foundMap.has(lower)) {
        foundMap.set(lower, scoreEmail(lower, false));
      }
    }
  }

  // 3. Scan raw HTML attributes (e.g., data-email or hidden contact spans)
  const htmlText = document.documentElement?.innerHTML || "";
  if (htmlText.length < 2_000_000) {
    for (const match of htmlText.match(emailRegex) || []) {
      if (isValidEmail(match)) {
        const lower = match.toLowerCase();
        if (!foundMap.has(lower)) {
          foundMap.set(lower, scoreEmail(lower, false) - 1);
        }
      }
    }
  }

  const emails = Array.from(foundMap.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([email]) => email);

  // Phone from tel: links
  let phone = "";
  const telLink = document.querySelector('a[href^="tel:"]');
  if (telLink) {
    phone = (telLink.getAttribute("href") || "").replace(/^tel:/i, "").trim();
  }

  // LinkedIn profile/company link + social links on the page
  let linkedinUrl = "";
  const liLinks = Array.from(document.querySelectorAll('a[href*="linkedin.com/"]'));
  const profileLink = liLinks.find((a) => /linkedin\.com\/in\//i.test(a.href));
  const companyLink = liLinks.find((a) => /linkedin\.com\/company\//i.test(a.href));
  if (profileLink) linkedinUrl = profileLink.href.split("?")[0];
  else if (companyLink) linkedinUrl = companyLink.href.split("?")[0];

  const socialSet = new Set();
  for (const a of document.querySelectorAll("a[href]")) {
    const href = a.href || "";
    if (/^https?:\/\/(www\.)?(x\.com|twitter\.com|instagram\.com|github\.com|youtube\.com|youtu\.be|facebook\.com)\//i.test(href)) {
      socialSet.add(href.split("?")[0]);
    }
  }

  // Metadata for company / site name / description / image
  const getMeta = (sel) => document.querySelector(sel)?.getAttribute("content")?.trim() || "";
  const ogSiteName = getMeta('meta[property="og:site_name"]');
  const ogTitle = getMeta('meta[property="og:title"]');
  const ogImage = getMeta('meta[property="og:image"]');
  const metaDesc = getMeta('meta[name="description"]') || getMeta('meta[property="og:description"]');
  const authorMeta = getMeta('meta[name="author"]');

  const hostCompany = window.location.hostname.replace(/^www\./i, "").split(".")[0];
  const formattedHost = hostCompany ? hostCompany.charAt(0).toUpperCase() + hostCompany.slice(1) : "";
  const company = ogSiteName || formattedHost || document.title || "";

  let fullName = authorMeta || ogSiteName || "";
  if (!fullName && document.title) {
    fullName = document.title.split(/\s[|\-–—]\s/)[0].trim();
  }
  if (!fullName) fullName = company;

  const nameParts = fullName.split(/\s+/).filter(Boolean);

  return {
    sourceType: "Web Page",
    isLinkedInProfile: false,
    fullName,
    firstName: nameParts[0] || "",
    lastName: nameParts.slice(1).join(" "),
    title: ogTitle && ogTitle !== fullName ? ogTitle : "",
    company,
    education: "",
    location: "",
    followers: "",
    connectionDegree: "",
    about: metaDesc,
    experienceSummary: "",
    lastPostDate: "",
    lastPostSnippet: "",
    email: emails[0] || "",
    emails,
    allEmails: emails.join(", "),
    phone,
    linkedinUrl,
    websiteUrl: window.location.href,
    websiteLabel: ogSiteName || window.location.hostname.replace(/^www\./i, ""),
    socialLinks: Array.from(socialSet).slice(0, 6).join(", "),
    isVerified: "",
    isPremium: "",
    hasPronunciation: "",
    volunteering: "",
    memberId: "",
    profilePhotoUrl: ogImage,
    coverPhotoUrl: "",
    pageTitle: document.title || ""
  };
})();
