# Builds quran.json:
#  - text + 15-line Madina layout: KFGQPC Hafs (api.quran.com, mushaf=5) from data-raw/qpc (scripts/fetch-qpc.py)
#  - surah names and juz: Tanzil (via api.alquran.cloud) in data-raw/q.json
# Each page is a list of lines; a line is "h<surah>" (surah header), "b" (basmala) or [[ayahIndex, words], ...].
import json, re
tz = json.load(open('data-raw/q.json'))['data']['surahs']
juz = {(s['number'], a['numberInSurah']): a['juz'] for s in tz for a in s['ayahs']}
ayahs, slots = [], []  # slots: every (page, line) in order: None (header/basmala) or list of [k, text]
for p in range(1, 605):
    lines = {}
    for v in json.load(open(f'data-raw/qpc/{p}.json')):
        s, a = map(int, v['verse_key'].split(':'))
        ayahs.append([s, a, p - 1, juz[(s, a)]])
        for w in v['words']:
            segs = lines.setdefault(w['line_number'], [])
            if segs and segs[-1][0] == len(ayahs) - 1: segs[-1][1] += ' ' + w['text_qpc_hafs']
            else: segs.append([len(ayahs) - 1, w['text_qpc_hafs']])
    slots += [(p, lines.get(l)) for l in range(1, 9 if p <= 2 else 16)]
pages, run = [[] for _ in range(604)], []
for i, (p, segs) in enumerate(slots):  # a run of empty lines before a surah start = header (+ basmala)
    if segs is None: run.append(i); continue
    s = ayahs[segs[0][0]][0]
    for j, r in enumerate(run): slots[r] = (slots[r][0], f'h{s}' if j == 0 else 'b')
    run = []
for p, line in slots: pages[p - 1].append(line)
clean = lambda t: re.sub('[\u064B-\u065F\u0670\u06D6-\u06ED]', '', t.replace('ا\u0653', 'آ')).replace('\u0671', 'ا').replace('\u0640', '')  # plain name, no tashkeel
# Same layout with QCF V1 glyph codes (data-raw/v1, scripts/fetch-v1.py): each page is drawn with its own font assets/qcf/p<n>.ttf
v1, slots, k = [[] for _ in range(604)], [], -1
for p in range(1, 605):
    lines = {}
    for v in json.load(open(f'data-raw/v1/{p}.json')):
        k += 1
        for w in v['words']:
            segs = lines.setdefault(w['line_number'], [])
            if segs and segs[-1][0] == k: segs[-1][1] += ' ' + w['code_v1']
            else: segs.append([k, w['code_v1']])
    slots += [(p, lines.get(l)) for l in range(1, 9 if p <= 2 else 16)]
run = []
for i, (p, segs) in enumerate(slots):
    if segs is None: run.append(i); continue
    for j, r in enumerate(run): slots[r] = (slots[r][0], f'h{ayahs[segs[0][0]][0]}' if j == 0 else 'b')
    run = []
for p, line in slots: v1[p - 1].append(line)
surahs = [[clean(s['name']), next(x[2] + 1 for x in ayahs if x[0] == s['number'])] for s in tz]
json.dump({'surahs': surahs, 'ayahs': ayahs, 'pages': pages, 'v1': v1}, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(ayahs), sum(len(p) for p in pages), [p for p in pages[75][-1:]], pages[76][0], pages[186][0])
