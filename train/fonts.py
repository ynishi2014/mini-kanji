"""Handwriting fonts -> pen strokes: thin every glyph to lines and bend the KanjiVG strokes of that character onto them. python fonts.py <part> <parts>"""
import glob, sys, math, time, numpy as np, torch
from PIL import Image, ImageDraw, ImageFont
from data import *
FONTS = sorted(f for f in glob.glob('raw/fonts/*.ttf') if not any(k in f for k in ('Sawarabi', 'Kaisei', 'MPLUS')))
Q = 384; P = 16; SZ = 128
def thin(z):
    for k in list(range(2)) * 14:
        p = torch.nn.functional.pad(z, (1, 1, 1, 1)); n = [p[:, 0:-2, 1:-1], p[:, 0:-2, 2:], p[:, 1:-1, 2:], p[:, 2:, 2:], p[:, 2:, 1:-1], p[:, 2:, :-2], p[:, 1:-1, :-2], p[:, :-2, :-2]]
        B = sum(a.int() for a in n); A = sum((~n[i] & n[(i + 1) % 8]).int() for i in range(8)); c = (~(n[0] & n[2] & n[4]) & ~(n[2] & n[4] & n[6])) if k == 0 else (~(n[0] & n[2] & n[6]) & ~(n[0] & n[4] & n[6]))
        z = z & ~((B >= 2) & (B <= 6) & (A == 1) & c)
    return z
def glyphs(font, CHARS=CHARS):                                             # skeleton points of every character: x, y in a box of its own, and the direction of the line there
    f = ImageFont.truetype(font, 104); im, ok = [], []
    miss = bytes(f.getmask('\U0010fffd'))
    for c in CHARS:
        a = Image.new('L', (SZ, SZ)); d = ImageDraw.Draw(a); b = d.textbbox((0, 0), c, font=f); ok.append(b[2] > b[0] and bytes(f.getmask(c)) != miss); d.text(((SZ - b[0] - b[2]) / 2, (SZ - b[1] - b[3]) / 2), c, fill=255, font=f); im.append(np.asarray(a))
    z = torch.cat([thin(q) for q in torch.tensor(np.stack(im) > 110).cuda().split(256)]); X = torch.zeros(len(z), Q, 4, device='cuda'); g = torch.Generator('cuda').manual_seed(0)
    for i, q in enumerate(z):
        p = q.nonzero().flip(1).float()
        if len(p) < 6 or not ok[i]: ok[i] = False; continue
        d2 = torch.cdist(p, p); w = (d2 < 5).float(); m = w @ p / w.sum(1, keepdim=True); xx = w @ (p[:, 0] ** 2) / w.sum(1) - m[:, 0] ** 2; yy = w @ (p[:, 1] ** 2) / w.sum(1) - m[:, 1] ** 2; xy = w @ (p[:, 0] * p[:, 1]) / w.sum(1) - m[:, 0] * m[:, 1]; t = torch.atan2(2 * xy, xx - yy); s = ((xx - yy) ** 2 + 4 * xy ** 2).sqrt() / (xx + yy + 1e-6)
        lo, hi = p.amin(0), p.amax(0); L = (hi - lo).max(); r = torch.randint(0, len(p), (Q,), device='cuda', generator=g) if len(p) < Q else torch.randperm(len(p), device='cuda', generator=g)[:Q]
        X[i, :, :2] = ((p - (lo + hi) / 2) / L)[r]; X[i, :, 2] = (t.cos() * s)[r]; X[i, :, 3] = (t.sin() * s)[r]
    return X, torch.tensor(ok, device='cuda')
