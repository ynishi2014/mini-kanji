"""Lines of text written with the test people's characters. python lines.py -> data3/lines.pt: for every drawing the reader's log-probabilities and its true size where known, and lines (text, drawing numbers) of several kinds.
Hiragana/katakana: 5 people (Omniglot), voiced kana = their plain kana + KanjiVG's marks; kanji: 3 people; digits, letters, '-': 15 people (UJI). Small kana: the plain drawing. No text and no drawing here was used for training."""
import re, json, unicodedata, zipfile, collections, numpy as np, torch, quant
from data import *; from model import Net; from prep_tools import resample
raw = json.load(open('data2/chars.json')); CH = raw['chars']; N1 = {c: i for i, c in enumerate(CH)}; first = {m: g[0] for g in raw['same'] for m in g}; rng = np.random.default_rng(1)
SM = {'っ': 'つ', 'ゃ': 'や', 'ゅ': 'ゆ', 'ょ': 'よ', 'ァ': 'ア', 'ィ': 'イ', 'ゥ': 'ウ', 'ェ': 'エ', 'ォ': 'オ', 'ッ': 'ツ', 'ャ': 'ヤ', 'ュ': 'ユ', 'ョ': 'ヨ', 'ぁ': 'あ', 'ぃ': 'い', 'ぅ': 'う', 'ぇ': 'え', 'ぉ': 'お'}
D, pool = [], collections.defaultdict(list)                   # drawings: strokes, character, group, writer, size, middle height
def add(s, c, g, w, size=np.nan, y=np.nan): pool[g, c].append((w, len(D))); D.append((s, c, g, w, size, y))
def npz(f): d = dict(np.load(f'data2/{f}.npz')); return [(d['s'][i][:d['n'][i]], CH[d['y'][i]], i) for i in range(len(d['y']))]
seen = collections.Counter()
for s, c, i in npz('test_omni'): add(s, c, 'kana', seen[c]); seen[c] += 1
own = {}; [own.setdefault(c, s) for s, c, i in npz('strokes')]
box = lambda s: (s.min((0, 1)), np.maximum(s.max((0, 1)) - s.min((0, 1)), 0.05))
for c in CH:                                                  # voiced kana, as in prep_omni.py
    u = unicodedata.normalize('NFD', c)
    if len(u) != 2 or ('kana', u[0]) not in pool or c not in own: continue
    k = 2 if u[1] == '\u3099' else 1; base, marks = own[c][:-k], np.stack([resample(q, 32) for q in own[c][-k:]]); lo, sz = box(base)
    for w, j in list(pool['kana', u[0]]): s = D[j][0]; a, b = box(s); mid = marks.mean((0, 1)); add(np.concatenate([s, (marks - mid) * b.max() / sz.max() * rng.uniform(.8, 1.35) + a + (mid - lo) / sz * b + rng.normal(0, .03, 2)]), c, 'kana', w)
for f in ('test_tomoe', 'test_native', 'test_learner'):
    for s, c, i in npz(f):
        if c >= '一' or c == '〇': add(s, c, 'kanji', f)
t = zipfile.ZipFile('raw/uji/ujipenchars2.zip').read('ujipenchars2.txt').decode('utf8', 'replace'); u = dict(np.load('data/uji_all.npz')); ws = sorted(set(u['w'].tolist())); tw = [w for i, w in enumerate(ws) if i % 4 == 3]; B = re.split(r'^\s*WORD ', t, flags=re.M)[1:]
for i, b in enumerate(B):
    if u['w'][i] not in tw or chr(u['c'][i]) not in N1: continue
    P = np.concatenate([np.array(m.split(), int).reshape(-1, 2) for m in re.findall(r'POINTS \d+ # ([-\d ]+)', b)]); lo, hi = P.min(0), P.max(0); s = u['s'][i][:u['n'][i]]; add(s, chr(u['c'][i]), 'ascii', tw.index(u['w'][i]), float((hi - lo).max()), float((hi + lo)[1] / 2))
