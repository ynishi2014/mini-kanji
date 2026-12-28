"""The development writers (or --test) in detail: per kind, limited to the own kind, and the most common mistakes."""
import sys, torch, collections, quant
from data import *
from model import Net
t = 'test_uji' if '--test' in sys.argv else 'dev_uji'; x, y = test(t); mem = lambda c: next((g for g in J['same'] if g[0] == c), c)
for f in [a for a in sys.argv[1:] if a[0] != '-']:
    d = torch.load(f); n = Net(len(CLASSES), **d['cfg']).cuda().eval()
    if d['opt'].get('bits'): quant.fake(n, d['opt']['bits'])
    n.load_state_dict(d['net'])
    with torch.no_grad(): p = torch.cat([n(q).float() for q in x.split(500)])
    print(f, t)
    for k in OFTEN:
        i = torch.tensor([KIND(c) == k for c in CLASSES], device=DEV)[y]
        if not i.any(): continue
        z = torch.tensor([any(KIND(m) == k for m in mem(c)) for c in CLASSES], device=DEV); a = p[i].argmax(1); q = p[i].masked_fill(~z, -1e9); b = q.argmax(1); w = y[i]; five = (p[i].topk(5).indices == w[:, None]).any(1).float().mean()
        C = lambda a: ' '.join(f'{u}{"x%d" % v if v > 1 else ""}' for u, v in collections.Counter(CLASSES[j] + '→' + CLASSES[h] for j, h in zip(w[a != w].tolist(), a[a != w].tolist())).most_common(22))
        print(f'  {k} {len(w)}: everything {100 * (a == w).float().mean():.1f} (five {100 * five:.1f}) {C(a)}\n     own kind only {100 * (b == w).float().mean():.1f} (five {100 * (q.topk(5).indices == w[:, None]).any(1).float().mean():.1f}) {C(b)}')
