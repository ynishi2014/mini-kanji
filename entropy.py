"""Optional lossless storage of the quantized weight buffers.
Static byte-normalized rANS with a 12-bit probability table. Model arithmetic
and the on-disk training format stay unchanged. Decoded once at load time.
"""
from collections import Counter,defaultdict
from functools import lru_cache
import json,struct
import base64
from pathlib import Path

SCALE=4096
LOWER=65536
def intervals(model):
    size=struct.unpack_from('<I',model)[0]
    header=json.loads(model[4:4+size])
    yield 'raw',4+size
    if 'net' in header:
        for layer in header['net']:
            k=layer['k']
            count=k*k*layer['o']*(1 if layer['t']=='d' else layer['i'])
            yield 'half',4*layer['o']
            if layer['n']==4:yield 'conv',(count+1)//2
            else:yield 'raw',count
    else:
        d,h,k=(header[t] for t in ('d','h','k'))
        # The common alphabet has already been removed. Derive its size from
        # the remaining bytes, and verify it exactly with integer arithmetic.
        size=len(model)-(4+size)-4*h-2*d-((k*d*h+1)//2)-((d*h+1)//2)
        assert d%2==0 and size%(4+d//2)==0
        n=size//(4+d//2)
        for key,r,c in [('vocab',n,d),('inside',h,k*d),('back',d,h)]:
            yield 'half',2*r
            yield key,(r*c+1)//2
        yield 'half',2*(h+n)

def frequencies(hist,n):
    # Round exactly to the table size, guaranteeing a positive interval for
    # each observed symbol. Zero counts need no allocated slot.
    total=sum(hist.values())
    ideal=[hist[k]*SCALE/total for k in range(n)]
    f=[max(int(x>0),round(x)) for x in ideal]
    while sum(f)<SCALE:f[max(range(n),key=lambda k:ideal[k]-f[k])]+=1
    while sum(f)>SCALE:f[max((k for k in range(n) if f[k]>1),key=lambda k:f[k]-ideal[k])]-=1
    a=[0]
    for v in f:a.append(a[-1]+v)
    assert a[-1]==SCALE
    return a,f

def encode(data):
    blocks=[]
    counts=defaultdict(Counter)
    i=0
    for key,n in intervals(data):
        b=data[i:i+n]
        assert len(b)==n and 0<n<1<<24
        blocks.append((key,b))
        i+=n
        if key=='half':counts[key].update(b[1::2])
        elif key!='raw':
            counts[key].update(x&15 for x in b)
            counts[key].update(x>>4 for x in b)
    assert i==len(data)
    tables={k:frequencies(h,256 if k=='half' else 16) for k,h in counts.items()}
    body=bytearray()
    state=LOWER
    def add(v):
        nonlocal state
        step=f[v]
        while state >= step*SCALE:
            body.append(state&255)
            state>>=8
        state=(state//step)*SCALE+(state%step)+a[v]
    for key,block in reversed(blocks):
        if key=='raw':
            body.extend(block[::-1])
            code=0
        else:
            a,f=tables[key]
            code=1+list(tables).index(key)
            if key=='half':
                for i in range(len(block)-2,-1,-2):
                    add(block[i+1])
                    body.append(block[i])
            else:
                for x in reversed(block):
                    add(x>>4)
                    add(x&15)
        body.extend(struct.pack('<I',len(block)*256+code)[::-1])
    head=bytearray(struct.pack('<IIB',len(data),state,len(tables)))
    for a,f in tables.values():
        head.extend(struct.pack('<H',len(f)))
        head.extend(struct.pack('<'+'H'*len(f),*f))
    result=bytes(head+body[::-1])
    return result

@lru_cache(maxsize=4)
def pack(payload):
    data=base64.b64decode(payload,validate=True)
    code=encode(data)
    return '!'+base64.b64encode(code).decode('ascii')

def compact(data,full):
    from bundle import unique
    data=data.copy()
    for key in ['/*MODEL*/']+(['/*LM*/'] if full else []):
        data[key]=pack(data[key])
    data['/*CORE*/']=unique(data['/*CORE*/'],
        'const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));',
        Path(__file__).with_name('inflate.js').read_text())
    return data
