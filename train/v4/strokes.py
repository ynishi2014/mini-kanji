"""Pen strokes -> 8 direction maps of 48 x 48, and the random distortions that make handwriting out of clean strokes. Everything runs in batches on the GPU."""
import math, os, torch
DOT = float(os.getenv("DOT", "0"))
SERIF = float(os.getenv("SERIF", "0"))
REVERSE = float(os.getenv("REVERSE", "0"))
G, M = 48, 40                                                 # picture size, and the size the character is scaled to
def fit(p, w):                                                # p: B x N x 2, w: 1 for points that exist. Centre, scale; a flat or narrow character is widened a little
    big = 1e9; lo = torch.where(w[..., None] > 0, p, big).amin(1); hi = torch.where(w[..., None] > 0, p, -big).amax(1)
    d = (hi - lo).clamp(min=1e-4); L = d.amax(1, keepdim=True); r = d / L
    return ((p - (lo + hi)[:, None] / 2) / d[:, None]) * (r ** 0.75 * M)[:, None] + (G - 1) / 2
def maps(s, m, blur=0.75, samples=6):                                    # s: B x K x P x 2 (any unit, y down), m: B x K x (P-1) weights of the segments
    B, K, P, _ = s.shape; use = torch.zeros(B, K, P, device=s.device); use[:, :, 1:] = m; use[:, :, :-1] = torch.maximum(use[:, :, :-1], m)
    s = fit(s.reshape(B, -1, 2), use.reshape(B, -1)).reshape(B, K, P, 2)
    a, b = s[:, :, :-1], s[:, :, 1:]; v = b - a; n = v.norm(dim=-1)
    ang = torch.atan2(v[..., 1], v[..., 0]) / (math.pi / 4) % 8; d0 = ang.floor(); fd = ang - d0
    T = samples; t = (torch.arange(T, device=s.device) + 0.5) / T; q = a[..., None, :] + v[..., None, :] * t[:, None]      # T points on every segment
    w = (m * n / T)[..., None].expand(-1, -1, -1, T); d0 = d0[..., None].expand_as(w).long() % 8; fd = fd[..., None].expand_as(w)
    q = q.clamp(0, G - 1.001); f = q.floor(); e = q - f; f = f.long(); out = torch.zeros(B, 8 * G * G, device=s.device)
    for dy in (0, 1):
        for dx in (0, 1):
            c = w * (e[..., 0] if dx else 1 - e[..., 0]) * (e[..., 1] if dy else 1 - e[..., 1]); at = (f[..., 1] + dy) * G + f[..., 0] + dx
            out.scatter_add_(1, (d0 * G * G + at).reshape(B, -1), (c * (1 - fd)).reshape(B, -1)); out.scatter_add_(1, ((d0 + 1) % 8 * G * G + at).reshape(B, -1), (c * fd).reshape(B, -1))
    k = torch.exp(-torch.arange(-2, 3, device=s.device).float() ** 2 / (2 * blur ** 2)); k = k / k.sum(); x = out.view(B, 8, G, G)
    D=x.shape[1]
    x = torch.nn.functional.conv2d(x, k.view(1, 1, 1, 5).expand(D, 1, 1, 5), padding=(0, 2), groups=D); x = torch.nn.functional.conv2d(x, k.view(1, 1, 5, 1).expand(D, 1, 5, 1), padding=(2, 0), groups=D)
    return (x * 1.6).clamp(max=1)
