# Writes sura-names.json: [advance, left side bearing] of each surah-name glyph (U+E001..) in assets/fonts/sura_names.ttf,
# so the app can size the name to the frame and centre its ink (the glyphs carry a wide space on their left).
# Run: pip install fonttools && python3 scripts/sura-names.py
import json
from fontTools.ttLib import TTFont
f = TTFont('assets/fonts/sura_names.ttf'); cmap, hmtx = f.getBestCmap(), f['hmtx']
json.dump([list(hmtx[cmap[int(f'e{s:03d}', 16)]]) for s in range(1, 115)], open('sura-names.json', 'w'), separators=(',', ':'))
