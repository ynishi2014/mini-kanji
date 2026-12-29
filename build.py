"""python build.py model.bin out.html: one self-contained page"""
import base64, json, sys
from pathlib import Path
W = Path(__file__).parent / 'web'; J = json.load(open(W / 'chars.json')); s = (W / 'page.html').read_text(); r = (W / 'reader.js').read_text().split("if (typeof module")[0]
w = (W / 'wasm.js').read_text().split('if (typeof module')[0]
for a, b in (('/*READER*/', r), ('/*WASMJS*/', w), ('/*LINEJS*/', (W / 'lm.js').read_text().split('if (typeof module')[0]), ('/*LM*/', base64.b64encode((W / 'lm.bin').read_bytes()).decode()), ('/*WASM*/', base64.b64encode((W / 'kernel.wasm').read_bytes()).decode()), ('/*MODEL*/', base64.b64encode(Path(sys.argv[1]).read_bytes()).decode()), ('/*SMALL*/', json.dumps(J['small'], ensure_ascii=False)), ('/*SAME*/', json.dumps(J['same'], ensure_ascii=False)), ('<!--CREDITS-->', (W / 'credits.html').read_text())): assert s.count(a) == 1; s = s.replace(a, b)
Path(sys.argv[2]).write_text(s); print(sys.argv[2], len(s.encode()), 'bytes')
