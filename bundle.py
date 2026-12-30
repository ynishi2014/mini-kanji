"""Lossless sharing of label strings between the two embedded networks.
The supplied binaries still work on their own.
"""
import base64
import json
from pathlib import Path
import struct

def strip(source,key):
    data=Path(source).read_bytes()
    (n,)=struct.unpack_from('<I',data)
    header=json.loads(data[4:n+4])
    labels=header.pop(key)
    meta=json.dumps(header,ensure_ascii=False,separators=(',',':')).encode()
    packed=struct.pack('<I',len(meta))+meta+data[n+4:]
    return labels,base64.b64encode(packed).decode('ascii')

def unique(s,original,change):
    if s.count(original)!=1:raise ValueError(original)
    return s.replace(original,change)

def share(src,model,language,include_text=True):
    data=src.copy()
    labels,data['/*MODEL*/']=strip(model,'classes')
    core=data['/*CORE*/']
    if include_text:
        all_labels,data['/*LM*/']=strip(language,'chars')
        if len(all_labels)!=len(set(all_labels)):raise ValueError('duplicate LM label')
        bitmap=set(labels)
        skip=[i for i,c in enumerate(all_labels) if c not in bitmap]
        if ''.join(c for c in all_labels if c in bitmap)!=labels:
            raise ValueError('cannot share differently ordered alphabets')
        literal=json.dumps(all_labels,ensure_ascii=False)
        # JS spreads Unicode code points. Keeping the vocabulary in UTF-8 also
        # avoids encoding it again as base64 inside two separate network files.
        core='const alphabet = '+literal+';\n'+core
        value='[...alphabet].filter((c,i) => !'+json.dumps(skip,separators=(',',':'))+'.includes(i))'
        for key in ['/*LINEJS*/','/*LINEONLY*/']:
            data[key]=unique(data[key],'const C = [...H.chars]','const C = [...alphabet]')
    else:
        value='[...'+json.dumps(labels,ensure_ascii=False)+']'
    data['/*CORE*/']=unique(core,'classes: [...h.classes]', 'classes: '+value)
    return data
