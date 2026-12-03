// Saved settings and reading progress (settings.json in the app's documents folder). Shared by the app and the widget.
import { File, Paths } from 'expo-file-system';

const SF = () => new File(Paths.document, 'settings.json');
export function loadSettings() {
  try { return JSON.parse(SF().textSync()); } catch { return {}; }
}
export function saveSettings(s) {
  try { const f = SF(); if (!f.exists) f.create(); f.write(JSON.stringify(s)); } catch {}
}
