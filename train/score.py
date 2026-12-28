"""python score.py runs/a.pt ...: every test set, the most common mistakes, and digits when only digits are allowed."""
import sys, torch, collections
from data import *
from model import Net
for f in [a for a in sys.argv[1:] if a[0] != '-']:
    d = torch.load(f); n = Net(len(CLASSES), **d['cfg']).cuda().eval(); d['opt'].get('bits') and __import__('quant').fake(n, d['opt']['bits']); n.load_state_dict(d['net']); print(f, sum(p.numel() for p in n.parameters()), 'weights')
    for t in ('tomoe', 'native', 'learner', 'digits', 'uji'):
        x, y = test('test_' + t); x = x.sum(1, keepdim=True).clamp(max=1) if d['cfg']['inputs'] == 1 else x
        with torch.no_grad(): p = n(x)
        if '--sub' in sys.argv: i = slice(None, None, dict(tomoe=8, digits=20, uji=9).get(t, 2)); p, y = p[i], y[i]
        k = p.topk(5).indices; a = k[:, 0]; bad = collections.Counter(CLASSES[i] + '→' + CLASSES[j] for i, j in zip(y[a != y].tolist(), a[a != y].tolist()))
        print(f'  {t}: {len(y)} top1 {100 * (a == y).float().mean():.2f} top5 {100 * (k == y[:, None]).any(1).float().mean():.2f}', ' '.join(f'{q}{"x%d" % c if c > 1 else ""}' for q, c in bad.most_common(24)), f'| digits only {100 * (p[:, :10].argmax(1) == y).float().mean():.2f}' if t == 'digits' else '| ' + ', '.join(f'{k} {int((a[i] == y[i]).sum())}/{int(i.sum())} (own kind only {int((p[i].masked_fill(~z, -1e9).argmax(1) == y[i]).sum())})' for k in OFTEN for z in [torch.tensor([any(KIND(m) == k for m in next((g for g in J['same'] if g[0] == c), c)) for c in CLASSES], device=DEV)] for i in [torch.tensor([KIND(c) == k for c in CLASSES], device=DEV)[y]] if i.any()) if t == 'uji' else '')
