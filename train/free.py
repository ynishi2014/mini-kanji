"""Writing on without boxes: set drawings side by side as a line, find the possible cuts, read every possible character, and search for the best text. Used by free_train.py (geometry net) and free_test.py. web/line.js does the same in the browser.
A line = strokes in the order written. Between two strokes a cut is possible when what follows starts right of what came before (small overlaps allowed). A segment = the strokes between two cuts."""
import time, numpy as np, torch, torch.nn as nn, torch.nn.functional as F, quant
from joint3 import *
from model import Net; from strokes import maps
SMALL = set('ぁぃぅぇぉっゃゅょァィゥェォッャュョ'); M, TAU, WMAX, NF = 24, .3, 1.9, 20
def place(chars, g, gap=(.12, .08), pitch=None, jit=.04, sz=.07, slope=0., rel={}):   # chars: [(character, strokes n x 32 x 2)] -> strokes in line units (a full character is about 1 high), owner of every stroke
    at, S, own = 0., [], []
    for q, (c, s) in enumerate(chars):
        lo, hi = s.min((0, 1)), s.max((0, 1)); f = (.52 if c in SMALL else .7 if c in 'ー' else .13 if c in '、・' else .16 if c == '。' else .9 * np.exp(rel.get(c, 0)) if c < '\x7f' else 1) * np.exp(g.normal(0, sz)) / max((hi - lo).max(), 1e-3); w = (hi - lo) * f
        y = 0 if c in 'ー-・' else .4 if c in '、。' else .45 - w[1] / 2 + (.2 if c in 'gjpqy' else 0) if c < '\x7f' else .24 if c in SMALL else 0
        if pitch: x = (q + .5) * pitch + g.normal(0, .04) - (.3 if c in '、。' else 0)
        else: x = at + w[0] / 2
        S.append((s - (lo + hi) / 2) * f + [x, y + g.normal(0, jit) + slope * x]); own += [q] * len(s); at = x + w[0] / 2 + g.normal(*gap)
    return np.concatenate(S).astype(np.float32), np.array(own)
def height(x0, x1, y0, y1):                                   # the size of a character in this line: upper part of the local heights
    o = (x0[:, None] <= x1[None]) & (x1[:, None] >= x0[None]); h = np.where(o, y1[None], -9e9).max(1) - np.where(o, y0[None], 9e9).min(1); h = np.sort(np.maximum(h, .8 * (x1 - x0))); return max(h[int(.8 * (len(h) - 1) + .5)], 1e-3)
def segments(s):                                              # -> H, cuts, [(first stroke, strokes, a, m)], features without the reader's part
    n = len(s); x0, x1, y0, y1 = s[..., 0].min(1), s[..., 0].max(1), s[..., 1].min(1), s[..., 1].max(1); H = height(x0, x1, y0, y1); x0, x1, y0, y1 = x0 / H, x1 / H, y0 / H, y1 / H
    L, R = np.maximum.accumulate(x1), np.minimum.accumulate(x0[::-1])[::-1]; gap = np.r_[1., R[1:] - L[:-1], 1.]; c = np.flatnonzero(gap > -TAU); C = len(c) - 1; med = float(np.median(np.clip(gap[c[1:-1]], -.3, .6))) if C > 1 else 0.; xc, yc = (x0 + x1) / 2, (y0 + y1) / 2
    ix = c[:-1]; X0, X1, Y0, Y1 = np.minimum.reduceat(x0, ix), np.maximum.reduceat(x1, ix), np.minimum.reduceat(y0, ix), np.maximum.reduceat(y1, ix); W, Q = [], []
    for a in range(C):
        e = min(C, a + M); w0, w1, h0, h1 = np.minimum.accumulate(X0[a:e]), np.maximum.accumulate(X1[a:e]), np.minimum.accumulate(Y0[a:e]), np.maximum.accumulate(Y1[a:e]); w = w1 - w0; k = np.arange(1, e - a + 1); ns = c[a + 1:e + 1] - c[a]; ok = ((w <= WMAX) | (k == 1)) & (ns <= 40)
        inner = np.maximum.accumulate(np.r_[-.3, gap[c[a + 1:e]]]); b, f = min(gap[c[a]], .6), np.minimum(gap[c[a + 1:e + 1]], .6); near = np.abs(xc[None] - ((w0 + w1) / 2)[:, None]) < 2; yr = (h0 + h1) / 2 - (near * yc).sum(1) / np.maximum(near.sum(1), 1); wd = np.maximum(w, .1); o = np.ones(len(k))
        i, j = c[a], c[a + 1:e + 1]; cm = np.maximum.accumulate(x1[i:c[e]]); one = j - i == 1; z = j - 1; far = np.where(one, x0[z], cm[np.maximum(z - 1 - i, 0)])      # the last stroke: how big, how far off, how low? A full stop belongs to nobody
        q = np.stack([np.minimum(w, 3), h1 - h0, np.minimum(ns, 20) / 10, inner, o * b, f, o * med, inner - np.minimum(b, f), yr, o * (a == 0), c[a + 1:e + 1] == n, k / 4, np.minimum(max(0, -b) / wd, 1.5), np.minimum(np.maximum(0, -f) / wd, 1.5), np.minimum(np.maximum(x1 - x0, y1 - y0)[z], 1), np.clip(x0[z] - far, -1, .6), np.clip(yc[z] - (h0 + h1) / 2, -1, 1)], 1)
        W += [(c[a], m, a, j) for m, j in zip(ns[ok], k[ok])]; Q.append(q[ok])
    return H, c, W, np.concatenate(Q)
