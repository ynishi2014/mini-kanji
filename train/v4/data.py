import json, os, numpy as np, torch
from pathlib import Path
DATA = 'data2'
J = json.load(open(f'{DATA}/chars.json')); CHARS = J['chars']; DEV = 'cuda'
first = {c: g[0] for g in J['same'] for c in g}                                   # characters that look the same share one class
CLASSES = [c for c in CHARS if first.get(c, c) == c]; at = {c: i for i, c in enumerate(CLASSES)}; CLASS = torch.tensor([at[first.get(c, c)] for c in CHARS], device=DEV)

def pad(parts):
    k=max(p['s'].shape[1] for p in parts)
    return dict(s=np.concatenate([np.pad(p['s'],((0,0),(0,k-p['s'].shape[1]),(0,0),(0,0))) for p in parts]),
        n=np.concatenate([p['n'] for p in parts]),y=np.concatenate([p['y'] for p in parts]))

def full_uji(root='data2'):
    parts=[dict(np.load(Path(root)/(name+'.npz'))) for name in ['uji','dev_uji']]
    assert [len(p['n']) for p in parts]==[6080,760]
    return pad(parts)

def dataset(name):
    if name=='uji':
        return full_uji(DATA)
    root='data4' if name.startswith('font_') else DATA
    return dict(np.load(Path(root)/(name+'.npz')))

def load(f):
    d = dataset(f)
    return torch.tensor(d['s'], device=DEV), torch.tensor(d['n'], device=DEV), CLASS[torch.tensor(d['y'], device=DEV)]
KIND = lambda c: 'digit' if c in '0123456789' else 'kana' if 'ぁ' <= c <= 'ー' else 'kanji' if '一' <= c <= '龥' or c == '𠮟' else 'letter' if c.isascii() and c.isalpha() else 'symbol'
OFTEN = dict(digit=25, letter=6, kana=float(os.environ.get('KANA', 4)), symbol=4, kanji=1)                       # how often a class is shown; prior.py takes half of the resulting lean off again
SHOW = torch.tensor([float(OFTEN[KIND(c)]) for c in CLASSES], device=DEV)
FROM = dict(strokes=0.3, font=0.7, digits=0.6, uji=0.6, omni=float(os.environ.get('OMNI', 1.2)), omnid=0.35)                           # share of the sources within a class, scaled to those it has

fonts = sorted(f.stem for f in Path('data4').glob('font_*.npz'))
if len(fonts)!=13:
    raise ValueError("Expected 13 font banks from fonts3.py")
FILES = ['strokes','digits','uji','omni','omnid'] + fonts
