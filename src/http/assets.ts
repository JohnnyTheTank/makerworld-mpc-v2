/** Static files of the landing page (public/), loaded into memory once at startup. */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { extname, join, relative, sep } from "node:path";

const TYPES: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
  ".woff2": "font/woff2",
  ".txt": "text/plain; charset=utf-8",
};

export interface Asset {
  body: Uint8Array<ArrayBuffer>;
  type: string;
}

/** Files under `dir` keyed by their path relative to it ("gallery/budget.webp"). Missing dir → empty map. */
export function loadAssets(dir: string): Map<string, Asset> {
  const assets = new Map<string, Asset>();
  const walk = (d: string) => {
    let entries: string[];
    try {
      entries = readdirSync(d);
    } catch {
      return;
    }
    for (const name of entries) {
      const path = join(d, name);
      if (statSync(path).isDirectory()) walk(path);
      else {
        const type = TYPES[extname(name).toLowerCase()];
        if (type)
          assets.set(relative(dir, path).split(sep).join("/"), {
            body: new Uint8Array(readFileSync(path)),
            type,
          });
      }
    }
  };
  walk(dir);
  return assets;
}
