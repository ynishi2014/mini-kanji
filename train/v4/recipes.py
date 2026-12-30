import os,torch

def adapt(bank,w,plan,sources,sizes):
    import data
    device=w.device
    table=lambda f:torch.tensor([f(c) for c in data.CLASSES],device=device)[bank.y]
    digit=table(lambda c:data.KIND(c)=='digit')
    # Same class frequency, different fractions for PenDigits and UJI.
    origin=torch.repeat_interleave(torch.tensor([{'digits':1,'uji':2,'omni':3,'omnid':3,'latin':4}.get(k,0) for k in sources],device=device),
        torch.tensor(sizes,device=device),output_size=len(w))
    p=origin==1
    u=(origin==2)&digit
    w=w*torch.where(p,plan['pen']/float(os.environ.get('SOURCE_DIGITS',data.FROM['digits'])),1.)
    w=w*torch.where(u,plan['ujid']/float(os.environ.get('SOURCE_UJI',data.FROM['uji'])),1.)
    gain=torch.where(bank.real,torch.where(digit,plan['digit_gain'],torch.where(bank.kana,plan['kana_gain'],plan['letter_gain'])),1.)
    return w,gain

def device_noise(pts,rate):
    # Mix continuous coordinates, integer device coordinates and mild correlated jitter.
    b,k,p,_=pts.shape
    active=torch.rand(b,1,1,1,device=pts.device)<rate
    grid=.004+torch.rand(b,1,1,1,device=pts.device)**2*.025
    v=pts+grid*torch.randn_like(pts)*.20
    return torch.where(active,(v/grid).round()*grid,pts)
