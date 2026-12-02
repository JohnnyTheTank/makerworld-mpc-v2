/**
 * Tool input schemas that tell the caller about arguments the server does not know.
 *
 * Zod drops unknown object keys silently: `list_my_library {kind: "liked", limt: 5}` used to run
 * without the limit, and nobody noticed. `toolInput` wraps a Zod object schema as a Standard Schema
 * that reports such keys as validation issues, with the closest known names, before the handler
 * runs and so before anything is sent to MakerWorld. `tools/list` shows the same JSON Schema as
 * before, so the tool list does not grow.
 */
import type { StandardSchemaWithJSON } from "@modelcontextprotocol/server";
import type * as z from "zod/v4";
import { didYouMean } from "../lib/text.js";

export interface UnknownKey {
  /** Path of the object that holds the key. */
  path: (string | number)[];
  key: string;
  /** The names that object accepts. */
  known: string[];
}

type Def = {
  type: string;
  innerType?: z.ZodType;
  in?: z.ZodType;
  shape?: Record<string, z.ZodType>;
  catchall?: z.ZodType;
  element?: z.ZodType;
};

const WRAPPERS = new Set(["optional", "nullable", "default", "prefault", "nonoptional", "readonly", "catch"]);
const defOf = (schema: z.ZodType) => schema._zod.def as unknown as Def;

/** At most this many unknown keys are reported (and looked up for suggestions) per call. */
const MAX_REPORTED = 10;

/** The schema behind optional/nullable/default wrappers and pipes. */
function unwrap(schema: z.ZodType): z.ZodType {
  let s = schema;
  for (let i = 0; i < 20; i++) {
    const def = defOf(s);
    if (WRAPPERS.has(def.type) && def.innerType) s = def.innerType;
    else if (def.type === "pipe" && def.in) s = def.in;
    else break;
  }
  return s;
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);

/** Keys in `value` that the schema's objects do not declare, at any depth (objects and arrays). */
export function findUnknownKeys(
  schema: z.ZodType,
  value: unknown,
  path: (string | number)[] = [],
): UnknownKey[] {
  if (value === null || value === undefined) return [];
  const def = defOf(unwrap(schema));
  if (def.type === "object") {
    if (!isPlainObject(value) || !def.shape) return [];
    const out: UnknownKey[] = [];
    for (const [key, v] of Object.entries(value)) {
      // `in` would find inherited names such as "toString"; a shape holds own keys only.
      const field = Object.hasOwn(def.shape, key) ? def.shape[key] : undefined;
      if (field) out.push(...findUnknownKeys(field, v, [...path, key]));
      else if (!def.catchall) out.push({ path, key, known: Object.keys(def.shape) });
      if (out.length >= MAX_REPORTED) break;
    }
    return out;
  }
  if (def.type === "array" && Array.isArray(value) && def.element) {
    const element = def.element;
    return value.flatMap((v, i) => findUnknownKeys(element, v, [...path, i]));
  }
  return [];
}

/** One sentence per unknown key: the closest known names, or all of them when nothing is close. */
export function unknownKeyMessage(u: UnknownKey): string {
  const close = didYouMean(u.key, u.known, 3);
  const names = close.length
    ? ` Did you mean ${close.map((k) => `"${k}"`).join(" or ")}?`
    : u.known.length
      ? ` Known arguments: ${u.known.join(", ")}.`
      : " This tool takes no arguments.";
  return `unknown argument "${u.key.slice(0, 100)}" (it would be ignored).${names}`;
}

/**
 * A Zod object schema as tool input: validates like the schema and also rejects unknown keys.
 * `tools/list` shows the schema's own JSON Schema.
 */
export function toolInput<S extends z.ZodType>(schema: S): StandardSchemaWithJSON<z.input<S>, z.output<S>> {
  const std = schema["~standard"];
  return {
    "~standard": {
      version: 1,
      vendor: "makerworld-mcp",
      jsonSchema: (std as unknown as StandardSchemaWithJSON["~standard"]).jsonSchema,
      async validate(value: unknown) {
        const result = await std.validate(value);
        const unknown = findUnknownKeys(schema, value)
          .slice(0, MAX_REPORTED)
          .map((u) => ({ path: u.path, message: unknownKeyMessage(u) }));
        if (!unknown.length) return result;
        return { issues: [...unknown, ...(result.issues ?? [])] };
      },
    },
  } as StandardSchemaWithJSON<z.input<S>, z.output<S>>;
}
