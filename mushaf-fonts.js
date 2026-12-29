// The mushaf page fonts (KFGQPC "QCF V1", the 1405H print, one font per page, ~90 MB in total) are not bundled: each page's font is
// downloaded from the Quran.com CDN the first time the page is opened and kept on the device (documents/qcf1light). The first time it
// is shown its letters are made taller and a little bolder (bold-font.js) and the bold file (p<n>b.ttf) takes its place.
import * as Font from 'expo-font';
import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';
import { bolden, tint } from './bold-font';
import Q from './quran.json';

// «تلوين التجويد»: the same fonts with the letters painted (p<n>t.ttf), at night in lighter colors (p<n>d.ttf).
let look = ''; // '' plain | 't' Tajweed colors | 'd' the same at night
export let ahead = false; // the reader uses the Tajweed button: its fonts are made ready ahead, so that the colors come at once
export const setFontSet = (tajweed, night, used) => { look = tajweed ? (night ? 'd' : 't') : ''; ahead = used && (night ? 'd' : 't'); };
const dir = () => new Directory(Paths.document, 'qcf1light');
const pending = {};
if (Platform.OS !== 'web') for (const x of ['qcf1', 'qcf2', 'qcf4', 'qcf4tall', 'qcf4both', 'qcf1tall']) try { const old = new Directory(Paths.document, x); if (old.exists) old.delete(); } catch (e) { console.warn(e); } // the fonts in the styles used before
export const fontName = (n, x = look) => `qcf1${x}p${n}`;
// The key of the Tajweed colors: [rule, day color: the printed Tajweed mushaf's (Dar al-Maarifa), night color: the same, lighter; its number in quran.json's c1]
export const TAJWEED = [['مد لازم', '#B0026B', '#D93A95', 3], ['مد واجب', '#EC018E', '#FF85CC', 9], ['مد جائز', '#FA7F1F', '#FF9340', 4],
  ['مد طبيعي', '#FDB614', '#FFC83D', 5], ['غنة وإخفاء', '#03A74C', '#2FC46F', 6], ['تفخيم', '#03709B', '#3E93C9', 7], ['قلقلة', '#04AEEE', '#4FD2FF', 8]];
const colors = (night) => Array.from({ length: 10 }, (_, i) => TAJWEED.find((x) => x[3] === i)?.[night ? 2 : 1] || (night ? '#E0E0E0' : '#212427')) // the rest: the text color;
export const fontReady = (name) => Font.isLoaded(name);

async function fetchFont(n) { // returns the local file, downloading it first if needed (via a .part file, so a broken download is never used)
  const d = dir(); if (!d.exists) d.create({ idempotent: true });
  const f = new File(d, `p${n}.ttf`), bold = new File(d, `p${n}b.ttf`); if (bold.exists) return bold;
  if (!f.exists) {
    const part = new File(d, `p${n}.part`); if (part.exists) part.delete();
    await File.downloadFileAsync(url(n), part); await part.move(f);
  }
  return f;
}
const url = (n) => `https://static.qurancdn.com/fonts/quran/hafs/v1/ttf/p${n}.ttf`;

// Makes a page's font (its fontName) usable; resolves when it is loaded, rejects when it cannot be fetched.
export function loadPageFont(key) {
  if (fontReady(key)) return Promise.resolve();
  const [, x, page] = key.match(/^qcf1([td]?)p(\d+)$/), n = +page;
  return (pending[key] ||= (async () => {
    const bold = (b) => bolden(b, 0.15, 1.3), paint = (b) => tint(b, Q.c1[n - 1], colors(x === 'd')); // 1.3: the letters are drawn taller, as in the mushaf page chosen for the style
    const save = async (name, bytes) => { const d = dir(), part = new File(d, name + '.part'); if (part.exists) part.delete(); await part.write(bytes); await part.move(new File(d, name)); return new File(d, name); };
    if (n > 1 && Q.v1[n - 1].includes('b')) await loadPageFont(`qcf1${x}p1`).catch(() => {}); // the basmala is written as in al-Fatiha
    let src;
    if (Platform.OS === 'web') { const b = bold(new Uint8Array(await (await fetch(url(n))).arrayBuffer())); src = URL.createObjectURL(new Blob([x ? paint(b) : b])); } else {
      const raw = await fetchFont(n); let f = raw;
      if (!raw.uri.endsWith('b.ttf')) { f = await save(`p${n}b.ttf`, bold(await raw.bytes())); raw.delete(); }
      if (x) { const c = new File(dir(), `p${n}${x}.ttf`); f = c.exists ? c : await save(`p${n}${x}.ttf`, paint(await f.bytes())); }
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
