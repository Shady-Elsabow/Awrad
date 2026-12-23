# Adds to quran.json, for every ayah sign, the blank the page font leaves on each side of it, in em: g2 (QCF V2) and g4 (V4),
# per page [[ayahIndex, right, left], ...]. right: the end of the word before plus the sign's own right edge; left: the sign's
# left edge plus the start of the word after (0 when the sign ends the line). In g2 the words' blank alone, plus the sign's width:
# the app draws its own sign there. The app pads them to one width, so every sign
# stands the same distance from its words.  Run after measure-lines.js:  python3 scripts/sign-gaps.py
import json
from fontTools.ttLib import TTFont
from fontTools.pens.boundsPen import BoundsPen
Q = json.load(open('quran.json'))
for key, d in (('g2', 'v2fonts'), ('g4', 'v4fonts')):
    Q[key] = []
    for n in range(1, 605):
        f = TTFont(f'data-raw/{d}/p{n}.ttf'); cm, gs, hm, em = f.getBestCmap(), f.getGlyphSet(), f['hmtx'], f['head'].unitsPerEm
        def side(c):  # (blank on the left, blank on the right) of a glyph
            g = cm[ord(c)]; p = BoundsPen(gs); gs[g].draw(p)
            if not p.bounds: return 0, hm[g][0]
            return p.bounds[0], hm[g][0] - p.bounds[2]
        lines, out = Q['v2'][n - 1], []
        segs = [(i, j, k, t.split(' ')) for i, l in enumerate(lines) if isinstance(l, list) for j, (k, t) in enumerate(l)]
        last = {k: x for x, (_, _, k, _) in enumerate(segs)}
        for k, x in last.items():
            i, j, _, w = segs[x]; sign = w[-1]
            prev = w[-2] if len(w) > 1 else segs[x - 1][3][-1]
            nxt = segs[x + 1][3][0] if x + 1 < len(segs) and segs[x + 1][0] == i else None
            r = side(prev[-1])[0] + side(sign[0])[1]; l = side(sign[-1])[0] + (side(nxt[0])[1] if nxt else 0)
            if key == 'g2': r, l = side(prev[-1])[0], side(nxt[0])[1] if nxt else 0  # V2: the words' blank alone (the app draws its own sign) and the sign's width
            out.append([k, round(r / em, 3), round(l / em, 3) if nxt else 0] + ([round(hm[cm[ord(sign)]][0] / em, 3)] if key == 'g2' else []))
        Q[key].append(out)
json.dump(Q, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
