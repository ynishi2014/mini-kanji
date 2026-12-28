import json, numpy as np
from data import CHARS, at, first
o = []
for f in ('tomoe', 'native', 'learner', 'digits', 'uji'):
    d = dict(np.load(f'data2/test_{f}.npz')); I = range(0, len(d['y']), dict(tomoe=8, digits=20, uji=9).get(f, 2)); k = lambda i: CHARS[d['y'][i]]
    o.append(dict(name=f, y=[at[first.get(k(i), k(i))] for i in I], s=[np.round(d['s'][i][:d['n'][i]], 4).tolist() for i in I]))
json.dump(o, open('out/test.json', 'w'))
json.dump({q['name']: len(q['y']) for q in o}, __import__('sys').stdout); print()
