const gotScrapingPromise = new Function("return import('got-scraping')")().then((m: any) => m.gotScraping);
const DEFAULT_USER_AGENT =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36";

// Kwayisi robots.txt specifies `Crawl-delay: 60`, and rapid bursts can trigger IP blocks.
// Serialize outgoing requests per upstream host with a polite minimum interval.
const MIN_HOST_INTERVAL_MS = Math.max(
  1000,
  parseInt(process.env.KWAYISI_MIN_INTERVAL_MS || "3000", 10) || 3000
);
const DEFAULT_429_COOLDOWN_MS = 60_000;
const MAX_RETRY_AFTER_MS = 120_000;

interface FetchResult {
  statusCode: number;
  body: string | unknown;
  headers?: Record<string, string | string[] | undefined>;
}

const hostQueues = new Map<string, Promise<unknown>>();
const hostNextAllowedAt = new Map<string, number>();
const inFlightRequests = new Map<string, Promise<FetchResult>>();

const scraperStats = {
  proxySuccess: 0,
  proxyFailed: 0,
  directSuccess: 0,
  directFailed: 0,
  rateLimited429: 0,
  deduplicatedHits: 0,
};

export function getScraperStats() {
  return { ...scraperStats };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function getHostname(targetUrl: string): string {
  try {
    return new URL(targetUrl).hostname.toLowerCase();
  } catch {
    return "default";
  }
}

function parseRetryAfterMs(headerValue: string | string[] | undefined): number {
  const raw = Array.isArray(headerValue) ? headerValue[0] : headerValue;
  if (!raw) return DEFAULT_429_COOLDOWN_MS;
  const seconds = Number(raw);
  if (!isNaN(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
  }
  const dateMs = Date.parse(raw);
  if (!isNaN(dateMs)) {
    const delta = dateMs - Date.now();
    if (delta > 0) return Math.min(delta, MAX_RETRY_AFTER_MS);
  }
  return DEFAULT_429_COOLDOWN_MS;
}

function scheduleForHost<T>(hostname: string, task: () => Promise<T>): Promise<T> {
  const previous = hostQueues.get(hostname) ?? Promise.resolve();

  const next = previous
    .catch(() => undefined)
    .then(async () => {
      const now = Date.now();
      const nextAllowed = hostNextAllowedAt.get(hostname) ?? 0;
      const waitMs = nextAllowed - now;
      if (waitMs > 0) {
        await sleep(waitMs);
      }

      // Reserve the minimum spacing before firing the request so subsequent
      // queued requests are always spaced apart even if this one fails fast.
      hostNextAllowedAt.set(hostname, Date.now() + MIN_HOST_INTERVAL_MS);
      return task();
    });

  hostQueues.set(hostname, next);
  next.finally(() => {
    if (hostQueues.get(hostname) === next) {
      hostQueues.delete(hostname);
    }
  });

  return next;
}

export function getRateLimitStatus(): Record<string, { cooldownRemainingMs: number }> {
  const now = Date.now();
  const status: Record<string, { cooldownRemainingMs: number }> = {};
  for (const [host, nextAt] of hostNextAllowedAt.entries()) {
    const remaining = Math.max(0, nextAt - now);
    if (remaining > 0) {
      status[host] = { cooldownRemainingMs: remaining };
    }
  }
  return status;
}

function parseScraperKeys(): string[] {
  const keys = new Set<string>();
  const primary = process.env.SCRAPER_API_KEY?.trim();
  if (primary) keys.add(primary);
  const additional =
    process.env.SCRAPER_API_KEYS?.split(/[,;\s]+/)
      .map((key) => key.trim())
      .filter(Boolean) ?? [];
  additional.forEach((key) => keys.add(key));
  return [...keys];
}

function buildProxyUrl(targetUrl: string, apiKey: string): string {
  return `https://api.scraperapi.com/?api_key=${apiKey}&url=${encodeURIComponent(targetUrl)}`;
}

function isLikelyFullDocument(body: string): boolean {
  const trimmed = body.trimStart().toLowerCase();
  return (
    trimmed.startsWith("<!doctype") ||
    trimmed.startsWith("<html") ||
    trimmed.startsWith("$(function") ||
    trimmed.startsWith("[{")
  );
}

function isBlockedProxyResponse(status: number, body: string): boolean {
  // Explicit HTTP errors from ScraperAPI or upstream target
  if (status === 401 || status === 403 || status === 429 || status >= 500) {
    return true;
  }

  // Never reject a valid 200 OK full HTML/JS/JSON document because of incidental
  // words (e.g., user comments on Kwayisi containing "subscription" or "error").
  if (status >= 200 && status < 300) {
    if (body.length >= 2000 || isLikelyFullDocument(body)) {
      return false;
    }
  }

  const normalized = body.toLowerCase();
  return (
    normalized.includes("exhausted the api credits") ||
    normalized.includes("api credits for the month") ||
    normalized.includes("invalid api key") ||
    normalized.includes("account has been suspended") ||
    normalized.includes("upgrade your plan") ||
    normalized.includes("request failed")
  );
}

function parseBodyIfJson(body: string, responseType: "text" | "json"): string | unknown {
  if (responseType !== "json") return body;
  try {
    return JSON.parse(body);
  } catch (err: any) {
    throw new Error(`Invalid JSON response: ${err?.message ?? String(err)}`);
  }
}

async function fetchDirect(
  gotScraping: any,
  targetUrl: string,
  hostname: string,
  responseType: "text" | "json"
): Promise<FetchResult> {
  try {
    const response = await gotScraping.get(targetUrl, {
      timeout: { request: 30000 },
      responseType: "text",
      throwHttpErrors: false,
      headers: {
        "User-Agent": DEFAULT_USER_AGENT,
        Accept:
          responseType === "json"
            ? "application/json, text/plain, */*"
            : "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        Referer: targetUrl,
      },
    });

    if (response.statusCode === 429) {
      scraperStats.rateLimited429++;
      const cooldownMs = parseRetryAfterMs(response.headers?.["retry-after"]);
      hostNextAllowedAt.set(hostname, Date.now() + cooldownMs);
      throw new Error(`HTTP 429 Too Many Requests (backing off ${Math.round(cooldownMs / 1000)}s)`);
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      throw new Error(`HTTP ${response.statusCode}: ${String(response.body).slice(0, 160)}`);
    }

    scraperStats.directSuccess++;
    return {
      statusCode: response.statusCode,
      body: parseBodyIfJson(String(response.body), responseType),
      headers: response.headers,
    };
  } catch (err: any) {
    scraperStats.directFailed++;
    throw new Error(`direct fetch failed: ${err?.message ?? String(err)}`);
  }
}

async function executeFetchWithFallback(
  targetUrl: string,
  hostname: string,
  responseType: "text" | "json"
): Promise<FetchResult> {
  const gotScraping = await gotScrapingPromise;
  const keys = parseScraperKeys();

  let lastProxyError: Error | null = null;

  for (const apiKey of keys) {
    const proxyUrl = buildProxyUrl(targetUrl, apiKey);
    try {
      const response = await gotScraping.get(proxyUrl, {
        timeout: { request: 30000 },
        responseType: "text",
        throwHttpErrors: false,
      });

      const bodyText = String(response.body ?? "");

      if (response.statusCode === 429) {
        scraperStats.rateLimited429++;
        const cooldownMs = parseRetryAfterMs(response.headers?.["retry-after"]);
        hostNextAllowedAt.set(hostname, Date.now() + cooldownMs);
      }

      if (!isBlockedProxyResponse(response.statusCode, bodyText)) {
        scraperStats.proxySuccess++;
        return {
          statusCode: response.statusCode,
          body: parseBodyIfJson(bodyText, responseType),
          headers: response.headers,
        };
      }

      scraperStats.proxyFailed++;
      lastProxyError = new Error(
        `[scraper] Proxy response blocked (${response.statusCode}) for key ${apiKey.slice(0, 8)}...`
      );
      console.warn(lastProxyError.message);
    } catch (err: any) {
      scraperStats.proxyFailed++;
      const message = err?.message ?? String(err);
      lastProxyError = new Error(
        `[scraper] Proxy fetch failed for key ${apiKey.slice(0, 8)}...: ${message}`
      );
      console.warn(lastProxyError.message);
      continue;
    }
  }

  if (keys.length === 0) {
    console.warn("[scraper] No SCRAPER_API_KEY or SCRAPER_API_KEYS configured. Attempting direct fetch.");
  } else {
    console.warn("[scraper] All ScraperAPI keys failed or are blocked. Attempting direct fetch.");
  }

  try {
    return await fetchDirect(gotScraping, targetUrl, hostname, responseType);
  } catch (err: any) {
    throw new Error(
      `[scraper] Direct fetch failed: ${err?.message ?? String(err)}; proxy last error: ${lastProxyError?.message ?? "none"}`
    );
  }
}

export async function fetchUrlWithScraperFallback(
  targetUrl: string,
  responseType: "text" | "json" = "text"
): Promise<FetchResult> {
  const dedupeKey = `${responseType}:${targetUrl}`;
  const existing = inFlightRequests.get(dedupeKey);
  if (existing) {
    scraperStats.deduplicatedHits++;
    return existing;
  }

  const hostname = getHostname(targetUrl);
  const promise = scheduleForHost(hostname, () =>
    executeFetchWithFallback(targetUrl, hostname, responseType)
  ).finally(() => {
    inFlightRequests.delete(dedupeKey);
  });

  inFlightRequests.set(dedupeKey, promise);
  return promise;
}
