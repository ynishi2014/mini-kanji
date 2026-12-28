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
