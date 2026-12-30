import re
import numpy as np
from pathlib import Path
D = Path("data"); P = 16
def resample(p, n=P):
    p = np.asarray(p, float); d = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]
    return np.repeat(p[:1], n, 0) if d[-1] == 0 else np.stack([np.interp(np.linspace(0, d[-1], n), d, p[:, k]) for k in (0, 1)], 1)
def save(name, S, L):
    k = max(map(len, S)); A = np.zeros((len(S), k, S[0].shape[1], 2), np.float32); n = np.array([len(s) for s in S])
    for i, s in enumerate(S): A[i, :len(s)] = s
    np.savez_compressed(D / name, s=A, n=n, y=np.array(L)); print(name, A.shape)

def svg(path):                                                                    # M m C c S s only, which is all KanjiVG uses
    t = re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?', path); i = 0; out = []; cur = np.zeros(2); ctrl = None; cmd = None
    def two():
        nonlocal i; v = np.array([float(t[i]), float(t[i + 1])]); i += 2; return v
    while i < len(t):
        if t[i].isalpha(): cmd = t[i]; i += 1
        o = cur if cmd.islower() else 0
        if cmd in 'Mm': cur = two() + o; out.append(cur); ctrl = None; cmd = 'l' if cmd == 'm' else 'L'
        elif cmd in 'Ll': cur = two() + o; out.append(cur); ctrl = None
        elif cmd in 'CcSs':
            a = two() + o if cmd in 'Cc' else (cur if ctrl is None else 2 * cur - ctrl); b = two() + o; e = two() + o; s = np.linspace(0, 1, 13)[1:, None]
            out += list((1 - s) ** 3 * cur + 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s ** 3 * e); cur, ctrl = e, b
        else: raise ValueError(cmd)
    return out
