/** For each line of `a`, the line of `b` it is, or -1: the most lines they share in order. */
export function lines(a, b) {
  const at = new Array(a.length).fill(-1);
  let s = 0, ea = a.length, eb = b.length;
  while (s < ea && s < eb && a[s] === b[s]) { at[s] = s; s++; }
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) at[--ea] = --eb;
  const n = ea - s, m = eb - s;
  if (!n || !m || n * m > 6_000_000) return at;         // nothing in common worth the search
  const w = m + 1, best = new Uint16Array((n + 1) * w);
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      best[i * w + j] = a[s + i] === b[s + j] ? best[(i + 1) * w + j + 1] + 1 : Math.max(best[(i + 1) * w + j], best[i * w + j + 1]);
    }
  }
  for (let i = 0, j = 0; i < n && j < m;) {
    if (a[s + i] === b[s + j]) at[s + i++] = s + j++;
    else if (best[(i + 1) * w + j] >= best[i * w + j + 1]) i++; else j++;
  }
  return at;
}
