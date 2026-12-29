"""Line reading with the small neural LM (nlm.py) and a beam search, as the browser would do it; plus a size check for upper/lower case. Settings on half 0, results on half 1."""
import sys, torch, numpy as np, torch.nn.functional as F
from joint2 import *
from nlm import NLM
def loadlm(nm): d = torch.load(f'runs/lm_{nm}.pt'); m = NLM(*d['cfg']).cuda().eval(); m.load_state_dict(d['net']); return m
@torch.no_grad()
def beam(s, m, lam, W=8, extra=None, floor=-30.):            # lines of one length at a time; a hypothesis keeps its last m.k characters
    v = s.v if extra is None else s.v + extra; r = torch.zeros_like(s.t); Wt = m.w(); K = v.shape[-1]
    for n in s.n.unique().tolist():
        ix = (s.n == n).nonzero()[:, 0]; B = len(ix); C, V = s.c[ix], v[ix]; h = torch.zeros(B, 1, m.k, dtype=torch.long, device=DEV); sc = torch.zeros(B, 1, device=DEV); path = torch.zeros(B, 1, 0, dtype=torch.long, device=DEV)
        for l in range(n):
            w = h.shape[1]; lp = m(h.flatten(0, 1), Wt).log_softmax(-1).view(B, w, -1).clamp(min=floor); c = C[:, l]
            q = sc[:, :, None] + lam * lp.gather(2, c[:, None].expand(-1, w, -1)) + V[:, l][:, None]; sc, i = q.flatten(1).topk(min(W, w * K), 1); bw, bk = i // K, i % K
            h = torch.cat([h.gather(1, bw[..., None].expand(-1, -1, m.k))[..., 1:], c.gather(1, bk)[..., None]], 2); path = torch.cat([path.gather(1, bw[..., None].expand(-1, -1, path.shape[2])), bk[..., None]], 2)
        r[ix, :n] = C[:, :n].gather(2, path[:, 0][..., None])[..., 0]
    return r
CASE = {c: c.swapcase() for c in 'cCoOsSuUvVwWxXzZkKpPyYjJmMtT'}
def sizes(X):                                                 # how big each ASCII drawing is next to the biggest one of its line, by character, from half 0
    import collections; r = collections.defaultdict(list)
    for k in ('english', 'codes', 'numbers'):
        for t, d in X['lines'][k, 0]:
            z = np.array([X['size'][j] for j in d]); cap = np.nanmax(z)
            for c, q in zip(t, z): r[c].append(np.log(q / cap))
    mu = torch.zeros(N, device=DEV); sd = torch.ones(N, device=DEV); has = torch.zeros(N, dtype=torch.bool, device=DEV)
    for c, q in r.items():
        if len(q) > 20: mu[ID[c]] = float(np.mean(q)); sd[ID[c]] = max(float(np.std(q)), .08); has[ID[c]] = True
    return mu, sd, has
def sizescore(s, mu, sd, has, beta):
    cap = torch.nan_to_num(s.size, nan=-1).amax(1, keepdim=True); r = (s.size / cap).log(); z = ((r[..., None] - mu[s.c]) / sd[s.c]) ** 2 / 2 + sd[s.c].log(); z = torch.where(has[s.c], z, z.new_tensor(.0)).clamp(max=4)
    z = z - z.min(-1, keepdim=True).values; return torch.nan_to_num(-beta * z, nan=0.)
if __name__ == '__main__':
    X = torch.load('data3/lines.pt', weights_only=False); D = {(k, h): Lines(X, (k, h)) for k in SETS for h in (0, 1)}; show = lambda nm, r: print(f'{nm:26s}', ' '.join(f'{v:6.1f}' for v in r), f'| 7: {np.mean(r[:7]):.2f} 8: {np.mean(r):.2f}', flush=True)
    print(' ' * 26, ' '.join(f'{k[:6]:>6s}' for k in SETS)); show('one by one', [D[k, 1].acc(D[k, 1].base()) for k in SETS])
    mu, sd, has = sizes(X); print('size: log(size / biggest in line) mean', {c: round(mu[ID[c]].item(), 2) for c in 'cCoOsSxXpPkK'})
    for b in (0, .5, 1, 2): show(f'  half 0, size x{b}', [D[k, 0].acc(D[k, 0].c.gather(2, (D[k, 0].v + sizescore(D[k, 0], mu, sd, has, b)).argmax(-1, keepdim=True))[..., 0]) for k in SETS])
    for nm in sys.argv[1:]:
        m = loadlm(nm); G = (.35, .5, .7); t = {l: [D[k, 0].acc(beam(D[k, 0], m, l)) for k in SETS] for l in G}; [show(f'  half 0, {nm} x{l}', r) for l, r in t.items()]; b = max(G, key=lambda l: np.mean(t[l])); show(f'neural {nm} x{b}', [D[k, 1].acc(beam(D[k, 1], m, b)) for k in SETS])
