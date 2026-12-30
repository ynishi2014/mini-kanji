"""Export candidate using the original prior and unchanged model format."""
import math
import torch
import quant
from model import Net

torch.set_num_threads(2)

def kind(c):
    if '0' <= c <= '9': return 'digit'
    if 'ぁ' <= c <= 'ー': return 'kana'
    if '一' <= c <= '龥' or c == '𠮟': return 'kanji'
    return 'letter' if c.isascii() and c.isalpha() else 'symbol'

def read_checkpoint(f):
    d = torch.load(f, map_location='cpu', weights_only=True)
    m = Net(len(d['classes']),**d['cfg']).eval()
    if d['opt']['bits']: quant.fake(m, d['opt']['bits'])
    m.load_state_dict(d['net'])
    return m,d

@torch.no_grad()
def correct(net,classes,temperature=1.,adjust=None,per_class=None):
    freq=dict(digit=25, kana=4, letter=6, kanji=1, symbol=4)
    corr = [math.log(freq[k])*.5+(k=='letter')-(adjust or {}).get(k,0.) for k in map(kind,classes)]
    if per_class:
        if set(per_class)-set(classes):raise ValueError('missing labels in checkpoint')
        corr=[u-per_class.get(c,0.) for u,c in zip(corr,classes)]
    net.head.bias.sub_(torch.tensor(corr,device=net.head.bias.device))
    if temperature!=1.:
        net.head.bias.div_(temperature)
        w = net.head.parametrizations.weight.original if hasattr(net.head,'parametrizations') else net.head.weight
        w.div_(temperature)
