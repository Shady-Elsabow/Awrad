// Adds to quran.json the natural width of every mushaf line (in em of the Hafs font: sum of word widths
// plus a small gap between words), so the app can size lines without measuring on the device.
// Run after build-data.py:  node scripts/measure-lines.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const Q = JSON.parse(fs.readFileSync('quran.json', 'utf8'));
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const font = fs.readFileSync(path.resolve('assets/fonts/UthmanicHafs.ttf')).toString('base64');
  await p.setContent(`<style>@font-face{font-family:H;src:url(data:font/ttf;base64,${font})}</style><span id=s style="font:100px H;white-space:nowrap">بِسۡمِ</span>`);
  await p.evaluate(() => document.fonts.ready);
  Q.w = await p.evaluate((pages) => {
    const s = document.getElementById('s');
    const width = (t) => { s.textContent = t; return s.getBoundingClientRect().width / 100; };
    return pages.map((pg) => pg.map((l) => {
      if (!Array.isArray(l)) return 0;
      const words = l.flatMap((x) => x[1].split(' '));
      return +(words.reduce((n, w) => n + width(w), 0) + 0.25 * (words.length - 1)).toFixed(2);
    }));
  }, Q.pages);
  fs.writeFileSync('quran.json', JSON.stringify(Q));
  const all = Q.w.slice(2).flat().filter(Boolean).sort((a, c) => a - c), q = (f) => all[(all.length * f) | 0];
  console.log('p50', q(0.5), 'p90', q(0.9), 'p95', q(0.95), 'p99', q(0.99), 'max', all[all.length - 1]);
  await b.close();
})();
