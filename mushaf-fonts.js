// The mushaf page fonts (KFGQPC "QCF V1", the 1405H print, one font per page, ~90 MB in total) are not bundled: each page's font is
// downloaded from the Quran.com CDN the first time the page is opened and kept on the device (documents/qcf1). The first time it
// is shown its letters are made bolder (bold-font.js) and the bold file (p<n>b.ttf) takes its place.
import * as Font from 'expo-font';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { bolden } from './bold-font';
import Q from './quran.json';

// «تلوين التجويد»: the same pages, word for word in the same places, in the colored QCF V4 Tajweed fonts (documents/qcf4); at night their built-in night colors (p<n>bd.ttf).
let set = 'qcf1', dark = false; // qcf1 | qcf4
export const setFontSet = (tajweed, night) => { set = tajweed ? 'qcf4' : 'qcf1'; dark = tajweed && night; };
const url = (n) => (set === 'qcf4' ? `https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/ttf/p${n}.ttf` : `https://static.qurancdn.com/fonts/quran/hafs/v1/ttf/p${n}.ttf`);
const dir = () => new Directory(Paths.document, set);
const pending = {};
if (Platform.OS !== 'web') try { const old = new Directory(Paths.document, 'qcf2'); if (old.exists) old.delete(); } catch (e) { console.warn(e); } // the fonts of the print used before
export const fontName = (n) => set + (dark ? 'd' : '') + 'p' + n;
const paint = (b, night) => { // the first palette takes the day or night colors (palettes 0 and 1), with black (0) and the small frames (14) in the color of the app's text
  const v = new DataView(b.buffer, b.byteOffset), T = Array.from({ length: v.getUint16(4) }, (_, i) => 12 + 16 * i).find((r) => v.getUint32(r) === 0x4350414c), o = v.getUint32(T + 8), first = v.getUint16(o + (night ? 14 : 12));
  v.setUint16(o + 12, first); for (const i of [0, 14]) b.set(night ? [0xe0, 0xe0, 0xe0] : [0x27, 0x24, 0x21], o + v.getUint32(o + 8) + 4 * (first + i)); // blue, green, red
  return b;
};
export const fontReady = (n) => Font.isLoaded(fontName(n));

async function fetchFont(n) { // returns the local file, downloading it first if needed (via a .part file, so a broken download is never used)
  const d = dir(); if (!d.exists) d.create({ idempotent: true });
  const f = new File(d, `p${n}.ttf`), bold = new File(d, `p${n}b.ttf`); if (bold.exists) return bold;
  if (!f.exists) {
    const part = new File(d, `p${n}.part`); if (part.exists) part.delete();
    await File.downloadFileAsync(url(n), part); await part.move(f);
  }
  return f;
}

// Makes the font of page n (1-based) usable; resolves when it is loaded, rejects when it cannot be fetched.
export function loadPageFont(n) {
  if (fontReady(n)) return Promise.resolve();
  const key = fontName(n);
  return (pending[key] ||= (async () => {
    // the letters of pages 1-2 are smaller in their fonts and drawn larger; 3571 and 2837 units per em: Tajweed letters the size of the plain ones; 1.3: and as bold, being thinner in their fonts (2500 / K in scripts/build-v1.py)
    const bold = set === 'qcf4' ? (b) => paint(bolden(b, 1.3, Q.x4[n - 1], n < 3 ? 3571 : 2837)) : (b) => bolden(b, n < 3 ? 0.6 : 1), nt = dark, d = Platform.OS !== 'web' && dir();
    const save = async (name, bytes) => { const f = new File(d, name), part = new File(d, name + '.part'); if (part.exists) part.delete(); await part.write(bytes); await part.move(f); return new File(d, name); };
    let src;
    if (Platform.OS === 'web') { const b = bold(new Uint8Array(await (await fetch(url(n))).arrayBuffer())); src = URL.createObjectURL(new Blob([nt ? paint(b, true) : b])); } else {
      const raw = await fetchFont(n); let f = raw;
      if (!raw.uri.endsWith('b.ttf')) { f = await save(`p${n}b.ttf`, bold(await raw.bytes())); raw.delete(); }
      if (nt) { const c = new File(d, `p${n}bd.ttf`); f = c.exists ? c : await save(`p${n}bd.ttf`, paint(await f.bytes(), true)); }
      src = f.uri;
    }
    await Font.loadAsync({ [key]: src });
  })().finally(() => { delete pending[key]; }));
}

// Downloads every page font, 4 at a time. Returns true when all 604 are on the device.
export async function downloadAllFonts(onProgress, cancelled) {
  const jobs = Array.from({ length: 604 }, (_, i) => i + 1); let done = 0;
  const worker = async () => { while (jobs.length && !cancelled()) { await fetchFont(jobs.shift()); onProgress(++done / 604); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return !cancelled();
}
