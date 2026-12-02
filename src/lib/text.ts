/** Small text utilities: fuzzy matching, normalisation, truncation. */

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length]!;
}

/** Normalise for loose comparison: lowercase, strip accents/punctuation, collapse whitespace. */
export function fold(s: string): string {
  return String(s ?? "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/ß/g, "ss")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** Candidates folded once, for repeated `didYouMean` calls against the same list. */
export interface FoldedCandidates {
  values: string[];
  folded: string[];
}

export function foldCandidates(values: Iterable<string>): FoldedCandidates {
  const list = [...values];
  return { values: list, folded: list.map(fold) };
}

/**
 * One lookup costs |input| × the candidates' total length, and inputs come from callers: inputs
 * longer than `MAX_SUGGEST_INPUT` get no suggestions, and code that looks up one name per
 * caller-sent key suggests for the first `MAX_SUGGESTION_LOOKUPS` names only.
 */
export const MAX_SUGGEST_INPUT = 200;
export const MAX_SUGGESTION_LOOKUPS = 25;

/** Highest relative edit distance that still counts as a suggestion. */
const MAX_SCORE = 0.5;

/** Closest candidates by edit distance (relative to length). */
export function didYouMean(
  input: string,
  candidates: Iterable<string> | FoldedCandidates,
  max = 3,
): string[] {
  if ((input?.length ?? 0) > MAX_SUGGEST_INPUT) return [];
  const { values, folded } = "folded" in candidates ? candidates : foldCandidates(candidates);
  const f = fold(input);
  const scored: [string, number][] = [];
  for (let i = 0; i < values.length; i++) {
    const c = values[i]!;
    const fc = folded[i]!;
    const longer = Math.max(f.length, fc.length, 1);
    // The edit distance is at least the length difference. When that alone rules the candidate
    // out, skip the O(n·m) computation, so a very long input costs no quadratic work.
    const atLeast = Math.abs(f.length - fc.length) / longer;
    let score = atLeast > MAX_SCORE ? atLeast : levenshtein(f, fc) / longer;
    // Substring hits only count for inputs long enough to mean something ("uk" is not "ukraine").
    const shorter = Math.min(f.length, fc.length);
    if (shorter >= 4 && (fc.includes(f) || f.includes(fc))) score = Math.min(score, 0.25);
    scored.push([c, score]);
  }
  return scored
    .filter(([, s]) => s <= MAX_SCORE)
    .sort((a, b) => a[1] - b[1])
    .slice(0, max)
    .map(([c]) => c);
}

export function truncate(s: string, max: number): string {
  return s.length <= max ? s : `${s.slice(0, max - 1)}…`;
}

export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n === 1 ? word : pluralWord}`;
}

/** Compact JSON for tool output. */
export function compactJson(value: unknown, maxChars = 12_000): string {
  const s = JSON.stringify(value, null, 1);
  return s.length > maxChars
    ? `${s.slice(0, maxChars)}\n… (truncated; ${s.length - maxChars} more characters)`
    : s;
}
