"""Raw downloads -> data/chars.json (the classes), data/strokes.npz (KanjiVG pen strokes, for training), data/test_*.npz (real handwriting, never trained on)."""
import glob, gzip, json, re, zipfile, xml.etree.ElementTree as ET
from pathlib import Path
import numpy as np
from prep_tools import resample, save
R = Path('raw'); D = Path('data'); D.mkdir(exist_ok=True); P = 16                # points per stroke
root = ET.fromstring(gzip.open(R / 'kanjidic2.xml.gz').read())
joyo = sorted(c.findtext('literal') for c in root.iter('character') if (c.findtext('misc/grade') or '0') in '1 2 3 4 5 6 8'.split())
span = lambda a, b: [chr(i) for i in range(ord(a), ord(b) + 1)]
SMALL = dict(zip('ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ', 'あいうえおつやゆよわアイウエオツヤユヨワカケ'))   # same shape as the big one: one class, the program offers both
hira = [c for c in span('ぁ', 'ん') if c not in SMALL and c not in 'ゐゑ']; kata = [c for c in span('ァ', 'ヴ') if c not in SMALL and c not in 'ヰヱ'] + ['ー']
chars = span('0', '9') + hira + kata + joyo
SAME = ['へヘ', 'べベ', 'ぺペ', 'ロ口', 'ニ二', 'カ力', 'エ工', 'タ夕', 'ハ八', 'ー一', 'リり']                             # one drawing, several characters
print(len(joyo), 'joyo,', len(hira), 'hiragana,', len(kata), 'katakana, classes', len(chars))
def svg(path):                                                                    # M m C c S s only, which is all KanjiVG uses
    t = re.findall(r'[A-Za-z]|-?\d*\.?\d+(?:e-?\d+)?', path); i = 0; out = []; cur = np.zeros(2); ctrl = None; cmd = None
    def two():
        nonlocal i; v = np.array([float(t[i]), float(t[i + 1])]); i += 2; return v
    while i < len(t):
        if t[i].isalpha(): cmd = t[i]; i += 1
        o = cur if cmd.islower() else 0
        if cmd in 'Mm': cur = two() + o; out.append(cur); ctrl = None; cmd = 'l' if cmd == 'm' else 'L'
        elif cmd in 'Ll': cur = two() + o; out.append(cur); ctrl = None
        elif cmd in 'CcSs':
            a = two() + o if cmd in 'Cc' else (cur if ctrl is None else 2 * cur - ctrl); b = two() + o; e = two() + o; s = np.linspace(0, 1, 13)[1:, None]
            out += list((1 - s) ** 3 * cur + 3 * (1 - s) ** 2 * s * a + 3 * (1 - s) * s * s * b + s ** 3 * e); cur, ctrl = e, b
        else: raise ValueError(cmd)
    return out
idx = {c: i for i, c in enumerate(chars)}; S, L = [], []
for zf in ('kanjivg-20260714-all.zip',):
    z = zipfile.ZipFile(R / zf)
    for n in sorted(z.namelist()):
        m = re.search(r'([0-9a-f]{5})(?:-(\w+))?\.svg$', n)
        if not m or chr(int(m[1], 16)) not in idx: continue
        if m[2] and re.search('Hyougai|Jinmei|Insatsu', m[2]): continue           # printed-only and non-joyo variants
        st = [resample(svg(q)) for q in re.findall(r'<path[^>]*\sd="([^"]+)"', z.read(n).decode())]
        S.append(np.stack(st) / 109); L.append(idx[chr(int(m[1], 16))])
print('KanjiVG:', len(S), 'drawings, classes without one:', [chars[i] for i in set(range(len(chars))) - set(L)], 'most strokes', max(map(len, S)))
save('strokes.npz', S, L)
def tegaki(e):
    return [resample([(float(p.get('x')), float(p.get('y'))) for p in s.iter('point')], 32) / 1000 for s in e.iter('stroke') if len(list(s.iter('point')))]
S, L = [], []
for e in ET.parse(R / 'tegaki/tegaki-models/data/train/japanese/handwriting-ja.xml').getroot().iter('character'):
    c = (e.findtext('utf8') or '').strip()
    if c in idx and tegaki(e): S.append(np.stack(tegaki(e))); L.append(idx[c])
save('test_tomoe.npz', S, L); print('   classes', len(set(L)))
for who in ('native', 'learner'):
    S, L, skipped = [], [], set()
    for f in sorted(glob.glob(str(R / f'tegaki/tegaki-lab/data/*/japanese-{who}1/s*/*.xml'))):
        e = ET.parse(f).getroot(); c = (e.findtext('utf8') or chr(int(Path(f).stem))).strip()
        if c in idx: S.append(np.stack(tegaki(e))); L.append(idx[c])
        else: skipped.add(c)
    save(f'test_{who}.npz', S, L); print('   classes', len(set(L)), 'not joyo:', ''.join(skipped))
json.dump({'chars': ''.join(chars), 'small': SMALL, 'same': SAME}, open(D / 'chars.json', 'w'), ensure_ascii=False)
