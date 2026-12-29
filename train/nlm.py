"""python nlm.py <name> <seconds> <context> <embedding> <hidden> <bits>: a small neural n-gram: the last few characters -> log P(next). Same table for input and output. Weights are kept on a 4-bit grid from halfway on. -> runs/lm_<name>.pt"""
import sys, time, torch, torch.nn as nn, torch.nn.functional as F, numpy as np
from ngram import *
class Q(torch.autograd.Function):                             # weights on a grid of 2^bits steps, a scale for every row
    @staticmethod
    def forward(c, w, bits): m = 2 ** (bits - 1) - 1; s = (w.abs().amax(1, keepdim=True) / m).clamp(min=1e-8); return (w / s).round().clamp(-m, m) * s
    @staticmethod
    def backward(c, g): return g, None
class NLM(nn.Module):
    def __init__(s, k=4, d=64, h=192, bits=0):
        super().__init__(); s.k, s.d, s.bits = k, d, bits; s.E = nn.Parameter(torch.randn(N, d) * 0.1); s.A = nn.Parameter(torch.randn(h, k * d) * (k * d) ** -.5); s.B = nn.Parameter(torch.randn(d, h) * h ** -.5); s.a = nn.Parameter(torch.zeros(h)); s.b = nn.Parameter(torch.zeros(N)); s.g = nn.Parameter(torch.ones(d))
    def w(s): return [Q.apply(x, s.bits) if s.bits else x for x in (s.E, s.A, s.B)]
    def hid(s, c, W): E, A, B = W; return F.linear(F.relu(F.linear(E[c].flatten(1), A, s.a)), B)
    def forward(s, c, W=None): W = W or s.w(); return F.linear(s.hid(c, W), W[0], s.b)
    def size(s): return sum(x.numel() for x in (s.E, s.A, s.B)) / 2 + 2 * (N + s.A.shape[0] + s.E.shape[0] + s.A.shape[0] + s.B.shape[0])
def context(a, i, k):                                         # the k characters before i; what is before a break counts as breaks
    c = torch.stack([a[(i - j).clamp(min=0)] for j in range(k, 0, -1)], 1); return c * ((c != 0).flip(1).cumprod(1).flip(1))
def bitsof(m, t, n=400_000):
    a = torch.tensor(t.astype(np.int64), device=DEV); i = (a[8:] != 0).nonzero()[:, 0] + 8; g = torch.Generator('cuda').manual_seed(0); i = i[torch.randint(0, len(i), (n,), device=DEV, generator=g)]
    with torch.no_grad(): W = m.w(); return float(sum(F.cross_entropy(m(context(a, j, m.k), W), a[j], reduction='sum') for j in i.split(8000)) / len(i) / np.log(2))
if __name__ == '__main__':
    nm, sec, k, d, h, bits = sys.argv[1], *map(int, sys.argv[2:7]); torch.manual_seed(0); torch.cuda.set_per_process_memory_fraction(0.25); tat = float(sys.argv[7]) if len(sys.argv) > 7 else 0.05
    A = torch.tensor(np.concatenate([load(p) for p in ('01', '05', '09')]), device=DEV); T = torch.tensor(load('tatoeba', (0, .5)), device=DEV); m = NLM(k, d, h).cuda(); o = torch.optim.AdamW(m.parameters(), 3e-3, betas=(.9, .99), weight_decay=1e-4); B = 12000; t0 = time.time(); st = 0; ema = None
    while (f := (time.time() - t0) / sec) < 1:
        if f > .5 and not m.bits: m.bits = bits
        for g in o.param_groups: g['lr'] = 3e-3 * min(1, st / 300) * (0.5 * (1 + np.cos(np.pi * f)) + 0.01)
        n = int(B * tat); c, y = [], []
        for t, q in ((A, B - n), (T, n)): i = torch.randint(8, len(t), (q,), device=DEV); c.append(context(t, i, k)); y.append(t[i])
        c, y = torch.cat(c).long(), torch.cat(y).long(); l = F.cross_entropy(m(c), y); o.zero_grad(); l.backward(); o.step(); st += 1
    torch.save({'cfg': (k, d, h, bits), 'net': m.state_dict()}, f'runs/lm_{nm}.pt'); print(nm, st, 'steps %.0f KB' % (m.size() / 1000), 'bits/char wiki %.2f tatoeba %.2f' % (bitsof(m, load('13', (.5, 1))), bitsof(m, load('tatoeba', (.5, 1)))), flush=True)