def pack(lines):                                              # lines: [(text, strokes, owner)]
    T, SG, FT, LAB, WH, END, SZ = [], [], [], [], [], [], []; base = lost = nc = 0
    for i, (t, s, own) in enumerate(lines):
        H, c, W, q = segments(s); n = len(s); true = np.r_[True, own[1:] != own[:-1], True]; W = np.array(W); a, k = W[:, 0], W[:, 1]; lab = (own[a] == own[a + k - 1]) & true[a] & true[a + k]; lost += len(t) - lab.sum(); nc += len(t)
        SG.append(np.stack([a + base, k], 1)); FT.append(q); LAB.append(lab); WH.append(np.stack([np.full(len(W), i), W[:, 2], W[:, 3]], 1)); END.append(len(c) - 1); T.append(s); base += n
    return dict(T=torch.tensor(np.concatenate(T)).cuda(), sg=torch.tensor(np.concatenate(SG)).cuda(), ft=torch.tensor(np.concatenate(FT), dtype=torch.float32).cuda(), lab=torch.tensor(np.concatenate(LAB)).cuda(), wh=torch.tensor(np.concatenate(WH)).cuda(), end=torch.tensor(END).cuda(), text=[l[0] for l in lines], lost=lost / nc, nc=nc)
class Geo(nn.Module):                                         # is this a whole character? Works with or without the reader's opinion
    def __init__(s, h=32): super().__init__(); s.f = nn.Sequential(nn.Linear(NF, h), nn.ReLU(), nn.Linear(h, h), nn.ReLU(), nn.Linear(h, 1))
    def forward(s, x): return s.f(x)[:, 0]
def feats(Z, know=True): z = Z['ft'].new_zeros(len(Z['ft']), 3); return torch.cat([Z['ft'], torch.cat([Z['top'] / 4, z[:, :1] + 1], 1) if know else z], 1)
@torch.no_grad()
def prune(Z, geo, lim=-4.5):                                  # drop hopeless segments before reading them; every cut keeps its best way on
    g = geo(feats(Z, False)); A = int(Z['wh'][:, 1].max()) + 1; key = Z['wh'][:, 0] * A + Z['wh'][:, 1]; best = torch.full((int(key.max()) + 1,), -1e9, device=DEV).scatter_reduce_(0, key, g, 'amax'); keep = (g > lim) | (g >= best[key]); lost = (Z['lab'] & ~keep).sum().item() / Z['nc']
    for k in ('sg', 'ft', 'lab', 'wh'): Z[k] = Z[k][keep]
    Z['pruned'] = lost; Z['per'] = len(Z['sg']) / Z['nc']; return Z
@torch.no_grad()
def recognise(net, Z, B=1500, K=16):
    o = Z['sg'][:, 1].argsort(); C, V, top = torch.zeros(len(o), K, dtype=torch.long, device=DEV), torch.zeros(len(o), K, device=DEV), torch.zeros(len(o), 2, device=DEV)
    for w in o.split(B):
        a, n = Z['sg'][w].T; k = int(n.max()); r = torch.arange(k, device=DEV)[None]; m = (r < n[:, None]).float(); q = Z['T'][(a[:, None] + r).clamp(max=len(Z['T']) - 1)]
        p = net(maps(q, m[..., None].expand(-1, -1, 31))).float().log_softmax(1); v, c = p.topk(8, 1); mb = MB[c]; e = (v[..., None] - .05 * ORD[c]).masked_fill(mb == 0, -1e4).flatten(1); e, i = e.topk(K, 1); C[w], V[w] = mb.flatten(1).gather(1, i), e; top[w] = torch.stack([v[:, 0], v[:, 0] - v[:, 1]], 1)
    Z.update(c=C, v=V, top=top.clamp(min=-12, max=12)); return Z
