import {
  MarketSnapshot,
  CompanyProfile,
  HistoricalData,
  NgxSnapshot,
  NseSnapshot,
} from "../types/market.types";

// Rate-limit friendly TTLs (Kwayisi robots.txt Crawl-delay: 60)
const OPEN_SNAPSHOT_TTL = 30 * 60 * 1000;      // 30 min while exchange is actively trading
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

function snapshotTtl(isOpen: boolean): number {
  return isOpen ? OPEN_SNAPSHOT_TTL : CLOSED_SNAPSHOT_TTL;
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

const emptyNse: NseSnapshot = {
  exchange: "NSE",
  status: "CLOSED",
  last_updated: new Date().toISOString(),
  tickers: [],
};

// GSE
let gseSnapshot: Entry<MarketSnapshot> = { data: emptyGse, ts: 0 };
const gseProfiles = new Map<string, Entry<CompanyProfile>>();
const gseHistory = new Map<string, Entry<HistoricalData>>();

// NGX
let ngxSnapshot: Entry<NgxSnapshot> = { data: emptyNgx, ts: 0 };
const ngxHistory = new Map<string, Entry<HistoricalData>>();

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
};
