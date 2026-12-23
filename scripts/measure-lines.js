// Adds to quran.json the width of the words of every mushaf line (the sum of its words, each alone: the app draws its own gaps), in em,
// w2 with the QCF V2 page fonts and w4 with the colored QCF V4 Tajweed ones (data-raw/v4fonts, from verses.quran.foundation),
// so the app can size the text to the screen width without measuring on the device.
// Run after build-data.py:  node scripts/measure-lines.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const Q = JSON.parse(fs.readFileSync('quran.json', 'utf8'));
(async () => {
  const b = await chromium.launch(); const p = await b.newPage();
  const font = fs.readFileSync(path.resolve('assets/fonts/UthmanicHafs.ttf')).toString('base64');
  await p.setContent(`<style>@font-face{font-family:H;src:url(data:font/ttf;base64,${font})}</style><span id=s style="font:100px H;white-space:nowrap">بِسۡمِ</span>`);
  await p.evaluate(() => document.fonts.ready);
  for (const [key, dir] of [['w2', 'v2fonts'], ['w4', 'v4fonts']]) { // data-raw/v2fonts: see fetch-v2.py
    Q[key] = [];
    for (let n = 1; n <= 604; n++) {
      const data = fs.readFileSync(`data-raw/${dir}/p${n}.ttf`).toString('base64');
      Q[key].push(await p.evaluate(async ([data, lines, n]) => {
        const f = new FontFace(n, `url(data:font/ttf;base64,${data})`); await f.load(); document.fonts.add(f);
        const s = document.getElementById('s'); s.style.fontFamily = n;
        return lines.map((l) => { if (!Array.isArray(l)) return 0; let w = 0; for (const x of l.flatMap((x) => x[1].split(' '))) { s.textContent = x; w += s.getBoundingClientRect().width; } return +(w / 100).toFixed(3); }); // word by word, as the app draws them
      }, [data, Q.v2[n - 1], key + n]));
    }
  }
  fs.writeFileSync('quran.json', JSON.stringify(Q));
  await b.close();
})();
