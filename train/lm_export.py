"""python lm_export.py runs/lm_x.pt web/lm.bin: the small text model for the page. Weights as in training (4 bits, a scale for every row), biases and scales as float16.
Layout: uint32 header length, JSON {k, d, h, chars}, then for E (characters x d), A (h x k*d), B (d x h): scales (f16 per row), 4-bit values (two per byte, +8); then biases a (h) and b (characters + 1) as f16."""
import sys, json, struct, numpy as np, torch
from nlm import NLM
from ngram import CH
d = torch.load(sys.argv[1]); m = NLM(*d['cfg']); m.load_state_dict(d['net']); k, dd, h, bits = d['cfg']; assert bits == 4
head = json.dumps({'k': k, 'd': dd, 'h': h, 'chars': ''.join(CH)}, ensure_ascii=False).encode(); out = [struct.pack('<I', len(head)), head]
for w in (m.E, m.A, m.B):
    w = w.detach().float(); s32 = (w.abs().amax(1, keepdim=True) / 7).clamp(min=1e-8); q = ((w / s32).round().clamp(-7, 7).to(torch.int8) + 8).numpy().ravel(); s = s32[:, 0].numpy().astype(np.float16)      # the same rounding as nlm.Q
    if len(q) % 2: q = np.r_[q, 8]
    out += [s.tobytes(), (q[0::2] | q[1::2] << 4).astype(np.uint8).tobytes()]
out += [m.a.detach().numpy().astype(np.float16).tobytes(), m.b.detach().numpy().astype(np.float16).tobytes()]; b = b''.join(out); open(sys.argv[2], 'wb').write(b); print(sys.argv[2], len(b), 'bytes')
