"""The same as fonts.py for the characters prep2.py added; the kanji and kana made before are kept. python fonts2.py <part> <parts>"""
import sys, time
from fonts import *
part, parts = int(sys.argv[1]), int(sys.argv[2]); OLD = J['old']; d = np.load('data2/strokes.npz'); k = d['y'] >= OLD; s0, n0, y0 = torch.tensor(d['s'][k]).cuda(), torch.tensor(d['n'][k]).cuda(), d['y'][k]
for f in FONTS[part::parts]:
    X, ok = glyphs(f, CHARS[OLD:]); j = torch.tensor(y0 - OLD).cuda(); u = ok[j].nonzero()[:, 0]; K = max(2, int(n0[u].max())); Z, E = bend(s0[u, :K], n0[u], X[j[u]]); g = E < 0.06; name = f.split('/')[-1].split('-')[0]; o = np.load(f'data/font_{name}.npz')
    z = torch.nn.functional.pad(Z[g], (0, 0, 0, 0, 0, o['s'].shape[1] - K)).cpu().numpy(); np.savez_compressed(f'data2/font_{name}.npz', s=np.concatenate([o['s'], z]), n=np.concatenate([o['n'], n0[u][g].cpu().numpy()]), y=np.concatenate([o['y'], y0[u[g].cpu().numpy()]])); print(name, 'glyphs', int(ok.sum()), 'drawings', len(u), 'kept', int(g.sum()), 'dropped', ''.join(sorted({CHARS[y0[i]] for i in u[~g].tolist()})), flush=True)
