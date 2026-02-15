/**
 * Shopify GraphQL Admin API rate limiter.
 *
 * Shopify uses a cost-based throttle (leaky bucket) for the GraphQL Admin API:
 *   - Maximum bucket size: 1000 points
 *   - Restore rate: 50 points per second
 *
 * Every GraphQL response includes a `extensions.cost` object with the actual
 * cost and the current throttle status. This limiter tracks available points
 * locally between requests and adjusts when server-reported values arrive.
 */

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class ShopifyRateLimiter {
  private availablePoints: number;
  private readonly maxPoints: number;
  private readonly restoreRate: number; // points per second
  private lastRestoreTime: number;

  constructor(maxPoints = 1000, restoreRate = 50) {
    this.maxPoints = maxPoints;
    this.restoreRate = restoreRate;
    this.availablePoints = maxPoints;
    this.lastRestoreTime = Date.now();
  }

  /**
   * Wait until enough points are available, then deduct `cost` from the
   * local bucket. Call this before every GraphQL request.
   */
  async acquire(cost: number = 10): Promise<void> {
    this.restore();

    if (this.availablePoints >= cost) {
      this.availablePoints -= cost;
      return;
    }

    // Calculate how long we need to wait for enough points to accumulate.
    const deficit = cost - this.availablePoints;
    const waitMs = Math.ceil((deficit / this.restoreRate) * 1000);

    console.log(
      `[RateLimiter] Throttled: waiting ${waitMs}ms for ${deficit} points (available: ${this.availablePoints}, cost: ${cost})`,
    );

    await sleep(waitMs);

    // Restore again after sleeping, then deduct.
    this.restore();
    this.availablePoints = Math.max(0, this.availablePoints - cost);
  }

  /**
   * Update internal state with authoritative values from a Shopify GraphQL
   * response's `extensions.cost.throttleStatus`.
   *
   * @param actualCost  - `extensions.cost.actualQueryCost`
   * @param available   - `extensions.cost.throttleStatus.currentlyAvailable`
   */
  update(actualCost: number, available: number): void {
    this.availablePoints = available;
    this.lastRestoreTime = Date.now();
  }

  /**
   * Restore points based on elapsed time since the last restore.
   */
  private restore(): void {
    const now = Date.now();
    const elapsed = (now - this.lastRestoreTime) / 1000;
    const restored = elapsed * this.restoreRate;

    this.availablePoints = Math.min(
      this.maxPoints,
      this.availablePoints + restored,
    );
    this.lastRestoreTime = now;
  }

  /** Current available points (read-only, for diagnostics). */
  get available(): number {
    this.restore();
    return this.availablePoints;
  }
}

/** Shared singleton used across all API calls within this process. */
export const rateLimiter = new ShopifyRateLimiter();
