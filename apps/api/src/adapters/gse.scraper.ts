import { HistoricalData } from "../types/market.types";
import { cache } from "../cache/market.cache";
import { fetchUrlWithScraperFallback } from "./scraper.client";
import { parseHighchartsScript, parseAfxHistoryTable } from "./afx.parser";

const AF_BASE = "https://afx.kwayisi.org";
const inFlightHistory = new Map<string, Promise<HistoricalData>>();

export async function fetchGseHistory(symbol: string): Promise<HistoricalData> {
  const key = symbol.toUpperCase();
  const cached = cache.getGseHistory(key);
  if (cached) return cached;

  const existingPromise = inFlightHistory.get(key);
  if (existingPromise) return existingPromise;

  const task = (async (): Promise<HistoricalData> => {
    // Primary: chart JS endpoint or embedded JS for index
    try {
      const slug = symbol.toLowerCase() === "gse-ci" ? "" : symbol.toLowerCase();
      const chartUrl = `${AF_BASE}/chart/gse${slug ? "/" + slug : ""}`;

      const response = await fetchUrlWithScraperFallback(chartUrl, "text");
      const points = parseHighchartsScript(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "GSE",
          currency: "GHS",
          data: points,
        };
        cache.setGseHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[GSE] History fetch failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleGseHistory(key);
      if (stale) {
        console.log(`[GSE] Returning stale cache for ${symbol}`);
        return stale;
      }
    }

    // Fallback: scrape data-hist table
    try {
      const pageUrl = `${AF_BASE}/gse/${symbol.toLowerCase()}.html`;
      const response = await fetchUrlWithScraperFallback(pageUrl, "text");
      const points = parseAfxHistoryTable(String(response.body));

      if (points.length > 0) {
        const result: HistoricalData = {
          symbol: key,
          exchange: "GSE",
          currency: "GHS",
          data: points,
        };
        cache.setGseHistory(key, result);
        return result;
      }
    } catch (err) {
      console.error(`[GSE] HTML fallback failed for ${symbol}:`, err instanceof Error ? err.message : String(err));
      const stale = cache.getStaleGseHistory(key);
      if (stale) return stale;
    }

    throw new Error(`No data found for GSE symbol: ${symbol}`);
  })().finally(() => {
    inFlightHistory.delete(key);
  });

  inFlightHistory.set(key, task);
  return task;
}