def distort(s, n, g=1.0, style_mask=None, fine=False):                                     # s: B x K x P x 2 clean strokes in the unit square, n: strokes of each -> new points and segment weights
    B, K, P, _ = s.shape; D = s.device; N = lambda *z: torch.randn(*z, device=D); U = lambda *z: torch.rand(*z, device=D)
    if style_mask is None: style_mask = torch.ones(B,device=D)
    on = (torch.arange(K, device=D)[None] < n[:, None]).float(); g = g * (0.25 + 1.1 * U(B, 1, 1, 1)) * (1 + 0.2 * (n <= 4).float().view(-1, 1, 1, 1))              # some writers are neater than others
    t0, t1 = (U(B, K, 1) * 0.10 - 0.03) * g[..., 0], 1 + (U(B, K, 1) * 0.16 - 0.10) * g[..., 0]                    # start and end a little early or late
    t = t0 + (t1 - t0) * torch.linspace(0, 1, P, device=D); x = (t * (P - 1)); i = x.floor().clamp(0, P - 2).long(); f = (x - i)[..., None]
    i = i[..., None].expand(-1, -1, -1, 2); s = s.gather(2, i) * (1 - f) + s.gather(2, i + 1) * f
    chord = s[:, :, :1] + (s[:, :, -1:] - s[:, :, :1]) * torch.linspace(0, 1, P, device=D)[:, None]; len_ = (s[:, :, 1:] - s[:, :, :-1]).norm(dim=-1).sum(-1); straight = ((s[:, :, -1] - s[:, :, 0]).norm(dim=-1) / len_.clamp(min=1e-4) > 0.8).float()[..., None, None]
    s = s + (chord - s) * (N(B, K, 1, 1) * 0.3 + 0.15) * straight * g                                             # flatten or exaggerate slight curves
    u = torch.linspace(0, 1, P, device=D); v = s[:, :, -1:] - s[:, :, :1]; nv = torch.stack([-v[..., 1], v[..., 0]], -1)
    s = s + nv * (N(B, K, 1) * 0.05 * torch.sin(math.pi * u) + N(B, K, 1) * 0.02 * torch.sin(2 * math.pi * u))[..., None] * g    # bend
    c = s.mean(2, keepdim=True); th = N(B, K, 1, 1) * 0.09 * g; z = torch.exp(N(B, K, 1, 2) * 0.13 * g); q = (s - c) * z; q = torch.cat([q[..., :1] * th.cos() - q[..., 1:] * th.sin(), q[..., :1] * th.sin() + q[..., 1:] * th.cos()], -1)
    s = q + c + N(B, K, 1, 2) * 0.022 * g                                                                         # every stroke turns, stretches and moves
    if DOT:
        # Dot placement and angle vary more than the main strokes, especially in quick kana.
        short = ((.36 - len_) / .18).clamp(0, 1)[..., None, None]
        strength = short * DOT * style_mask[:,None,None,None] * g * (n <= 7).view(-1,1,1,1)
        turn = N(B,K,1,1) * .48 * strength
        center = s.mean(2, keepdim=True)
        xy = s - center
        perp = torch.cat([-xy[...,1:],xy[...,:1]],-1)
        s = center + turn.cos()*xy + turn.sin()*perp + N(B,K,1,2) * .055 * strength
    for _ in range(3):                                                                                            # smooth warps move neighbouring strokes together
        k = N(B, 1, 1, 2) * 3.5; s = s + N(B, 1, 1, 2) * 0.028 * g * torch.sin((s * k).sum(-1, keepdim=True) + U(B, 1, 1, 1) * 6.283)
    a = N(B, 1, 1) * 0.07; sh = N(B, 1, 1) * 0.10; r = torch.exp(N(B, 1, 1) * 0.12); X, Y = s[..., 0] - 0.5, s[..., 1] - 0.5
    X, Y = (X + sh * Y) * r, Y; s = torch.stack([X * a.cos() - Y * a.sin(), X * a.sin() + Y * a.cos()], -1)
    if P == 16:                                                                                                   # a fast hand on a slow device: only every third or fifth point arrives, corners in between
        z = U(B, 1, 1, 1); f = lambda k: (lambda q: torch.cat([(q[:, :, :-1, None] + (q[:, :, 1:, None] - q[:, :, :-1, None]) * (torch.arange(k, device=D) / k)[:, None]).flatten(2, 3), q[:, :, -1:]], 2))(s[:, :, ::k])
        s = torch.where(z < 0.12, f(5), torch.where(z < 0.32, f(3), s))
    if fine and P == 32:
        # Some devices deliver only a few points. Keep both endpoints when thinning.
        z = U(B,1,1,1)
        def sparse(count):
            t = torch.linspace(0, P - 1, count, device=D).round().long()
            q = s.index_select(2,t).flatten(0,1).transpose(1,2)
            q = torch.nn.functional.interpolate(q,size=P,mode='linear',align_corners=True)
            return q.transpose(1,2).view(B,K,P,2)
        s = torch.where(z < .10, sparse(5), torch.where(z < .27, sparse(9), s))
    s = s + N(B, K, P, 2) * (.0016 if fine else .003) * g; seg = on[..., None].expand(-1, -1, P - 1).clone()
    seg = seg * (U(B, K, 1) > 0.006)                                                                              # a forgotten stroke now and then
    prob = 0.02
    if REVERSE:
        # Occasionally a writer copies the shape with no consistent direction.
        prob = prob + style_mask[:,None,None,None] * (U(B,1,1,1) < REVERSE) * U(B,1,1,1) * .64
    flip = U(B, K, 1, 1) < prob; s = torch.where(flip, s.flip(2), s)                                              # drawn the wrong way round
    run = (U(B, 1) < 0.35).float() * U(B, 1) * 0.8; j = (U(B, K - 1) < run).float() * on[:, 1:]                    # joined-up writing: a line from the end of one stroke to the next
    L = torch.linspace(0, 1, P, device=D)[:, None]; link = s[:, :-1, -1:] * (1 - L) + s[:, 1:, :1] * L
    link_mask = j[...,None] * seg[:,1:] * seg[:,:-1]
    if not SERIF:
        return torch.cat([s,link], 1), torch.cat([seg,link_mask],1)
    # Simulate touches at pen-down, retracing, and finishing marks along stroke ends.
    # Do not erase actual dots. The annotation is always the original character.
    style = style_mask[:,None,None] * (U(B,1,1) < SERIF) * U(B,1,1) * (n <= 10)[:,None,None]
    signs = torch.where(U(B,K,1,1) < .5, s, s.flip(2))
    a = signs[:,:,:1] + N(B,K,1,2) * .014
    length = .022 + U(B,K,1,1) * .093
    direction = U(B,K,1,1) * 6.283
    unit = torch.cat([direction.sin(),direction.cos()],-1)
    arch = torch.sin(L * 3.14159 * (1 + 2 * (U(B,K,1,1) < .3)))
    tail = a + length * ((L - .4) * unit + arch * N(B,K,1,2) * .35)
    trace = signs.flip(2) + N(B,K,1,2) * .018 + N(B,K,P,2) * .004
    retrace = U(B,K,1,1) < .22
    extra = torch.where(retrace,trace,tail)
    mask = (U(B,K,1) < style) * seg
    return torch.cat([s,link,extra],1), torch.cat([seg,link_mask,mask],1)
