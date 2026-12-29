"""Omniglot (MIT, https://github.com/brendenlake/omniglot): kana drawn online by 20 people each -> data2/omni.npz, omnid.npz (their kana with voicing marks added), dev_omni.npz, test_omni.npz.
The people are told apart by the number in the file name: 5 only for the final test, 3 for choosing settings, 12 for training. `python prep_omni.py final` trains on 15 (dev included)."""
import json, sys, zipfile, numpy as np
from pathlib import Path
from prep_tools import resample
D = Path('data2'); J = json.load(open(D / 'chars.json')); CH = J['chars']; ix = {c: i for i, c in enumerate(CH)}; FINAL = 'final' in sys.argv
HIRA = 'あいうえおかきくけこさしすせそたちつてとなにぬねのはひふへほまみむめもやゆよらりるれろわをん'; TEST, DEV = {4, 8, 12, 16, 20}, {2, 10, 14}
where = [('hiragana', dict(zip([*range(1, 45), 47, 48], HIRA)) | {50: 'か', 51: 'け'}), ('katakana', dict(zip([*range(1, 44), 46, 47], [chr(ord(c) + 96) for c in HIRA if c != 'け'])))]
def dots(s):                                                  # as in prep2.py: a tap becomes a short stroke
    lo, hi = s.min((0, 1)), s.max((0, 1)); k = max((hi - lo).max(), 1e-3); r = s.copy()
    for i, q in enumerate(s):
        if (q.max(0) - q.min(0)).max() < 0.04 * k: r[i] = (q.max(0) + q.min(0)) / 2 + np.linspace(-.02, .02, len(q))[:, None] * k
    return r
def save(f, S, L):
    m = max(map(len, S)); A = np.zeros((len(S), m, S[0].shape[1], 2), np.float32); [A.__setitem__((i, slice(0, len(s))), s) for i, s in enumerate(S)]; np.savez_compressed(D / f, s=A, n=np.array([len(s) for s in S]), y=np.array(L)); print(f, A.shape, 'classes', len(set(L)))
z = zipfile.ZipFile('raw/omniglot/strokes_background.zip'); G = {k: ([], []) for k in ('train', 'dev', 'test')}
for script, m in where:
    for k, c in m.items():
        for w in range(1, 21):
            p = [n for n in z.namelist() if f'({script})/character{k:02d}/' in n and n.endswith(f'_{w:02d}.txt')]; assert len(p) == 1; st, cur = [], []
            for l in z.read(p[0]).decode().splitlines():
                if l == 'BREAK': st.append(cur); cur = []
                elif l and l != 'START': a = l.split(','); cur.append((float(a[0]) / 105, -float(a[1]) / 105))
            st = [q for q in [*st, cur] if q]; part = 'test' if w in TEST else 'dev' if w in DEV else 'train'
            if k > 48 and part != 'train': continue           # the small forms are extra drawings, not part of the tests
            g = G['train' if part == 'dev' and FINAL else part]; g[0].append(dots(np.stack([resample(q, 32) for q in st]))); g[1].append(ix[c])
save('omni.npz', *G['train']); save('test_omni.npz', *G['test']); FINAL or save('dev_omni.npz', *G['dev'])
# Voiced kana: the marks of KanjiVG, placed on each writer's plain character as they sit on KanjiVG's own
d = dict(np.load(D / 'strokes.npz')); own = {}
for s, n, y in zip(d['s'], d['n'], d['y']): own.setdefault(CH[y], s[:n])
import unicodedata; rng = np.random.default_rng(0); S, L = [], []; by = {}
for s, y in zip(*G['train']): by.setdefault(CH[y], []).append(s)
box = lambda s: (s.min((0, 1)), np.maximum(s.max((0, 1)) - s.min((0, 1)), 0.05))
for c in CH:
    u = unicodedata.normalize('NFD', c)
    if len(u) != 2 or u[0] not in by or c not in own: continue
    k = 2 if u[1] == '\u3099' else 1; base, marks = own[c][:-k], own[c][-k:]; (lo, sz) = box(base)
    if marks.shape[1] != 32: marks = np.stack([resample(q, 32) for q in marks])
    for s in by[u[0]]:
        (a, b) = box(s); q = np.sqrt(b.max() / sz.max()) * np.sqrt(b.max() / sz.max()); mid = marks.mean((0, 1)); at = a + (mid - lo) / sz * b + rng.normal(0, .03, 2); S.append(np.concatenate([s, (marks - mid) * q * rng.uniform(.8, 1.35) + at])); L.append(ix[c])
save('omnid.npz', S, L); print(''.join(sorted({CH[i] for i in L})))
