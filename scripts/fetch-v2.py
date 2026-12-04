# Downloads the 15-line layout with QCF V2 glyph codes (mushaf=1) from api.quran.com, one file per page,
# and the 604 V2 page fonts (only needed locally by measure-lines.js; the app downloads them on demand).
import json, os, subprocess, time
for p in range(1, 605):
    f = f'data-raw/v2/{p}.json'
    if not os.path.exists(f):
        url = f'https://api.quran.com/api/v4/verses/by_page/{p}?words=true&word_fields=code_v2,line_number,page_number&mushaf=1&per_page=50'
        for i in range(5):
            try: d = json.loads(subprocess.run(['curl', '-sf', url], capture_output=True, check=True).stdout); break
            except Exception as e: print(p, e); time.sleep(3 * (i + 1))
        assert d['pagination']['total_pages'] == 1, p
        json.dump(d['verses'], open(f, 'w'), ensure_ascii=False)
    t = f'data-raw/v2fonts/p{p}.ttf'
    if not os.path.exists(t) or os.path.getsize(t) < 1000:
        subprocess.run(['curl', '-sf', '--retry', '4', '-o', t, f'https://static.qurancdn.com/fonts/quran/hafs/v2/ttf/p{p}.ttf'], check=True)
