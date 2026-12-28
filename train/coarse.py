"""The real test strokes with only every fifth of 32 points left, as from a fast mouse, joined by straight lines as reader.js does. (Without the joining, maps() draws dots and the score is meaningless.)"""
import sys, torch
from data import *
from model import Net
for f in sys.argv[1:]:
    d = torch.load(f); n = Net(len(CLASSES), **d['cfg']).cuda().eval()
    if d['opt'].get('bits'): import quant; quant.fake(n, d['opt']['bits'])
    n.load_state_dict(d['net']); r = []
    for t in ('tomoe', 'native', 'learner', 'digits', 'uji'):
        s, k, y = load('test_' + t); q = s[:, :, [0, 5, 10, 15, 20, 25, 31]]; s = torch.cat([(q[:, :, :-1, None] + (q[:, :, 1:, None] - q[:, :, :-1, None]) * (torch.arange(5, device=DEV) / 5)[:, None]).flatten(2, 3), q[:, :, -1:]], 2); m = (torch.arange(s.shape[1], device=DEV)[None] < k[:, None]).float()[..., None].expand(-1, -1, 30)
        with torch.no_grad(): r.append(t + ' %.1f' % (100 * (n(maps(s, m)).argmax(1) == y).float().mean()))
    print(f, 'every fifth point:', ' '.join(r))
