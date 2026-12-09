# Builds timings.json for the surah-file reciters (mp3quran.net: one MP3 per surah + the start time of every ayah).
# Usage: python3 scripts/build-timings.py   (add a reciter: put its mp3quran "read" id and folder in RECITERS)
# Output: { folder: [ per surah: [start of ayah 1, ..., start of the last ayah, end of the last ayah] in ms, or null ] }
import json, urllib.request, concurrent.futures as cf
RECITERS = {'abdulaziz-ahmad': 55, 'mustafa-ismail': 288}  # ahmad-humaid (read 137) was dropped: its MP3s come from other recordings than its timings (Dec 2026)
URL = {r['subfolder']: r['url'] for r in json.load(open('reciters.json')) if 'url' in r}  # folder of each reciter's MP3s
def exists(u):
    try: return urllib.request.urlopen(urllib.request.Request(u, method='HEAD', headers={'User-Agent': 'Mozilla/5.0'}), timeout=60).url == u  # a missing surah redirects to another reciter's file
    except Exception: return False
API = 'https://www.mp3quran.net/api/v3/ayat_timing'
get = lambda u: json.load(urllib.request.urlopen(urllib.request.Request(u, headers={'User-Agent': 'Mozilla/5.0'}), timeout=60))
counts = [len([1 for s, a, *_ in json.load(open('quran.json'))['ayahs'] if s == n]) for n in range(1, 115)]
out = {}
for folder, read in RECITERS.items():
    have = {x['id'] for x in get(f'{API}/soar?read={read}')}
    def surah(s):
        if s not in have or not exists(URL[folder] + '%03d.mp3' % s): return None  # some reciters have timings for surahs whose MP3 is not there
        t = [x for x in get(f'{API}?surah={s}&read={read}') if x['ayah'] > 0]
        starts = [x['start_time'] for x in t] + [t[-1]['end_time']]
        ok = len(t) == counts[s - 1] and all(p < q for p, q in zip(starts, starts[1:]))
        if not ok: print('skipped (bad timings):', folder, s)
        return starts if ok else None
    with cf.ThreadPoolExecutor(6) as ex: out[folder] = list(ex.map(surah, range(1, 115)))
    print(folder, 'surahs:', sum(1 for x in out[folder] if x), 'missing:', [i + 1 for i, x in enumerate(out[folder]) if not x])
json.dump(out, open('timings.json', 'w'), separators=(',', ':'))
