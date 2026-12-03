// Audio: streams per-ayah MP3s from everyayah.com; local files only after an explicit "download".
import { setAudioModeAsync } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import Q from './quran.json';

export const ALL = Q.ayahs.map(([s, a, page, juz]) => ({ s, a, page, juz }));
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

let lockScreenOn = false;
export async function startPlaylist(pl, tracks, title) {
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  pl.clear();
  tracks.forEach((t) => pl.add({ uri: t.uri }));
  pl.skipTo(0);
  pl.play();
  // Activate lock-screen controls ONCE per app run. expo-audio (Android) builds a new MediaSession with the
  // same ID on every activation without removing the old one, and Android throws "Session ID should be
  // unique" on the main thread, which kills the app. Later playlists only update the metadata.
  if (!lockScreenOn) pl.setActiveForLockScreen(true, { title, artist: 'القرآن الكريم يوميًا' }, { showNextTrack: true, showPreviousTrack: true });
  else pl.updateLockScreenMetadata({ title, artist: 'القرآن الكريم يوميًا' });
  lockScreenOn = true;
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
