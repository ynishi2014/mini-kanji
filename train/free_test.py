"""python free_test.py <half> [lines per kind and spacing]: writing on without boxes, composed from the test people's characters (lines.py; nothing here was trained on). Half 0 chooses the settings, half 1 gives the results.
Synthetic: every character was written on its own and then moved into line, so real running handwriting will be harder."""
import sys, itertools, collections; from free import *; import data
GAP = {'wide': dict(gap=(.25, .08)), 'normal': dict(gap=(.12, .08)), 'tight': dict(gap=(.02, .06)), 'cells': dict(pitch=1.12)}; KINDS = ['sentences', *SETS]
def prior(rel):                                               # expected log(size / line height) of every character
    mu, sd = np.zeros(N, np.float32), np.full(N, .25, np.float32)
    for c in CH: mu[ID[c]] = np.log(.52 if c in SMALL else .7 if c == 'ー' else .13 if c in '、・' else .16 if c == '。' else .9 * np.exp(rel.get(c, 0)) if c < '\x7f' else .95)
    return torch.tensor(mu, device=DEV), torch.tensor(sd, device=DEV)
def marks(c, g):                                              # 、 and 。 nobody drew: a short slanted line, a small circle
    if c == '、': t = np.linspace(0, 1, 32)[:, None]; return (t * [g.uniform(.6, 1), 1] + np.sin(np.pi * t) * g.normal(0, .08, 2)).astype(np.float32)[None]
    a = np.linspace(0, 2 * np.pi * g.uniform(.92, 1.08), 32) - g.uniform(1, 2.2); return np.stack([np.cos(a) * g.uniform(.75, 1.1), np.sin(a)], 1).astype(np.float32)[None]
def testlines(h, take, seed=7):
    X = torch.load('data3/lines.pt', weights_only=False); D = dict(np.load('data3/drawings.npz')); g = np.random.default_rng(seed + h); mu = sizes(X)[0].cpu().numpy(); rel = {c: float(mu[ID[c]]) for c in CH if c < '\x7f' and mu[ID[c]]}; pool = collections.defaultdict(list)
    for j, (c, q, w) in enumerate(zip(X['char'], X['group'], X['writer'])): pool[q, c].append((w, j))
    a = load('tatoeba', (.5 + h / 4, .75 + h / 4)); S = []
    while len(S) < take * 3:
        at = g.integers(len(a) - 80); q = ''.join(CC[i] for i in a[at:at + 60]).split('\n')[1:-1]; q = [x for x in q if 5 <= len(x) <= 16 and ('、' in x or '。' in x) and not set(x) & set('「」()?!') and not any(c < '\x7f' for c in x)]; w = g.choice([0, 1] if h == 0 else [2, 3, 4])
        for x in q[:1]:
            o = []
            for c in x:
                if c in '、。': o.append((c, marks(c, g))); continue
                if c == 'ー': r = [j for v, j in pool['ascii', '-'] if (v < 7) == (h == 0)]
                elif c >= '一' or c == '〇': r = [j for _, j in pool['kanji', c]]
                else: r = [j for v, j in pool['kana', small.get(c, c)] if v == w]
                if not r: break
                j = r[g.integers(len(r))]; o.append((c, D['s'][j][:D['n'][j]]))
            if len(o) == len(x): S.append((x, o))
    T, m = [], []
    for k in KINDS:
        L = X['lines'][k, h] if k in SETS else None
        for s in GAP:
            for i in g.choice(len(L or S), take, replace=False):
                t, o = (L[i][0], [(c, D['s'][j][:D['n'][j]]) for c, j in zip(*L[i])]) if L else S[i]
                p, own = place(o, g, slope=g.normal(0, .025), rel=rel, **GAP[s]); T.append((t, p, own)); m.append((k, s))
    return T, m, rel
def table(Z, m, R, nm):
    good = {tuple(q) for q in Z['wh'][Z['lab']].tolist()}; A = collections.defaultdict(lambda: np.zeros(5))
    for i, (t, r, (k, s)) in enumerate(zip(Z['text'], R, m)): e = edits(t, txt(r)); v = np.array([e, len(t), e == 0, 1, sum((i, a, b - a) in good for _, a, b in r)]); A[k, s] += v
    ch = lambda f: np.mean([100 * (1 - v[0] / v[1]) for q, v in A.items() if f(q)]); print(f'{nm:30s}', ' '.join(f'{ch(lambda q: q[0] == k):6.1f}' for k in KINDS), '|', ' '.join(f'{ch(lambda q: q[1] == s):6.1f}' for s in GAP), '| characters %.2f lines %.1f cut right %.1f' % (ch(lambda q: True), np.mean([100 * v[2] / v[3] for v in A.values()]), np.mean([100 * v[4] / v[1] for v in A.values()])), flush=True); return ch(lambda q: True)
if __name__ == '__main__':
    t0 = time.time(); h = int(sys.argv[1]); T, m, rel = testlines(h, int(sys.argv[2]) if len(sys.argv) > 2 else 60); geo = Geo().cuda(); geo.load_state_dict(torch.load('runs/geo.pt')); geo.eval(); Z = pack(T); lost = Z['lost']; p0 = len(Z['sg']) / Z['nc']; Z = recognise(reader(), prune(Z, geo)); lm = loadlm('s'); mu, sd = prior(rel)
    with torch.no_grad(): G = geo(feats(Z))
    print(f'half {h}: {len(T)} lines, {Z["nc"]} characters; whole characters lost before reading {100 * lost:.2f}% + {100 * Z["pruned"]:.2f}%; segments per character {p0:.1f} -> {Z["per"]:.1f}; {time.time() - t0:.0f} s', flush=True); print(' ' * 30, ' '.join(f'{k[:6]:>6s}' for k in KINDS), '|', ' '.join(f'{s:>6s}' for s in GAP))
    sz = {b: sizeterm(Z, mu, sd, b) for b in (0, .5, 1)}; one = {b: Z['v'] + sz[b] for b in sz}
    for b in (0, 1): table(Z, m, decode(Z, lm, .7, G * 0, one[b], only=Z['lab']), f'cuts given, size x{b}')
    table(Z, m, decode(Z, lm, 0, G, one[1]), 'cuts found, no text model')
    for l, c, b in [(.7, .5, 1), (.7, 1, 1), (.7, 1.5, 1), (.7, 2, 1), (.5, 1, 1), (.9, 1, 1), (.7, 1, .5), (.7, 1, 0)]: table(Z, m, decode(Z, lm, l, c * G, one[b]), f'text x{l} geometry x{c} size x{b}')
    if h == 0:
        R = decode(Z, lm, .7, G, one[1])
        for k in ('sentences', 'names', 'katakana', 'english'): print(k, [(t, txt(r)) for t, r, (q, s) in zip(T and [x[0] for x in T], R, m) if q == k and s == 'normal' and t != txt(r)][:12])
    print(f'{time.time() - t0:.0f} s')
