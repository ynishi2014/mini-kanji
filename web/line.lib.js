// mini-kanji: reads handwriting that runs on, without boxes. https://github.com/ynishi2014/mini-kanji
// Code: MIT License. Weights: CC BY-SA 4.0, made from KanjiVG, Wikipedia and other open data (sources: README).
//   import { createLineReader } from './mini-kanji-line.js';
//   const reader = createLineReader();                          works in the background (a Web Worker), so writing never waits
//   const r = await reader.read(strokes, { before: '' });       { text: '東京タワー', chars: [{ char: '東', strokes: [0, 1, ...], box: [x0, y0, x1, y1] }, ...], ms }
//   const o = await reader.others(0);                           [{ text: '束', fixed: [...] }, ...]: other readings of the first character of the last result; read(strokes, { fixed }) keeps the chosen one
// strokes: [[[x, y], [x, y], ...], ...] in the order written, one line from left to right, y down. Call read() after every stroke with the same stroke arrays: only what is new is worked out.
// read() gives null for a line that was overtaken by a newer one before its turn. before (optional): the text that stands in front of the line. reader.close() ends the worker.
/*BACKJS*/
function core() {
/*CORE*/
/*LINEONLY*/
const wasm = "/*WASM*/";
return freeReader({ ...engine("/*MODEL*/", wasm), same: /*SAME*/, small: /*SMALL*/, sizes: /*SIZES*/, geo: from64("/*GEO*/"), lm: lineReader(from64("/*LM*/"),.7,-9,8,from64(wasm)) });
}
export function createLineReader({ background = true } = {}) {
  const R = backReader(`${serve};const FR = (${core})()`, core, !background);
  return { read: (strokes, o) => R.read(strokes, o).then(r => r && { text: r.text, chars: r.chars.map(v => ({ char: v.c, strokes: v.strokes, box: v.box })), ms: r.ms }), others: i => R.others(i), close: () => R.close() };
}
