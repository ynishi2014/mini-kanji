import torch
from torch import nn
class Block(nn.Module):                                       # expand, depthwise 3 x 3 (or 5 x 5), project; a shortcut where the shape stays
    def __init__(s, i, o, e=2, k=3, stride=1):
        super().__init__(); h = i * e
        s.f = nn.Sequential(nn.Conv2d(i, h, 1, bias=False), nn.BatchNorm2d(h), nn.ReLU(True), nn.Conv2d(h, h, k, stride, k // 2, groups=h, bias=False), nn.BatchNorm2d(h), nn.ReLU(True), nn.Conv2d(h, o, 1, bias=False), nn.BatchNorm2d(o))
        s.same = i == o and stride == 1
    def forward(s, x): return x + s.f(x) if s.same else s.f(x)
class Net(nn.Module):
    def __init__(s, classes, inputs=8, w=(24, 40, 72, 128), depth=(1, 2, 3, 2), emb=112, drop=0.1):
        super().__init__(); L = [nn.Conv2d(inputs, w[0], 3, 2, 1, bias=False), nn.BatchNorm2d(w[0]), nn.ReLU(True)]; i = w[0]      # 48 -> 24
        for n, (o, d) in enumerate(zip(w, depth)):
            for r in range(d): L.append(Block(i, o, 2, 3, 2 if n in (1, 2) and r == 0 else 1)); i = o                          # 24, 12, 6, 6
        s.f = nn.Sequential(*L); s.pool = nn.Sequential(nn.Conv2d(i, i, 6, groups=i, bias=False), nn.BatchNorm2d(i), nn.ReLU(True)); s.drop = nn.Dropout(drop); s.emb = nn.Linear(i, emb, bias=False); s.norm = nn.BatchNorm1d(emb); s.head = nn.Linear(emb, classes)
    def forward(s, x): return s.head(s.norm(s.emb(s.drop(s.pool(s.f(x)).flatten(1)))))
