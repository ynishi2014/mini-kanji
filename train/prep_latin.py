import numpy as np
import zipfile
import json
from pathlib import Path
from prep_tools import resample

def read():
    z=zipfile.ZipFile('raw/omniglot/strokes_background.zip')
    for f in sorted(z.namelist()):
        if '/Latin/character' not in f or not f.endswith('.txt'): continue
        k=int(f.split('/')[-2].replace('character',''))
        w=int(f[-6:-4])
        strokes=[]
        for segment in z.read(f).decode().split('BREAK'):
            p=[x.split(',') for x in segment.splitlines() if ',' in x]
            if p: strokes.append(resample([(float(q[0])/105,-float(q[1])/105) for q in p],32))
        yield k,w,np.stack(strokes)


def prepare():
    OMNI={2,10,14,1,7,15,3,9,17,5,11,18,6,13,19}
    CH=json.loads(Path('data2/chars.json').read_text())['chars']
    S=[]; W=[]; Y=[]
    for k,w,s in read():
        if w not in OMNI: continue
        side=np.ptp(s,axis=(0,1)).max()
        for stroke in s:
            if np.ptp(stroke,axis=0).max()<.04*side:
                stroke[:]=(stroke.max(0)+stroke.min(0))/2+np.linspace(-.02,.02,len(stroke))[:,None]*side
        S.append(s); W.append(w); Y.append(CH.index(chr(96+k)))
    n=np.array(list(map(len,S)))
    v=np.zeros((len(n),n.max(),32,2),np.float32)
    for a,s in zip(v,S): a[:len(s)]=s
    d=dict(s=v,w=np.array(W),n=n,y=np.array(Y))

    assert len(n)==390
    np.savez_compressed('data2/latin.npz',**d)

if __name__=='__main__':prepare()
