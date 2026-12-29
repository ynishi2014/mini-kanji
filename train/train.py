"""python train.py <name> <seconds> [key=value ...]: train on distorted KanjiVG strokes, test on real handwriting. Saves runs/<name>.pt"""
import copy, json, math, os, sys, time, torch
import torch.nn.functional as F
from data import Train, test, CLASSES, FILES
from model import Net
name, secs = sys.argv[1], float(sys.argv[2]); o = dict(lr=4e-3, b=1024, ink=0, wd=0.02, ls=0.05, seed=0, g=1.0, net='{}', init='', ema=0.999, drop=0.1, bits=0); o.update((k, type(o[k])(v)) for k, v in (a.split('=', 1) for a in sys.argv[3:]))
torch.manual_seed(o['seed']); torch.cuda.set_per_process_memory_fraction(0.33); torch.set_float32_matmul_precision('high'); os.makedirs('runs', exist_ok=True)
D = Train(*FILES); T = {f: test(f) for f in ('dev_omni', 'dev_uji', 'test_tomoe', 'test_native', 'test_learner') if os.path.exists(f'data2/{f}.npz')}; see = (lambda x: x.sum(1, keepdim=True).clamp(max=1)) if o['ink'] else (lambda x: x)
if o['bits']: import quant
cfg = dict(json.loads(o['net']), inputs=1 if o['ink'] else 8, drop=o['drop']); net = Net(len(CLASSES), **cfg).cuda().to(memory_format=torch.channels_last)
if o['init']: net.load_state_dict(torch.load(o['init'])['net'])
if o['bits']: quant.fake(net, o['bits'])
ema = copy.deepcopy(net).eval(); opt = torch.optim.AdamW([{'params': [p for p in net.parameters() if p.ndim > 1], 'weight_decay': o['wd']}, {'params': [p for p in net.parameters() if p.ndim < 2], 'weight_decay': 0}], lr=o['lr'], betas=(0.9, 0.99))
def score(m):
    r = {}
    with torch.no_grad(), torch.autocast('cuda', torch.bfloat16):
        for f, (x, y) in T.items(): t = torch.cat([m(see(q)).topk(5).indices for q in x.split(500)]) == y[:, None]; r[f] = '%.2f/%.2f' % (100 * t[:, 0].float().mean(), 100 * t.any(1).float().mean())
    return r
with torch.autocast('cuda', torch.bfloat16): F.cross_entropy(net(see(D.batch(o['b'])[0]).to(memory_format=torch.channels_last)), D.batch(o['b'])[1]).backward()   # warm up before the clock starts
opt.zero_grad(set_to_none=True); net.load_state_dict(ema.state_dict()); print(name, 'ready', flush=True)
A = [v for v in ema.state_dict().values() if v.is_floating_point()]; Bn = [v for v in net.state_dict().values() if v.is_floating_point()]
t0 = time.time(); n = 0; L = 0; mark = 0.1
while (u := (time.time() - t0) / secs) < 1:
    for q in opt.param_groups: q['lr'] = o['lr'] * min(1, u / 0.05) * (0.5 + 0.5 * math.cos(math.pi * u))
    with torch.no_grad(): x, y = D.batch(o['b'], g=o['g'])
    with torch.autocast('cuda', torch.bfloat16): l = F.cross_entropy(net(see(x).to(memory_format=torch.channels_last)), y, label_smoothing=o['ls'])
    opt.zero_grad(set_to_none=True); l.backward(); torch.nn.utils.clip_grad_norm_(net.parameters(), 5.0); opt.step(); n += 1; L = L * 0.99 + l.detach() * 0.01
    e = min(o['ema'], n / (n + 20))
    with torch.no_grad(): torch._foreach_lerp_(A, Bn, 1 - e)
    if u > mark: print(f'{name} {100 * u:3.0f}% step {n} loss {float(L) / (1 - 0.99 ** n):.3f} top1/top5', score(ema), flush=True); mark += 0.1
torch.save({'net': ema.state_dict(), 'cfg': cfg, 'classes': ''.join(CLASSES), 'opt': o}, f'runs/{name}.pt')
print(f'{name} done: {n} steps, {sum(p.numel() for p in net.parameters())} weights, top1/top5', score(ema), flush=True)
