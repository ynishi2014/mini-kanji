"""Character n-grams from data3/*.npy (0 = break). lm = LM(parts) -> lm.b2 [N, N] log P(c | previous), lm.tri(a, b, c) log P(c | two previous). Absolute discounting, each order backing off to the one below."""
import json, numpy as np, torch
J_ = json.load(open('data2/chars.json')); CH = [*J_['chars'], *J_['small']]; N = len(CH) + 1; DEV = 'cuda'; ID = {c: i + 1 for i, c in enumerate(CH)}
def load(p, frac=(0, 1)): a = np.load(f'data3/{p}.npy'); return a[int(len(a) * frac[0]):int(len(a) * frac[1])]
class LM:
    def __init__(s, texts, d=0.75, tri=True, floor=1e-7):
        c2 = torch.zeros(N * N, device=DEV, dtype=torch.float64); K, V = [], []
        for t in texts:
            for q in np.array_split(t, max(1, len(t) // 60_000_000)):
                a = torch.tensor(q.astype(np.int64), device=DEV); k = a[:-1] * N + a[1:]; c2 += torch.bincount(k, minlength=N * N)
                if tri: k = k[:-1] * N + a[2:]; k = k[(a[1:-1] != 0)]; u, n = k.unique(return_counts=True); K.append(u.cpu()); V.append(n.cpu())
        c2 = c2.view(N, N); c1 = c2.sum(0); p1 = (c1 + 0.5) / (c1 + 0.5).sum(); s.c2 = c2; s.p1 = p1; n = c2.sum(1, keepdim=True); t2 = (c2 > 0).sum(1, keepdim=True)
        s.p2 = torch.where(n > 0, (c2 - d).clamp(min=0) / n.clamp(min=1) + d * t2 / n.clamp(min=1) * p1, p1.expand(N, N)); s.b2 = s.p2.clamp(min=floor).log().float(); s.floor = floor
        if tri:
            u, inv = torch.cat(K).to(DEV).unique(return_inverse=True); n3 = torch.zeros(len(u), device=DEV).index_add_(0, inv, torch.cat(V).to(DEV).float()); s.k3, s.n3 = u, n3; h = u // N
            s.h3 = torch.zeros(N * N, device=DEV).index_add_(0, h, n3); s.t3 = torch.zeros(N * N, device=DEV).index_add_(0, h, torch.ones_like(n3)); s.d = d
    def tri(s, a, b, c):
        k = (a * N + b) * N + c; i = torch.searchsorted(s.k3, k).clamp(max=len(s.k3) - 1); n = torch.where(s.k3[i] == k, s.n3[i], 0.); h = s.h3[a * N + b]; q = s.p2[b, c].float()
        return torch.where(h > 0, (n - s.d).clamp(min=0) / h.clamp(min=1) + s.d * s.t3[a * N + b] / h.clamp(min=1) * q, q).clamp(min=s.floor).log()
def bits(lm, t, m=2):                                         # how well it foretells a text: bits a character (breaks not counted)
    a = torch.tensor(t.astype(np.int64), device=DEV); i = (a[2:] != 0).nonzero()[:, 0] + 2
    if len(i) > 2_000_000: i = i[torch.randperm(len(i), device=DEV)[:2_000_000]]
    x = lm.b2[a[i - 1], a[i]] if m == 2 else torch.cat([torch.where(a[j - 1] == 0, lm.b2[a[j - 1], a[j]], lm.tri(a[j - 2], a[j - 1], a[j])) for j in i.split(500_000)]) if m == 3 else lm.p1[a[i]].log().float()
    return float(-x.mean() / np.log(2))

def cached(path='data3/lm.pt'):                               # the counts take ~30 s; keep them
    import os
    if os.path.exists(path): lm = LM.__new__(LM); lm.__dict__.update({k: v.to(DEV) if torch.is_tensor(v) else v for k, v in torch.load(path).items()}); return lm
    lm = LM([load(p) for p in ('01', '05', '09')] + [load('tatoeba', (0, .5))] * 5); torch.save({k: v for k, v in lm.__dict__.items() if k != 'c2'} | {'c2': lm.c2.float()}, path); return lm
