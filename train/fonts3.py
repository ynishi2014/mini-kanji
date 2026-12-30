"""The curved characters that fonts.py lost (そぬねのひめるれん had no font at all, お one of 13): the same bending with 46 points a stroke instead of 16, from the original KanjiVG curves. Writes data4/font_*.npz = data2/font_*.npz plus what is new. python fonts3.py <part> <parts> [show]"""
import re, sys, time, zipfile
import numpy as np, torch
from fonts import CHARS, FONTS, glyphs, bend
from pathlib import Path
from prep_tools import resample, svg
N = 46
STIFFNESS = 0.25 * (N / 16) ** 3
CURVY = [c for c in CHARS if 'ぁ' <= c <= 'ヺ' or c in '乙〇' or (c.isascii() and c.isalnum())]
def clean():                                                                      # one fine drawing of every curvy character
    z = zipfile.ZipFile('raw/kanjivg-20260714-all.zip'); names = set(z.namelist()); base = next(n for n in names if n.endswith('.svg')).rsplit('/', 1)[0]; S, C = [], []
    for c in CURVY:
        f = f'{base}/{ord(c):05x}.svg'
        if f in names: st = [resample(svg(q), N) for q in re.findall(r'<path[^>]*\sd="([^"]+)"', z.read(f).decode())]; S.append(np.stack(st) / 109); C.append(c)
    return S, C
if __name__ == '__main__':
    part, parts = int(sys.argv[1]), int(sys.argv[2]); S, C = clean(); n0 = torch.tensor([len(s) for s in S]).cuda(); K = int(n0.max()); s0 = torch.tensor(np.stack([np.pad(s, ((0, K - len(s)), (0, 0), (0, 0))) for s in S]), dtype=torch.float32).cuda(); y0 = np.array([CHARS.index(c) for c in C]); Path('data4').mkdir(exist_ok=True)
    for f in FONTS[part::parts]:
        t = time.time(); name = f.split('/')[-1].split('-')[0]; X, ok = glyphs(f, ''.join(C)); u = ok.nonzero()[:, 0]; Z, E = bend(s0[u], n0[u], X[u], stiffness=STIFFNESS); g = (E < 0.045).cpu().numpy(); y = y0[u.cpu().numpy()]
        o = dict(np.load(f'data2/font_{name}.npz')); have = set(o['y'].tolist()); new = g & np.array([v not in have for v in y]); z = torch.nn.functional.interpolate(Z[torch.tensor(new).cuda()].flatten(0, 1).transpose(1, 2), size=16, mode='linear', align_corners=True).transpose(1, 2).view(-1, K, 16, 2).cpu().numpy()
        z = np.pad(z, ((0, 0), (0, o['s'].shape[1] - K), (0, 0), (0, 0))); np.savez_compressed(f'data4/font_{name}.npz', s=np.concatenate([o['s'], z]).astype(np.float32), n=np.concatenate([o['n'], n0[u].cpu().numpy()[new]]), y=np.concatenate([o['y'], y[new]]))
        np.savez_compressed(f'data4/fit_{name}.npz', Z=Z.cpu().numpy(), E=E.cpu().numpy(), y=y, X=X[u].cpu().numpy(), n=n0[u].cpu().numpy()); print(name, 'curvy glyphs', len(u), 'fit now', int(g.sum()), 'new', int(new.sum()), ''.join(CHARS[v] for v in y[new])[:120], '| still not:', ''.join(CHARS[v] for v, k in zip(y, g) if not k and v not in have)[:60], '%.0f s' % (time.time() - t), flush=True)
