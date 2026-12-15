"""Cuts icon-sheet.png into one bitmap per icon, plus one bitmap per colour layer of the landscape, for trace.js.

    "C:/Program Files/ArcGIS/Pro/bin/Python/envs/arcgispro-py3/python.exe" -I segment.py

Writes out/<name>.png (grey: dark = ink, upscaled so potrace's curves come out smooth) and out/manifest.json.
Boxes are (top, left, bottom, right) in sheet pixels, read off the 1536x1024 sheet; re-check them if the sheet changes.
"""
import json, os
import numpy as np
from PIL import Image
from scipy import ndimage as nd

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'out')
SCALE = 4          # upscale before tracing: potrace fits smoother curves to a bigger bitmap
PAD = 0.06         # margin around each icon, as a share of its longer side

# name: box. Boxes are the outer edge of each icon; inner glyphs of the row-2 buttons get their own entries.
ICONS = {
    # row 1
    'locate': (50, 45, 185, 177), 'layers': (56, 227, 175, 344), 'navigate': (61, 434, 175, 530),
    'print': (61, 611, 168, 716), 'download': (61, 757, 169, 869), 'chart': (59, 911, 165, 1012),
    'external': (58, 1064, 165, 1172), 'document': (54, 1204, 162, 1295), 'settings': (55, 1315, 162, 1414),
    'help': (54, 1424, 154, 1517),
    # row 2: whole buttons ...
    'btn-zoom': (213, 26, 394, 138), 'btn-locate': (241, 191, 368, 317), 'btn-layers': (241, 338, 368, 471),
    'btn-select': (257, 498, 354, 733), 'btn-search': (252, 758, 362, 921), 'btn-refresh': (245, 940, 365, 1076),
    'btn-close': (242, 1098, 365, 1227), 'btn-prev': (242, 1252, 365, 1373), 'btn-next': (243, 1397, 365, 1518),
    # ... and the glyphs inside them
    'plus': (234, 53, 292, 111), 'minus': (333, 53, 355, 111), 'crosshair': (264, 214, 346, 295),
    'chevron-down': (290, 661, 323, 708), 'refresh': (263, 971, 343, 1045), 'close': (276, 1135, 333, 1191),
    'chevron-left': (272, 1289, 337, 1332), 'chevron-right': (272, 1438, 337, 1481),
    # row 3
    'home': (433, 31, 543, 149), 'info': (435, 181, 539, 285), 'printer': (432, 322, 539, 426),
    'file': (429, 465, 542, 563), 'pin': (430, 602, 543, 683), 'car': (441, 714, 536, 824),
    'bus': (429, 855, 540, 951), 'bulldozer': (442, 982, 540, 1105), 'school': (407, 1127, 540, 1257),
    'tree': (426, 1280, 541, 1378), 'warning': (426, 1391, 540, 1517),
    # row 4 (the gold shape swatches repeat the navy ones; colour comes from CSS)
    'select-area': (595, 30, 701, 157), 'polygon': (588, 188, 705, 311), 'pencil': (594, 348, 702, 451),
    'trash': (593, 484, 702, 579), 'bars': (600, 619, 693, 714), 'dot': (612, 760, 682, 830),
    'ring': (612, 848, 683, 920), 'square': (613, 1118, 683, 1189), 'square-outline': (610, 1212, 686, 1292),
    # row 5 (its info and pin repeat row 3's)
    'panel-collapse': (755, 30, 873, 167), 'panel-expand': (755, 182, 874, 315), 'map': (755, 328, 874, 442),
    'layers-visible': (753, 463, 875, 581), 'comment': (756, 601, 866, 707),
}
INVERT = {'search': (262, 772, 352, 858)}    # white glyph on the filled search button: trace the light pixels
# Glyphs cut out of a bigger icon: only shapes clear of the box edge are kept, which drops the neighbours' slivers.
ISOLATE = {'eye': (826, 514, 873, 579)}       # the eye from layers-visible

# Landscape colour classes (sheet RGB) and the order they stack, back to front.
CLASSES = {'white': (245, 245, 245), 'light': (135, 195, 240), 'mid': (10, 96, 186), 'navy': (0, 40, 96), 'gold': (242, 178, 8)}
LAYERS = [('light', {'light', 'mid', 'navy', 'gold'}), ('mid', {'mid', 'navy', 'gold'}), ('navy', {'navy', 'gold'}), ('gold', {'gold'})]


def save(gray, name, manifest, box):
    h, w = gray.shape
    side = int(max(h, w) * (1 + 2 * PAD))
    canvas = np.full((side, side), 255, np.uint8)
    canvas[(side - h) // 2:(side - h) // 2 + h, (side - w) // 2:(side - w) // 2 + w] = gray
    img = Image.fromarray(canvas).resize((side * SCALE, side * SCALE), Image.LANCZOS)
    img.save(os.path.join(OUT, name + '.png'))
    manifest['icons'].append({'name': name, 'size': side * SCALE, 'box': box})


def main():
    os.makedirs(OUT, exist_ok=True)
    rgb = np.asarray(Image.open(os.path.join(HERE, 'icon-sheet.png')).convert('RGB'))
    ink = rgb.min(axis=2)     # navy and gold both have a near-zero channel; white has none
    manifest = {'scale': SCALE, 'icons': [], 'landscape': None}
    for name, (t, l, b, r) in ICONS.items():
        save(ink[t:b, l:r].copy(), name, manifest, [t, l, b, r])
    for name, (t, l, b, r) in INVERT.items():
        save((255 - ink[t:b, l:r]).astype(np.uint8), name, manifest, [t, l, b, r])
    for name, (t, l, b, r) in ISOLATE.items():
        crop = ink[t:b, l:r].copy()
        lab, _ = nd.label(crop < 200)
        edge = set(np.unique(np.concatenate([lab[0], lab[-1], lab[:, 0], lab[:, -1]]))) - {0}
        crop[np.isin(lab, list(edge))] = 255
        save(crop, name, manifest, [t, l, b, r])

    # Landscape: the one big ink blob in the bottom right, kept apart from the row-5 icons by labelling.
    painted = ink < 200
    lab, _ = nd.label(nd.binary_dilation(painted, iterations=6))
    blob = lab == lab[1020, 1500]
    ys, xs = np.nonzero(blob)
    t, b, l, r = ys.min(), ys.max() + 1, xs.min(), xs.max() + 1
    region = rgb[t:b, l:r].astype(int)
    names = list(CLASSES)
    dist = np.stack([((region - np.array(CLASSES[n])) ** 2).sum(axis=2) for n in names])
    cls = np.array(names)[dist.argmin(axis=0)]
    cls[~blob[t:b, l:r]] = 'white'
    layers = []
    for colour, members in LAYERS:
        mask = np.isin(cls, list(members))
        mask = nd.binary_opening(mask, iterations=1)      # drop one-pixel anti-alias slivers between colours
        gray = np.where(mask, 0, 255).astype(np.uint8)
        img = Image.fromarray(gray).resize(((r - l) * SCALE, (b - t) * SCALE), Image.BICUBIC)
        img.save(os.path.join(OUT, f'landscape-{colour}.png'))
        layers.append(colour)
    manifest['landscape'] = {'box': [int(t), int(l), int(b), int(r)], 'width': int(r - l) * SCALE, 'height': int(b - t) * SCALE, 'layers': layers}
    with open(os.path.join(OUT, 'manifest.json'), 'w') as f:
        json.dump(manifest, f, indent=1)
    print(len(manifest['icons']), 'icons; landscape', manifest['landscape']['box'])


if __name__ == '__main__':
    main()
