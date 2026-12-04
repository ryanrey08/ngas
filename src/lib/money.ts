/**
 * Money handling for the accounting screens.
 *
 * Rules (see docs/API_INTEGRATION.md → "Money"):
 *  - Amounts travel to and from the API as decimal STRINGS ("12500.00"), never JS floats.
 *  - Arithmetic (totals, debit = credit checks) is done in integer centavos.
 *  - Formatting (₱12,500.00) happens only at display time.
 *
 * Centavos are plain integers. Number.MAX_SAFE_INTEGER centavos is about ₱90 trillion, far above any
 * single government entry, so `number` is exact here; amounts that would exceed it are rejected.
 */

/** A decimal amount as sent by the API: optional minus, digits, up to 2 decimals. */
export type Money = string;

/** Integer number of centavos. */
export type Centavos = number;

const MONEY_RE = /^-?\d+(\.\d{1,2})?$/;

/** True when `value` is a well-formed money string ("0", "12.5", "1000.00", "-3.10"). */
export function isMoney(value: unknown): value is Money {
  return typeof value === "string" && MONEY_RE.test(value.trim());
}

/**
 * Parses a money string (or a legacy number from older payloads) into integer centavos without
 * going through floating-point arithmetic. Commas and spaces are ignored; empty input is 0.
 * Throws on malformed input so bad data never silently becomes a wrong total.
 */
export function toCentavos(value: Money | number | null | undefined): Centavos {
  if (value === null || value === undefined) return 0;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new RangeError(`Invalid amount: ${value}`);
    // Legacy numeric payloads: round once at the boundary, using the shortest decimal representation.
    return toCentavos(value.toFixed(2));
  }
  const s = value.replace(/[,\s₱]/g, "");
  if (s === "" || s === "-") return 0;
  if (!MONEY_RE.test(s)) throw new RangeError(`Invalid amount: ${value}`);
  const negative = s.startsWith("-");
  const [whole, frac = ""] = (negative ? s.slice(1) : s).split(".");
  const centavos = Number(whole) * 100 + Number(frac.padEnd(2, "0"));
  if (!Number.isSafeInteger(centavos)) throw new RangeError(`Amount too large: ${value}`);
  return negative ? -centavos : centavos;
}

/** Like {@link toCentavos} but returns `null` instead of throwing (for live form totals). */
export function tryCentavos(value: Money | number | null | undefined): Centavos | null {
  try {
    return toCentavos(value);
  } catch {
    return null;
  }
}

/** Integer centavos → canonical API string with exactly two decimals ("12500.00"). */
export function fromCentavos(centavos: Centavos): Money {
  if (!Number.isSafeInteger(centavos)) throw new RangeError(`Invalid centavos: ${centavos}`);
  const negative = centavos < 0;
  const abs = Math.abs(centavos);
  const whole = Math.trunc(abs / 100);
  const frac = String(abs % 100).padStart(2, "0");
  return `${negative ? "-" : ""}${whole}.${frac}`;
}

/** Normalises any accepted input to the canonical API string. */
export function toMoney(value: Money | number | null | undefined): Money {
  return fromCentavos(toCentavos(value));
}

/** Exact sum of amounts, in centavos. */
export function sumCentavos<T>(items: readonly T[], pick: (item: T) => Money | number | null | undefined): Centavos {
  return items.reduce((total, item) => total + (tryCentavos(pick(item)) ?? 0), 0);
}

/** Exact sum of amounts, as a money string. */
export function sumMoney<T>(items: readonly T[], pick: (item: T) => Money | number | null | undefined): Money {
  return fromCentavos(sumCentavos(items, pick));
}

const groupFormatter = new Intl.NumberFormat("en-PH", { maximumFractionDigits: 0 });

/**
 * Display only: ₱12,500.00. Formats from centavos with integer math, so amounts never pick up
 * float artefacts. `symbol: false` gives "12,500.00" for table cells under a "(₱)" header.
 */
export function formatMoney(value: Money | number | null | undefined, opts: { symbol?: boolean } = {}): string {
  const c = tryCentavos(value);
  if (c === null) return "—";
  const negative = c < 0;
  const abs = Math.abs(c);
  const body = `${groupFormatter.format(Math.trunc(abs / 100))}.${String(abs % 100).padStart(2, "0")}`;
  return `${negative ? "-" : ""}${opts.symbol === false ? "" : "₱"}${body}`;
}
