import { test } from "node:test"
import assert from "node:assert/strict"
import {
  parseAmount,
  formatAmount,
  amountToNumber,
} from "../dist/index.js"

test("parseAmount splits currency, value, and 1e-8 fraction", () => {
  assert.deepEqual(parseAmount("KUDOS:45"), {
    currency: "KUDOS",
    value: 45,
    fraction: 0,
  })
  assert.deepEqual(parseAmount("EUR:24.95"), {
    currency: "EUR",
    value: 24,
    fraction: 95_000_000,
  })
  assert.deepEqual(parseAmount("CHF:0.00000001"), {
    currency: "CHF",
    value: 0,
    fraction: 1,
  })
})

test("parseAmount rejects malformed amounts", () => {
  for (const bad of [
    "EUR",
    "EUR:",
    ":5",
    "EUR:1.123456789", // 9 fractional digits
    "EUR:-5",
    "EUR:1,50",
    "TOOLONGCURRENCY:1", // 15 chars > 12 max
    "EUR:1.50 ",
  ]) {
    assert.throws(() => parseAmount(bad), /Invalid Taler amount/, bad)
  }
})

test("formatAmount emits CUR:x.y without trailing zeros", () => {
  assert.equal(formatAmount("KUDOS", 45), "KUDOS:45")
  assert.equal(formatAmount("eur", 24.95), "EUR:24.95")
  assert.equal(formatAmount("EUR", "10.5"), "EUR:10.5")
  assert.equal(formatAmount("EUR", 0.1 + 0.2), "EUR:0.3")
  assert.equal(formatAmount("EUR", 0), "EUR:0")
})

test("formatAmount rejects negative and non-finite values", () => {
  for (const bad of [-1, NaN, Infinity, "abc"]) {
    assert.throws(() => formatAmount("EUR", bad), /Invalid amount value/)
  }
})

test("amountToNumber round-trips through formatAmount", () => {
  for (const n of [0, 5, 24.95, 0.00000001, 1234.5678]) {
    assert.equal(amountToNumber(formatAmount("EUR", n)), n)
  }
})
