// Search in the Quran text. Every ayah is matched in two spellings, so both "الصلاة" and the mushaf's "الصلوة" are found:
// the everyday spelling (quran-simple.json, from the Tanzil Project, tanzil.net) and the mushaf's own text without its marks.
import Q from './quran.json';
import SIMPLE from './quran-simple.json';

const norm = (s) => s.replace(/[ً-ٰٟۖ-ۭـ]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  .replace(/ؤ/g, 'و').replace(/ئ/g, 'ي').replace(/[^ء-ي]+/g, ' ').trim();

let index; // built on the first search
function build() {
  const mushaf = [];
  for (const page of Q.pages) for (const line of page) if (Array.isArray(line)) for (const [k, t] of line) mushaf[k] = (mushaf[k] || '') + ' ' + t;
  return Q.ayahs.map(([s, a], k) => norm(a === 1 && s !== 1 ? SIMPLE.ayahs[k].replace(/^بسم الله الرحمن الرحيم /, '') : SIMPLE.ayahs[k]) + ' | ' + norm(mushaf[k]));
}

// Returns the indexes of the ayahs that hold the typed words: first the ones holding them as typed, in a row, then the ones holding them all anywhere.
export function searchAyahs(query) {
  const q = norm(query), words = q.split(' ');
  if (q.length < 2) return [];
  index = index || build();
  const exact = [], rest = [];
  index.forEach((t, k) => (t.includes(q) ? exact.push(k) : words.every((w) => t.includes(w)) && rest.push(k)));
  return exact.concat(rest);
}