def bend(s, n, X, it=260, stiffness=0.25):                                    # s: B x K x P x 2. First whole strokes move, stretch and turn, then every point, staying smooth
    B, K, P, _ = s.shape; on = (torch.arange(K, device='cuda')[None] < n[:, None]).float(); w = on[..., None].expand(-1, -1, P).reshape(B, -1); big = 1e3
    p = s.reshape(B, -1, 2); lo = torch.where(w[..., None] > 0, p, big).amin(1); hi = torch.where(w[..., None] > 0, p, -big).amax(1); L = (hi - lo).amax(1).clamp(min=1e-3); xl, xh = X[..., :2].amin(1), X[..., :2].amax(1)
    k = ((xh - xl) / (hi - lo).clamp(min=0.05)).clamp(0.3, 3); s = (s - ((lo + hi) / 2)[:, None, None]) * k[:, None, None] + ((xl + xh) / 2)[:, None, None]
    A = torch.zeros(B, K, 2, 2, device='cuda', requires_grad=True); T = torch.zeros(B, K, 1, 2, device='cuda', requires_grad=True); O = torch.zeros(B, K, P, 2, device='cuda', requires_grad=True); opt = torch.optim.Adam([{'params': [T], 'lr': 0.01}, {'params': [A], 'lr': 0.015}, {'params': [O], 'lr': 0.004}]); c = s.mean(2, keepdim=True)
    lam = 0.16
    for i in range(it):
        z = s + T + (s - c) @ A + (O if i > it * 0.4 else 0); a, b = z[:, :, :-1], z[:, :, 1:]; m = ((a + b) / 2).reshape(B, -1, 2); v = b - a; ln = v.norm(dim=-1).clamp(min=1e-4); th = 2 * torch.atan2(v[..., 1], v[..., 0] + 1e-9)
        f = torch.cat([m, lam * torch.stack([th.cos(), th.sin()], -1).reshape(B, -1, 2)], -1); y = torch.cat([X[..., :2], lam * X[..., 2:]], -1); D = torch.cdist(f, y); W = (ln * on[..., None]).reshape(B, -1).detach(); D = D + (W[..., None] == 0) * big
        there = D.amin(1).pow(2).mean(1); back = (D.amin(2).clamp(max=1).pow(2) * W).sum(1) / W.sum(1).clamp(min=1e-4)
        o = O - O.mean(2, keepdim=True); bendy = (O[:, :, 2:] - 2 * O[:, :, 1:-1] + O[:, :, :-2]).pow(2).sum((1, 2, 3)); hold = ((A.pow(2).sum((2, 3)) + 2 * T.pow(2).sum((2, 3))) * on).sum(1) / n
        l = there + back + 0.01 * hold + stiffness * bendy / n + 0.02 * (o.pow(2).mean((2, 3)) * on).sum(1) / n; opt.zero_grad(); l.sum().backward(); opt.step()
    e = torch.cdist(X[..., :2], m); e = e + (W[:, None] == 0) * big; return z.detach(), (e.amin(2).mean(1) + (e.amin(1) * W).sum(1) / W.sum(1).clamp(min=1e-4)).detach()
if __name__ == '__main__':
    part, parts = int(sys.argv[1]), int(sys.argv[2]); d = np.load('data/strokes.npz'); j = {}
    for i, v in enumerate(d['y']): j.setdefault(int(v), i)                          # the plain KanjiVG drawing of every character
    s0 = torch.tensor(d['s'][[j[i] for i in range(len(CHARS))]]).cuda(); n0 = torch.tensor(d['n'][[j[i] for i in range(len(CHARS))]]).cuda(); o = n0.argsort()
    for f in FONTS[part::parts]:
        t = time.time(); X, ok = glyphs(f); Z = torch.zeros_like(s0); E = torch.full((len(CHARS),), 9.0, device='cuda')
        for b in o[ok[o]].split(384): K = max(2, int(n0[b].max())); Z[b, :K], E[b] = bend(s0[b, :K], n0[b], X[b])
        name = f.split('/')[-1].split('-')[0]; good = E < 0.045; np.savez_compressed(f'data/font_{name}.npz', s=Z[good].cpu().numpy(), n=n0[good].cpu().numpy(), y=np.where(good.cpu().numpy())[0], e=E.cpu().numpy()); print(name, 'glyphs', int(ok.sum()), 'kept', int(good.sum()), 'median error %.4f' % E[ok].median(), '%.0f s' % (time.time() - t), flush=True)
