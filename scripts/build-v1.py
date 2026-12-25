# Adds to quran.json the lines of the printed Madina mushaf (1405H print, QCF V1), exactly as printed. Per page:
#  - v1: "h<surah>", "b" (basmala) or [[ayahIndex, glyphs] or [ayahIndex, glyphs, width of the ayah sign that ends it], ...]
#  - w1: the width of each line, in em (the glyphs side by side, with nothing between them, are the printed line)
#  - v4, w4: the same lines in the colored QCF V4 Tajweed fonts: [[ayahIndex, words] or [ayahIndex, words, page of its font when it
#    is not this page's (that print breaks 25 pages elsewhere)], ...], and the width of the words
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
slots = []
for p in range(1, 605):
    L = {}
    for v in json.load(open(f'data-raw/v1/{p}.json')):
        k = idx[tuple(map(int, v['verse_key'].split(':')))]; Q['ayahs'][k][2] = p - 1
        for w in v['words']:
            v4p, v4 = V2[v['verse_key'], w['position']]; codes = w['code_v1'].replace(' ', ''); word = None
            for g, c in enumerate(codes):
                l = L.setdefault(FIX.get((v['verse_key'], w['position'], g), w['line_number']), [[], 0, [], 0]); adv = font('v1fonts', p)(c); l[1] += adv
                if not l[0] or l[0][-1][0] != k: l[0].append([k, ''])
                if w['char_type_name'] == 'end': assert len(w['code_v1']) == 1; l[0][-1].append(round(adv, 3))
                else: l[0][-1][1] += c
                if l is word: continue  # the V4 word goes with its first glyph; a second one the print has on another line (FIX) goes there too
                split = FIX.get((v['verse_key'], w['position'], 1)); t = v4 if not split else v4[g]; word = l; l[3] += sum(map(font('v4fonts', v4p), t))
                if l[2] and l[2][-1][0] == k: l[2][-1][1] += ' ' + t
                else: l[2].append([k, t] + [v4p] * (v4p != p))
    slots += [[p - 1, *L.get(l, (None, 0, None, 0))] for l in range(1, 9 if p < 3 else 16)]
run = []
for s in slots:  # the empty lines before a surah: its header and basmala
    if s[1] is None: run.append(s); continue
    if run: n = Q['ayahs'][s[1][0][0]][0]; assert len(run) == (1 if n in (1, 9) else 2), n
    for j, r in enumerate(run): r[1] = r[3] = 'b' if j else f'h{n}'
    run = []
for i, key in enumerate(('v1', 'w1', 'v4', 'w4'), 1): Q[key] = [[] for _ in range(604)]; [Q[key][s[0]].append(s[i] if i % 2 else round(s[i], 3)) for s in slots]
pages = [[] for _ in range(604)]
text = {l[0][0]: l for p in Q['pages'] for l in p if isinstance(l, list)}
for k, (s, a, p, _) in enumerate(Q['ayahs']): pages[p] += ([f'h{s}'] + ['b'] * (s not in (1, 9)) if a == 1 else []) + [text[k]]
Q['pages'] = pages; Q['surahs'] = [[n, Q['ayahs'][idx[i + 1, 1]][2] + 1] for i, (n, _) in enumerate(Q['surahs'])]
[Q.pop(x, 0) for x in ('v2', 'g4')]
json.dump(Q, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
