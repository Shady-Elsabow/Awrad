# Source: Tanzil.net Uthmani text (via api.alquran.cloud), Madani 604-page layout
import json
d = json.load(open('data-raw/q.json'))['data']['surahs']
pages, surahs = [[] for _ in range(604)], []
for s in d:
    surahs.append([s['name'], s['ayahs'][0]['page']])
    for a in s['ayahs']:
        t = a['text'].lstrip('﻿')
        if a['numberInSurah'] == 1 and s['number'] not in (1, 9): t = t.split(' ', 4)[4]  # drop basmala (4 words)
        pages[a['page'] - 1].append([s['number'], a['numberInSurah'], a['juz'], t])
json.dump({'surahs': surahs, 'pages': pages}, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
