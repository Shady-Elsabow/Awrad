// Builds masr-boxes.json from the «مصحف مصر» app of the Egyptian Ministry of Awqaf (Google Play: com.mushafmasr).
// Unzip its APK; pass the folder assets/www/epub/EPUB/xhtml/raw. Each page there lays tap boxes over its picture
// (imgs/<n+1>.png); the browser gives their place on the picture. Output per page: [ayah index, x, y, w, h] in
// thousandths of the picture. The pictures go to the GitHub release masr-pages-v1 as 001.png … 604.png.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const Q = require('../quran.json');
const key = Object.fromEntries(Q.ayahs.map(([s, a], k) => [`${s}_${a}`, k]));
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 801, height: 1100 } }), out = [];
  for (let n = 1; n <= 604; n++) {
    await p.goto('file://' + path.resolve(process.argv[2], `page${n}.xhtml`));
    const boxes = await p.evaluate(() => { const im = document.querySelector('img').getBoundingClientRect(), r = (v, d) => Math.round((1000 * v) / d);
      return [...document.querySelectorAll('.vBtn')].map((e) => { const x = e.getBoundingClientRect(); return [e.id, r(x.left - im.left, im.width), r(x.top - im.top, im.height), r(x.width, im.width), r(x.height, im.height)]; }); });
    out.push(boxes.map(([id, ...xywh]) => [key[id.replace(/^v(\d+)_(\d+).*/, '$1_$2')], ...xywh]).filter((x) => x[0] != null)); // one stray id (v107_8 on page 602) names no ayah
  }
  fs.writeFileSync(path.join(__dirname, '../masr-boxes.json'), JSON.stringify(out));
  await b.close();
})();
