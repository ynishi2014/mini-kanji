"""Second set of data (data2/): adds letters and symbols, only sources that may be used in something published. KanjiVG CC BY-SA 3.0, UJI pen characters v2 and pendigits CC BY 4.0. No MNIST."""
import json, re, shutil, zipfile, numpy as np
from pathlib import Path
from prep_tools import resample
src = Path('prep.py').read_text(); exec(src[src.index('def svg'):src.index('idx = {c')])                       # the SVG path reader of prep.py
O = Path('data'); D = Path('data2'); D.mkdir(exist_ok=True); J = json.load(open(O / 'chars.json')); old = J['chars']; PI = np.pi
LET = ''.join(map(chr, [*range(65, 91), *range(97, 123)])); HAND = '「」[]{}÷¥#&*~〒→←↑↓△☆※…'; REAL = '!"$%():;<>?@€'; MORE = '々〆、+=×/-_|□〇○。'                      # . , ' and ・ are told apart by size and place in the page, not by the network
CH = old + LET + HAND + REAL + MORE
SAME = ['へヘ', 'べベ', 'ぺペ', 'ロ口□', 'ニ二=', 'カ力', 'エ工', 'タ夕', 'ハ八', 'ー一-_', 'リり', '十+', 'ノ/', 'く<', 'cC', 'oO〇○。', 'sS', 'uU', 'vV', 'wW', 'xX×', 'zZ', 'kK', 'pP', 'lI|']
first = {c: g[0] for g in SAME for c in g}; assert len(set(CH)) == len(CH) and all(c in CH for g in SAME for c in g); ix = {c: i for i, c in enumerate(CH)}
json.dump({'chars': CH, 'small': J['small'], 'same': SAME, 'old': len(old)}, open(D / 'chars.json', 'w'), ensure_ascii=False)
line = lambda *p: [tuple(map(float, q)) for q in p]
def arc(x, y, rx, ry, a, b, n=24): return [(x + rx * np.cos(t), y + ry * np.sin(t)) for t in np.linspace(a * PI, b * PI, n)]        # angles in units of pi, y down
tip = lambda x, y, dx, dy: line((x - .28 * dx - .22 * dy, y - .28 * dy + .22 * dx), (x, y), (x - .28 * dx + .22 * dy, y - .28 * dy - .22 * dx))
smooth = lambda q, k=8: [tuple(0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)) for a, b, c, d in zip(*(np.array([q[0], *q, q[-1]], float)[i:len(q) - 1 + i] for i in range(4))) for t in np.linspace(0, 1, k)]
amp = smooth([(.95, .98), (.6, .62), (.3, .3), (.27, .12), (.42, 0), (.58, .1), (.52, .3), (.2, .56), (.06, .78), (.2, .98), (.5, .95), (.75, .72), (.86, .48)]); star = [(.5, 0), (.8, .95), (.02, .36), (.98, .36), (.2, .95), (.5, 0)]
H = {'「': [[line((.7, .05), (.3, .05), (.3, .95))], [line((.3, .05), (.7, .05)), line((.3, .05), (.3, .95))], [line((.3, .95), (.3, .05), (.7, .05))]], '」': [[line((.7, .05), (.7, .95), (.3, .95))], [line((.3, .95), (.7, .95), (.7, .05))]],
 '[': [[line((.65, 0), (.35, 0), (.35, 1), (.65, 1))], [line((.35, 0), (.65, 0)), line((.35, 0), (.35, 1), (.65, 1))]], ']': [[line((.35, 0), (.65, 0), (.65, 1), (.35, 1))], [line((.35, 0), (.65, 0), (.65, 1)), line((.35, 1), (.65, 1))]],
 '{': [[line((.65, 0), (.5, .04), (.47, .15), (.47, .38), (.33, .5), (.47, .62), (.47, .85), (.5, .96), (.65, 1))]], '}': [[line((.35, 0), (.5, .04), (.53, .15), (.53, .38), (.67, .5), (.53, .62), (.53, .85), (.5, .96), (.35, 1))]],
 '÷': [[line((0, .5), (1, .5)), line((.48, .15), (.52, .19)), line((.48, .81), (.52, .85))], [line((.48, .15), (.52, .19)), line((0, .5), (1, .5)), line((.48, .81), (.52, .85))]],
 '¥': [[line((.1, 0), (.5, .45)), line((.9, 0), (.5, .45), (.5, 1)), line((.15, .52), (.85, .52)), line((.15, .74), (.85, .74))], [line((.1, 0), (.5, .45)), line((.9, 0), (.5, .45)), line((.5, .45), (.5, 1)), line((.15, .52), (.85, .52)), line((.15, .74), (.85, .74))]],
 '#': [[line((.05, .33), (.98, .33)), line((.02, .67), (.95, .67)), line((.38, 0), (.28, 1)), line((.72, 0), (.62, 1))], [line((.38, 0), (.28, 1)), line((.72, 0), (.62, 1)), line((.05, .33), (.98, .33)), line((.02, .67), (.95, .67))]],
 '&': [[amp], [amp[::-1]]], '*': [[line((.5, 0), (.5, 1)), line((.07, .25), (.93, .75)), line((.93, .25), (.07, .75))], [line((.15, .15), (.85, .85)), line((.85, .15), (.15, .85)), line((.5, 0), (.5, 1)), line((0, .5), (1, .5))]],
 '~': [[[(t, .5 - .14 * np.sin(2 * PI * t)) for t in np.linspace(0, 1, 24)]]], '〒': [[line((.12, .08), (.88, .08)), line((0, .38), (1, .38)), line((.5, .38), (.5, 1))]],
 '→': [[line((0, .5), (1, .5)), tip(1, .5, 1, 0)]], '←': [[line((1, .5), (0, .5)), tip(0, .5, -1, 0)], [line((0, .5), (1, .5)), tip(0, .5, -1, 0)]], '↑': [[line((.5, 1), (.5, 0)), tip(.5, 0, 0, -1)], [line((.5, 0), (.5, 1)), tip(.5, 0, 0, -1)]], '↓': [[line((.5, 0), (.5, 1)), tip(.5, 1, 0, 1)]],
 '△': [[line((.5, .05), (0, .92), (1, .92), (.5, .05))], [line((.5, .05), (0, .92)), line((.5, .05), (1, .92)), line((0, .92), (1, .92))], [line((.5, .05), (1, .92), (0, .92), (.5, .05))]], '☆': [[star], [star[::-1]], [[(x, y) for x, y in zip(.5 + np.tile([.5, .2], 6)[:11] * np.sin(np.arange(11) * PI / 5), .5 - np.tile([.5, .2], 6)[:11] * np.cos(np.arange(11) * PI / 5))]]],
 '※': [[line((.08, .08), (.92, .92)), line((.92, .08), (.08, .92)), line((.48, .1), (.52, .14)), line((.1, .48), (.14, .52)), line((.86, .48), (.9, .52)), line((.48, .86), (.52, .9))]], '…': [[line((.02, .48), (.05, .51)), line((.48, .48), (.51, .51)), line((.94, .48), (.97, .51))]]}
