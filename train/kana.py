"""python kana.py [--test] runs/a.pt ...: kana drawn by people who are not in the training data (Omniglot), from all characters and limited to the own script; with half of the lean of prior.py for runs that have not been through it (+)."""
import sys, torch, collections, quant
from data import *
from model import Net
t = 'test_omni' if '--test' in sys.argv else 'dev_omni'; x, y = test(t); mem = lambda c: next((g for g in J['same'] if g[0] == c), c); lean = SHOW.log(); HK = [torch.tensor([any(a <= m <= b for m in mem(c)) for c in CLASSES], device=DEV) for a, b in ('ぁん', 'ァー')]
raw = json.load(open(f'{DATA}/chars.json'))['chars']; h = torch.tensor(['ぁ' <= raw[i] <= 'ん' for i in np.load(f'{DATA}/{t}.npz')['y']], device=DEV)
for f in [a for a in sys.argv[1:] if a[0] != '-']:
    f, plus = f.rstrip('+'), f[-1] == '+'; d = torch.load(f, weights_only=False); n = Net(len(CLASSES), **d['cfg']).cuda().eval(); d['opt'].get('bits') and quant.fake(n, d['opt']['bits']); n.load_state_dict(d['net'])
    with torch.no_grad(): p = torch.cat([n(q).float() for q in x.split(400)]) - (0.5 * lean if plus else 0)
    ok = p.argmax(1) == y; five = (p.topk(5).indices == y[:, None]).any(1); r = [f'{f} {t} {len(y)}: all {100 * ok.float().mean():.1f} (five {100 * five.float().mean():.1f})']
    for nm, sel, z in (('hiragana', h, HK[0]), ('katakana', ~h, HK[1])): r.append(f'{nm} {100 * ok[sel].float().mean():.1f} own {100 * (p[sel].masked_fill(~z, -1e9).argmax(1) == y[sel]).float().mean():.1f}')
    a = p.argmax(1); bad = collections.Counter(CLASSES[i] + '→' + CLASSES[j] for i, j in zip(y[~ok].tolist(), a[~ok].tolist())); print(' | '.join(r), '|', ' '.join(f'{k}{"x%d" % c if c > 1 else ""}' for k, c in bad.most_common(26)), flush=True)
