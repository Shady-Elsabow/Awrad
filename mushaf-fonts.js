// The mushaf page fonts (KFGQPC "QCF V1", the 1405H print, one font per page, ~90 MB in total) are not bundled: each page's font is
// downloaded from the Quran.com CDN the first time the page is opened and kept on the device (documents/qcf1). The first time it
// is shown its letters are made bolder (bold-font.js) and the bold file (p<n>b.ttf) takes its place.
import * as Font from 'expo-font';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { bolden } from './bold-font';

// «تلوين التجويد»: the same pages in the colored QCF V4 Tajweed fonts (documents/qcf4); at night their built-in night colors.
let set = 'qcf1', dark = false; // qcf1 | qcf4
export const setFontSet = (tajweed, night) => { set = tajweed ? 'qcf4' : 'qcf1'; dark = tajweed && night; };
const url = (n) => (set === 'qcf4' ? `https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/ttf/p${n}.ttf` : `https://static.qurancdn.com/fonts/quran/hafs/v1/ttf/p${n}.ttf`);
const dir = () => new Directory(Paths.document, set);
const pending = {};
if (Platform.OS !== 'web') try { const old = new Directory(Paths.document, 'qcf2'); if (old.exists) old.delete(); } catch (e) { console.warn(e); } // the fonts of the print used before
export const fontName = (n) => set + (dark ? 'd' : '') + 'p' + n;
const night = (b) => { // the font's palette 0 (day colors) takes palette 1's (night colors): CPAL colorRecordIndices[0] = [1]
  const v = new DataView(b.buffer, b.byteOffset);
  for (let i = 0; i < v.getUint16(4); i++) if (v.getUint32(12 + 16 * i) === 0x4350414c) { const o = v.getUint32(20 + 16 * i); v.setUint16(o + 12, v.getUint16(o + 14)); }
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
    // the letters of pages 1-2 are smaller in their fonts and drawn larger
    const edit = set === 'qcf1' ? (b) => bolden(b, n < 3 ? 0.6 : 1) : dark && night;
    let src = Platform.OS === 'web' ? url(n) : (await fetchFont(n)).uri;
    if (edit && Platform.OS === 'web') src = URL.createObjectURL(new Blob([edit(new Uint8Array(await (await fetch(src)).arrayBuffer()))]));
    else if (edit === night) { const f = new File(dir(), `p${n}d.ttf`); if (!f.exists) await f.write(night(await new File(src).bytes())); src = f.uri; }
    else if (edit && !src.endsWith('b.ttf')) {
      const raw = new File(src), d = dir(), part = new File(d, `p${n}b.part`), f = new File(d, `p${n}b.ttf`);
      if (part.exists) part.delete();
      await part.write(bolden(await raw.bytes())); await part.move(f); src = f.uri; raw.delete();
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
