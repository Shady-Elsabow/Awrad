// Adds to quran.json (as w1) the width of every QCF V1 mushaf line drawn with its page font, in em,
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
  // QCF V1: width of each line drawn with its page font, in em
  Q.w1 = [];
  for (let n = 1; n <= 604; n++) {
    const data = fs.readFileSync(`assets/qcf/p${n}.ttf`).toString('base64');
    Q.w1.push(await p.evaluate(async ([data, lines, n]) => {
      const f = new FontFace('P' + n, `url(data:font/ttf;base64,${data})`); await f.load(); document.fonts.add(f);
      const s = document.getElementById('s'); s.style.fontFamily = 'P' + n;
      return lines.map((l) => { if (!Array.isArray(l)) return 0; s.textContent = l.map((x) => x[1]).join(' '); return +(s.getBoundingClientRect().width / 100).toFixed(3); });
    }, [data, Q.v1[n - 1], n]));
  }
  fs.writeFileSync('quran.json', JSON.stringify(Q));
  await b.close();
})();
