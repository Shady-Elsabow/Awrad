// Fuzzy search for reciter names: ranks every name by how close it is to what was typed, best first.
// Forgiving about hamzas, ة/ه, ى/ي, tashkeel, "عبدالله"/"عبد الله", typos, half-typed words and Latin letters.
const norm = (s) => s.toLowerCase().replace(/[ً-ْٰـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/[^a-z0-9ء-ي]+/g, ' ').trim();

function lev(a, b) { // edit distance
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] !== b[j - 1]));
    row = next;
  }
  return row[b.length];
}

// How well the typed word q matches the name word w (0..1): start of the word, inside it, or close to it / to its beginning.
const plain = (q, w) => (w.startsWith(q) ? 1 : w.includes(q) ? 0.85
  : Math.max(1 - lev(q, w) / Math.max(q.length, w.length), 0.95 * (1 - lev(q, w.slice(0, q.length)) / q.length)));
const bare = (w) => (w.length > 4 ? w.replace(/^ال/, '') : w);
const word = (q, w) => Math.max(plain(q, w), 0.97 * plain(bare(q), bare(w))); // "سديس" finds "السديس", a little below the exact word

// items: [{ name, short, subfolder }]. Returns the items that match, most similar first.
// Typed words that fit many names ("عبد", "محمد") weigh less than the ones that single a reciter out ("القاسم").
export function searchReciters(items, query) {
  const q = norm(query).split(' ').filter((w) => w && !/^(ال)?(شيخ|قارئ|قاري)$/.test(w));
  if (!q.length) return items;
  const names = items.map((it) => norm(it.name + ' ' + it.short + ' ' + it.subfolder.replace(/\d+kbps/g, '')).split(' '));
  const sims = q.map((x) => names.map((words) => Math.max(...words.map((w) => word(x, w))))); // sims[typed word][item]
  const weight = sims.map((row) => 1 / (1 + row.filter((v) => v >= 0.85).length));
  const total = weight.reduce((p, c) => p + c, 0);
  return items.map((it, i) => {
    const each = sims.reduce((sum, row, j) => sum + row[i] * weight[j], 0) / total;
    const joined = names[i].join('').includes(q.join('')) ? 0.95 : 0; // "عبدالباسط" for "عبد الباسط"
    return { it, i, score: Math.max(each, joined) };
  }).filter((x) => x.score >= 0.6).sort((p, c) => c.score - p.score || p.i - c.i).map((x) => x.it);
}
