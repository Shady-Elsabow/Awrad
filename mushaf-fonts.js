// The mushaf page fonts (KFGQPC "QCF V2", one font per page, ~208 MB in total) are not bundled: each page's font is
// downloaded from the Quran.com CDN the first time the page is opened and kept on the device (documents/qcf2).
import * as Font from 'expo-font';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

const url = (n) => `https://static.qurancdn.com/fonts/quran/hafs/v2/ttf/p${n}.ttf`;
const dir = () => new Directory(Paths.document, 'qcf2');
const pending = {};
export const fontName = (n) => 'qcf2p' + n;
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
  return (pending[n] ||= (async () => {
    const src = Platform.OS === 'web' ? url(n) : (await fetchFont(n)).uri;
    await Font.loadAsync({ [fontName(n)]: src });
  })().finally(() => { delete pending[n]; }));
}

// Downloads every page font, 4 at a time. Returns true when all 604 are on the device.
export async function downloadAllFonts(onProgress, cancelled) {
  const jobs = Array.from({ length: 604 }, (_, i) => i + 1); let done = 0;
  const worker = async () => { while (jobs.length && !cancelled()) { await fetchFont(jobs.shift()); onProgress(++done / 604); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return !cancelled();
}
