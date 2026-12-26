import { NgxSnapshot, NgxTicker, HistoricalData } from "../types/market.types";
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

export function isNgxOpen(): boolean {
  const now = new Date();
  const day = now.getUTCDay();
  const mins = now.getUTCHours() * 60 + now.getUTCMinutes();
  return day >= 1 && day <= 5 && mins >= 510 && mins < 810;
}

export async function fetchNgxSnapshot(force = false): Promise<NgxSnapshot> {
  const open = isNgxOpen();
  const cached = cache.getNgxSnapshot();
  if (!force && cached.tickers.length > 0 && !cache.isNgxSnapshotStale(open)) {
    return cached;
  }

  console.log("[NGX] Starting fetch...");
  try {
    const page1Url = `${AF_BASE}/ngx/`;
    const page1 = await fetchUrlWithScraperFallback(page1Url, "text");
    const page1Html = String(page1.body);

    const overview = parseAfxMarketOverview(page1Html);
    const bySymbol = new Map<string, NgxTicker>();

    for (const ticker of parseAfxTickerRows(page1Html, "NGN")) {
      bySymbol.set(ticker.symbol, ticker);
    }

    // Dynamically follow pagination (e.g., ?page=2); scraper.client handles host spacing
    const nextPages = parseAfxPaginationUrls(page1Html, page1Url);
    for (const pageUrl of nextPages) {
      const pageRes = await fetchUrlWithScraperFallback(pageUrl, "text");
      for (const ticker of parseAfxTickerRows(String(pageRes.body), "NGN")) {
        bySymbol.set(ticker.symbol, ticker);
      }
    }

    const tickers = [...bySymbol.values()];

    if (tickers.length > 0) {
      const snapshot: NgxSnapshot = {
        exchange: "NGX",
        status: open ? "OPEN" : "CLOSED",
        last_updated: new Date().toISOString(),
        all_share_index: overview.all_share_index,
        index_change_pct: overview.index_change_pct,
        market_cap: overview.market_cap,
        tickers,
      };
      cache.setNgxSnapshot(snapshot);
      console.log(`[NGX] Cached snapshot with ${tickers.length} tickers`);
      return snapshot;
    }

    throw new Error("Parsed 0 tickers from Kwayisi NGX HTML");
  } catch (err) {
    console.error("[NGX] Fetch failed:", err instanceof Error ? err.message : String(err));
    cache.recordFailure("snapshot:ngx");
    const existing = cache.getNgxSnapshot();
    if (existing.tickers.length > 0) {
      console.log("[NGX] Returning stale snapshot on failure");
      return existing;
    }
    throw err instanceof Error ? err : new Error(String(err));
  }
}

export async function fetchNgxHistory(symbol: string): Promise<HistoricalData> {
  const key = symbol.toUpperCase();
  const cached = cache.getNgxHistory(key);
  if (cached) return cached;

  const existingPromise = inFlightHistory.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<HistoricalData> => {
    try {
      const slug = symbol.toLowerCase() === "asi" ? "" : symbol.toLowerCase();
      const chartUrl = `${AF_BASE}/chart/ngx${slug ? "/" + slug : ""}`;

      const response = await fetchUrlWithScraperFallback(chartUrl, "text");
      const points = parseHighchartsScript(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "NGX",
          currency: "NGN",
          data: points,
        };
        cache.setNgxHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[NGX] History fetch failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleNgxHistory(key);
      if (stale) return stale;
    }

    try {
      const pageUrl = `${AF_BASE}/ngx/${symbol.toLowerCase()}.html`;
      const response = await fetchUrlWithScraperFallback(pageUrl, "text");
      const points = parseAfxHistoryTable(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "NGX",
          currency: "NGN",
          data: points,
        };
        cache.setNgxHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[NGX] HTML fallback failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleNgxHistory(key);
      if (stale) return stale;
    }

    throw new Error(`No data found for NGX symbol: ${symbol}`);
  })().finally(() => {
    inFlightHistory.delete(key);
  });

  inFlightHistory.set(key, task);
  return task;
}
