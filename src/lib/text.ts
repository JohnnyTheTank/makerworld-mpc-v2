/** Small text utilities: fuzzy matching and normalisation. */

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

/**
 * One lookup costs |input| × the candidates' total length, and inputs come from callers: inputs
 * longer than `MAX_SUGGEST_INPUT` get no suggestions.
 */
export const MAX_SUGGEST_INPUT = 200;

/** Highest relative edit distance that still counts as a suggestion. */
const MAX_SCORE = 0.5;

/** Closest candidates by edit distance (relative to length). */
export function didYouMean(input: string, candidates: Iterable<string>, max = 3): string[] {
  if ((input?.length ?? 0) > MAX_SUGGEST_INPUT) return [];
  const values = [...candidates];
  const folded = values.map(fold);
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

/** ` Did you mean "a", "b"?` for appending to an error message, or "" when nothing is close. */
export function suggest(input: string, candidates: Iterable<string>): string {
  const near = didYouMean(input, candidates);
  return near.length ? ` Did you mean ${near.map((s) => `"${s}"`).join(", ")}?` : "";
}
