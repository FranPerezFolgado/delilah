// Fuzzy label scorer for the command palette: subsequence match, case and accent insensitive.

const fold = (s: string) => s.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();

/** Higher is better; null when `query` is not a subsequence of `text`. Empty query scores 0. */
export function fuzzyScore(query: string, text: string): number | null {
  const q = fold(query.trim());
  if (!q) return 0;
  const t = fold(text);
  let score = 0;
  let pos = 0;
  let prev = -2;
  for (const ch of q) {
    const i = t.indexOf(ch, pos);
    if (i < 0) return null;
    const wordStart = i === 0 || /[^a-z0-9]/.test(t[i - 1]);
    if (i === 0) score += 10;
    else if (wordStart) score += 4;
    if (i === prev + 1) score += 5; // consecutive characters
    score -= Math.min(i - pos, 5) * 0.2; // gaps cost a little
    score += 1;
    prev = i;
    pos = i + 1;
  }
  return score - t.length * 0.01;
}

/** Items matching `query`, best first; an empty query keeps the original order. */
export function fuzzyFilter<T>(query: string, items: T[], label: (item: T) => string): T[] {
  if (!query.trim()) return items;
  return items
    .map((item, i) => ({ item, i, s: fuzzyScore(query, label(item)) }))
    .filter((x): x is { item: T; i: number; s: number } => x.s !== null)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item);
}
