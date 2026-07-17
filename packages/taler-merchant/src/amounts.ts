import type { AmountString } from "./types.js"

/** Maximum fractional digits a Taler amount supports. */
export const TALER_MAX_FRACTIONAL_DIGITS = 8

export interface ParsedAmount {
  currency: string
  /** Whole units. */
  value: number
  /** Fraction in 1e-8 units, per the Taler wire format. */
  fraction: number
}

const AMOUNT_RE = /^([A-Za-z][A-Za-z0-9_-]{0,11}):(\d+)(?:\.(\d{1,8}))?$/

export function parseAmount(amount: AmountString): ParsedAmount {
  const m = AMOUNT_RE.exec(amount)
  if (!m) {
    throw new Error(`Invalid Taler amount: ${amount}`)
  }
  const frac = m[3] ? Number(m[3].padEnd(8, "0")) : 0
  return { currency: m[1], value: Number(m[2]), fraction: frac }
}

/** Numeric value (e.g. for display); safe for POC-scale amounts. */
export function amountToNumber(amount: AmountString): number {
  const p = parseAmount(amount)
  return p.value + p.fraction / 1e8
}

/**
 * Format a decimal number as a Taler amount string, e.g.
 * formatAmount("KUDOS", 24.95) -> "KUDOS:24.95".
 */
export function formatAmount(currency: string, value: number | string): AmountString {
  const n = typeof value === "string" ? Number(value) : value
  if (!Number.isFinite(n) || n < 0) {
    throw new Error(`Invalid amount value: ${value}`)
  }
  const s = n
    .toFixed(TALER_MAX_FRACTIONAL_DIGITS)
    .replace(/0+$/, "")
    .replace(/\.$/, "")
  return `${currency.toUpperCase()}:${s}`
}
