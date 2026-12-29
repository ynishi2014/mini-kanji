// node check_lib.mjs <lib/mini-kanji-line.js> <part> <parts>: the published line library itself on out/free_lines.json (python free_export.py lines). Run all parts, then node check_lib.mjs sum <parts>
import fs from 'node:fs'; import path from 'node:path'; import { pathToFileURL } from 'node:url';
const edits = (a, b) => { let p = [...Array(b.length + 1).keys()]; a.forEach((x, i) => { const q = [i + 1]; b.forEach((y, j) => q.push(Math.min(p[j + 1] + 1, q[j] + 1, p[j] + (x != y)))); p = q; }); return p[b.length]; };
const [file, part, parts] = process.argv.slice(2), O = k => `out/lib_lines_${k}.json`;
if (file == 'sum') {
  const all = Array.from({ length: +part }, (_, k) => JSON.parse(fs.readFileSync(O(k)))).flat(), show = (name, v) => { const s = f => v.reduce((a, x) => a + f(x), 0), n = s(x => x.n); console.log(name.padEnd(12), String(v.length).padStart(5), 'lines', String(n).padStart(6), 'characters  right', (100 - 100 * s(x => x.e) / n).toFixed(1) + '%  whole lines', (100 * s(x => +(x.e == 0)) / v.length).toFixed(1) + '%'); };
  for (const k of ['kind', 'gap']) { for (const g of new Set(all.map(x => x[k]))) show(g, all.filter(x => x[k] == g)); console.log(); } show('all', all); const t = all.map(x => x.ms).sort((a, b) => a - b); console.log('ms for a whole line at once: median', t[t.length >> 1].toFixed(0));
} else {
  const { createLineReader } = await import(pathToFileURL(path.resolve(file))), R = createLineReader({ background: false }), T = JSON.parse(fs.readFileSync('out/free_lines.json')).filter((_, i) => i % parts == part), out = [];
  for (const l of T) { const r = await R.read(l.strokes); out.push({ kind: l.kind, gap: l.gap, text: l.text, read: r.text, n: [...l.text].length, e: edits([...l.text], [...r.text]), ms: r.ms }); }
  fs.writeFileSync(O(part), JSON.stringify(out));
}
