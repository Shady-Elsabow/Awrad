# Downloads the 15-line layout with QCF V1 glyph codes (mushaf=2) from api.quran.com, one file per page.
import json, os, subprocess, time
for p in range(1, 605):
    f = f'data-raw/v1/{p}.json'
    if os.path.exists(f): continue
    url = f'https://api.quran.com/api/v4/verses/by_page/{p}?words=true&word_fields=code_v1,line_number,char_type_name&mushaf=2&per_page=50'
    for i in range(5):
        try: d = json.loads(subprocess.run(['curl', '-sf', url], capture_output=True, check=True).stdout); break
        except Exception as e: print(p, e); time.sleep(3 * (i + 1))
    assert d['pagination']['total_pages'] == 1, p
    json.dump(d['verses'], open(f, 'w'), ensure_ascii=False)
