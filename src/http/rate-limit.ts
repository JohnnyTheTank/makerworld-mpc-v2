/**
 * In-memory token buckets for the HTTP server's rate limits.
 *
 * The map is capped: when it grows past `maxBuckets`, full buckets (which hold no state, since a new
 * bucket starts full) are dropped first, then the least recently used ones. A flood of new keys
 * therefore cannot reset the bucket of a client that is still being limited.
 */
import { isIPv4, isIPv6 } from "node:net";

interface Bucket {
  tokens: number;
  ts: number;
}

export class RateLimiter {
  /** Insertion order is recency: every `take` moves its key to the end. */
  private readonly buckets = new Map<string, Bucket>();
  private lastSweep = Number.NEGATIVE_INFINITY;

  constructor(
    private readonly perMinute: number,
    private readonly maxBuckets = 10_000,
    private readonly now: () => number = Date.now,
  ) {}

  get size(): number {
    return this.buckets.size;
  }

  private level(b: Bucket, now: number): number {
    return Math.min(this.perMinute, b.tokens + ((now - b.ts) / 60_000) * this.perMinute);
  }

  take(key: string): boolean {
    const now = this.now();
    const prev = this.buckets.get(key);
    const b: Bucket = { tokens: prev ? this.level(prev, now) : this.perMinute, ts: now };
    const allowed = b.tokens >= 1;
    if (allowed) b.tokens -= 1;
    this.buckets.delete(key);
    this.buckets.set(key, b);
    if (this.buckets.size > this.maxBuckets) this.prune(now, key);
    return allowed;
  }

  private prune(now: number, current: string) {
    // A full sweep at most once a second, so a flood of new keys cannot turn every request into O(n).
    if (now - this.lastSweep >= 1000) {
      this.lastSweep = now;
      for (const [k, b] of this.buckets) if (this.level(b, now) >= this.perMinute) this.buckets.delete(k);
    }
    // Still too many: drop the least recently used, keeping buckets that are limiting a client.
    for (const [k, b] of this.buckets) {
      if (this.buckets.size <= this.maxBuckets) return;
      if (k !== current && this.level(b, now) >= 1) this.buckets.delete(k);
    }
    for (const k of this.buckets.keys()) {
      if (this.buckets.size <= this.maxBuckets) return;
      if (k !== current) this.buckets.delete(k);
    }
  }
}

/** The eight 16-bit groups of an IPv6 address (zone id dropped, embedded IPv4 converted). */
export function ipv6Groups(ip: string): string[] {
  let addr = ip.split("%")[0]!.toLowerCase();
  const v4 = addr.match(/(\d+\.\d+\.\d+\.\d+)$/)?.[1];
  if (v4 && isIPv4(v4)) {
    const [a, b, c, d] = v4.split(".").map(Number) as [number, number, number, number];
    addr = `${addr.slice(0, -v4.length)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head = "", tail] = addr.split("::");
  const h = head ? head.split(":") : [];
  const t = tail ? tail.split(":") : [];
  const groups = tail === undefined ? h : [...h, ...Array(8 - h.length - t.length).fill("0"), ...t];
  return groups.map((g) => Number.parseInt(g || "0", 16).toString(16));
}

/**
 * Rate-limit key for a client IP. IPv6 addresses are grouped per /64: a single customer usually
 * gets a whole /64 (or more), so per-address buckets could be bypassed by rotating addresses.
 */
export function ipRateKey(ip: string): string {
  if (!isIPv6(ip)) return ip;
  return `${ipv6Groups(ip).slice(0, 4).join(":")}::/64`;
}
