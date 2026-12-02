import { abortable } from "./abort.js";

interface Inflight<V> {
  promise: Promise<V>;
  controller: AbortController;
  /** Callers still waiting that can give up; `Infinity` once one waits without a signal. */
  waiters: number;
  /** Set when the cached data changed while the load ran: its answer may be old, so it is not stored. */
  stale: boolean;
}

/**
 * Optional size limit: `weigh` estimates a value's size, least recently used entries leave until
 * the total fits `maxWeight`, and a value heavier than `maxWeight` on its own is not stored.
 */
export interface CacheBudget<V> {
  maxWeight: number;
  weigh: (value: V) => number;
}

/** Tiny TTL cache with LRU eviction and in-flight de-duplication. */
export class TtlCache<V> {
  private readonly store = new Map<string, { value: V; expires: number; weight: number }>();
  private readonly inflight = new Map<string, Inflight<V>>();
  private weight = 0;
  constructor(
    private readonly ttlMs: number,
    private readonly maxEntries = 200,
    private readonly budget?: CacheBudget<V>,
  ) {}

  get(key: string): V | undefined {
    const hit = this.store.get(key);
    if (!hit) return undefined;
    if (hit.expires < Date.now()) {
      this.delete(key);
      return undefined;
    }
    // Map keeps insertion order: re-inserting marks the entry as most recently used.
    this.store.delete(key);
    this.store.set(key, hit);
    return hit.value;
  }

  set(key: string, value: V): void {
    const weight = this.budget ? this.budget.weigh(value) : 0;
    const existed = this.store.has(key);
    this.delete(key);
    // `!(a <= b)` also refuses a NaN weight.
    if (this.budget && !(weight <= this.budget.maxWeight)) return;
    if (!existed && this.store.size >= this.maxEntries) this.evictOldest();
    while (this.budget && this.store.size && this.weight + weight > this.budget.maxWeight) this.evictOldest();
    this.store.set(key, { value, expires: Date.now() + this.ttlMs, weight });
    this.weight += weight;
  }

  delete(key: string): void {
    const hit = this.store.get(key);
    if (!hit) return;
    this.store.delete(key);
    this.weight -= hit.weight;
  }

  /**
   * Drops every entry whose key starts with `prefix`. Loads still running for such keys may have
   * read the old state: their answers go to their callers but are not stored.
   */
  deletePrefix(prefix: string): void {
    for (const key of [...this.store.keys()]) if (key.startsWith(prefix)) this.delete(key);
    for (const [key, entry] of [...this.inflight]) {
      if (!key.startsWith(prefix)) continue;
      entry.stale = true;
      this.inflight.delete(key);
    }
  }

  private evictOldest(): void {
    const oldest = this.store.keys().next().value;
    if (oldest !== undefined) this.delete(oldest);
  }

  /**
   * Cached value, or the result of one shared `load` for all concurrent callers. Each caller's
   * `signal` only cancels its own wait; the `signal` passed to `load` aborts once every waiting
   * caller has given up (never while a caller without a signal waits).
   */
  async getOrSet(key: string, load: (signal: AbortSignal) => Promise<V>, signal?: AbortSignal): Promise<V> {
    const cached = this.get(key);
    if (cached !== undefined) return cached;
    signal?.throwIfAborted();
    let entry = this.inflight.get(key);
    if (!entry) {
      const controller = new AbortController();
      const created: Inflight<V> = {
        promise: Promise.resolve() as Promise<never>,
        controller,
        waiters: 0,
        stale: false,
      };
      const promise = Promise.resolve()
        .then(() => load(controller.signal))
        .then((v) => {
          if (!controller.signal.aborted && !created.stale) this.set(key, v);
          return v;
        })
        .finally(() => {
          if (this.inflight.get(key)?.promise === promise) this.inflight.delete(key);
        });
      created.promise = promise;
      entry = created;
      this.inflight.set(key, entry);
    }
    const e = entry;
    if (!signal) {
      e.waiters = Number.POSITIVE_INFINITY;
      return e.promise;
    }
    e.waiters++;
    const onAbort = () => {
      if (--e.waiters > 0) return;
      // Nobody waits any more: stop the load and let the next caller start a fresh one.
      if (this.inflight.get(key) === e) this.inflight.delete(key);
      e.controller.abort(signal.reason);
    };
    signal.addEventListener("abort", onAbort, { once: true });
    try {
      return await abortable(e.promise, signal);
    } finally {
      signal.removeEventListener("abort", onAbort);
    }
  }
}
