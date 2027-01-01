# Draws assets/ayah-sign.png: the ayah number sign of the QCF V2 fonts (data-raw/v2fonts) without its number, white on
# clear, for the app to tint and write the number in.  python3 scripts/ayah-sign.py
import subprocess
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.svgPathPen import SVGPathPen
f = TTFont('data-raw/v2fonts/p234.ttf'); gs = f.getGlyphSet(); g = f.getBestCmap()[0xFC57]  # the sign of Hud 109
p = DecomposingRecordingPen(gs); gs[g].draw(p)
cont, cur = [], []
for op, a in p.value:
    cur.append((op, a))
    if op == 'closePath': cont.append(cur); cur = []
sp = SVGPathPen(gs)
for c in cont[4:]:  # the first four are the digits «١٠٩»
    for op, a in c: getattr(sp, op)(*a)
x0, x1, y0, y1 = 260, 2257, -769, 1710
open('/tmp/ayah-sign.svg', 'w').write(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{x0} {-y1} {x1 - x0} {y1 - y0}"><path transform="scale(1,-1)" d="{sp.getCommands()}" fill="white"/></svg>')
subprocess.run(['node', '-e', f"""const {{ chromium }} = require('playwright'); (async () => {{ const b = await chromium.launch(); const p = await b.newPage({{ viewport: {{ width: {(x1 - x0) // 10}, height: {(y1 - y0) // 10} }} }});
await p.goto('file:///tmp/ayah-sign.svg');
await p.screenshot({{ path: 'assets/ayah-sign.png', omitBackground: true }}); await b.close(); }})();"""], check=True)
# assets/ayah-sign-fill.png: all of it inside its outline, for the color behind the number
from PIL import Image, ImageChops, ImageDraw
a = Image.open('assets/ayah-sign.png').getchannel('A'); m = Image.new('L', (a.width + 2, a.height + 2)); m.paste(a.point(lambda x: 255 * (x > 90)), (1, 1)); ImageDraw.floodfill(m, (0, 0), 128)
fill = Image.new('RGBA', a.size, 'white'); fill.putalpha(ImageChops.lighter(a, m.crop((1, 1, a.width + 1, a.height + 1)).point(lambda x: 255 * (x != 128)))); fill.save('assets/ayah-sign-fill.png', optimize=True)
