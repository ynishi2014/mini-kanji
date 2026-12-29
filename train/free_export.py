"""python free_export.py: the geometry net as 16-bit numbers -> web/geo.bin; test lines of half 1 with what free.py reads -> out/free_lines.json (python free_export.py lines [how many of every kind and spacing])"""
import sys, json, numpy as np, torch
if len(sys.argv) < 2:
    d = torch.load('runs/geo.pt', map_location='cpu'); a = np.concatenate([d[k].numpy().ravel() for k in ('f.0.weight', 'f.0.bias', 'f.2.weight', 'f.2.bias', 'f.4.weight', 'f.4.bias')]).astype(np.float16); a.tofile('../web/geo.bin'); print(len(a), 'numbers', a.nbytes, 'bytes, largest', np.abs(a).max())
else:
    from free_test import *; T, m, rel = testlines(1, int(sys.argv[2]) if len(sys.argv) > 2 else 20); geo = Geo().cuda(); geo.load_state_dict(torch.load('runs/geo.pt')); geo.eval(); Z = recognise(reader(), prune(pack(T), geo)); mu, sd = prior(rel); lm = loadlm('s')
    with torch.no_grad(): G = geo(feats(Z)); R = decode(Z, lm, .7, .5 * G, Z['v'] + sizeterm(Z, mu, sd, 1))
    json.dump([dict(kind=k, gap=s, text=t, py=txt(r), cuts=[[a, b] for _, a, b in r], strokes=[[[round(float(x), 4), round(float(y), 4)] for x, y in q] for q in p]) for (t, p, _), (k, s), r in zip(T, m, R)], open('out/free_lines.json', 'w'), ensure_ascii=False); json.dump({c: round(float(mu[ID[c]]), 3) for c in CH if abs(mu[ID[c]] - np.log(.95)) > 1e-4}, open('../web/sizes.json', 'w'), ensure_ascii=False, separators=(',', ':')); table(Z, m, R, 'python'); print(len(T), 'lines')
