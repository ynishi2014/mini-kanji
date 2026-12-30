import copy
import json
import math
import os
import sys
import time
from pathlib import Path
import torch
import torch.nn.functional as F

torch.set_num_threads(2)
torch.cuda.set_per_process_memory_fraction(float(os.getenv("MEM", ".29")))
torch.set_float32_matmul_precision("high")
import data
import quant
from data import CLASSES, KIND, SHOW, FILES
from model import Net
from strokes import distort, maps

class Sampler:
    def __init__(self, b, plan=None):
        self.plan=plan
        files = FILES.copy()
        if float(os.getenv('LATIN','0')):
            data.FROM['latin'] = float(os.environ['LATIN'])
            files.append('latin')
        from bank import Bank
        self.fine = int(os.getenv('FINE','0'))
        self.gain = float(os.getenv('HUMAN_G','1'))
        self.ink = float(os.getenv('INK','0'))
        d = Bank(files,32 if self.fine else 16,plan)
        # Rebuild sampling weights in double precision, ordering drawings by stroke count.
        order = d.n.argsort()
        mass = d.w.double().diff(prepend=d.w.new_zeros(1).double())[order].clamp_min(0)
        self.w = (mass.cumsum(0) / mass.sum()).float().contiguous()
        self.n = d.n[order]
        self.s = d.s[order]
        self.y = d.y[order]
        self.real = d.real[order]
        if plan: self.gains=d.gain[order]
        self.kana = d.kana[order]
        self.scope = float(os.getenv('SCOPE','1'))
        if self.fine:
            from bank import resize
            self.thin = resize(self.s,16)
        self.b = b
        self.ranges = torch.arange(b, device='cuda', dtype=torch.float32)
        self.groups = []
        for i in range(4):
            end = min(len(order)-1, int(torch.searchsorted(self.w, (i+1)/4, right=True)))
            self.groups.append(max(2, int(self.n[end])))
        print("stroke limits", self.groups, "drawings", len(order))

    def batch(self):
        index = torch.searchsorted(self.w, (self.ranges + torch.rand_like(self.ranges)) / self.b)
        index = index.clamp_max(len(self.w)-1)
        tensors = []
        for k, idx in zip(self.groups, index.chunk(4)):
            fine=self.fine and k<=self.fine
            points=(self.thin if self.fine and not fine else self.s)[idx,:k]
            gain=self.gains[idx,None,None,None] if self.plan else 1.+(self.gain-1.)*self.real[idx,None,None,None]
            style=self.scope+(1.-self.scope)*self.kana[idx]
            pts,mask=distort(points,self.n[idx],g=gain,style_mask=style,fine=fine)
            if self.plan and self.plan.get('device') and fine:
                from recipes import device_noise
                pts=device_noise(pts,self.plan['device'])
            image=maps(pts,mask,samples=3 if fine else 6 )
            if self.ink:
                amount=(torch.rand(len(idx),1,1,1,device='cuda')<self.ink)*.5
                ink=image[:,:8]
                ink=ink+(ink.roll(4,1)-ink)*amount
                image=ink
            tensors.append(image)
        return torch.cat(tensors), self.y[index]

def train(name, steps, plan=None, **kw):
    o = dict(lr=.007, b=768, seed=1, bits=0, drop=.04, wd=.02, ls=.03,
             ema=.999, net='{"w":[16,32,64,112],"depth":[1,2,3,2],"emb":80}', init='')
    for k,v in kw.items(): o[k]=type(o[k])(v)
    print(name, steps, o, 'extra',os.getenv('EXTRA'), 'final',os.getenv('FINAL'))
    torch.manual_seed(o['seed'])
    sampler = Sampler(o['b'],plan)
    cfg = dict(json.loads(o['net']), inputs=8, drop=o['drop'])
    net = Net(len(CLASSES), **cfg).cuda().to(memory_format=torch.channels_last)
    if o['init']:
        d = torch.load(o['init'], map_location='cpu', weights_only=True)
        assert d['classes'] == ''.join(CLASSES)
        net.load_state_dict({k.replace('parametrizations.weight.original','weight'):v for k,v in d['net'].items()})
    if o['bits']: quant.fake(net, o['bits'])
    ema = copy.deepcopy(net).eval().requires_grad_(False)
    lr = torch.tensor(0.,device='cuda')
    opt = torch.optim.AdamW([{'params':[p for p in net.parameters() if p.ndim > 1], 'weight_decay':o['wd']},
                             {'params':[p for p in net.parameters() if p.ndim < 2], 'weight_decay':0}],
                            lr=lr, betas=(.9,.99), capturable=True, fused=True)
    av, live = [[v for v in m.state_dict().values() if v.is_floating_point()] for m in (ema,net)]
    def step():
        opt.zero_grad(set_to_none=True)
        with torch.no_grad(): x,y = sampler.batch()
        with torch.autocast('cuda', torch.bfloat16):
            z = net(x.contiguous(memory_format=torch.channels_last))
            loss = F.cross_entropy(z,y,label_smoothing=o['ls'])
        loss.backward()
        torch.nn.utils.clip_grad_norm_(net.parameters(), 5.)
        opt.step()
        return loss.detach()

    stream = torch.cuda.Stream()
    stream.wait_stream(torch.cuda.current_stream())
    with torch.cuda.stream(stream):
        for _ in range(4): step()
    torch.cuda.current_stream().wait_stream(stream)
    graph = torch.cuda.CUDAGraph()
    with torch.cuda.graph(graph): last_loss = step()
    print('ready, peak allocated %.2f GB' % (torch.cuda.max_memory_allocated()/1e9))
    start = time.monotonic()
    smooth = torch.zeros((),device='cuda')
    for i in range(1,steps+1):
        u=(i-1)/steps
        lr.fill_(o['lr'] * min(1,(u+.0001)/.05) * .5 * (1+math.cos(math.pi*u)))
        graph.replay()
        smooth.lerp_(last_loss, .01)
        if i%4 == 0 or i == steps:
            torch._foreach_lerp_(av,live,1-min(o['ema'], i/(i+20))**4)
        if i==20 or i%max(100,steps//10)==0 or i==steps:
            l = smooth.item() / (1-.99**i)
            elapsed = time.monotonic()-start
            print(f'{name} {i}/{steps} {elapsed:.1f}s {i*o["b"]/elapsed:.0f}/s loss {l:.4f}')
            if not math.isfinite(l): raise ValueError("nonfinite loss")
            if i >= steps//2:
                p = Path('runs') / (name+'.pt')
                torch.save(dict(cfg=cfg, plan=plan, classes=''.join(CLASSES), opt=o, target_steps=steps, steps=i, net=ema.state_dict()),p.with_suffix('.tmp'))
                p.with_suffix('.tmp').replace(p)
    print('finished', name, sum(p.numel() for p in net.parameters()), 'weights')
