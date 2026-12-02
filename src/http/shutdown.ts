/**
 * Graceful shutdown of the HTTP server: on SIGTERM/SIGINT stop accepting connections, let running
 * requests finish up to a deadline, then close what is left, run `beforeExit` and exit. A second
 * signal exits right away.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

/** The parts of a Node HTTP server that the shutdown uses. */
export interface DrainableServer {
  close(callback?: (err?: Error) => void): unknown;
  closeIdleConnections?(): void;
  closeAllConnections?(): void;
  on(event: "request", listener: (req: IncomingMessage, res: ServerResponse) => void): unknown;
}

export interface ShutdownOptions {
  /** Longest wait for running requests, in milliseconds. */
  timeoutMs: number;
  /** Runs once when the first signal arrives, before the wait for running requests. */
  onDrain?: () => void;
  /**
   * Runs once before the process exits (also on a second signal or a timeout). A returned promise
   * is awaited for at most `beforeExitTimeoutMs`.
   */
  beforeExit?: () => unknown;
  /** Longest wait for `beforeExit`, in milliseconds (default 4000). */
  beforeExitTimeoutMs?: number;
  exit?: (code: number) => void;
  log?: (line: string) => void;
}

/** Tracks open requests and returns the signal handler. */
export function gracefulShutdown(server: DrainableServer, opts: ShutdownOptions): (signal: string) => void {
  const log = opts.log ?? ((l: string) => console.error(l));
  const exit = opts.exit ?? ((code: number) => process.exit(code));
  let open = 0;
  let state: "running" | "draining" | "done" = "running";
  let timer: NodeJS.Timeout | undefined;

  server.on("request", (_req, res) => {
    open++;
    res.once("close", () => {
      open--;
      // A keep-alive connection becomes idle after its response: close it so `close()` can finish.
      if (state === "draining") server.closeIdleConnections?.();
    });
  });

  const finish = (code: number) => {
    if (state === "done") return;
    state = "done";
    clearTimeout(timer);
    const failed = (e: unknown) => log(`[makerworld-mcp] shutdown: ${(e as Error).message}`);
    let pending: unknown;
    try {
      pending = opts.beforeExit?.();
    } catch (e) {
      failed(e);
    }
    if (!(pending instanceof Promise)) return exit(code);
    const limit = new Promise<void>((resolve) => {
      setTimeout(resolve, opts.beforeExitTimeoutMs ?? 4000).unref();
    });
    void Promise.race([pending.catch(failed), limit]).then(() => exit(code));
  };

  return (signal: string) => {
    if (state === "done") return;
    if (state === "draining") {
      log(`[makerworld-mcp] ${signal} again — closing ${open} open request(s) now.`);
      server.closeAllConnections?.();
      finish(1);
      return;
    }
    state = "draining";
    try {
      opts.onDrain?.();
    } catch (e) {
      log(`[makerworld-mcp] shutdown: ${(e as Error).message}`);
    }
    log(
      `[makerworld-mcp] ${signal} — no new connections; waiting up to ${Math.round(opts.timeoutMs / 1000)} s for ${open} open request(s).`,
    );
    timer = setTimeout(() => {
      log(`[makerworld-mcp] shutdown deadline reached — closing ${open} open request(s).`);
      server.closeAllConnections?.();
      finish(0);
    }, opts.timeoutMs);
    server.close(() => finish(0));
    server.closeIdleConnections?.();
  };
}
