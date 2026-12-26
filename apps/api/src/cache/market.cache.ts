import {
  MarketSnapshot,
  CompanyProfile,
  HistoricalData,
  NgxSnapshot,
  JseSnapshot,
  NseSnapshot,
} from "../types/market.types";

// Rate-limit friendly TTLs (Kwayisi robots.txt Crawl-delay: 60)
const OPEN_SNAPSHOT_TTL = 30 * 60 * 1000;      // 30 min while exchange is actively trading
const OPEN_JSE_SNAPSHOT_TTL = 60 * 60 * 1000;  // 60 min for JSE (5 pages -> gentle on Kwayisi)
const CLOSED_SNAPSHOT_TTL = 6 * 60 * 60 * 1000; // 6 hours while exchange is closed
const HISTORICAL_TTL = 6 * 60 * 60 * 1000;     // 6 hours (daily EOD close series)
const PROFILE_TTL = 24 * 60 * 60 * 1000;       // 24 hours (company fundamentals)
const FAILURE_COOLDOWN_MS = 60 * 1000;         // 60s cooldown after failed empty-cache fetch

interface Entry<T> {
  data: T;
  ts: number;
}

function isStale<T>(entry: Entry<T> | null, ttl: number): boolean {
  if (!entry || entry.ts === 0) return true;
  return Date.now() - entry.ts > ttl;
}

function snapshotTtl(isOpen: boolean, openTtl = OPEN_SNAPSHOT_TTL): number {
  return isOpen ? openTtl : CLOSED_SNAPSHOT_TTL;
}

// Initial empty states to prevent blocking on first run
const emptyGse: MarketSnapshot = {
  exchange: "GSE",
  status: "CLOSED",
  last_updated: new Date().toISOString(),
  tickers: [],
};

const emptyNgx: NgxSnapshot = {
  exchange: "NGX",
  status: "CLOSED",
  last_updated: new Date().toISOString(),
  tickers: [],
};

const emptyJse: JseSnapshot = {
  exchange: "JSE",
  status: "CLOSED",
  last_updated: new Date().toISOString(),
  tickers: [],
};

const emptyNse: NseSnapshot = {
  exchange: "NSE",
  status: "CLOSED",
  last_updated: new Date().toISOString(),
  tickers: [],
};

// GSE (Ghana)
let gseSnapshot: Entry<MarketSnapshot> = { data: emptyGse, ts: 0 };
const gseProfiles = new Map<string, Entry<CompanyProfile>>();
const gseHistory = new Map<string, Entry<HistoricalData>>();

// NGX (Nigeria)
let ngxSnapshot: Entry<NgxSnapshot> = { data: emptyNgx, ts: 0 };
const ngxHistory = new Map<string, Entry<HistoricalData>>();

// JSE (South Africa)
let jseSnapshot: Entry<JseSnapshot> = { data: emptyJse, ts: 0 };
const jseHistory = new Map<string, Entry<HistoricalData>>();

// NSE (Kenya)
let nseSnapshot: Entry<NseSnapshot> = { data: emptyNse, ts: 0 };
const nseHistory = new Map<string, Entry<HistoricalData>>();

// Failure cooldown tracker per key (prevents hammering Kwayisi on empty-cache failures)
const lastFailures = new Map<string, number>();

