// Audio: streamed; local files only after an explicit "download". Two kinds of reciters:
//  - ayah files (everyayah.com): one MP3 per ayah, each one a playlist track;
//  - surah files ("url" in reciters.json, mp3quran.net): one MP3 per surah + timings.json (start of every ayah, ms).
//    The playlist then holds whole surahs and App.js moves between ayahs by seeking (t0/t1 of each step).
//    New reciters of this kind: scripts/build-timings.py + an entry with "url" in reciters.json.
import { setAudioModeAsync } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import Q from './quran.json';
import RECITERS from './reciters.json';
import TIMINGS from './timings.json';

export const ALL = Q.ayahs.map(([s, a, page, juz]) => ({ s, a, page, juz }));
export const indexOf = (s, a) => ALL.findIndex((x) => x.s === s && x.a === a);
const pad = (n) => String(n).padStart(3, '0');
const name = (s, a) => `${pad(s)}${pad(a)}.mp3`;
const dir = (folder) => new Directory(Paths.document, folder);

const surahUrl = (folder) => RECITERS.find((r) => r.subfolder === folder)?.url; // set for surah-file reciters
export const hasSurah = (folder, s) => !surahUrl(folder) || !!TIMINGS[folder]?.[s - 1]; // a few surah-file reciters lack some surahs
const uriOf = (folder, file, url) => { try { const f = new File(dir(folder), file); if (f.exists) return f.uri; } catch {} return url; };
const ayahUrl = (folder, s, a) => `https://everyayah.com/data/${folder}/${name(s, a)}`;

// Flatten a range [from..to] (global ayah indexes) with repeats into steps { k, i }: ayah k, its i-th reading.
export function buildSteps(from, to, ayahRep, rangeRep) {
  const out = [];
  for (let r = 0; r < rangeRep; r++) for (let k = from; k <= to; k++) for (let i = 0; i < ayahRep; i++) out.push({ k, i });
  return out;
}

// Steps -> what the reciter plays for them. Ayah files: one track per step (plus the basmala, b: true).
// Surah files: the part [t0, t1] ms of the surah's MP3; the first reading of ayah 1 starts at 0 so the basmala is heard.
export function toTracks(folder, steps) {
  const base = surahUrl(folder), out = [];
  for (const { k, i } of steps) {
    const { s, a } = ALL[k];
    if (base) {
      const t = TIMINGS[folder]?.[s - 1];
      if (t) out.push({ k, i, uri: uriOf(folder, pad(s) + '.mp3', base + pad(s) + '.mp3'), t0: a === 1 && i === 0 ? 0 : t[a - 1], t1: t[a] });
    } else {
      if (a === 1 && s !== 1 && s !== 9 && i === 0) out.push({ k, b: true, uri: uriOf(folder, name(1, 1), ayahUrl(folder, 1, 1)) });
      out.push({ k, i, uri: uriOf(folder, name(s, a), ayahUrl(folder, s, a)) });
    }
  }
  return out;
}

let lockScreenOn = null; // the playlist whose lock-screen controls are on
export async function startPlaylist(pl, tracks, title) {
  await setAudioModeAsync({ playsInSilentMode: true, shouldPlayInBackground: true, interruptionMode: 'doNotMix' });
  const timed = tracks[0].t1 != null; // surah files: each file once, however many steps play from it
  const uris = timed ? [...new Set(tracks.map((t) => t.uri))] : tracks.map((t) => t.uri);
  tracks.forEach((t, j) => { t.f = timed ? uris.indexOf(t.uri) : j; }); // f: playlist index of the step's file
  pl.clear();
  uris.forEach((uri) => pl.add({ uri }));
  pl.skipTo(0);
  if (tracks[0].t0) await pl.seekTo(tracks[0].t0 / 1000).catch(() => {});
  pl.play();
  // Activate lock-screen controls ONCE per player. expo-audio (Android) builds a new MediaSession with the
  // same ID on every activation without removing the old one, and Android throws "Session ID should be
  // unique" on the main thread, which kills the app. Later playlists only update the metadata.
  if (lockScreenOn !== pl) pl.setActiveForLockScreen(true, { title, artist: 'القرآن الكريم يوميًا' }, { showNextTrack: true, showPreviousTrack: true });
  else pl.updateLockScreenMetadata({ title, artist: 'القرآن الكريم يوميًا' });
  lockScreenOn = pl;
}


// Download a whole recitation (6236 ayah files, or the reciter's surah files), 4 at a time. Skips files already on disk,
// so after a pause it goes on from where it stopped.
export async function downloadAll(folder, onProgress, cancelled) {
  const d = dir(folder); d.create({ idempotent: true, intermediates: true });
  const base = surahUrl(folder);
  const files = base ? Q.surahs.map((_, i) => i + 1).filter((s) => hasSurah(folder, s)).map((s) => [pad(s) + '.mp3', base + pad(s) + '.mp3'])
    : ALL.map((x) => [name(x.s, x.a), ayahUrl(folder, x.s, x.a)]);
  const jobs = files.filter(([file]) => !new File(d, file).exists), total = files.length; // a resumed download starts where it stopped
  let done = total - jobs.length; onProgress(done / total);
  const worker = async () => {
    while (jobs.length && !cancelled()) {
      const [file, url] = jobs.shift();
      const f = new File(d, file);
      if (!f.exists) { const part = new File(d, file + '.part'); if (part.exists) part.delete(); await File.downloadFileAsync(url, part); part.move(f); } // .part: a broken download is never played
      onProgress(++done / total);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return !cancelled();
}

export function deleteDownload(folder) { try { dir(folder).delete(); } catch {} }
