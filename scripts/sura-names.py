# Makes the surah names in assets/fonts/sura_names.ttf (U+E001..) equally thick: GOAL font units, the mean width of their strokes (2 x area /
# outline), and writes sura-names.json: [advance, left side bearing, k, o] of each, so the app can size the name to the frame and centre its
# ink (the glyphs carry a wide space on their left).
# k: the size for «سورة» (U+E000) beside them, so its strokes are as thick.
# o: how far (font units, + is down) to move the pair «سورة» + name so its ink sits in the middle of a line H high (both
# texts have lineHeight H and share a baseline; the font's line is ascent 840, descent 183, set in the middle of H).
# Run: pip install fonttools && python3 scripts/sura-names.py   (needs node; running it again changes nothing)
import json, subprocess, tempfile
from fontTools.pens.areaPen import AreaPen
from fontTools.pens.perimeterPen import PerimeterPen
from fontTools.ttLib import TTFont
FONT, GOAL, D = 'assets/fonts/sura_names.ttf', 45, tempfile.mkdtemp()
def stroke(f, c):
    gs = f.getGlyphSet(); a, p = AreaPen(gs), PerimeterPen(gs); [gs[cmap[c]].draw(x) for x in (a, p)]; return 2 * abs(a.value) / p.value
subprocess.run(['node', '--no-warnings', '--input-type=module', '-e', "const fs=await import('fs'),{bolden}=await import(process.cwd()+'/bold-font.js'),[,F,D]=process.argv;for(let k=-60;k<=60;k+=2)fs.writeFileSync(`${D}/${k}.ttf`,bolden(new Uint8Array(fs.readFileSync(F)),k/100))", FONT, D], check=True)
f = TTFont(FONT); cmap, hmtx, glyf = f.getBestCmap(), f['hmtx'], f['glyf']; styles = {0: f, **{k: TTFont(f'{D}/{k}.ttf') for k in range(-60, 61, 2) if k}}
k = round(GOAL / stroke(f, 0xE000), 2); z = glyf[cmap[0xE000]]; out = []
for s in range(1, 115):
    c = int(f'e{s:03d}', 16); n = cmap[c]; now = stroke(f, c)
    if abs(now - GOAL) > 1:
        glyf[n] = min((x for x in styles.values()), key=lambda x: abs(stroke(x, c) - GOAL))['glyf'][n]; glyf[n].recalcBounds(glyf)
    g = glyf[n]; hmtx[n] = (max(hmtx[n][0], g.xMax + 11), g.xMin)  # a name drawn wider than its place is cut off on Android
    out.append([*hmtx[n], k, round((min(g.yMin, z.yMin * k) + max(g.yMax, z.yMax * k)) / 2 - (840 - 183) * (1 + k) / 4)])
    print(s, round(now, 1), '->', round(stroke(f, c), 1), end='; ')
f.save(FONT); json.dump(out, open('sura-names.json', 'w'), separators=(',', ':'))
