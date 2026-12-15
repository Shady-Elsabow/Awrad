// Draws the surah-name banner (arabesque side panels + central cartouche) and saves one PNG per theme.
// Run: node scripts/surah-frame.js assets
const { chromium } = require('playwright');
const T = {
  light: { out: '#E6E7CF', line: '#234834', panel: '#2F5D45', orn: '#F4ECD8', cart: '#E6EEDF', acc: '#A3B79F', head: '#EDE3C9' },
  dark: { out: '#1B2620', line: '#3E5446', panel: '#1F3529', orn: '#7FA98D', cart: '#16211B', acc: '#3E5446', head: '#1B2620' },
};
const leaf = (x, y, a, l, w) => `<path transform="translate(${x},${y}) rotate(${a})" d="M0,0 C${l * .3},${-w} ${l * .75},${-w} ${l},0 C${l * .75},${w} ${l * .3},${w} 0,0Z" fill="O"/><path transform="translate(${x},${y}) rotate(${a})" d="M${l * .15},0 L${l * .8},0" stroke="P" stroke-width="2"/>`;
const quad = [ // one quarter of a panel's ornament, from the medallion's centre outwards (y up is negative)
  '<path d="M36,-8 C70,-12 78,-58 120,-60 C160,-62 178,-32 158,-18 C143,-8 128,-24 140,-36" fill="none" stroke="O" stroke-width="7" stroke-linecap="round"/>',
  '<path d="M58,-6 C110,-2 180,-4 214,-44" fill="none" stroke="O" stroke-width="6" stroke-linecap="round"/>',
  leaf(78, -38, -62, 30, 9), leaf(104, -60, -165, 28, 8), leaf(186, -14, 18, 26, 8), leaf(214, -44, -72, 32, 10),
  leaf(166, -56, -28, 24, 7), leaf(48, -40, -110, 22, 7), leaf(120, -4, -20, 22, 6),
  '<circle cx="140" cy="-36" r="6" fill="O"/><circle cx="196" cy="-66" r="4" fill="O"/><circle cx="30" cy="-62" r="4" fill="O"/>',
].join('');
const panel = (cx) => [[1, 1], [-1, 1], [1, -1], [-1, -1]].map(([a, b]) => `<g transform="translate(${cx},100) scale(${a},${b})">${quad}</g>`).join('')
  + `<g transform="translate(${cx},100)">${[...Array(8)].map((_, i) => `<circle cx="${24 * Math.cos(i * Math.PI / 4)}" cy="${24 * Math.sin(i * Math.PI / 4)}" r="16" fill="O"/>`).join('')}
     <circle r="30" fill="O"/>${[...Array(6)].map((_, i) => `<ellipse rx="6" ry="15" transform="rotate(${i * 60}) translate(0,-12)" fill="P"/>`).join('')}<circle r="6" fill="A"/></g>`;
const cart = 'M600,30 C560,30 556,54 522,60 C496,64 492,86 470,100 C492,114 496,136 522,140 C556,146 560,170 600,170 L1200,170 C1240,170 1244,146 1278,140 C1304,136 1308,114 1330,100 C1308,86 1304,64 1278,60 C1244,54 1240,30 1200,30Z';
const svg = (c) => `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="200" viewBox="0 0 1800 200">
  <rect x="3" y="3" width="1794" height="194" rx="16" fill="${c.out}" stroke="${c.line}" stroke-width="4"/>
  <rect x="14" y="14" width="1772" height="172" rx="9" fill="${c.panel}"/>
  <rect x="22" y="22" width="1756" height="156" rx="6" fill="none" stroke="${c.orn}" stroke-width="2"/>
  ${(panel(250) + `<g transform="translate(1800,0) scale(-1,1)">${panel(250)}</g>`).replace(/"O"/g, `"${c.orn}"`).replace(/"P"/g, `"${c.panel}"`).replace(/"A"/g, `"${c.acc}"`)}
  <path d="${cart}" fill="none" stroke="${c.orn}" stroke-width="14"/><path d="${cart}" fill="none" stroke="${c.panel}" stroke-width="7"/>
  <path d="${cart}" fill="${c.cart}" stroke="${c.line}" stroke-width="2.5"/></svg>`;
// The page header: a bar with pointed ends and a small rosette at each end (1800 x 180).
const head = (c) => { const d = 'M10,90 C34,90 40,66 62,58 C84,50 76,22 116,22 L1684,22 C1724,22 1716,50 1738,58 C1760,66 1766,90 1790,90 C1766,90 1760,114 1738,122 C1716,130 1724,158 1684,158 L116,158 C76,158 84,130 62,122 C40,114 34,90 10,90Z';
  const ros = (x) => `<g transform="translate(${x},90)">${[...Array(6)].map((_, i) => `<ellipse rx="7" ry="15" transform="rotate(${i * 60}) translate(0,-11)" fill="${c.panel}"/>`).join('')}<circle r="6" fill="${c.orn}"/></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="1800" height="180" viewBox="0 0 1800 180"><path d="${d}" fill="none" stroke="${c.line}" stroke-width="12"/><path d="${d}" fill="${c.head}" stroke="${c.head}" stroke-width="6"/>
    <path d="${d}" fill="none" stroke="${c.acc}" stroke-width="2" transform="translate(900,90) scale(0.985,0.84) translate(-900,-90)"/>${ros(70)}${ros(1730)}</svg>`; };
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1800, height: 200 } });
  for (const [n, c] of Object.entries(T)) {
    await p.setContent(`<body style="margin:0">${svg(c)}</body>`);
    await (await p.$('svg')).screenshot({ path: `${process.argv[2]}/surah-frame-${n}.png`, omitBackground: true });
    await p.setContent(`<body style="margin:0">${head(c)}</body>`);
    await (await p.$('svg')).screenshot({ path: `${process.argv[2]}/page-head-${n}.png`, omitBackground: true });
  }
  await b.close();
})();
