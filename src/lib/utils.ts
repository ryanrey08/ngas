import { formatMoney } from "./money";

type ClassValue = string | number | false | null | undefined | ClassValue[];

/** Minimal class name joiner (falsy values are dropped). */
export function cn(...classes: ClassValue[]): string {
  const out: string[] = [];
  for (const c of classes) {
    if (!c) continue;
    if (Array.isArray(c)) out.push(cn(...c));
    else out.push(String(c));
  }
  return out.join(" ");
}

const pesoFormatter = new Intl.NumberFormat("en-PH", {
  style: "currency",
  currency: "PHP",
  minimumFractionDigits: 2,
});

const compactFormatter = new Intl.NumberFormat("en-PH", {
  notation: "compact",
  maximumFractionDigits: 1,
});

/**
 * ₱12,500.00. Accepts API money strings (exact, via centavos) or plain numbers (charts, KPIs).
 * Display only: never parse the result back or do arithmetic on it.
 */
export function formatCurrency(value: number | string): string {
  return typeof value === "string" ? formatMoney(value) : pesoFormatter.format(value);
}

/** ₱1.2B style compact currency for KPIs and chart axes. */
export function formatCompactCurrency(value: number): string {
  return `₱${compactFormatter.format(value)}`;
}

export function formatNumber(value: number): string {
  return new Intl.NumberFormat("en-PH").format(value);
}

export function formatPercent(value: number, digits = 1): string {
  return `${value.toFixed(digits)}%`;
}

export function formatDate(value: string | Date, opts?: Intl.DateTimeFormatOptions): string {
  const date = typeof value === "string" ? new Date(value) : value;
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-PH", opts ?? { year: "numeric", month: "short", day: "2-digit" }).format(date);
}

export function formatRelativeTime(value: string | Date): string {
  const date = typeof value === "string" ? new Date(value) : value;
  const diff = (Date.now() - date.getTime()) / 1000;
  if (diff < 60) return "just now";
  if (diff < 3600) return `${Math.floor(diff / 60)}m ago`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}h ago`;
  if (diff < 86400 * 7) return `${Math.floor(diff / 86400)}d ago`;
  return formatDate(date);
}

export function getInitials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("");
}

export function generateId(prefix = "id"): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36).slice(-4)}`;
}

/**
 * Whether `path` is a same-origin, app-relative path such as `/coa/accounts?page=2`.
 * Rejects protocol-relative (`//evil.com`) and backslash (`/\\evil.com`, which browsers treat as
 * `//evil.com`) forms, control characters, and anything that resolves to another origin.
 */
export function isSafeInternalPath(path: string | null | undefined): path is string {
  if (!path || path.length > 2048 || !path.startsWith("/")) return false;
  if (path.startsWith("//") || path.includes("\\")) return false;
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  try {
    const base = "http://ngas.invalid";
    return new URL(path, base).origin === base;
  } catch {
    return false;
  }
}

/** Only allow same-origin relative redirects (prevents open redirects via ?from=). */
export function safeRedirectPath(path: string | null | undefined, fallback: string): string {
  return isSafeInternalPath(path) ? path : fallback;
}

/**
 * Neutralises spreadsheet formulas in exported text (CSV injection): a cell that starts with
 * `=`, `+`, `-`, `@`, tab or carriage return is prefixed with `'` so Excel shows it as text.
 * Plain numbers (including negative amounts such as "-1,250.00") are left as they are.
 */
export function csvSafeCell(value: string | number): string {
  if (typeof value === "number") return String(value);
  if (/^[-+]?[\d,]*\.?\d+$/.test(value.trim())) return value;
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

export function downloadCsv(filename: string, rows: Array<Record<string, string | number>>): void {
  if (rows.length === 0) return;
  const headers = Object.keys(rows[0]);
  const escape = (v: string | number) => `"${csvSafeCell(v).replace(/"/g, '""')}"`;
  const csv = [headers.map(escape).join(","), ...rows.map((r) => headers.map((h) => escape(r[h] ?? "")).join(","))].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
