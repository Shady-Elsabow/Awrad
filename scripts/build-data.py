# Builds quran.json:
#  - ayahs: [surah, ayah, page (0-based), juz] in mushaf order
#  - pages: per page, for the large-text mode: "h<surah>" (surah header), "b" (basmala) or [[ayahIndex, text]] (KFGQPC Hafs text)
#  - v2:    (build-v1.py takes it out again) per page, the 15 lines of the Madina mushaf (1421H print) as QCF V2 glyph codes: "h<surah>", "b" or [[ayahIndex, codes], ...]
#  - v1, w1, v4, w4 and the final page of every ayah: added by build-v1.py
# Sources: api.quran.com (data-raw/qpc: Hafs text, fetch-qpc.py; data-raw/v2: V2 glyphs with page and line of every word,
# fetch-v2.py) and Tanzil via api.alquran.cloud (data-raw/q.json: surah names and juz).
# Page breaks follow the V2 layout (56 ayahs sit on a neighbouring page compared with the 1405H print).
import json, re
tz = json.load(open('data-raw/q.json'))['data']['surahs']
juz = {(s['number'], a['numberInSurah']): a['juz'] for s in tz for a in s['ayahs']}
hafs = {}
for p in range(1, 605):
    for v in json.load(open(f'data-raw/qpc/{p}.json')): hafs[v['verse_key']] = ' '.join(w['text_qpc_hafs'] for w in v['words'])
ayahs, lines = [], [dict() for _ in range(604)]
for p in range(1, 605):
    for v in json.load(open(f'data-raw/v2/{p}.json')):
        s, a = map(int, v['verse_key'].split(':')); pgs = {w['page_number'] for w in v['words']}; assert len(pgs) == 1, v['verse_key']
        pg = pgs.pop() - 1; k = len(ayahs); ayahs.append([s, a, pg, juz[(s, a)]])
        for w in v['words']:
            segs = lines[pg].setdefault(w['line_number'], [])
            if segs and segs[-1][0] == k: segs[-1][1] += ' ' + w['code_v2']
            else: segs.append([k, w['code_v2']])
assert len(ayahs) == 6236 and all(ayahs[i][2] <= ayahs[i + 1][2] for i in range(6235))
slots = [(p, lines[p].get(l)) for p in range(604) for l in range(1, 9 if p < 2 else 16)]
v2, run = [[] for _ in range(604)], []
for i, (p, segs) in enumerate(slots):  # a run of empty lines before a surah start = header (+ basmala)
    if segs is None: run.append(i); continue
    for j, r in enumerate(run): slots[r] = (slots[r][0], f'h{ayahs[segs[0][0]][0]}' if j == 0 else 'b')
    run = []
assert not run
for p, line in slots: v2[p].append(line)
for pg in v2:  # an ayah sign the data puts at the start of a line goes to the end of the line before, as in the printed page
    for q, l in zip(pg, pg[1:]):
        if isinstance(q, list) and isinstance(l, list) and ' ' not in l[0][1] and q[-1][0] == l[0][0]: q[-1][1] += ' ' + l.pop(0)[1]; assert l
pages = [[] for _ in range(604)]
for k, (s, a, pg, _) in enumerate(ayahs):
    if a == 1: pages[pg] += [f'h{s}'] + (['b'] if s not in (1, 9) else [])
    pages[pg].append([[k, hafs[f'{s}:{a}']]])
clean = lambda t: re.sub('[ً-ٰٟۖ-ۭ]', '', t.replace('آ', 'آ')).replace('ٱ', 'ا').replace('ـ', '')  # plain name, no tashkeel
surahs = [[clean(s['name']), next(x[2] + 1 for x in ayahs if x[0] == s['number'])] for s in tz]
rub = [a['hizbQuarter'] for s in tz for a in s['ayahs']]
qs = [k for k in range(len(rub)) if k == 0 or rub[k] != rub[k - 1]]  # first ayah of each quarter of a hizb (240): a page's quarter is how many start at or before its first ayah
qs[105] -= 1  # Tanzil starts this quarter at 15:50; the Madina mushaf's sign is at 15:49
json.dump({'surahs': surahs, 'ayahs': ayahs, 'pages': pages, 'v2': v2, 'qs': qs}, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
L = [l for p in v2 for l in p]
print(len(ayahs), 'ayahs;', sum(1 for l in L if isinstance(l, str) and l[0] == 'h'), 'headers;', sum(1 for l in L if l == 'b'), 'basmalas;', min(len(p) for p in pages), 'min ayah items per page')
