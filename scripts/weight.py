# The page fonts are not equally bold: finds how much to thicken (or thin) each, so that all are as light as page 6's. Writes quran.json's k1 (bolden's k, in 1/100).
# Run after spread.py (see letter-size.py): python3 scripts/weight.py   (needs data-raw/v1fonts, node, pillow, scipy), then node scripts/page1-font.mjs and a new font folder in mushaf-fonts.js
import json, os, subprocess, tempfile
import numpy as np
from concurrent.futures import ProcessPoolExecutor
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter
Q, D, EM = json.load(open('quran.json')), tempfile.mkdtemp(), 160
JS = "const fs=await import('fs'),{restyle}=await import(process.cwd()+'/bold-font.js'),Q={...JSON.parse(fs.readFileSync('quran.json')),k1:JSON.parse(fs.readFileSync(process.argv[1]+'/k.json'))};for(let n=+process.argv[2];n<=604;n+=4)fs.writeFileSync(`${process.argv[1]}/${n}.ttf`,restyle(new Uint8Array(fs.readFileSync(`data-raw/v1fonts/p${n}.ttf`)),n,Q))"
def weight(n): # the mean width of its strokes, in em: 2 x area / outline
    F, area, edge = ImageFont.truetype(f'{D}/{n}.ttf', EM), 0, 0
    words = [c for l in Q['v1'][n - 1] if isinstance(l, list) for x in l for c in x[1] if F.getlength(c) > 0.4 * EM]
    for c in words[::2]:
        x, y, r, b = map(int, F.getbbox(c)); im = Image.new('L', (r - x + 16, b - y + 16)); ImageDraw.Draw(im).text((8 - x, 8 - y), c, font=F, fill=255)
        a = gaussian_filter(np.array(im) / 255, 0.7); area += a.sum(); edge += np.hypot(*np.gradient(a)).sum()
    return 2 * area / edge / EM
def weights(k):
    json.dump([int(x) for x in k], open(D + '/k.json', 'w'))
    for p in [subprocess.Popen(['node', '--no-warnings', '--input-type=module', '-e', JS, D, str(i)]) for i in range(1, 5)]: assert p.wait() == 0
    with ProcessPoolExecutor(4) as ex: return np.array(list(ex.map(weight, range(1, 605), chunksize=4)))
if __name__ == '__main__':
    k = np.zeros(604); w = weights(k); goal = w[5]; print('before', w.min().round(4), w.max().round(4), 'goal', goal.round(4))
    for _ in range(3): k = np.clip(np.round(k + (goal - w) * np.where(w > goal, 1900, 3000)), -35, 35); w = weights(k); print(w.min().round(4), w.max().round(4), 'k', k.min(), k.max(), flush=True)
    Q['k1'] = [int(x) for x in k]; json.dump(Q, open('quran.json', 'w'), ensure_ascii=False, separators=(',', ':'))
