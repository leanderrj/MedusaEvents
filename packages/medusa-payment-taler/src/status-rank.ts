/**
 * Monotonic ordering of Taler order statuses, per PLAN.md Workstream C2:
 * duplicate, delayed, or out-of-order status reads must never move a payment
 * session backwards. A session may only advance unpaid → claimed → paid, and
 * refund amounts may only grow.
 */

const STATUS_RANK: Record<string, number> = {
  unpaid: 0,
  claimed: 1,
  paid: 2,
}

export function statusRank(status: string | undefined): number {
  return status !== undefined && status in STATUS_RANK ? STATUS_RANK[status] : -1
}

/**
 * True when moving from `previous` to `incoming` would be a regression
 * (e.g. a delayed "unpaid" read arriving after "paid" was observed).
 * Unknown or missing statuses never block an update.
 */
export function isStatusRegression(
  previous: string | undefined,
  incoming: string | undefined
): boolean {
  const prev = statusRank(previous)
  const next = statusRank(incoming)
  return prev >= 0 && next >= 0 && next < prev
}
