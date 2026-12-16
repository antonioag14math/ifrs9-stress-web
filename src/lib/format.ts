import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import type { Segment } from "./types";

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

export function formatEurCompact(value: number): string {
  const abs = Math.abs(value);
  const sign = value < 0 ? "-" : "";
  if (abs >= 1e9) return `${sign}€${(abs / 1e9).toFixed(2)}B`;
  if (abs >= 1e6) return `${sign}€${(abs / 1e6).toFixed(2)}M`;
  if (abs >= 1e3) return `${sign}€${(abs / 1e3).toFixed(1)}K`;
  return `${sign}€${abs.toFixed(0)}`;
}

export function formatEurFull(value: number): string {
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  }).format(value);
}

export function formatPct(ratio: number, decimals = 2): string {
  return `${(ratio * 100).toFixed(decimals)}%`;
}

export function formatBps(ratio: number, signed = false): string {
  const bps = Math.round(ratio * 10_000);
  if (signed && bps > 0) return `+${bps.toLocaleString("en-US")} bps`;
  return `${bps.toLocaleString("en-US")} bps`;
}

export function formatSegmentLabel(segment: Segment): string {
  switch (segment) {
    case "mortgage":
      return "Mortgage";
    case "sme_corporate":
      return "SME Corporate";
    case "consumer":
      return "Consumer";
  }
}
