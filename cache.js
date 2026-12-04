// Small JSON cache in the app's documents folder (used for tafsir pages the user has opened). Silent no-op where files are unavailable (web).
import { Directory, File, Paths } from 'expo-file-system';

const file = (folder, name) => { const d = new Directory(Paths.document, folder); if (!d.exists) d.create({ idempotent: true }); return new File(d, name + '.json'); };
export function readCache(folder, name) {
  try { const f = file(folder, name); return f.exists ? JSON.parse(f.textSync()) : null; } catch { return null; }
}
export function writeCache(folder, name, value) {
  try { const f = file(folder, name); if (!f.exists) f.create(); f.write(JSON.stringify(value)); } catch {}
}
