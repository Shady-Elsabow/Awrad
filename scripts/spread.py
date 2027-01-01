# Sets the words of each line of quran.json's v1 a little apart, as in newer mushafs: every full line becomes FULL em wide, no word or sign
# changes its line or order. g1: per page and line, the space (em) between two words (put into the fonts by bold-font.js; none beside a sign);
# w1: the widths with it. v1's ayah signs get [width of the place, how far right of its middle the sign stands]: the ink of the words on
# both sides is NEAR em away, less (the same on the whole page) where a line is crowded. x1: how many times wider the words are drawn: as z1, a little less on the few lines that would not fit.
# Run after letter-size.py (see there):  python3 scripts/spread.py
import json
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont
FULL, SHORT, NEAR, SIGN = 15, 0.12, (0.25, 0.12), 0.926
Q = json.load(open('quran.json')); Q['g1'] = []; Q['x1'] = []
def ink(gs, g, em):  # left and right edges of a glyph's ink, at the height of the sign
    pen = DecomposingRecordingPen(gs); gs[g].draw(pen); X = []; at = (0, 0)
    for op, pts in pen.value:
        pts = [p for p in pts if p]
        if op in ('qCurveTo', 'lineTo') and pts:
            P = [at, *pts]; X += [(a[0] + (b[0] - a[0]) * t / 4) for a, b in zip(P, P[1:]) for t in range(5) if -0.3 * em < a[1] + (b[1] - a[1]) * t / 4 < 0.75 * em]
        if pts: at = pts[-1]
    return min(X) / em, max(X) / em
for p, lines in enumerate(Q['v1']):
    f = TTFont(f'data-raw/v1fonts/p{p + 1}.ttf', lazy=True); cm, hm, em, gs = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm, f.getGlyphSet(); gaps = []; wide = []
    size = SIGN / 1.2 if p < 2 else SIGN  # pages 1-2 are set 1.2 times larger
    near = NEAR[0]
    for _ in range(2):  # the second time with the page's smallest near
        gaps, wide = [], []
        for i, l in enumerate(lines):
            if isinstance(l, str): gaps.append(0); wide.append(1); continue
            raw, z = lambda c: hm[cm[ord(c)]][0] / em, Q['z1'][p][i]; n = sum(raw(c) >= 0.3 for e in l for c in e[1][1:])  # below 0.3: a pause mark, over its word
            signs = sum((len(e) > 2) * (bool(e[1]) + (j + 1 < len(l))) for j, e in enumerate(l))  # signs: how many of these spaces
            while True:
                A = lambda c: z * raw(c)
                for j, e in enumerate(l):
                    if len(e) < 3: continue
                    before, after = e[1], l[j + 1][1] if j + 1 < len(l) else ''; r = s = 0
                    if before: k = max(x for x, c in enumerate(before) if raw(c) >= 0.3); r = near - z * ink(gs, cm[ord(before[k])], em)[0] - sum(map(A, before[k + 1:]))
                    if after: s = near - A(after[0]) + z * ink(gs, cm[ord(after[0])], em)[1]
                    e[2:] = [round(size + r + s, 3), round((s - r) / 2, 3)]
                letters = sum(A(c) for e in l for c in e[1]); w = letters + sum(sum(e[2:3]) for e in l); over = w + 0.03 * n - FULL
                if over < 0.002: break
                if near > NEAR[1] and signs: near = max(NEAR[1], near - over / signs - 0.0005)
                else: z *= 1 - over / letters
            wide.append(round(z, 4)); gaps.append(round(SHORT if p < 2 or w < 12 or not n else (FULL - w) / n, 3)); Q['w1'][p][i] = round(w + n * gaps[-1], 3)
    Q['g1'].append(gaps); Q['x1'].append(wide)
json.dump(Q, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
