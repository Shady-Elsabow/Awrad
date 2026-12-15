# Writes sura-names.json: [advance, left side bearing, k] of each surah-name glyph (U+E001..) in assets/fonts/sura_names.ttf,
# so the app can size the name to the frame and centre its ink (the glyphs carry a wide space on their left).
# k: the size for «سورة» (U+E000) beside that name, so its strokes are as thick as the name's (stroke = 2 x area / outline).
# Run: pip install fonttools pillow numpy && python3 scripts/sura-names.py
import json
import numpy as np
from fontTools.ttLib import TTFont
from PIL import Image, ImageDraw, ImageFont
FONT = 'assets/fonts/sura_names.ttf'
f = TTFont(FONT); cmap, hmtx = f.getBestCmap(), f['hmtx']; pf = ImageFont.truetype(FONT, 400)
def stroke(c):
    im = Image.new('L', (1400, 700), 0); ImageDraw.Draw(im).text((50, 50), chr(c), font=pf, fill=255); a = np.array(im) > 127
    edge = a & ~(np.roll(a, 1, 0) & np.roll(a, -1, 0) & np.roll(a, 1, 1) & np.roll(a, -1, 1))
    return 2 * a.sum() / edge.sum()
sura = stroke(0xE000)
out = []
for s in range(1, 115):
    c = int(f'e{s:03d}', 16)
    out.append(list(hmtx[cmap[c]]) + [round(min(1, max(0.7, stroke(c) / sura)), 2)])
json.dump(out, open('sura-names.json', 'w'), separators=(',', ':'))
