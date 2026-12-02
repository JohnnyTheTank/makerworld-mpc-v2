import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { abortable, sleep, withTimeout } from "../../src/lib/abort.js";
import { TtlCache } from "../../src/lib/cache.js";

const cancel = () => new DOMException("cancelled", "AbortError");

describe("TtlCache", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it("forgets values after their time", () => {
    const c = new TtlCache<string>(1000);
    c.set("a", "x");
    expect(c.get("a")).toBe("x");
    vi.advanceTimersByTime(1001);
    expect(c.get("a")).toBeUndefined();
  });

  it("evicts the least recently used entry when full", () => {
    const c = new TtlCache<string>(60_000, 2);
    c.set("a", "1");
    c.set("b", "2");
    c.get("a");
    c.set("c", "3");
    expect(c.get("a")).toBe("1");
    expect(c.get("b")).toBeUndefined();
    expect(c.get("c")).toBe("3");
  });

  it("keeps within the size budget and refuses values larger than all of it", () => {
    const c = new TtlCache<string>(60_000, 100, { maxWeight: 10, weigh: (v) => v.length });
    c.set("a", "aaaa");
    c.set("b", "bbbb");
    c.set("c", "cccc");
    expect(c.get("a")).toBeUndefined();
    expect(c.get("b")).toBe("bbbb");
    c.set("big", "x".repeat(11));
    expect(c.get("big")).toBeUndefined();
    expect(c.get("c")).toBe("cccc");
  });

  it("drops entries by prefix", () => {
    const c = new TtlCache<string>(60_000);
    c.set("/a/1", "x");
    c.set("/a/2", "y");
    c.set("/b/1", "z");
    c.deletePrefix("/a/");
    expect([c.get("/a/1"), c.get("/a/2"), c.get("/b/1")]).toEqual([undefined, undefined, "z"]);
  });
});

describe("TtlCache.getOrSet", () => {
  it("loads once for concurrent callers and serves the cache afterwards", async () => {
    const c = new TtlCache<number>(60_000);
    let loads = 0;
    const load = async () => {
      loads++;
      await Promise.resolve();
      return 42;
    };
    expect(await Promise.all([c.getOrSet("k", load), c.getOrSet("k", load)])).toEqual([42, 42]);
    expect(await c.getOrSet("k", load)).toBe(42);
    expect(loads).toBe(1);
  });

  it("does not store a failed load", async () => {
    const c = new TtlCache<number>(60_000);
    await expect(c.getOrSet("k", async () => Promise.reject(new Error("down")))).rejects.toThrow("down");
    expect(await c.getOrSet("k", async () => 7)).toBe(7);
  });

  it("cancels the load only when every waiting caller gave up", async () => {
    const c = new TtlCache<number>(60_000);
    let loadSignal: AbortSignal | undefined;
    let finish!: (v: number) => void;
    const load = (signal: AbortSignal) => {
      loadSignal = signal;
      return new Promise<number>((resolve) => {
        finish = resolve;
      });
    };
    const one = new AbortController();
    const two = new AbortController();
    const first = c.getOrSet("k", load, one.signal);
    const second = c.getOrSet("k", load, two.signal);
    await new Promise((r) => setTimeout(r, 0));
    one.abort(cancel());
    await expect(first).rejects.toMatchObject({ name: "AbortError" });
    expect(loadSignal?.aborted).toBe(false);
    two.abort(cancel());
    await expect(second).rejects.toMatchObject({ name: "AbortError" });
    expect(loadSignal?.aborted).toBe(true);
    finish(1);
    // The aborted load stores nothing: the next caller starts a fresh one.
    expect(await c.getOrSet("k", async () => 2)).toBe(2);
  });

  it("does not store the answer of a load that ran while its key was forgotten", async () => {
    const c = new TtlCache<string>(60_000);
    let finish!: (v: string) => void;
    const running = c.getOrSet("/a/1", () => new Promise<string>((resolve) => (finish = resolve)));
    c.deletePrefix("/a/");
    await new Promise((r) => setTimeout(r, 0));
    finish("old");
    expect(await running).toBe("old");
    expect(c.get("/a/1")).toBeUndefined();
    expect(await c.getOrSet("/a/1", async () => "new")).toBe("new");
  });

  it("rejects at once for a signal that is already aborted", async () => {
    const c = new TtlCache<number>(60_000);
    const stop = new AbortController();
    stop.abort(cancel());
    const load = vi.fn(async () => 1);
    await expect(c.getOrSet("k", load, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(load).not.toHaveBeenCalled();
  });
});

describe("abort helpers", () => {
  it("sleep resolves after the time and rejects with the reason on abort", async () => {
    vi.useFakeTimers();
    try {
      const done = sleep(100);
      await vi.advanceTimersByTimeAsync(100);
      await expect(done).resolves.toBeUndefined();
      const stop = new AbortController();
      const waiting = sleep(10_000, stop.signal);
      stop.abort(cancel());
      await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
      await expect(sleep(1, stop.signal)).rejects.toMatchObject({ name: "AbortError" });
    } finally {
      vi.useRealTimers();
    }
  });

  it("abortable gives up waiting without settling the promise", async () => {
    const stop = new AbortController();
    const never = new Promise<number>(() => undefined);
    const waiting = abortable(never, stop.signal);
    stop.abort(cancel());
    await expect(waiting).rejects.toMatchObject({ name: "AbortError" });
    expect(await abortable(Promise.resolve(3))).toBe(3);
    await expect(abortable(Promise.reject(new Error("x")), new AbortController().signal)).rejects.toThrow(
      "x",
    );
  });

  it("withTimeout tells a timeout from the caller's cancel", async () => {
    const t = withTimeout(undefined, 10);
    await new Promise((r) => setTimeout(r, 30));
    expect(t.signal.aborted).toBe(true);
    expect(t.timedOut()).toBe(true);
    const stop = new AbortController();
    const c = withTimeout(stop.signal, 10_000);
    stop.abort(cancel());
    expect(c.signal.aborted).toBe(true);
    expect(c.timedOut()).toBe(false);
  });
});