S, L = [], []; d = dict(np.load(O / 'strokes.npz')); S += [s[:n] for s, n in zip(d['s'], d['n'])]; L += d['y'].tolist(); base = len(S)
z = zipfile.ZipFile('raw/kanjivg-20260714-all.zip'); new = set(CH[len(old):]) - set('-')
for n in sorted(z.namelist()):
    m = re.search(r'([0-9a-f]{5})(?:-(\w+))?\.svg$', n)
    if m and chr(int(m[1], 16)) in new: st = [resample(svg(q)) for q in re.findall(r'<path[^>]*\sd="([^"]+)"', z.read(n).decode())]; S.append(np.stack(st) / 109); L.append(ix[chr(int(m[1], 16))])
print('KanjiVG adds', len(S) - base, ''.join(sorted({CH[i] for i in L[base:]})))
for c, v in H.items():
    for q in v: S.append(np.stack([resample(p) for p in q])); L.append(ix[c])
def save(f, S, L, **k):
    m = max(map(len, S)); A = np.zeros((len(S), m, S[0].shape[1], 2), np.float32); [A.__setitem__((i, slice(0, len(s))), s) for i, s in enumerate(S)]; np.savez_compressed(D / f, s=A, n=np.array([len(s) for s in S]), y=np.array(L), **k); print(f, A.shape, 'classes', len({first.get(CH[i], CH[i]) for i in L}))
save('strokes.npz', S, L)
def dots(s):                                                  # a tap has no length and would be invisible: make it a short stroke (reader.js does the same)
    lo, hi = s.min((0, 1)), s.max((0, 1)); k = (hi - lo).max(); r = s.copy()
    for i, q in enumerate(s):
        if (q.max(0) - q.min(0)).max() < 0.04 * k: r[i] = (q.max(0) + q.min(0)) / 2 + np.linspace(-.02, .02, len(q))[:, None] * k
    return r
u = dict(np.load(O / 'uji_all.npz')); ws = sorted(set(u['w'].tolist())); part = {w: 'test' if i % 4 == 3 else 'dev' if i % 12 == 0 else 'train' for i, w in enumerate(ws)}; G = {k: ([], [], []) for k in ('train', 'dev', 'test')}
for s, n, c, w in zip(u['s'], u['n'], u['c'], u['w']):
    if chr(c) in ix: g = G[part[w]]; g[0].append(dots(s[:n])); g[1].append(ix[chr(c)]); g[2].append(w)
for k, g in G.items(): print(k, len(set(g[2])), 'writers', end=' '); save(('uji' if k == 'train' else k + '_uji') + '.npz', g[0], g[1])
for f in ('digits', 'test_tomoe', 'test_native', 'test_learner', 'test_digits'): shutil.copy(O / f'{f}.npz', D)
have = {first.get(CH[i], CH[i]) for i in L + G['train'][1]}; print('classes', len({first.get(c, c) for c in CH}), 'without any drawing:', [c for c in CH if first.get(c, c) not in have])
