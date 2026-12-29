import glob, json, os, numpy as np, torch
DATA = os.environ.get('MK', 'data2')                                              # 'data' = the first set, without letters and symbols (runs up to g4)
from strokes import maps, distort
J = json.load(open(f'{DATA}/chars.json')); CHARS = J['chars']; DEV = 'cuda'
first = {c: g[0] for g in J['same'] for c in g}                                   # characters that look the same share one class
CLASSES = [c for c in CHARS if first.get(c, c) == c]; at = {c: i for i, c in enumerate(CLASSES)}; CLASS = torch.tensor([at[first.get(c, c)] for c in CHARS], device=DEV)
def load(f):
    d = np.load(f'{DATA}/{f}.npz'); return torch.tensor(d['s'], device=DEV), torch.tensor(d['n'], device=DEV), CLASS[torch.tensor(d['y'], device=DEV)]
KIND = lambda c: 'digit' if c in '0123456789' else 'kana' if 'ぁ' <= c <= 'ー' else 'kanji' if '一' <= c <= '龥' or c == '𠮟' else 'letter' if c.isascii() and c.isalpha() else 'symbol'
OFTEN = dict(digit=25, letter=6, kana=float(os.environ.get('KANA', 4)), symbol=4, kanji=1)                       # how often a class is shown; prior.py takes half of the resulting lean off again
SHOW = torch.tensor([float(OFTEN[KIND(c)]) for c in CLASSES], device=DEV)
FROM = dict(strokes=0.3, font=0.7, digits=0.6, uji=0.6, omni=float(os.environ.get('OMNI', 1.2)), omnid=0.35)                           # share of the sources within a class, scaled to those it has
class Train:
    def __init__(s, *files):
        P = [load(f) for f in files]; P = [(torch.nn.functional.interpolate(p[0].flatten(0, 1).transpose(1, 2), size=16, mode='linear', align_corners=True).transpose(1, 2).view(len(p[0]), -1, 16, 2) if p[0].shape[2] != 16 else p[0], p[1], p[2]) for p in P]; K = max(p[0].shape[1] for p in P)
        s.s = torch.cat([torch.nn.functional.pad(p[0], (0, 0, 0, 0, 0, K - p[0].shape[1])) for p in P]); s.n = torch.cat([p[1] for p in P]); s.y = torch.cat([p[2] for p in P]); w = torch.zeros(len(s.y), device=DEV); at_ = 0; N = {}
        for f, p in zip(files, P): k = f.split('_')[0]; N[k] = N.get(k, 0) + torch.bincount(p[2], minlength=len(CLASSES))
        for f, p in zip(files, P): k = f.split('_')[0]; w[at_:at_ + len(p[2])] = FROM[k] / N[k][p[2]]; at_ += len(p[2])
        s.w = (w * (SHOW / torch.zeros(len(CLASSES), device=DEV).index_add_(0, s.y, w).clamp(min=1e-9))[s.y]).cumsum(0)
    def batch(s, b, parts=4, g=1.0):                                              # drawings with similar stroke counts are rendered together
        i = torch.searchsorted(s.w, torch.rand(b, device=DEV) * s.w[-1]).clamp(max=len(s.y) - 1); i = i[s.n[i].argsort()]; X = []
        for q in i.chunk(parts): 
            k = max(int(s.n[q].max()), 2); v = s.s[q, :k]
            X.append(maps(*distort(v, s.n[q], g)))
        return torch.cat(X), s.y[i]
FILES = ['strokes', 'digits'] + (['uji'] + ([] if os.environ.get('OMNI') == '0' else ['omni', 'omnid']) if DATA == 'data2' else []) + sorted(f.split('/')[-1][:-4] for f in glob.glob(f'{DATA}/font_*.npz'))
def test(f):
    s, n, y = load(f); m = (torch.arange(s.shape[1], device=DEV)[None] < n[:, None]).float()[..., None].expand(-1, -1, s.shape[2] - 1); x = torch.cat([maps(a, b) for a, b in zip(s.split(400), m.split(400))]); torch.cuda.empty_cache(); return x, y