def sizeterm(Z, mu, sd, beta):                                # characters of one shape differ in size: small kana, lower case, marks
    r = Z['ft'][:, :2].amax(1).clamp(min=.02).log()[:, None]; q = ((r - mu[Z['c']]) / sd[Z['c']]) ** 2 / 2 + sd[Z['c']].log(); return -beta * q.clamp(max=8)
@torch.no_grad()
def decode(Z, lm, lam, bonus, v=None, W=10, only=None, floor=-9., B=1200):
    out = []; Wt = lm.w(); k = lm.k; NEG = -1e9; K = Z['c'].shape[1]; v0 = Z['v'] if v is None else v; nl = len(Z['end']); A0 = int(Z['end'].max()); S0 = torch.full((nl, A0, M), -1, dtype=torch.long, device=DEV); ix = torch.arange(len(Z['wh']), device=DEV)
    if only is not None: ix = ix[only]
    w = Z['wh'][ix]; S0[w[:, 0], w[:, 1], w[:, 2] - 1] = ix
    for w in Z['end'].argsort().split(B):
        end = Z['end'][w]; A = int(end.max()); L = len(w); S = S0[w][:, :A]; live = S >= 0; me = torch.arange(L, device=DEV)[:, None]
        ctx = torch.zeros(L, A + 1, W, k, dtype=torch.long, device=DEV); sc = torch.full((L, A + 1, W), NEG, device=DEV); sc[:, 0, 0] = 0; bk = torch.zeros(L, A + 1, W, 3, dtype=torch.long, device=DEV); E = []
        for a in range(A + 1):
            if a:
                r0 = max(0, a - M); q = torch.cat([E[s][:, a - s - 1] for s in range(r0, a)], 1); x, i = q.topk(min(4 * W, q.shape[1]), 1); s = i // (W * K) + r0; h = i % (W * K) // K; o = i % K; ch = Z['c'][S[me, s.clamp(max=A - 1), a - s - 1].clamp(min=0), o]; nc = torch.cat([ctx[me, s, h][..., 1:], ch[..., None]], -1)
                x = x.masked_fill(torch.triu((nc[:, :, None] == nc[:, None]).all(-1), 1).any(1), 2 * NEG); x, j = x.topk(W, 1); sc[:, a] = x.clamp(min=NEG); ctx[:, a] = nc.gather(1, j[..., None].expand(-1, -1, k)); bk[:, a] = torch.stack([s.gather(1, j), h.gather(1, j), ch.gather(1, j)], -1)
            if a == A: break
            lp = lm(ctx[:, a].flatten(0, 1), Wt).log_softmax(-1).clamp(min=floor).view(L, W, -1); g = S[:, a].clamp(min=0); c = Z['c'][g]; y = (v0[g] + bonus[g][..., None]).masked_fill(~live[:, a][..., None], NEG)
            E.append((sc[:, a][:, None, :, None] + y[:, :, None] + lam * lp.gather(2, c.flatten(1)[:, None].expand(-1, W, -1)).view(L, W, M, K).permute(0, 2, 1, 3)).clamp(min=NEG).flatten(2))
        n, h, bk = end.cpu().numpy().copy(), np.zeros(L, int), bk.cpu().numpy()
        for i, j in enumerate(w.tolist()):
            r = []
            while n[i] > 0: p, q, c = bk[i, n[i], h[i]]; r.append((int(c), int(p), int(n[i]))); n[i], h[i] = p, q
            out.append((j, r[::-1]))
    return [r for _, r in sorted(out, key=lambda v: v[0])]
def edits(a, b):
    p = list(range(len(b) + 1))
    for i, x in enumerate(a, 1):
        q = [i]
        for j, y in enumerate(b, 1): q.append(min(p[j] + 1, q[-1] + 1, p[j - 1] + (x != y)))
        p = q
    return p[-1]
CC = ['\n', *CH]; txt = lambda r: ''.join(CC[c] for c, _, _ in r)
def score(Z, R):                                              # % of characters right (100 - edits), % of lines entirely right, % of characters cut out right
    e = sum(edits(t, txt(r)) for t, r in zip(Z['text'], R)); w = sum(t == txt(r) for t, r in zip(Z['text'], R)); good = {tuple(q) for q in Z['wh'][Z['lab']].tolist()}; hit = sum((i, a, b - a) in good for i, r in enumerate(R) for _, a, b in r); return 100 * (1 - e / Z['nc']), 100 * w / len(R), 100 * hit / Z['nc']
def reader(f='runs/final.pt'): d = torch.load(f, weights_only=False); net = Net(len(CL), **d['cfg']).cuda().eval(); d['opt'].get('bits') and quant.fake(net, d['opt']['bits']); net.load_state_dict(d['net']); return net
