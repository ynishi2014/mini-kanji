"""python build.py model.bin page.html [folder for the two libraries]: everything in one file each, weights included"""
import base64, json, sys
from pathlib import Path
W = Path(__file__).parent / 'web'; J = json.load(open(W / 'chars.json')); js = lambda *f: '\n'.join((W / x).read_text().split('if (typeof module')[0].rstrip() for x in f); b64 = lambda f: base64.b64encode(Path(f).read_bytes()).decode(); dump = lambda v: json.dumps(v, ensure_ascii=False, separators=(',', ':'))
D = {'/*MODEL*/': b64(sys.argv[1]), '/*WASM*/': b64(W / 'kernel.wasm'), '/*LM*/': b64(W / 'lm.bin'), '/*GEO*/': b64(W / 'geo.bin'), '/*SMALL*/': dump(J['small']), '/*SAME*/': dump(J['same']), '/*SIZES*/': (W / 'sizes.json').read_text(), '<!--CREDITS-->': (W / 'credits.html').read_text(), '/*CORE*/': js('reader.js', 'wasm.js', 'model.js'), '/*CHARJS*/': js('char.js'), '/*LINEJS*/': js('lm.js', 'line.js', 'back.js'), '/*LINEONLY*/': js('lm.js', 'line.js'), '/*BACKJS*/': js('back.js')}
def fill(s):
    for a, b in D.items(): assert s.count(a) < 2, a; s = s.replace(a, b)
    return s
def put(f, s): Path(f).write_text(s); print(f, len(s.encode()), 'bytes')
put(sys.argv[2], fill((W / 'page.html').read_text()))
if len(sys.argv) > 3: Path(sys.argv[3]).mkdir(exist_ok=True); [put(f'{sys.argv[3]}/mini-kanji-{k}.js', fill((W / f'{k}.lib.js').read_text())) for k in ('char', 'line')]; put(f'{sys.argv[3]}/example.html', (W / 'example.html').read_text())
