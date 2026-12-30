import torch
from torch import nn
class Block(nn.Module):                                       # expand, depthwise 3 x 3 (or 5 x 5), project; a shortcut where the shape stays
    def __init__(s, i, o, e=2, k=3, stride=1):
        super().__init__(); h = i * e
        s.f = nn.Sequential(nn.Conv2d(i, h, 1, bias=False), nn.BatchNorm2d(h), nn.ReLU(True), nn.Conv2d(h, h, k, stride, k // 2, groups=h, bias=False), nn.BatchNorm2d(h), nn.ReLU(True), nn.Conv2d(h, o, 1, bias=False), nn.BatchNorm2d(o))
        s.same = i == o and stride == 1
    def forward(s, x): return x + s.f(x) if s.same else s.f(x)
class Net(nn.Module):
    def __init__(s, classes, inputs=8, w=(24, 40, 72, 128), depth=(1, 2, 3, 2), emb=112, drop=0.1, features='',
                 kernel=(3,3,3,3), expand=(2,2,2,2)):
        super().__init__(); s.features=features; L = [nn.Conv2d(inputs, w[0], 3, 2, 1, bias=False), nn.BatchNorm2d(w[0]), nn.ReLU(True)]; i = w[0]      # 48 -> 24
        if len(w)!=4 or len(depth)!=4 or len(kernel)!=4 or len(expand)!=4:
            raise ValueError('network requires four stages')
        for n, (o, d) in enumerate(zip(w, depth)):
            if kernel[n] not in (3,5) or expand[n] not in (1,2,3,4):
                raise ValueError('unsupported depthwise kernel or expansion')
            for r in range(d):
                stride=2 if n in (1,2) and r==0 else 1
                L.append(Block(i,o,expand[n],kernel[n],stride))
                i=o                          # 24, 12, 6, 6
        s.f = nn.Sequential(*L); s.pool = nn.Sequential(nn.Conv2d(i, i, 6, groups=i, bias=False), nn.BatchNorm2d(i), nn.ReLU(True)); s.drop = nn.Dropout(drop); s.emb = nn.Linear(i, emb, bias=False); s.norm = nn.BatchNorm1d(emb); s.head = nn.Linear(emb, classes)
    def forward(s, x): return s.head(s.norm(s.emb(s.drop(s.pool(s.f(x)).flatten(1)))))
