# Adds to quran.json the lines of the printed Madina mushaf (1405H print, QCF V1), exactly as printed. Per page:
#  - v1: "h<surah>", "b" (basmala) or [[ayahIndex, glyphs] or [ayahIndex, glyphs, width of the ayah sign that ends it], ...]
#  - w1: the width of each line, in em (the glyphs side by side, with nothing between them, are the printed line)
#  - v4: the same lines with every word that has a color in the glyphs of the colored QCF V4 Tajweed fonts, a fourth item being the
#    page of their font when it is not this page (that print breaks 25 pages elsewhere), or -1: words without a color, as in v1
#  - x4: per page of the V4 fonts, how wide the app draws each glyph from U+FC41 on, in percent, so that the colored words take the
#    places of the plain ones: the colored words between two others fill the same room, each as close to its own place as it goes
#    without being drawn over C times wider or narrower than the others there; a fraction is blank added on its right, in em
# and moves ayahs, pages and surahs to the pages of this print.
# Run after build-data.py, fetch-v1.py and fetch-v2.py (V4 fonts in data-raw/v4fonts, from verses.quran.foundation):  python3 scripts/build-v1.py
import functools, json
from fontTools.ttLib import TTFont
Q = json.load(open('quran.json')); idx = {(s, a): k for k, (s, a, *_) in enumerate(Q['ayahs'])}
# glyphs the data puts one line too early (checked against the printed pages): (ayah, word, glyph): line
FIX = {('36:52', 11, 0): 13, ('8:6', 10, 0): 12, ('38:24', 32, 1): 12}
V2 = {(v['verse_key'], w['position']): (w['page_number'], w['code_v2'].replace(' ', '')) for p in range(1, 605) for v in json.load(open(f'data-raw/v2/{p}.json')) for w in v['words']}
@functools.cache
def font(d, p): f = TTFont(f'data-raw/{d}/p{p}.ttf', lazy=True); cm, hm, em = f.getBestCmap(), f['hmtx'], f['head'].unitsPerEm; return lambda c: hm[cm[ord(c)]][0] / em
C, X4 = 1.2, [{} for _ in range(604)]
K = [14.17 / 16.08, 0.7, 0.7]  # the size of the V4 letters beside the V1 ones: a full line of the one over that of the other; pages 1 and 2 (used in mushaf-fonts.js too)
def over(p, c):  # how far a V4 glyph reaches to the right of its place, in em
    f = TTFont(f'data-raw/v4fonts/p{p}.ttf', lazy=True); g = f.getBestCmap()[ord(c)]; return (max(f['glyf'][x].xMax for x in [g] + [l.name for l in f['COLR'].ColorLayers.get(g, [])] if f['glyf'][x].numberOfContours) - f['hmtx'][g][0]) / 2500
@functools.cache
def colors(p): f = TTFont(f'data-raw/v4fonts/p{p}.ttf', lazy=True); cm, L = f.getBestCmap(), f['COLR'].ColorLayers; return {chr(c) for c, g in cm.items() if any(3 <= x.colorID <= 9 for x in L.get(g, []))}
def add(l, k, t, p, w=0):  # a word or a sign (w wide) to the runs of a line
    x = l[2][-1] if l[2] else None
    if x and x[0] == k and not x[2] and (w or x[3] == p): x[1] += t; x[2] = w
    else: l[2].append([k, t, w, p])
