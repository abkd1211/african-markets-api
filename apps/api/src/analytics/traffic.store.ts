import crypto from "crypto";
import { cache } from "../cache/market.cache";
import { getRateLimitStatus, getScraperStats } from "../adapters/scraper.client";

interface HourlyBucket {
  hour: string; // ISO hour prefix "2026-12-26T09"
  pageviews: number;
  apiRequests: number;
  apiErrors: number;
}

interface RecentEvent {
  ts: string;
  type: "pageview" | "api";
  method?: string;
  path: string;
  status?: number;
  durationMs?: number;
  referrer?: string;
}

const MAX_RECENT_EVENTS = 30;
const MAX_MAP_KEYS = 200;
const startedAt = Date.now();

let totalPageviews = 0;
let totalApiRequests = 0;
let totalApiErrors = 0;
let totalApiLatencyMs = 0;

let currentDay = new Date().toISOString().slice(0, 10);
const uniqueVisitorsToday = new Set<string>();
const uniqueVisitorsSinceBoot = new Set<string>();

const hourlyBuckets = new Map<string, HourlyBucket>();
const pageCounts = new Map<string, number>();
const endpointCounts = new Map<string, number>();
const referrerCounts = new Map<string, number>();
const recentEvents: RecentEvent[] = [];

function getUtcDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function getUtcHourKey(date = new Date()): string {
  return date.toISOString().slice(0, 13); // "YYYY-MM-DDTHH"
}

function ensureCurrentDay() {
  const today = getUtcDay();
  if (today !== currentDay) {
    currentDay = today;
    uniqueVisitorsToday.clear();
  }
}

function incrementBounded(map: Map<string, number>, key: string) {
  if (!map.has(key) && map.size >= MAX_MAP_KEYS) return;
  map.set(key, (map.get(key) ?? 0) + 1);
}

function getOrCreateBucket(hourKey: string): HourlyBucket {
  let bucket = hourlyBuckets.get(hourKey);
  if (!bucket) {
    bucket = { hour: hourKey, pageviews: 0, apiRequests: 0, apiErrors: 0 };
    hourlyBuckets.set(hourKey, bucket);
    // Keep at most 48 hourly buckets in memory
    if (hourlyBuckets.size > 48) {
      const oldestKey = hourlyBuckets.keys().next().value;
      if (oldestKey) hourlyBuckets.delete(oldestKey);
    }
  }
  return bucket;
}

function pushEvent(event: RecentEvent) {
  recentEvents.unshift(event);
  if (recentEvents.length > MAX_RECENT_EVENTS) {
    recentEvents.length = MAX_RECENT_EVENTS;
  }
}

export function hashVisitor(ip: string, userAgent: string): string {
  ensureCurrentDay();
  return crypto
    .createHash("sha256")
    .update(`${currentDay}|${ip}|${userAgent}`)
    .digest("hex")
    .slice(0, 12);
}

export function normalizeEndpoint(rawPath: string): string {
  const clean = rawPath.split("?")[0] || "/";
  return clean
    .replace(/^(\/api\/v1\/history\/(?:gse|ngx|jse|nse))\/[^/]+$/i, "$1/:symbol")
    .replace(/^(\/api\/v1\/markets\/gse\/ticker)\/[^/]+$/i, "$1/:symbol");
}

function normalizeReferrer(raw?: string): string {
  if (!raw || !raw.trim()) return "Direct";
  try {
    const host = new URL(raw).hostname.replace(/^www\./, "");
    return host || "Direct";
  } catch {
    return "Direct";
  }
}

export function recordApiRequest(params: {
  method: string;
  path: string;
  status: number;
  durationMs: number;
  visitorHash: string;
}) {
  ensureCurrentDay();
  totalApiRequests++;
  totalApiLatencyMs += params.durationMs;
  const isError = params.status >= 400;
  if (isError) totalApiErrors++;

  uniqueVisitorsToday.add(params.visitorHash);
  if (uniqueVisitorsSinceBoot.size < 10_000) {
    uniqueVisitorsSinceBoot.add(params.visitorHash);
  }

  const bucket = getOrCreateBucket(getUtcHourKey());
  bucket.apiRequests++;
  if (isError) bucket.apiErrors++;

  const normalized = normalizeEndpoint(params.path);
  incrementBounded(endpointCounts, `${params.method} ${normalized}`);

  pushEvent({
    ts: new Date().toISOString(),
    type: "api",
    method: params.method,
    path: params.path.split("?")[0],
    status: params.status,
    durationMs: Math.round(params.durationMs),
  });
}

export function recordPageView(params: {
  path: string;
  referrer?: string;
  visitorHash: string;
}) {
  ensureCurrentDay();
  const cleanPath = (params.path || "/").split("?")[0].slice(0, 120);
  if (cleanPath.startsWith("/monitor")) return;

  totalPageviews++;
  uniqueVisitorsToday.add(params.visitorHash);
  if (uniqueVisitorsSinceBoot.size < 10_000) {
    uniqueVisitorsSinceBoot.add(params.visitorHash);
  }

  const bucket = getOrCreateBucket(getUtcHourKey());
  bucket.pageviews++;

  incrementBounded(pageCounts, cleanPath);
  const ref = normalizeReferrer(params.referrer);
  incrementBounded(referrerCounts, ref);

  pushEvent({
    ts: new Date().toISOString(),
    type: "pageview",
    path: cleanPath,
    referrer: ref,
  });
}

function topEntries(map: Map<string, number>, limit = 10) {
  return [...map.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([key, count]) => ({ key, count }));
}

function last24HoursSeries(): HourlyBucket[] {
  const now = new Date();
  const series: HourlyBucket[] = [];
  for (let i = 23; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 60 * 60 * 1000);
    const key = getUtcHourKey(d);
    const existing = hourlyBuckets.get(key);
    series.push(
      existing ?? {
        hour: key,
        pageviews: 0,
        apiRequests: 0,
        apiErrors: 0,
      }
    );
  }
  return series;
}

export function getTrafficStats() {
  ensureCurrentDay();
  const mem = process.memoryUsage();
  return {
    timestamp: new Date().toISOString(),
    uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
    memory_mb: Math.round((mem.rss / 1024 / 1024) * 10) / 10,
    totals: {
      pageviews: totalPageviews,
      unique_visitors_today: uniqueVisitorsToday.size,
      unique_visitors_since_boot: uniqueVisitorsSinceBoot.size,
      api_requests: totalApiRequests,
      api_errors: totalApiErrors,
      error_rate_pct:
        totalApiRequests > 0
          ? parseFloat(((totalApiErrors / totalApiRequests) * 100).toFixed(2))
          : 0,
      avg_latency_ms:
        totalApiRequests > 0
          ? Math.round(totalApiLatencyMs / totalApiRequests)
          : 0,
    },
    hourly: last24HoursSeries(),
    top_pages: topEntries(pageCounts, 10),
    top_endpoints: topEntries(endpointCounts, 10),
    top_referrers: topEntries(referrerCounts, 8),
    recent_events: recentEvents.slice(0, 20),
    exchanges: cache.getCacheHealth(),
    scraper: getScraperStats(),
    rate_limits: getRateLimitStatus(),
  };
}
