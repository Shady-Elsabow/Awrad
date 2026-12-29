// Makes assets/fonts/qcf1p1.ttf (page 1's font in the app's style) out of data-raw. Run when bold-font.js or quran.json's v1/g1 change: node scripts/page1-font.mjs
import fs from 'fs';
import { restyle } from '../bold-font.js';
fs.writeFileSync('assets/fonts/qcf1p1.ttf', restyle(new Uint8Array(fs.readFileSync('data-raw/v1fonts/p1.ttf')), 1, JSON.parse(fs.readFileSync('quran.json'))));
