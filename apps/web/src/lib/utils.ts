import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const CURRENCY_LOCALES: Record<string, string> = {
  GHS: "en-GH",
  NGN: "en-NG",
  ZAR: "en-ZA",
  KES: "en-KE",
};

export function formatPrice(price: number, currency = "GHS"): string {
  const locale = CURRENCY_LOCALES[currency] ?? "en-US";
  return new Intl.NumberFormat(locale, {
    style: "currency",
    currency,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(price);
}

export function formatVolume(volume: number): string {
  if (volume >= 1_000_000) return `${(volume / 1_000_000).toFixed(2)}M`;
  if (volume >= 1_000) return `${(volume / 1_000).toFixed(1)}K`;
  return volume.toLocaleString();
}

export function formatMarketCap(cap: number | null, currency = "GHS"): string {
  if (!cap) return "—";
  if (cap >= 1_000_000_000) return `${currency} ${(cap / 1_000_000_000).toFixed(2)}B`;
  if (cap >= 1_000_000) return `${currency} ${(cap / 1_000_000).toFixed(2)}M`;
  return `${currency} ${cap.toLocaleString()}`;
}

export function formatChange(change: number, pct: number): string {
  const sign = change >= 0 ? "+" : "";
  return `${sign}${change.toFixed(2)} (${sign}${pct.toFixed(2)}%)`;
}

export function timeAgo(iso: string): string {
  const diff = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (diff < 60) return `${diff}s ago`;
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  return `${Math.floor(diff / 3600)}h ago`;
}