d = torch.load('runs/final.pt', weights_only=False); net = Net(len(CLASSES), **d['cfg']).cuda().eval(); quant.fake(net, 4); net.load_state_dict(d['net']); k = max(len(x[0]) for x in D); S = torch.zeros(len(D), k, 32, 2); n = torch.tensor([len(x[0]) for x in D])
for i, x in enumerate(D): S[i, :len(x[0])] = torch.tensor(np.asarray(x[0]), dtype=torch.float32)
S, n = S.cuda(), n.cuda(); m = (torch.arange(k, device=DEV)[None] < n[:, None]).float()[..., None].expand(-1, -1, 31)
with torch.no_grad(): p = torch.cat([net(maps(S[i:i + 400], m[i:i + 400])).float().log_softmax(1).cpu() for i in range(0, len(D), 400)])
np.savez_compressed('data3/drawings.npz', s=S.cpu().numpy(), n=n.cpu().numpy())
ok = collections.defaultdict(list); [ok[x[2]].append(CLASSES[a] == first.get(x[1], x[1])) for x, a in zip(D, p.argmax(1).tolist())]; print({g: (len(v), round(100 * np.mean(v), 1)) for g, v in ok.items()}, flush=True)
def kind(c): return 'ascii' if c < '\x7f' else 'kana' if 'ぁ' <= c <= 'ヺ' else 'long' if c == 'ー' else 'kanji' if c >= '一' or c == '〇' else ''
def write(txt, half):                                         # half: which people write
    kw = rng.choice([0, 1] if half == 0 else [2, 3, 4]); aw = rng.choice(7 if half == 0 else 8) + (0 if half == 0 else 7); o = []
    for c in txt:
        g = kind(c); q = SM.get(c, c)
        if g == 'long': r = [j for w, j in pool['ascii', '-'] if w == aw]
        elif g == 'kana': r = [j for w, j in pool['kana', q] if w == kw]
        elif g == 'ascii': r = [j for w, j in pool['ascii', c] if w == aw]
        elif g == 'kanji': r = [j for w, j in pool['kanji', c]]
        else: return None
        if not r: return None
        o.append(int(rng.choice(r)))
    return o
def runs(part, lo, hi, take, rx=r'[^。、・「」()\[\]!?:;"\'<>,.\n ]+'):   # pieces of 5-12 characters of running text, without punctuation
    a = np.load(f'data3/{part}.npy', mmap_mode='r'); a = a[int(len(a) * lo):int(len(a) * hi)]; tab = np.array(['\n'] + list(CH) + list(raw['small'])); o = []
    while len(o) < take:
        at = rng.integers(len(a) - 400); r = re.findall(rx, ''.join(tab[np.asarray(a[at:at + 400])]))[1:-1]; r = [q for q in r if len(q) >= 5]
        if r: q = r[rng.integers(len(r))]; n = rng.integers(5, 13); s = rng.integers(max(1, len(q) - n + 1)) if len(q) > n and rng.random() < .5 else 0; o.append(q[s:s + n])
    return o
T = json.load(open('data3/titles13.json')); names = [t for t in T if re.fullmatch(r'[一-龥々]{3,5}', t)]; kata = [t for t in T if re.fullmatch(r'[ァ-ヴー]{4,10}', t)]; joyo = [c for c in CH if c >= '一']; abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'; words = [w for w in {w for i in range(4000) for w in re.findall(r'\b[A-Za-z][a-z]{2,9}\b', '')}]
L = {}
for h in (0, 1):
    a, b = (0, .5) if h == 0 else (.5, 1); half = lambda q: q[int(len(q) * a):int(len(q) * b)]; n = 1500
    src = {'wiki': runs('13', a, b, 2 * n), 'daily': runs('tatoeba', .5 + a / 2, .5 + b / 2, 2 * n), 'names': list(rng.permutation(half(names))[:3 * n]), 'katakana': list(rng.permutation(half(kata))[:2 * n]), 'english': [q[:10] for q in runs('13', a, b, 2 * n, r'(?<![A-Za-z])[A-Za-z][a-z]{4,9}(?![A-Za-z])')],
           'numbers': [str(rng.integers(10 ** rng.integers(3, 8), 10 ** 8))[:rng.integers(4, 9)] for _ in range(n)], 'codes': [''.join(rng.choice(list(abc), rng.integers(1, 4))) + '-' * int(rng.random() < .5) + ''.join(rng.choice(list('0123456789'), rng.integers(2, 6))) for _ in range(n)], 'random kanji': [''.join(rng.choice(joyo, 4)) for _ in range(2 * n)]}
    for k, q in src.items():
        w = [(str(t), write(str(t), h)) for t in q]; g = [x for x in w if x[1]]; L[k, h] = g[:n]; print(h, k, 'can be written %.0f%%' % (100 * len(g) / len(w)), len(L[k, h]), [x[0] for x in g[:6]], flush=True)
torch.save({'p': p, 'char': [x[1] for x in D], 'group': [x[2] for x in D], 'writer': [x[3] for x in D], 'size': [x[4] for x in D], 'y': [x[5] for x in D], 'lines': L}, 'data3/lines.pt')