slots = []
for p in range(1, 605):
    L = {}
    for v in json.load(open(f'data-raw/v1/{p}.json')):
        k = idx[tuple(map(int, v['verse_key'].split(':')))]; Q['ayahs'][k][2] = p - 1
        for w in v['words']:
            v4p, v4 = V2[v['verse_key'], w['position']]; codes = w['code_v1'].replace(' ', ''); word = None
            for g, c in enumerate(codes):
                l = L.setdefault(FIX.get((v['verse_key'], w['position'], g), w['line_number']), [[], 0, [], [[]]]); adv = font('v1fonts', p)(c); l[1] += adv
                if not l[0] or l[0][-1][0] != k: l[0].append([k, ''])
                if w['char_type_name'] == 'end': assert len(w['code_v1']) == 1; l[0][-1].append(round(adv, 3))
                else: l[0][-1][1] += c
                if w['char_type_name'] == 'end': add(l, k, '', p, round(adv, 3)); l[3].append([]); word = None; continue
                if not colors(v4p) & set(v4): add(l, k, c, -1); l[3].append([]); continue
                if l is word: l[3][-1][-1][2] += adv; continue  # the V4 word goes with its first glyph; a second one the print has on another line (FIX) goes there too
                t = v4[g] if (v['verse_key'], w['position'], 1) in FIX else v4; word = l
                add(l, k, t, v4p); seg = l[3][-1]
                if sum(map(font('v4fonts', v4p), t)): seg.append([v4p, t, adv])
                else: seg[-1][1] += t; seg[-1][2] += adv  # 40:77: the word is with the one before, its pause mark alone
    for l in L.values():
        l[2] = [x[:4 if x[3] != p else 3 if x[2] else 2] for x in l[2]]
        for i, seg in enumerate(l[3]):
            if not seg: continue
            own = [K[min(p, 3) % 3] * sum(map(font('v4fonts', q), t)) for q, t, _ in seg]; raw = [a / o for (_, _, a), o in zip(seg, own)]; room = sum(a for *_, a in seg); m = room / sum(own)
            out = K[min(p, 3) % 3] * over(seg[0][0], seg[0][1][0]) * min(max(raw[0], m / C), m * C) - 0.28 if i == 0 and seg[0][2] and l[0][0][1] else 0  # what the word that starts the line would have past the edge of the page
            if out > 0: room -= out
            else: out = 0
            at = lambda z: [min(max(z * x, m / C), m * C) for x in raw]; lo, hi = 0, 50
            for _ in range(40): z = (lo + hi) / 2; lo, hi = (z, hi) if sum(map(lambda a, b: a * b, at(z), own)) < room else (lo, z)
            for (q, t, _), x in zip(seg, at(hi)):
                for c in t: X4[q - 1][ord(c) - 0xFC41] = round(100 * x)
            if out: X4[seg[0][0] - 1][ord(seg[0][1][0]) - 0xFC41] += min(round(out, 2), 0.99)
    slots += [[p - 1, *L.get(l, (None, 0, None))[:3]] for l in range(1, 9 if p < 3 else 16)]
run = []
for s in slots:  # the empty lines before a surah: its header and basmala
    if s[1] is None: run.append(s); continue
    if run: n = Q['ayahs'][s[1][0][0]][0]; assert len(run) == (1 if n in (1, 9) else 2), n
    for j, r in enumerate(run): r[1] = r[3] = 'b' if j else f'h{n}'
    run = []
for i, key in enumerate(('v1', 'w1', 'v4'), 1): Q[key] = [[] for _ in range(604)]; [Q[key][s[0]].append(s[i] if i % 2 else round(s[i], 3)) for s in slots]
pages = [[] for _ in range(604)]
text = {l[0][0]: l for p in Q['pages'] for l in p if isinstance(l, list)}
for k, (s, a, p, _) in enumerate(Q['ayahs']): pages[p] += ([f'h{s}'] + ['b'] * (s not in (1, 9)) if a == 1 else []) + [text[k]]
Q['pages'] = pages; Q['surahs'] = [[n, Q['ayahs'][idx[i + 1, 1]][2] + 1] for i, (n, _) in enumerate(Q['surahs'])]
[Q.pop(x, 0) for x in ('v2', 'w4')]; Q['x4'] = [[d.get(i, 100) for i in range(max(d) + 1)] for d in X4]
json.dump(Q, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
