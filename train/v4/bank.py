"""Training bank with separate controls for sampling a character and its source."""
import os
import torch
import torch.nn.functional as F
import data

def resize(p,points):
    if p.shape[2]==points: return p
    q=F.interpolate(p.flatten(0,1).transpose(1,2),size=points,mode='linear',align_corners=True)
    return q.transpose(1,2).view(len(p),-1,points,2)

class Bank:
    def __init__(self,files,points=16,plan=None):
        examples=[data.load(f) for f in files]
        sources=[f.split('_')[0] for f in files]
        sizes=[len(p[1]) for p in examples]
        self.sizes=sizes
        count=max(p[0].shape[1] for p in examples)
        self.n=torch.cat([p[1] for p in examples])
        self.y=torch.cat([p[2] for p in examples])
        self.s=torch.cat([F.pad(resize(s,points),(0,0,0,0,0,count-s.shape[1])) for s,n,y in examples])
        self.real=torch.repeat_interleave(
            torch.tensor([key not in ('strokes','font') for key in sources],device='cuda'),
            torch.tensor(sizes,device='cuda'),output_size=len(self.n))
        self.kana=torch.tensor([data.KIND(c)=='kana' for c in data.CLASSES],device='cuda')[self.y]
        freq={}
        for k,(_,_,y) in zip(sources,examples):
            freq[k]=freq.get(k,0)+torch.bincount(y,minlength=len(data.CLASSES))
        ratio={**data.FROM}
        for k in ratio:
            ratio[k]=float(os.environ.get('SOURCE_'+k.upper(),ratio[k]))
        w=torch.cat([ratio[k]/freq[k][y] for k,(_,_,y) in zip(sources,examples)])
        if plan:
            from recipes import adapt
            w,self.gain=adapt(self,w,plan,sources,sizes)
        z=torch.zeros(len(data.CLASSES),device='cuda').index_add_(0,self.y,w)
        if not (z>0).all(): raise ValueError('empty training class')
        self.w=(w*(data.SHOW/z)[self.y]).cumsum(0)
