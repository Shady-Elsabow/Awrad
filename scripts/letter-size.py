# The letters are not equally large in all the page fonts, nor in all the lines of a page: compares the height of every word with the same word elsewhere.
# Writes quran.json's z1: per page and line, how many times taller (and wider) to draw its words, so that all are the same size.
# Run after build-v1.py: python3 scripts/letter-size.py, then scripts/spread.py, scripts/weight.py and node scripts/page1-font.mjs
import json, os, urllib.request
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from statistics import median
from fontTools.pens.boundsPen import BoundsPen
from fontTools.ttLib import TTFont
Q = json.load(open('quran.json')); os.makedirs('data-raw/words', exist_ok=True)
def words(n):  # the page's words: glyph -> text
    f = f'data-raw/words/{n}.json'
    if not os.path.exists(f): urllib.request.urlretrieve(f'https://api.quran.com/api/v4/verses/by_page/{n}?words=true&per_page=50&word_fields=code_v1,text_uthmani', f)
    return {w['code_v1'][0]: w['text_uthmani'] for v in json.load(open(f))['verses'] for w in v['words'] if w['char_type_name'] == 'word'}
with ThreadPoolExecutor(8) as ex: W = list(ex.map(words, range(1, 605)))
H, same = [], defaultdict(list)  # H: per page and line, [text, height] of its words
for n, lines in enumerate(Q['v1']):
    f = TTFont(f'data-raw/v1fonts/p{n + 1}.ttf', lazy=True); cm, gs = f.getBestCmap(), f.getGlyphSet(); H.append([])
    for l in lines:
        H[n].append([])
        for c in '' if isinstance(l, str) else ''.join(e[1] for e in l):
            if c in W[n]: p = BoundsPen(gs); gs[cm[ord(c)]].draw(p); H[n][-1].append((W[n][c], p.bounds[3] - p.bounds[1])); same[W[n][c]].append(H[n][-1][-1][1])
usual = {t: median(h) for t, h in same.items() if len(h) > 5}
Q['z1'] = []
for n, page in enumerate(H):
    R = [[h / usual[t] for t, h in l if t in usual] for l in page]; size = median(sum(R, []))
    goal = 1 / 1.2 if n < 2 else 1  # pages 1-2 are set 1.2 times larger
    Q['z1'].append([round(goal / size / (1 + 0.46 * (median(r) / size - 1) if len(r) > 4 else 1), 3) for r in R])  # 0.46: how much of a line's difference is not chance (its halves agree by 0.3)
json.dump(Q, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
