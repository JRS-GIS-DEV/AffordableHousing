"""Cuts dataset-sheet.jpg (the Data Sources icons, 6 to a row) into one bitmap per icon, for trace-datasets.js.

    "C:/Program Files/ArcGIS/Pro/bin/Python/envs/arcgispro-py3/python.exe" -I segment-datasets.py

Icons are found, not boxed by hand: rows of ink are split on blank horizontal bands, then each row on blank
vertical bands. The sheet's icons run in the order of NAMES, which is the order of SOURCES in app.js.
Writes out-datasets/<name>.png (grey, upscaled so potrace's curves come out smooth) and out-datasets/manifest.json.
"""
import json, os
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out-datasets')
SCALE = 4          # upscale before tracing: potrace fits smoother curves to a bigger bitmap
PAD = 0.06         # margin around each icon, as a share of its longer side
INK = 160          # darker than this is ink (the sheet is a JPEG: its white is not pure)
MIN_GAP = 18       # a blank run at least this long separates two icons (gaps inside an icon are shorter)

NAMES = ['munis', 'parcels', 'assess', 'address', 'geocoder', 'landuse',
         'zoning', 'sewer', 'water', 'streets', 'invested', 'schools',
         'hospitals', 'clinics', 'wic', 'lihtc', 'home', 'qct',
         'dda', 'oz', 'flood', 'brownfields', 'rail', 'railLines',
         'bus', 'busStops', 'snap', 'childcare', 'acs', 'basemap',
         'aerial']


def bands(profile):
    """(start, end) runs where profile is non-zero, joining runs split by gaps shorter than MIN_GAP."""
    on = np.flatnonzero(profile)
    runs, start, prev = [], on[0], on[0]
    for i in on[1:]:
        if i - prev > MIN_GAP:
            runs.append((start, prev + 1))
            start = i
        prev = i
    runs.append((start, prev + 1))
    return runs


def main():
    os.makedirs(OUT, exist_ok=True)
    gray = np.asarray(Image.open(os.path.join(HERE, 'dataset-sheet.jpg')).convert('L'))
    ink = gray < INK
    boxes = []
    for t, b in bands(ink.sum(axis=1)):
        for l, r in bands(ink[t:b].sum(axis=0)):
            sub = ink[t:b, l:r]                     # trim to this icon's own rows
            ys = np.flatnonzero(sub.any(axis=1))
            boxes.append((t + ys[0], l, t + ys[-1] + 1, r))
    if len(boxes) != len(NAMES):
        raise SystemExit(f'found {len(boxes)} icons, expected {len(NAMES)}: {boxes}')
    manifest = {'scale': SCALE, 'icons': []}
    for name, (t, l, b, r) in zip(NAMES, boxes):
        crop = np.where(ink[t:b, l:r], gray[t:b, l:r], 255).astype(np.uint8)   # stray JPEG speckle goes white
        h, w = crop.shape
        side = int(max(h, w) * (1 + 2 * PAD))
        canvas = np.full((side, side), 255, np.uint8)
        canvas[(side - h) // 2:(side - h) // 2 + h, (side - w) // 2:(side - w) // 2 + w] = crop
        Image.fromarray(canvas).resize((side * SCALE, side * SCALE), Image.LANCZOS).save(os.path.join(OUT, name + '.png'))
        manifest['icons'].append({'name': name, 'size': side * SCALE, 'box': [int(t), int(l), int(b), int(r)]})
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=1)
    print(len(boxes), 'icons:', ' '.join(f'{n}{list(map(int, bx))}' for n, bx in zip(NAMES, boxes)))


if __name__ == '__main__':
    main()
