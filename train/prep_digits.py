"""UCI pendigits (real pen strokes, 44 writers) -> data/test_digits.npz (14 writers) and data/digits.npz (the other 30, usable for training)."""
import json, re, numpy as np
from prep_tools import resample, save
C = json.load(open('data/chars.json'))['chars']
for f, name in (('tes', 'test_digits.npz'), ('tra', 'digits.npz')):
    S, L = [], []
    for part in open(f'raw/pen/pendigits-orig.{f}', errors='replace').read().split('.SEGMENT DIGIT')[1:]:
        y = re.search(r'"(\d)"', part)[1]; st = []
        for run in part.split('.PEN_DOWN')[1:]:
            p = [tuple(map(float, l.split())) for l in run.split('.PEN_UP')[0].splitlines() if re.fullmatch(r'\s*-?\d+\s+-?\d+\s*', l)]
            if p: st.append(resample([(a, 500 - b) for a, b in p], 32) / 500)
        if st: S.append(np.stack(st[:29])); L.append(C.index(y))
    save(name, S, L)
