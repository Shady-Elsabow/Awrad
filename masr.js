// «مصحف مصر» (Egyptian Ministry of Awqaf, Shamarly script, 604 pages): page pictures from the app's masr-pages branch,
// downloaded once and kept on the device (documents/masr). Tap boxes: masr-boxes.json (made by scripts/masr-boxes.js).
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import BOXES from './masr-boxes.json'; // per page: [ayah index, x, y, w, h] in thousandths of the picture

export { BOXES };
export const PAGE = []; // PAGE[k]: page index where ayah k starts
BOXES.forEach((p, i) => p.forEach(([k]) => { PAGE[k] ??= i; }));
export const START = BOXES.map((p, i) => Math.min(...p.map(([k]) => k).filter((k) => PAGE[k] === i))); // first ayah starting on each page

const url = (n) => `https://raw.githubusercontent.com/Shady-Elsabow/Awrad/masr-pages/${String(n).padStart(3, '0')}.png`;
const dir = () => new Directory(Paths.document, 'masr');
const file = (n) => new File(dir(), `${n}.png`);
const pending = {};

// The picture of page n (1-based): its address, downloading it first if needed (via a .part file, so a broken one is never used).
export function pagePic(n) {
  if (Platform.OS === 'web') return Promise.resolve(url(n));
  return (pending[n] ||= (async () => {
    const d = dir(); if (!d.exists) d.create({ idempotent: true });
    const f = file(n);
    if (!f.exists) { const part = new File(d, `${n}.part`); if (part.exists) part.delete(); await File.downloadFileAsync(url(n), part); part.move(f); }
    return f.uri;
  })().finally(() => { delete pending[n]; }));
}

// Downloads every page, 4 at a time. Returns true when all 604 are on the device.
export async function downloadMasr(onProgress, cancelled) {
  const jobs = Array.from({ length: 604 }, (_, i) => i + 1); let done = 0;
  const worker = async () => { while (jobs.length && !cancelled()) { await pagePic(jobs.shift()); onProgress(++done / 604); } };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return !cancelled();
}
