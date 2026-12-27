// The mushaf page fonts (KFGQPC "QCF V1", the 1405H print, one font per page, ~90 MB in total) are not bundled: each page's font is
// downloaded from the Quran.com CDN the first time the page is opened and kept on the device (documents/qcf1tall). The first time it
// is shown its letters are made taller and a little bolder (bold-font.js) and the bold file (p<n>b.ttf) takes its place.
import * as Font from 'expo-font';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { bolden } from './bold-font';
import Q from './quran.json';

// «تلوين التجويد»: the same pages with the words that have a color, in the same places, in the QCF V4 Tajweed fonts (documents/qcf4both); at night in lighter colors (p<n>bd.ttf).
let set = 'qcf1', dark = false; // qcf1 | qcf4
export let ahead = false; // the reader uses the Tajweed button: its fonts are made ready ahead, so that the colors come at once
export const setFontSet = (tajweed, night, used) => { set = tajweed ? 'qcf4' : 'qcf1'; dark = night; ahead = used; };
const url = (set, n) => (set === 'qcf4' ? `https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/ttf/p${n}.ttf` : `https://static.qurancdn.com/fonts/quran/hafs/v1/ttf/p${n}.ttf`);
const dir = (set) => new Directory(Paths.document, set + (set === 'qcf4' ? 'both' : 'tall'));
const pending = {};
if (Platform.OS !== 'web') for (const x of ['qcf1', 'qcf2', 'qcf4', 'qcf4tall']) try { const old = new Directory(Paths.document, x); if (old.exists) old.delete(); } catch (e) { console.warn(e); } // the fonts in the styles used before
export const fontName = (n, s = set) => s + (s === 'qcf4' && dark ? 'd' : '') + 'p' + n;
// The key of the Tajweed colors: [rule, day color: the printed Tajweed mushaf's (Dar al-Maarifa), night color: the same, lighter; its places in the fonts' palettes]
export const TAJWEED = [['مد لازم', '#B0026B', '#D93A95', 3], ['مد واجب', '#EC018E', '#FF85CC', 9], ['مد جائز', '#FA7F1F', '#FF9340', 4],
  ['مد طبيعي', '#FDB614', '#FFC83D', 5], ['غنة وإخفاء', '#03A74C', '#2FC46F', 6], ['تفخيم', '#03709B', '#3E93C9', 7], ['قلقلة', '#04AEEE', '#4FD2FF', 8]];
const paint = (b, night) => { // the first palette takes the day or night colors above, with black (0), gray (1, 2, 15) and the small frames (14) in the color of the app's text
  const v = new DataView(b.buffer, b.byteOffset), T = Array.from({ length: v.getUint16(4) }, (_, i) => 12 + 16 * i).find((r) => v.getUint32(r) === 0x4350414c), o = v.getUint32(T + 8), first = v.getUint16(o + 12);
  const set = (i, c) => b.set([5, 3, 1].map((k) => parseInt(c.slice(k, k + 2), 16)), o + v.getUint32(o + 8) + 4 * (first + i)); // blue, green, red
  for (const i of [0, 1, 2, 14, 15]) set(i, night ? '#E0E0E0' : '#212427'); for (const [, day, dark, ...at] of TAJWEED) for (const i of at) set(i, night ? dark : day);
  return b;
};
const TALL = 1.3; // the letters are drawn taller, as in the mushaf page chosen for the style
export const fontReady = (name) => Font.isLoaded(name);

async function fetchFont(set, n) { // returns the local file, downloading it first if needed (via a .part file, so a broken download is never used)
  const d = dir(set); if (!d.exists) d.create({ idempotent: true });
  const f = new File(d, `p${n}.ttf`), bold = new File(d, `p${n}b.ttf`); if (bold.exists) return bold;
  if (!f.exists) {
    const part = new File(d, `p${n}.part`); if (part.exists) part.delete();
    await File.downloadFileAsync(url(set, n), part); await part.move(f);
  }
  return f;
}

// Makes a page's font (its fontName) usable; resolves when it is loaded, rejects when it cannot be fetched.
export function loadPageFont(key) {
  if (fontReady(key)) return Promise.resolve();
  const [, set, night, page] = key.match(/^(qcf\d)(d?)p(\d+)$/), n = +page;
  return (pending[key] ||= (async () => {
    // the letters of pages 1-2 are smaller in their fonts and drawn larger; 3571 and 2837 units per em: Tajweed letters the size of the plain ones; 0.8: and as bold, being thinner in their fonts (2500 / K in scripts/build-v1.py)
    const bold = set === 'qcf4' ? (b) => paint(bolden(b, 0.8, TALL, Q.x4[n - 1], n < 3 ? 3571 : 2837)) : (b) => bolden(b, 0.35, TALL), nt = !!night, d = Platform.OS !== 'web' && dir(set);
    const save = async (name, bytes) => { const f = new File(d, name), part = new File(d, name + '.part'); if (part.exists) part.delete(); await part.write(bytes); await part.move(f); return new File(d, name); };
    let src;
    if (Platform.OS === 'web') { const b = bold(new Uint8Array(await (await fetch(url(set, n))).arrayBuffer())); src = URL.createObjectURL(new Blob([nt ? paint(b, true) : b])); } else {
      const raw = await fetchFont(set, n); let f = raw;
      if (!raw.uri.endsWith('b.ttf')) { f = await save(`p${n}b.ttf`, bold(await raw.bytes())); raw.delete(); }
      if (nt) { const c = new File(d, `p${n}bd.ttf`); f = c.exists ? c : await save(`p${n}bd.ttf`, paint(await f.bytes(), true)); }
      src = f.uri;
    }
    await Font.loadAsync({ [key]: src });
  })().finally(() => { delete pending[key]; }));
}

// Downloads every page font (with Tajweed: both fonts of each page), 4 at a time. Returns true when all are on the device.
export async function downloadAllFonts(onProgress, cancelled) {
  const jobs = [...new Set(['qcf1', set])].flatMap((s) => Array.from({ length: 604 }, (_, i) => [s, i + 1])), all = jobs.length; let done = 0;
  const worker = async () => { while (jobs.length && !cancelled()) { await fetchFont(...jobs.shift()); onProgress(++done / all); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return !cancelled();
}
