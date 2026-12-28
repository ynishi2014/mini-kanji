"""Digits, letters, kana and symbols were shown more often than kanji, so the network leans towards them. Take a part of that lean off the biases. python prior.py runs/in.pt [part runs/out.pt]"""
import sys, math, torch, quant
from data import *
from model import Net
d = torch.load(sys.argv[1]); n = Net(len(CLASSES), **d['cfg']).cuda().eval()
if d['opt'].get('bits'): quant.fake(n, d['opt']['bits'])
n.load_state_dict(d['net']); lean = SHOW.log(); kind = [KIND(c) for c in CLASSES]
if len(sys.argv) > 2:
    n.head.bias.data -= float(sys.argv[2]) * lean + torch.tensor([float(k == 'letter') for k in kind], device=DEV);      # and letters a little further back: 0 and 1 are more common than o and l in Japanese text. Chosen on the development writers and pendigits; no effect within the letter mode
    d['net'] = n.state_dict(); torch.save(d, sys.argv[3]); sys.exit()
T = {t: test(t) for t in ('dev_uji', 'test_tomoe', 'test_native', 'test_learner')}
for a in (0, 0.25, 0.5, 0.75, 1):
    r = []
    for t, (x, y) in T.items():
        with torch.no_grad(): g = (torch.cat([n(q).float() for q in x.split(500)]) - a * lean).argmax(1)
        r.append(f'{t} wrong {int((g != y).sum())} of {len(y)}')
    print(a, ' | '.join(r))
