import { MarketSnapshot, Ticker, CompanyProfile } from "../types/market.types";
import { cache } from "../cache/market.cache";
import { fetchUrlWithScraperFallback } from "./scraper.client";

const BASE = process.env.GSE_API_BASE || "https://dev.kwayisi.org/apis/gse";
const inFlightProfiles = new Map<string, Promise<CompanyProfile>>();

// GSE trading hours: 10:00–15:00 GMT, weekdays only
export function isGseOpen(): boolean {
  const now = new Date();
  const day = now.getUTCDay(); // 0=Sun, 6=Sat
  const hour = now.getUTCHours();
  const minute = now.getUTCMinutes();
  const timeInMinutes = hour * 60 + minute;
  const open = 10 * 60;   // 10:00 GMT
  const close = 15 * 60;  // 15:00 GMT
  return day >= 1 && day <= 5 && timeInMinutes >= open && timeInMinutes < close;
}

interface KwayisiLiveTicker {
  name: string;
  price: number;
  change: number;
  volume: number;
}

export async function fetchGseSnapshot(force = false): Promise<MarketSnapshot> {
  const open = isGseOpen();
  const cached = cache.getGseSnapshot();
  if (!force && cached.tickers.length > 0 && !cache.isGseSnapshotStale(open)) {
    return cached;
  }

  console.log("[GSE] Starting fetch...");
  try {
    const targetUrl = `${BASE}/live`;
    const response = await fetchUrlWithScraperFallback(targetUrl, "json");
    const data = response.body as KwayisiLiveTicker[];
    if (!Array.isArray(data) || data.length === 0) {
      throw new Error("Received empty or invalid GSE live payload");
    }
    console.log(`[GSE] Fetched ${data.length} tickers`);

    const tickers: Ticker[] = data.map((t) => {
      const prev = t.price - t.change;
      return {
        symbol: t.name,
        price: t.price,
        change: t.change,
        change_pct: prev > 0 ? parseFloat(((t.change / prev) * 100).toFixed(2)) : 0,
        volume: t.volume,
        currency: "GHS",
      };
    });

    const snapshot: MarketSnapshot = {
      exchange: "GSE",
      status: open ? "OPEN" : "CLOSED",
      last_updated: new Date().toISOString(),
      tickers,
    };

    cache.setGseSnapshot(snapshot);
    console.log(`[GSE] Cached snapshot with ${tickers.length} tickers`);
    return snapshot;
  } catch (err) {
    console.error("[GSE] Fetch failed:", err instanceof Error ? err.message : String(err));
    cache.recordFailure("snapshot:gse");
    const existing = cache.getGseSnapshot();
    if (existing.tickers.length > 0) {
      console.log("[GSE] Returning stale snapshot on failure");
      return existing;
    }
    throw err;
  }
}

interface KwayisiEquity {
  name: string;
  price: number;
  capital?: number;
  dps?: number;
  eps?: number;
  shares?: number;
  company: {
    name: string;
    sector?: string;
    industry?: string;
    website?: string;
  };
}

export async function fetchGseProfile(symbol: string): Promise<CompanyProfile> {
  const key = symbol.toUpperCase();
  const cached = cache.getProfile(key);
  if (cached) return cached;

  const existingPromise = inFlightProfiles.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<CompanyProfile> => {
    const targetUrl = `${BASE}/equities/${symbol.toLowerCase()}`;
    try {
      const response = await fetchUrlWithScraperFallback(targetUrl, "json");
      const data = response.body as KwayisiEquity;

      const profile: CompanyProfile = {
        symbol: data.name,
        exchange: "GSE",
        price: data.price,
        market_cap: data.capital ?? null,
        eps: data.eps ?? null,
        dps: data.dps ?? null,
        shares_outstanding: data.shares ?? null,
        company: {
          full_name: data.company.name,
          sector: data.company.sector ?? null,
          industry: data.company.industry ?? null,
          website: data.company.website ?? null,
        },
      };

      cache.setProfile(key, profile);
      return profile;
    } catch (err) {
      console.error(`[GSE] Profile fetch failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleProfile(key);
      if (stale) return stale;
      throw err;
    }
  })().finally(() => {
    inFlightProfiles.delete(key);
  });

  inFlightProfiles.set(key, task);
  return task;
}
