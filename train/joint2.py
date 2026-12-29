"""Read whole lines: shape scores + (nothing | kinds of neighbours | character bigram | trigram). Settings are chosen on half 0 (texts and people), results are for half 1."""
import torch, numpy as np, json, sys
from ngram import *
raw = json.load(open('data2/chars.json')); import data; CL = data.CLASSES; same = {m: g for g in raw['same'] for m in g}; small = raw['small']; big = {}; [big.setdefault(v, []).append(k) for k, v in small.items() if k not in 'ゎヮ']
members = [[*(d for d in same.get(c, c))] for c in CL]; members = [m + [k for d in m for k in big.get(d, [])] for m in members]; MM = max(map(len, members)); MB = torch.tensor([[ID[c] for c in m] + [0] * (MM - len(m)) for m in members], device=DEV); ORD = torch.tensor([list(range(len(m))) + [99] * (MM - len(m)) for m in members], device=DEV)
def kd(c): return 0 if c == '\n' else 1 if '0' <= c <= '9' else 2 if c.isascii() and c.isalpha() else 3 if 'ぁ' <= c <= 'ゖ' else 4 if 'ァ' <= c <= 'ー' else 5 if c >= '一' or c in '〇々' else 6
KD = torch.tensor([kd(c) for c in ['\n', *CH]], device=DEV)
def kindlm(lm): k = torch.zeros(7, 7, device=DEV, dtype=torch.float64); q = torch.zeros(7, N, device=DEV, dtype=torch.float64).index_add_(0, KD, lm.c2); k = torch.zeros(7, 7, device=DEV, dtype=torch.float64).index_add_(1, KD, q); n = torch.bincount(KD, minlength=7); return ((k + 1) / (k + 1).sum(1, keepdim=True) / n)[KD][:, KD].log().float()
class Lines:
    def __init__(s, X, k, top=12):
        P = X['p'].cuda(); ls = X['lines'][k]; L = max(len(t) for t, _ in ls); s.B = len(ls); s.L = L; s.n = torch.tensor([len(t) for t, _ in ls], device=DEV); s.t = torch.zeros(s.B, L, dtype=torch.long, device=DEV); j = torch.zeros(s.B, L, dtype=torch.long, device=DEV); s.size = torch.full((s.B, L), float('nan'), device=DEV); sz = torch.tensor(X['size'])
        for i, (t, d) in enumerate(ls): s.t[i, :len(t)] = torch.tensor([ID[c] for c in t]); j[i, :len(t)] = torch.tensor(d); s.size[i, :len(t)] = sz[d].float()
        v, c = P[j].topk(top, -1); m = MB[c]; s.c = m.flatten(2); s.v = v[..., None].expand_as(m).flatten(2).masked_fill(s.c == 0, -1e4); s.o = ORD[c].flatten(2)
        i = s.v.topk(40, -1).indices; s.c, s.v, s.o = (x.gather(2, i) for x in (s.c, s.v, s.o)); s.ok = torch.arange(L, device=DEV)[None] < s.n[:, None]; s.has = (s.c == s.t[..., None]).any(-1)[s.ok].float().mean().item()
    def acc(s, r): return 100 * (r == s.t)[s.ok].float().mean().item()
    def base(s): return s.c.gather(2, (s.v - 1e-3 * s.o).argmax(-1, keepdim=True))[..., 0]
    def bi(s, M, lam, extra=None):
        v = s.v if extra is None else s.v + extra; a = v[:, 0] + lam * M[0][s.c[:, 0]]; back = []
        for l in range(1, s.L): q = a[:, :, None] + lam * M[s.c[:, l - 1][:, :, None], s.c[:, l][:, None]]; b, i = q.max(1); live = s.ok[:, l][:, None]; b = b + v[:, l]; back.append(torch.where(live, i, torch.arange(i.shape[1], device=DEV)[None])); a = torch.where(live, b, a)
        k = a.argmax(1); r = [k]
        for i in reversed(back): k = i.gather(1, k[:, None])[:, 0]; r.append(k)
        return s.c.gather(2, torch.stack(r[::-1], 1)[..., None])[..., 0]
    def tri(s, lm, lam, extra=None, K=16):
        v = s.v if extra is None else s.v + extra; v, i = v.topk(K, -1); c = s.c.gather(2, i); a = (v[:, 0] + lam * lm.b2[0][c[:, 0]])[:, :, None] + lam * lm.b2[c[:, 0][:, :, None], c[:, 1][:, None]] + v[:, 1][:, None]; back = []      # state: last two
        for l in range(2, s.L): x, y, z = c[:, l - 2][:, :, None, None], c[:, l - 1][:, None, :, None], c[:, l][:, None, None]; q = a[..., None] + lam * lm.tri(*torch.broadcast_tensors(x, y, z)); b, i = q.max(1); b = b + v[:, l][:, None]; live = s.ok[:, l][:, None, None]; back.append((i, live)); a2 = torch.where(live, b, float('-inf')); a = torch.where(live, a2, torch.nan_to_num(a, neginf=-1e9)) if live.all() else a.where(~live, b); s_live = live
        return a, back, c
