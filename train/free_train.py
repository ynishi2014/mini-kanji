"""python free_train.py part <number> <lines> (several at once), then python free_train.py <seconds>: the geometry net (is this run of strokes a whole character?), from lines composed of training drawings only: KanjiVG, 13 fonts, training people's kana and letters, all distorted. -> runs/geo.pt"""
import sys, glob, collections; from free import *; from strokes import distort; import data
def pieces(a, take, g, lo=2, hi=12, rx=None):                 # pieces of running text; a break ends a piece
    o = []
    while len(o) < take:
        at = g.integers(len(a) - 60); q = ''.join(CC[i] for i in a[at:at + 40]).split('\n'); q = max(q, key=len)[:g.integers(lo, hi + 1)]
        if len(q) >= lo and not set(q) & set('「」()[]{}<>'): o.append(q)
    return o
def sources():
    P = collections.defaultdict(list); B = []
    for f in ['data2/strokes.npz', *sorted(glob.glob('data2/font_*.npz')), 'data2/omni.npz', 'data2/omnid.npz', 'data2/uji.npz']:
        d = dict(np.load(f)); b = len(B); q = d['s'].astype(np.float32); t = np.linspace(0, q.shape[2] - 1, 32); i = np.minimum(t.astype(int), q.shape[2] - 2); q = q[:, :, i] + (q[:, :, i + 1] - q[:, :, i]) * (t - i)[:, None]; B.append((q, d['n'])); [P[CH[y]].append((b, i)) for i, y in enumerate(d['y'])]
    return P, B
if __name__ == '__main__':
    t0 = time.time(); g = np.random.default_rng(int(sys.argv[2]) if sys.argv[1] == 'part' else 0)
    if sys.argv[1] == 'part':
        nl = int(sys.argv[3]); torch.manual_seed(int(sys.argv[2])); P, B = sources(); X = torch.load('data3/lines.pt', weights_only=False); mu = sizes(X)[0].cpu().numpy(); rel = {c: float(mu[ID[c]]) for c in CH if c < '\x7f' and mu[ID[c]]}
        wiki = np.load('data3/05.npy', mmap_mode='r'); tat = load('tatoeba', (0, .5)); T = pieces(wiki, nl // 2, g) + pieces(tat, nl // 4, g) + [''.join(g.choice(list(CH), g.integers(1, 7))) for _ in range(nl // 4)]; pick, L = [], []
        for t in T:
            f = int(g.integers(14)); q = []
            for c in t:
                r = P.get(small.get(c, c)) or P.get(data.first.get(c, c))
                if not r: q = None; break
                own = [v for v in r if v[0] == f]; q.append((c, own[0] if own and g.random() < .5 else r[g.integers(len(r))]))
            if q: L.append(q); pick += [v for _, v in q]
        K = max(b[0].shape[1] for b in B); S = np.zeros((len(pick), K, 32, 2), np.float32); n = np.array([B[b][1][i] for b, i in pick])
        for j, (b, i) in enumerate(pick): S[j, :B[b][0].shape[1]] = B[b][0][i]
        with torch.no_grad(): S = torch.cat([distort(torch.tensor(S[i:i + 2000]).cuda(), torch.tensor(n[i:i + 2000]).cuda())[0][:, :K].cpu() for i in range(0, len(S), 2000)]).numpy()
        Q, j = [], 0
        for q in L:
            ch = [(c, S[j + i, :n[j + i]]) for i, (c, _) in enumerate(q)]; j += len(q); st = dict(jit=g.uniform(.02, .08), sz=g.uniform(.04, .13), slope=g.normal(0, .04), rel=rel); s, own = place(ch, g, pitch=g.uniform(1.0, 1.4), **st) if g.random() < .35 else place(ch, g, gap=(g.uniform(-.04, .4), g.uniform(.03, .12)), **st); Q.append((''.join(c for c, _ in q), s, own))
        Z = recognise(reader(), pack(Q)); torch.save({k: Z[k].cpu() for k in ('ft', 'top', 'lab', 'wh')}, f'data3/geo_{sys.argv[2]}.pt'); print(len(Q), 'lines', Z['nc'], 'characters; whole characters not among the segments %.2f%%; segments per character %.1f' % (100 * Z['lost'], len(Z['sg']) / Z['nc']), round(time.time() - t0), 's'); sys.exit()
    sec = float(sys.argv[1]); torch.manual_seed(0); D = [torch.load(f) for f in sorted(glob.glob('data3/geo_*.pt'))]; Z = {k: torch.cat([d[k] for d in D]).cuda() for k in ('ft', 'top', 'lab')}; dev = torch.cat([d['wh'][:, 0] for d in D]).cuda() % 10 == 0; y = Z['lab'].float(); a, b = feats(Z, True), feats(Z, False); geo = Geo().cuda(); o = torch.optim.AdamW(geo.parameters(), 4e-3, weight_decay=1e-3); I = (~dev).nonzero()[:, 0]; t1 = time.time()
    while (f := (time.time() - t1) / sec) < 1:
        for q in o.param_groups: q['lr'] = 4e-3 * (1 - f) + 1e-5
        i = I[torch.randint(len(I), (16384,), device=DEV)]; h = len(i) // 2; l = F.binary_cross_entropy_with_logits(geo(torch.cat([a[i[:h]], b[i[h:]]])), y[i]); o.zero_grad(); l.backward(); o.step()
    with torch.no_grad():
        for nm, x in (('with the reader', a), ('shape and gaps only', b)): p = geo(x[dev]); t = y[dev] > 0; print(f'{nm:20s} right {100 * ((p > 0) == t).float().mean():.2f}%, whole characters kept at -4.5: {100 * (p[t] > -4.5).float().mean():.2f}%, others kept {100 * (p[~t] > -4.5).float().mean():.1f}%')
    torch.save(geo.state_dict(), 'runs/geo.pt'); print(len(I), 'segments,', round(time.time() - t0), 's')