export const cache = {
  // Failure cooldown helpers
  recordFailure(key: string) {
    lastFailures.set(key, Date.now());
  },
  clearFailure(key: string) {
    lastFailures.delete(key);
  },
  isInFailureCooldown(key: string): boolean {
    const ts = lastFailures.get(key);
    if (!ts) return false;
    return Date.now() - ts < FAILURE_COOLDOWN_MS;
  },

  // GSE snapshot
  setGseSnapshot(data: MarketSnapshot) {
    gseSnapshot = { data, ts: Date.now() };
    lastFailures.delete("snapshot:gse");
  },
  getGseSnapshot() {
    return gseSnapshot.data;
  },
  hasGseSnapshot() {
    return gseSnapshot.data.tickers.length > 0;
  },
  isGseSnapshotStale(isOpen = true) {
    if (gseSnapshot.data.tickers.length === 0) return true;
    return isStale(gseSnapshot, snapshotTtl(isOpen));
  },

  // GSE profiles
  setProfile(symbol: string, data: CompanyProfile) {
    gseProfiles.set(symbol.toUpperCase(), { data, ts: Date.now() });
  },
  getProfile(symbol: string) {
    const entry = gseProfiles.get(symbol.toUpperCase());
    return isStale(entry ?? null, PROFILE_TTL) ? null : entry?.data ?? null;
  },
  getStaleProfile(symbol: string) {
    return gseProfiles.get(symbol.toUpperCase())?.data ?? null;
  },

  // GSE history
  setGseHistory(symbol: string, data: HistoricalData) {
    gseHistory.set(symbol.toUpperCase(), { data, ts: Date.now() });
  },
  getGseHistory(symbol: string) {
    const entry = gseHistory.get(symbol.toUpperCase());
    return isStale(entry ?? null, HISTORICAL_TTL) ? null : entry?.data ?? null;
  },
  getStaleGseHistory(symbol: string) {
    return gseHistory.get(symbol.toUpperCase())?.data ?? null;
  },

  // NGX snapshot
  setNgxSnapshot(data: NgxSnapshot) {
    ngxSnapshot = { data, ts: Date.now() };
    lastFailures.delete("snapshot:ngx");
  },
  getNgxSnapshot() {
    return ngxSnapshot.data;
  },
  hasNgxSnapshot() {
    return ngxSnapshot.data.tickers.length > 0;
  },
  isNgxSnapshotStale(isOpen = true) {
    if (ngxSnapshot.data.tickers.length === 0) return true;
    return isStale(ngxSnapshot, snapshotTtl(isOpen));
  },

  // NGX history
  setNgxHistory(symbol: string, data: HistoricalData) {
    ngxHistory.set(symbol.toUpperCase(), { data, ts: Date.now() });
  },
  getNgxHistory(symbol: string) {
    const entry = ngxHistory.get(symbol.toUpperCase());
    return isStale(entry ?? null, HISTORICAL_TTL) ? null : entry?.data ?? null;
  },
  getStaleNgxHistory(symbol: string) {
    return ngxHistory.get(symbol.toUpperCase())?.data ?? null;
  },

  // JSE (South Africa) snapshot
  setJseSnapshot(data: JseSnapshot) {
    jseSnapshot = { data, ts: Date.now() };
    lastFailures.delete("snapshot:jse");
  },
  getJseSnapshot() {
    return jseSnapshot.data;
  },
  hasJseSnapshot() {
    return jseSnapshot.data.tickers.length > 0;
  },
  isJseSnapshotStale(isOpen = true) {
    if (jseSnapshot.data.tickers.length === 0) return true;
    return isStale(jseSnapshot, snapshotTtl(isOpen, OPEN_JSE_SNAPSHOT_TTL));
  },

  // JSE (South Africa) history
  setJseHistory(symbol: string, data: HistoricalData) {
    jseHistory.set(symbol.toUpperCase(), { data, ts: Date.now() });
  },
  getJseHistory(symbol: string) {
    const entry = jseHistory.get(symbol.toUpperCase());
    return isStale(entry ?? null, HISTORICAL_TTL) ? null : entry?.data ?? null;
  },
  getStaleJseHistory(symbol: string) {
    return jseHistory.get(symbol.toUpperCase())?.data ?? null;
  },

  // NSE (Kenya) snapshot
  setNseSnapshot(data: NseSnapshot) {
    nseSnapshot = { data, ts: Date.now() };
    lastFailures.delete("snapshot:nse");
  },
  getNseSnapshot() {
    return nseSnapshot.data;
  },
  hasNseSnapshot() {
    return nseSnapshot.data.tickers.length > 0;
  },
  isNseSnapshotStale(isOpen = true) {
    if (nseSnapshot.data.tickers.length === 0) return true;
    return isStale(nseSnapshot, snapshotTtl(isOpen));
  },

  // NSE (Kenya) history
  setNseHistory(symbol: string, data: HistoricalData) {
    nseHistory.set(symbol.toUpperCase(), { data, ts: Date.now() });
  },
  getNseHistory(symbol: string) {
    const entry = nseHistory.get(symbol.toUpperCase());
    return isStale(entry ?? null, HISTORICAL_TTL) ? null : entry?.data ?? null;
  },
  getStaleNseHistory(symbol: string) {
    return nseHistory.get(symbol.toUpperCase())?.data ?? null;
  },

  // Health snapshot for /health and /monitor
  getCacheHealth() {
    return {
      GSE: {
        tickers: gseSnapshot.data.tickers.length,
        status: gseSnapshot.data.status,
        last_updated: gseSnapshot.ts > 0 ? gseSnapshot.data.last_updated : null,
      },
      NGX: {
        tickers: ngxSnapshot.data.tickers.length,
        status: ngxSnapshot.data.status,
        last_updated: ngxSnapshot.ts > 0 ? ngxSnapshot.data.last_updated : null,
      },
      JSE: {
        tickers: jseSnapshot.data.tickers.length,
        status: jseSnapshot.data.status,
        last_updated: jseSnapshot.ts > 0 ? jseSnapshot.data.last_updated : null,
      },
      NSE: {
        tickers: nseSnapshot.data.tickers.length,
        status: nseSnapshot.data.status,
        last_updated: nseSnapshot.ts > 0 ? nseSnapshot.data.last_updated : null,
      },
      cached_histories: gseHistory.size + ngxHistory.size + jseHistory.size + nseHistory.size,
      cached_profiles: gseProfiles.size,
    };
  },
};
