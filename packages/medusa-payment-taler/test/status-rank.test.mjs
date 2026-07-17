import { test } from "node:test"
import assert from "node:assert/strict"
import { isStatusRegression, statusRank } from "../dist/status-rank.js"

test("statuses rank unpaid < claimed < paid; unknown ranks -1", () => {
  assert.equal(statusRank("unpaid") < statusRank("claimed"), true)
  assert.equal(statusRank("claimed") < statusRank("paid"), true)
  assert.equal(statusRank("garbage"), -1)
  assert.equal(statusRank(undefined), -1)
})

test("backward transitions are regressions", () => {
  assert.equal(isStatusRegression("paid", "unpaid"), true)
  assert.equal(isStatusRegression("paid", "claimed"), true)
  assert.equal(isStatusRegression("claimed", "unpaid"), true)
})

test("forward and same-status transitions are not regressions", () => {
  assert.equal(isStatusRegression("unpaid", "claimed"), false)
  assert.equal(isStatusRegression("unpaid", "paid"), false)
  assert.equal(isStatusRegression("claimed", "paid"), false)
  assert.equal(isStatusRegression("paid", "paid"), false)
  assert.equal(isStatusRegression("unpaid", "unpaid"), false)
})

test("unknown or missing statuses never block an update", () => {
  assert.equal(isStatusRegression(undefined, "unpaid"), false)
  assert.equal(isStatusRegression("paid", undefined), false)
  assert.equal(isStatusRegression("garbage", "unpaid"), false)
  assert.equal(isStatusRegression("paid", "garbage"), false)
})
