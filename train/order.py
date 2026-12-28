"""Does stroke order or direction matter? The test strokes as written, in reverse order, with one random stroke drawn backwards, with all backwards."""
import sys, torch, quant
from data import *
from model import Net
d = torch.load(sys.argv[1]); n = Net(len(CLASSES), **d['cfg']).cuda().eval()
if d['opt'].get('bits'): quant.fake(n, d['opt']['bits'])
n.load_state_dict(d['net']); torch.manual_seed(0)
for t in ('tomoe', 'native', 'learner', 'digits'):
    s, k, y = load('test_' + t); B, K, P, _ = s.shape; on = torch.arange(K, device=DEV)[None] < k[:, None]
    def acc(s, on):
        m = on.float()[..., None].expand(-1, -1, P - 1)
        with torch.no_grad(): return '%.2f' % (100 * torch.cat([n(maps(a, b)).argmax(1) for a, b in zip(s.split(512), m.split(512))]).eq(y).float().mean())
    one = (torch.rand(B, K, device=DEV) * on).argmax(1); w = torch.zeros(B, K, dtype=torch.bool, device=DEV); w[torch.arange(B, device=DEV), one] = True; r = s.flip(2)
    print(t, 'as written', acc(s, on), '| reverse order', acc(s.flip(1), on.flip(1)), '| one stroke backwards', acc(torch.where(w[..., None, None], r, s), on), '| all backwards', acc(r, on))
