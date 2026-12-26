import { NseSnapshot, NseTicker, HistoricalData } from "../types/market.types";
import { cache } from "../cache/market.cache";
import { fetchUrlWithScraperFallback } from "./scraper.client";
import {
  parseAfxTickerRows,
  parseAfxPaginationUrls,
  parseAfxMarketOverview,
  parseHighchartsScript,
  parseAfxHistoryTable,
} from "./afx.parser";

const AF_BASE = "https://afx.kwayisi.org";
const inFlightHistory = new Map<string, Promise<HistoricalData>>();

// Nairobi Securities Exchange (Kenya) trading hours:
// 09:00–15:00 EAT (UTC+3) => 06:00–12:00 UTC, weekdays only
export function isNseOpen(): boolean {
  const now = new Date();
  const day = now.getUTCDay();
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  return day >= 1 && day <= 5 && mins >= 360 && mins < 720;
}

export async function fetchNseSnapshot(force = false): Promise<NseSnapshot> {
  const open = isNseOpen();
  const cached = cache.getNseSnapshot();
  if (!force && cached.tickers.length > 0 && !cache.isNseSnapshotStale(open)) {
    return cached;
  }

  console.log("[NSE] Starting fetch...");
  try {
    const page1Url = `${AF_BASE}/nse/`;
    const page1 = await fetchUrlWithScraperFallback(page1Url, "text");
    const page1Html = String(page1.body);

    const overview = parseAfxMarketOverview(page1Html);
    const bySymbol = new Map<string, NseTicker>();

    for (const ticker of parseAfxTickerRows(page1Html, "KES")) {
      bySymbol.set(ticker.symbol, ticker);
    }

    // NSE currently fits on 1 page (~74 tickers); only fetch extra pages if pagination appears
    const nextPages = parseAfxPaginationUrls(page1Html, page1Url);
    for (const pageUrl of nextPages) {
      const pageRes = await fetchUrlWithScraperFallback(pageUrl, "text");
      for (const ticker of parseAfxTickerRows(String(pageRes.body), "KES")) {
        bySymbol.set(ticker.symbol, ticker);
      }
    }

    const tickers = [...bySymbol.values()];

    if (tickers.length > 0) {
      const snapshot: NseSnapshot = {
        exchange: "NSE",
        status: open ? "OPEN" : "CLOSED",
        last_updated: new Date().toISOString(),
        all_share_index: overview.all_share_index,
        index_change_pct: overview.index_change_pct,
        market_cap: overview.market_cap,
        tickers,
      };
      cache.setNseSnapshot(snapshot);
      console.log(`[NSE] Cached snapshot with ${tickers.length} tickers`);
      return snapshot;
    }

    throw new Error("Parsed 0 tickers from Kwayisi NSE HTML");
  } catch (err) {
    console.error("[NSE] Fetch failed:", err instanceof Error ? err.message : String(err));
    cache.recordFailure("snapshot:nse");
    const existing = cache.getNseSnapshot();
    if (existing.tickers.length > 0) {
      console.log("[NSE] Returning stale snapshot on failure");
      return existing;
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function fetchNseHistory(symbol: string): Promise<HistoricalData> {
  const key = symbol.toUpperCase();
  const cached = cache.getNseHistory(key);
  if (cached) return cached;

  const existingPromise = inFlightHistory.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<HistoricalData> => {
    try {
      const slug = symbol.toLowerCase() === "nasi" ? "" : symbol.toLowerCase();
      const chartUrl = `${AF_BASE}/chart/nse${slug ? "/" + slug : ""}`;

      const response = await fetchUrlWithScraperFallback(chartUrl, "text");
      const points = parseHighchartsScript(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "NSE",
          currency: "KES",
          data: points,
        };
        cache.setNseHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[NSE] History fetch failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleNseHistory(key);
      if (stale) return stale;
    }

    try {
      const pageUrl = `${AF_BASE}/nse/${symbol.toLowerCase()}.html`;
      const response = await fetchUrlWithScraperFallback(pageUrl, "text");
      const points = parseAfxHistoryTable(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "NSE",
          currency: "KES",
          data: points,
        };
        cache.setNseHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[NSE] HTML fallback failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleNseHistory(key);
      if (stale) return stale;
    }

    throw new Error(`No data found for NSE symbol: ${symbol}`);
  })().finally(() => {
    inFlightHistory.delete(key);
  });

  inFlightHistory.set(key, task);
  return task;
}
