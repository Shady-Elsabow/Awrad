// Audio: streams per-ayah MP3s from everyayah.com; local files only after an explicit "download".
import { setAudioModeAsync } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import Q from './quran.json';

export const ALL = Q.pages.flatMap((p, pi) => p.map(([s, a]) => ({ s, a, page: pi })));
export const indexOf = (s, a) => ALL.findIndex((x) => x.s === s && x.a === a);
const pad = (n) => String(n).padStart(3, '0');
const name = (s, a) => `${pad(s)}${pad(a)}.mp3`;
const dir = (folder) => new Directory(Paths.document, folder);

function uri(folder, s, a) {
  try { const f = new File(dir(folder), name(s, a)); if (f.exists) return f.uri; } catch {}
  return `https://everyayah.com/data/${folder}/${name(s, a)}`;
}

// Flatten a range [from..to] (global ayah indexes) with repeats into playlist tracks.
export function buildTracks(folder, from, to, ayahRep, rangeRep) {
  const out = [];
  for (let r = 0; r < rangeRep; r++)
    for (let k = from; k <= to; k++) {
      const { s, a } = ALL[k];
      for (let i = 0; i < ayahRep; i++) {
        if (a === 1 && s !== 1 && s !== 9 && i === 0) out.push({ k, uri: uri(folder, 1, 1) }); // basmala
        out.push({ k, uri: uri(folder, s, a) });
      }
    }
  return out;
}

export async function startPlaylist(pl, tracks, title) {
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  pl.clear();
  tracks.forEach((t) => pl.add({ uri: t.uri }));
  pl.skipTo(0);
  pl.play();
  pl.setActiveForLockScreen(true, { title, artist: 'مصحف أوراد' }, { showNextTrack: true, showPreviousTrack: true });
}

export function stopPlaylist(pl) {
  pl.pause(); pl.clear(); pl.setActiveForLockScreen(false);
}

// Download a whole recitation (6236 ayahs + basmala), 4 at a time. Skips files already on disk.
export async function downloadAll(folder, onProgress, cancelled) {
  const d = dir(folder); d.create({ idempotent: true });
  const jobs = [[1, 1], ...ALL.map((x) => [x.s, x.a])];
  let done = 0;
  const worker = async () => {
    while (jobs.length && !cancelled()) {
      const [s, a] = jobs.shift();
      const f = new File(d, name(s, a));
      if (!f.exists) await File.downloadFileAsync(`https://everyayah.com/data/${folder}/${name(s, a)}`, f);
      onProgress(++done / (ALL.length + 1));
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return !cancelled();
}

export function deleteDownload(folder) { try { dir(folder).delete(); } catch {} }

const SF = () => new File(Paths.document, 'settings.json');
export function loadSettings() {
  try { return JSON.parse(SF().textSync()); } catch { return {}; }
}
export function saveSettings(s) {
  try { const f = SF(); if (!f.exists) f.create(); f.write(JSON.stringify(s)); } catch {}
}