def trilines(s, lm, lam, K=16, extra=None):                   # one length at a time keeps the search simple
    r = torch.zeros_like(s.t)
    for n in s.n.unique().tolist():
        w = (s.n == n).nonzero()[:, 0]; v = (s.v if extra is None else s.v + extra)[w, :n]; v, i = v.topk(min(K, v.shape[-1]), -1); c = s.c[w, :n].gather(2, i); a = v[:, 0] + lam * lm.b2[0][c[:, 0]]
        if n > 1: a = a[:, :, None] + lam * lm.b2[c[:, 0][:, :, None], c[:, 1][:, None]] + v[:, 1][:, None]
        back = []
        for l in range(2, n): q = a[..., None] + lam * lm.tri(*torch.broadcast_tensors(c[:, l - 2][:, :, None, None], c[:, l - 1][:, None, :, None], c[:, l][:, None, None])); b, i = q.max(1); back.append(i); a = b + v[:, l][:, None]
        f = a.flatten(1).argmax(1); y, z = f // a.shape[2], f % a.shape[2]; o = [z, y]
        for i in reversed(back): x = i[torch.arange(len(w), device=DEV), y, z]; o.append(x); y, z = x, y
        r[w, :n] = c.gather(2, torch.stack(o[::-1], 1)[..., None])[..., 0]
    return r
SETS = ['wiki', 'daily', 'names', 'katakana', 'english', 'numbers', 'codes', 'random kanji']
if __name__ == '__main__':
    X = torch.load('data3/lines.pt', weights_only=False); D = {(k, h): Lines(X, (k, h)) for k in SETS for h in (0, 1)}; lm = LM([load(p) for p in ('01', '05', '09')] + [load('tatoeba', (0, .5))] * 5); km = kindlm(lm); show = lambda nm, r: print(f'{nm:26s}', ' '.join(f'{v:6.1f}' for v in r), f'| mean of 7 {np.mean(r[:7]):.2f}', flush=True)
    print(' ' * 26, ' '.join(f'{k[:6]:>6s}' for k in SETS)); show('right one is a candidate', [100 * D[k, 1].has for k in SETS]); show('one by one', [D[k, 1].acc(D[k, 1].base()) for k in SETS])
    for nm, f, G in (('kinds of neighbours', lambda s, l: s.bi(km, l), (.25, .5, .75, 1, 1.5)), ('bigram', lambda s, l: s.bi(lm.b2, l), (.2, .35, .5, .7, 1)), ('trigram', lambda s, l: trilines(s, lm, l), (.2, .35, .5, .7, 1))):
        t = {l: [D[k, 0].acc(f(D[k, 0], l)) for k in SETS] for l in G}; [show(f'  half 0, {nm[:7]} x{l}', r) for l, r in t.items()]; b = max(G, key=lambda l: np.mean(t[l])); show(f'{nm} x{b}', [D[k, 1].acc(f(D[k, 1], b)) for k in SETS])
