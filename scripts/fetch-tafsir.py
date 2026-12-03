# Builds tafsir-muyassar.json (Tafsir Al-Muyassar, King Fahd Complex) from api.quran.com: one string per ayah, in mushaf order.
import json, re, subprocess, time
q = json.load(open('quran.json'))['ayahs']
by = {}
for ch in range(1, 115):
    page = 1
    while page:
        url = f'https://api.quran.com/api/v4/tafsirs/16/by_chapter/{ch}?per_page=50&page={page}'
        for i in range(5):
            try: d = json.loads(subprocess.run(['curl', '-sf', url], capture_output=True, check=True).stdout); break
            except Exception as e: print(ch, e); time.sleep(3 * (i + 1))
        for t in d['tafsirs']: by[t['verse_key']] = re.sub(r'<[^>]+>', '', t['text']).strip()
        page = d['pagination']['next_page']
out = [by.get(f'{s}:{a}', '') for s, a, *_ in q]
print(len(by), sum(1 for x in out if not x))
json.dump(out, open('tafsir-muyassar.json', 'w'), ensure_ascii=False, separators=(',', ':'))
