import { extractHostnameAndDomain, extractPathnameAndParams, validateURL } from "@/lib/utils";

// Wildcard patterns (a Plus feature) live in the same `website` fields as plain
// hostnames, so they sync like any other website. The part before the first "/"
// is the site, the part after it is the page, and "*" stands for any text:
//
//   youtube.com/shorts/*   everything under /shorts
//   *.reddit.com           reddit.com and all of its subdomains
//   reddit.com/r/all       only that page

// Hostnames can't contain either character, so this never matches a plain website.
export const isPattern = (website: string): boolean => /[*/]/.test(website);

// Patterns pause while the user doesn't have Plus. Plain websites always apply.
export const isPaused = (website: string, hasPlus: boolean): boolean =>
  !hasPlus && isPattern(website);

// Parses an address typed or visited by the user. Browser and extension pages
// return null: "*" would otherwise block the block screen.
const parseWebUrl = (url: string): URL | null => {
  const trimmed = url.trim();
  try {
    const parsed = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`);
    return /^https?:$/.test(parsed.protocol) ? parsed : null;
  } catch {
    return null;
  }
};

const withoutSchemeAndWww = (text: string): string =>
  text.trim().replace(/^[a-z*]+:\/\//i, "").replace(/^www\./i, "");

const splitPattern = (pattern: string): { host: string; path: string | null } => {
  const slash = pattern.indexOf("/");
  return slash === -1
    ? { host: pattern, path: null }
    : { host: pattern.slice(0, slash), path: pattern.slice(slash + 1) };
};

// Cleans up what the user typed. Returns null when it isn't a usable pattern.
export const normalizePattern = (input: string): string | null => {
  const pattern = withoutSchemeAndWww(input)
    .replace(/\*{2,}/g, "*")
    // "site.com?q=*" means "site.com/?q=*".
    .replace(/^([^/?#]+)(?=[?#])/, "$1/");

  if (!isPattern(pattern)) return null;

  const { host: rawHost, path } = splitPattern(pattern);
  const host = rawHost.toLowerCase();
  if (host.includes("*")) {
    const [name, port] = host.split(":");
    if (/[\s@?#]/.test(host) || name.split(".").some((label) => label === "")) return null;
    if (port !== undefined && !/^[\d*]+$/.test(port)) return null;
  } else if (!validateURL(host)) {
    return null;
  }

  return path === null ? host : `${host}/${path}`;
};

// Greedy wildcard match. Unlike a regular expression it cannot backtrack
// exponentially, so no pattern can freeze the extension.
const globMatch = (glob: string, text: string): boolean => {
  let g = 0;
  let i = 0;
  let star = -1;
  let resumeAt = 0;

  while (i < text.length) {
    if (glob[g] === "*") {
      star = g++;
      resumeAt = i;
    } else if (g < glob.length && glob[g] === text[i]) {
      g++;
      i++;
    } else if (star !== -1) {
      g = star + 1;
      i = ++resumeAt;
    } else {
      return false;
    }
  }
  while (glob[g] === "*") g++;
  return g === glob.length;
};

// URLs are percent-encoded, but people type readable text.
const readable = (text: string): string => {
  try {
    return decodeURI(text).toLowerCase();
  } catch {
    return text.toLowerCase();
  }
};

// Browsers report international domains in their xn-- form.
const toAsciiHost = (host: string): string =>
  host
    .split(".")
    .map((label) => {
      if (/^[\x00-\x7F]*$/.test(label)) return label;
      try {
        return new URL(`https://${label}`).hostname;
      } catch {
        return label;
      }
    })
    .join(".");

const hostMatches = (glob: string, url: URL): boolean => {
  const asciiGlob = toAsciiHost(glob);
  // "*.site.com" also covers site.com itself.
  const globs = asciiGlob.startsWith("*.") ? [asciiGlob, asciiGlob.slice(2)] : [asciiGlob];
  const hosts = [url.hostname, url.host].map((host) => host.replace(/^www\./, ""));
  return globs.some((g) => hosts.some((host) => globMatch(g, host)));
};

const withoutTrailingSlash = (path: string): string => path.replace(/\/+$/, "");

const pathMatches = (rawGlob: string, url: URL): boolean => {
  const suffixAt = rawGlob.search(/[?#]/);
  const glob = readable(
    suffixAt === -1
      ? withoutTrailingSlash(rawGlob)
      : withoutTrailingSlash(rawGlob.slice(0, suffixAt)) + rawGlob.slice(suffixAt)
  );

  // Query and hash only matter to patterns that reach into them, so a plain
  // "site.com/page" still matches "site.com/page?ref=home".
  const page = withoutTrailingSlash(url.pathname.slice(1));
  const pages = [page, page + url.search, page + url.search + url.hash].map(readable);

  // "site.com/shorts/*" also covers site.com/shorts itself, but "site.com/*/*"
  // doesn't cover the homepage.
  if (page !== "" && glob.endsWith("/*") && globMatch(glob.slice(0, -2), pages[0])) return true;
  return pages.some((candidate) => globMatch(glob, candidate));
};

// `website` is either a plain hostname or a pattern.
export const matchesWebsite = (website: string, url: string): boolean => {
  if (!isPattern(website)) return extractHostnameAndDomain(url) === website;

  const parsed = parseWebUrl(url);
  if (!parsed) return false;

  const { host, path } = splitPattern(website);
  return hostMatches(host, parsed) && (path === null || pathMatches(path, parsed));
};

export const websiteApplies = (website: string, url: string, hasPlus: boolean): boolean =>
  !isPaused(website, hasPlus) && matchesWebsite(website, url);

// Exceptions to a blocked website or pattern, stored in `allowedPaths`. They are
// paths on the same site: exact ones are free, ones with a "*" need Plus.

export const isWildcardPath = (path: string): boolean => path.includes("*");

// The site a website, URL or pattern belongs to, for showing in front of a path.
export const siteOf = (website: string): string =>
  withoutSchemeAndWww(website).split(/[/?#]/)[0].toLowerCase();

const coversSite = (hostGlob: string, site: string): boolean =>
  validateURL(site) && hostMatches(hostGlob, new URL(`https://${site}`));

// Accepts "watch*", "/watch*" and full addresses like "youtube.com/watch*", also
// when the rule is for "*.youtube.com".
export const normalizeAllowedPath = (input: string, website: string): string | null => {
  const text = withoutSchemeAndWww(input);
  const [typedSite, site] = [siteOf(text), siteOf(website)];
  const startsWithSite =
    /^[a-z*]+:\/\//i.test(input.trim()) ||
    typedSite === site ||
    coversSite(site, typedSite) ||
    (typedSite.includes(".") && coversSite(typedSite, site));
  const slash = text.indexOf("/");
  const path = startsWithSite ? (slash === -1 ? "" : text.slice(slash + 1)) : text.replace(/^\//, "");
  return path.replace(/\*{2,}/g, "*") || null;
};

export const isAllowedPage = (allowedPaths: string[], url: string, hasPlus: boolean): boolean => {
  const parsed = parseWebUrl(url);
  if (!parsed) return false;
  const exactPath = extractPathnameAndParams(url);
  return allowedPaths.some((path) => {
    if (isWildcardPath(path)) return hasPlus && pathMatches(path, parsed);
    // Compared in the same form, so the order of the parameters doesn't matter.
    return path !== "" && extractPathnameAndParams(`https://${parsed.host}/${path}`) === exactPath;
  });
};
