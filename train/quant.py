"""Few-bit weights: fake() trains a network with rounded weights, python quant.py runs/x.pt bits out.bin packs it for the browser (batch norms folded in)."""
import json, struct, sys, torch, numpy as np
from torch import nn
import torch.nn.utils.parametrize as P
def steps(w, bits):                                           # one scale per output channel: the best of a few candidates
    q = 2 ** (bits - 1) - 1; f = w.detach().flatten(1); m = f.abs().amax(1).clamp(min=1e-8); c = torch.linspace(0.45, 1, 12, device=w.device)[:, None] * m / q
    e = ((f[None] / c[..., None]).round().clamp(-q, q) * c[..., None] - f).pow(2).sum(2); return c.gather(0, e.argmin(0, keepdim=True))[0], q
class Round(nn.Module):
    def __init__(s, bits): super().__init__(); s.bits = bits
    def forward(s, w): k, q = steps(w, s.bits); k = k.view(-1, *[1] * (w.ndim - 1)); return w + ((w / k).round().clamp(-q, q) * k - w).detach()
def bits_of(m, bits): return 8 if isinstance(m, nn.Conv2d) and m.groups > 1 or isinstance(m, nn.Conv2d) and m.in_channels <= 8 and m.kernel_size[0] == 3 else bits      # the few depthwise and input weights keep 8 bits
def fake(net, bits):
    for m in net.modules():
        if isinstance(m, (nn.Conv2d, nn.Linear)): P.register_parametrization(m, 'weight', Round(bits_of(m, bits)))
def layers(net):                                              # flat list for reader.js: (module, batch norm, relu, shortcut mark)
    from model import Block
    L = [(net.f[0], net.f[1], 1, 0)]
    for b in net.f[3:]: L += [(b.f[0], b.f[1], 1, int(b.same)), (b.f[3], b.f[4], 1, 0), (b.f[6], b.f[7], 0, 2 * int(b.same))]
    return L + [(net.pool[0], net.pool[1], 1, 0), (net.emb, net.norm, 0, 0), (net.head, None, 0, 0)]
def pack(net, bits, classes, out):
    meta, blob = [], b''
    for m, bn, relu, a in layers(net):
        w = m.parametrizations.weight.original if P.is_parametrized(m) else m.weight; n = bits_of(m, bits); k, q = steps(w, n); W = (w.flatten(1) / k[:, None]).round().clamp(-q, q).to(torch.int8).flatten().cpu().numpy()
        if bn is None: s, b = k, m.bias
        else: g = bn.weight / (bn.running_var + bn.eps).sqrt(); s, b = k * g, bn.bias - bn.running_mean * g
        conv = isinstance(m, nn.Conv2d); dw = conv and m.groups > 1; K = m.kernel_size[0] if conv else 1; meta.append(dict(t='d' if dw else 'p' if K == 1 else 'c', i=m.in_channels if conv else m.in_features, o=m.out_channels if conv else m.out_features, k=K, s=m.stride[0] if conv else 1, r=relu, a=a, n=n, **({'v': 1} if K == 6 else {})))
        if n == 8: data = W.tobytes()
        else: u = (W + 8).astype(np.uint8); u = np.append(u, np.zeros(len(u) % 2, np.uint8)); data = (u[::2] | u[1::2] << 4).tobytes()
        blob += np.stack([s.detach().cpu().numpy(), b.detach().cpu().numpy()]).astype(np.float16).tobytes() + data
    h = json.dumps(dict(net=meta, classes=classes), ensure_ascii=False, separators=(',', ':')).encode(); h += b' ' * (-len(h) % 4); open(out, 'wb').write(struct.pack('<I', len(h)) + h + blob); return 4 + len(h) + len(blob)
if __name__ == '__main__':
    from model import Net
    f, bits, out = sys.argv[1], int(sys.argv[2]), sys.argv[3]; d = torch.load(f); net = Net(len(d['classes']), **d['cfg'])
    if d['opt'].get('bits'): fake(net, d['opt']['bits'])
    net.load_state_dict(d['net']); net.eval(); print(out, pack(net, bits, d['classes'], out), 'bytes')
