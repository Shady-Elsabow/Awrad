// The mushaf page fonts (KFGQPC "QCF V4", the colored Tajweed fonts, one per page, ~160 MB in total) are not bundled: each
// page's font is downloaded from Quran Foundation the first time the page is opened and kept on the device (documents/qcf4).
import * as Font from 'expo-font';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

// Each font holds several color palettes: 0 / 1 Tajweed colors by day / night, 3 / 4 black (white at night) text with colored
// ayah signs. The palette shown is put first in a copy of the font (p<n>-<palette>.ttf), as phones draw palette 0.
let pal = 3;
export const setFontSet = (tajweed, night) => { pal = tajweed ? (night ? 1 : 0) : night ? 4 : 3; };
const url = (n) => `https://verses.quran.foundation/fonts/quran/hafs/v4/colrv1/ttf/p${n}.ttf`;
const dir = () => new Directory(Paths.document, 'qcf4');
const pending = {};
export const fontName = (n) => `qcf4p${pal}_${n}`;
const repaint = (b, p) => { // CPAL colorRecordIndices[0] = [p]; in 3 / 4 color 13 (the ayah sign's frame and number) dark green / light green
  const v = new DataView(b.buffer, b.byteOffset);
  for (let i = 0; i < v.getUint16(4); i++) if (v.getUint32(12 + 16 * i) === 0x4350414c) {
    const o = v.getUint32(20 + 16 * i), r = v.getUint16(o + 12 + 2 * p);
    v.setUint16(o + 12, r); if (p > 2) v.setUint32(o + v.getUint32(o + 8) + 4 * (r + 13), p === 3 ? 0x2d5314ff : 0x9fbf8fff); // BGRA
  }
  return b;
};
try { const old = new Directory(Paths.document, 'qcf2'); if (old.exists) old.delete(); } catch {} // the QCF V2 fonts of earlier versions
export const fontReady = (n) => Font.isLoaded(fontName(n));

async function fetchFont(n) { // returns the local file, downloading it first if needed (via a .part file, so a broken download is never used)
  const d = dir(); if (!d.exists) d.create({ idempotent: true });
  const f = new File(d, `p${n}.ttf`);
  if (!f.exists) {
    const part = new File(d, `p${n}.part`); if (part.exists) part.delete();
    await File.downloadFileAsync(url(n), part); part.move(f);
  }
  return f;
}

// Makes the font of page n (1-based) usable; resolves when it is loaded, rejects when it cannot be fetched.
export function loadPageFont(n) {
  if (fontReady(n)) return Promise.resolve();
  const key = fontName(n);
  return (pending[key] ||= (async () => {
    let src = Platform.OS === 'web' ? url(n) : (await fetchFont(n)).uri;
    if (pal && Platform.OS === 'web') src = URL.createObjectURL(new Blob([repaint(new Uint8Array(await (await fetch(src)).arrayBuffer()), pal)]));
    else if (pal) { const f = new File(dir(), `p${n}-${pal}.ttf`); if (!f.exists) await f.write(repaint(await new File(src).bytes(), pal)); src = f.uri; }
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
