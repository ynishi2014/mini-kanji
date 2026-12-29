// mini-kanji: reads one handwritten character. https://github.com/ynishi2014/mini-kanji
// Code: MIT License. Weights: CC BY-SA 4.0, made from KanjiVG and other open data (sources: README).
//   import { createCharReader } from './mini-kanji-char.js';
//   const reader = createCharReader();
//   reader.read(strokes, { frame: [0, 0, 300] })  ->  [{ char: '漢', score: 0.98 }, ...]   up to 8 candidates, best first
// strokes: [[[x, y], [x, y], ...], ...] in the order written, y down. frame (optional): left, top and side of the box written in; tells つ from っ.
// allow (optional): c => true for the characters that may come out, such as c => c >= '0' && c <= '9'
/*CORE*/
/*CHARJS*/
export function createCharReader() {
  const E = engine("/*MODEL*/", "/*WASM*/"), R = charReader({ ...E, same: /*SAME*/, small: /*SMALL*/ });
  return { engine: E.name, read(strokes, { frame, allow } = {}) {
    if (!strokes.length) return []; const [a, b, c, d] = box(strokes), side = Math.max(c - a, d - b, 1e-3) / .8, [x, y, z] = frame || [(a + c - side) / 2, (b + d - side) / 2, side], S = strokes.map(s => s.map(p => [(p[0] - x) / z, (p[1] - y) / z])), r = R.only(R.read(S), allow), p = new Map(); for (const [k, v] of R.cands(r, S, allow)) p.set(k, Math.exp(v)); return R.names(r, S, allow).map(k => ({ char: k, score: p.get(k) ?? 0 }));
  } };
}
