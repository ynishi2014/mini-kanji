"""UJI pen characters v2 (60 writers, 97 characters, twice each) -> data/uji_all.npz: strokes, counts, code points, writer numbers"""
import re, zipfile, numpy as np
t = zipfile.ZipFile('raw/uji/ujipenchars2.zip').read('ujipenchars2.txt').decode('utf8', 'replace'); S, N, C, W = [], [], [], []
def even(p, k=32):
    p = np.asarray(p, float); d = np.r_[0, np.hypot(*np.diff(p, axis=0).T).cumsum()] if len(p) > 1 else np.zeros(1); u = np.linspace(0, d[-1], k); return np.stack([np.interp(u, d, p[:, 0]), np.interp(u, d, p[:, 1])], 1)
for b in re.split(r'^\s*WORD ', t, flags=re.M)[1:]:
    c, who = b.split('\n', 1)[0].split()[:2]; P = [np.array(m.split(), int).reshape(-1, 2) for m in re.findall(r'POINTS \d+ # ([-\d ]+)', b)]; P = P[:6]; q = np.stack([even(p) for p in P]); lo, hi = q.min((0, 1)), q.max((0, 1)); q = (q - lo) / max((hi - lo).max(), 1)
    s = np.zeros((6, 32, 2), np.float32); s[:len(q)] = q; S.append(s); N.append(len(q)); C.append(ord(c[0])); W.append(int(re.search(r'W(\d+)', who)[1]) + (100 if 'UPV' in who else 0))
np.savez_compressed('data/uji_all.npz', s=np.stack(S), n=np.array(N), c=np.array(C), w=np.array(W)); print(len(S), 'drawings', len(set(W)), 'writers', len(set(C)), 'characters', ''.join(chr(c) for c in sorted(set(C))))
