# Builds quran-simple.json for the search: the Quran in everyday spelling (Tanzil Simple Clean), one string per ayah, in mushaf order.
# The text is kept exactly as Tanzil publishes it (ayah 1 of a surah carries its basmala), with Tanzil's copyright notice.
import json, sys, urllib.request
u = 'https://tanzil.net/pub/download/index.php?quranType=simple-clean&outType=txt-2&agree=true'
txt = open(sys.argv[1], encoding='utf-8').read() if len(sys.argv) > 1 else urllib.request.urlopen(u).read().decode('utf-8')
rows = [l.split('|') for l in txt.splitlines() if l and l[0] != '#']
q = json.load(open('quran.json'))['ayahs']
assert [(int(s), int(a)) for s, a, _ in rows] == [(s, a) for s, a, *_ in q]
notice = '\n'.join(l.lstrip('# ').rstrip() for l in txt.splitlines() if l.startswith('#'))
json.dump({'source': 'https://tanzil.net', 'notice': notice, 'ayahs': [t for _, _, t in rows]}, open('quran-simple.json', 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
