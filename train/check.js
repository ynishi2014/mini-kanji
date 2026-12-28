// node check.js model.bin: the browser code, on the same test strokes
const fs = require('fs'), { maps, run } = require('../web/reader.js'), b = fs.readFileSync(process.argv[2]), src = fs.readFileSync(__dirname + '/../web/page.html', 'utf8');
const f16 = eval(src.match(/f16=(h=>\{.*?\});\n/s)[1]), body = src.match(/function unpack\(\)\{([^]*?return h)\}/)[1].replace(/const b=Uint8Array.*?,v=new DataView\(b\.buffer\)/, 'const v=new DataView(b.buffer,b.byteOffset)');
const H = new Function('b', 'f16', body)(b, f16); let ms = 0, n = 0;
for (const t of JSON.parse(fs.readFileSync(__dirname + '/out/test.json'))) { let r1 = 0, r5 = 0; t.s.forEach((s, i) => { const q = performance.now(), y = run(H.net, maps(s)); ms += performance.now() - q; n++; const v = y[t.y[i]]; let above = 0; for (const u of y) above += u > v; r1 += above == 0; r5 += above < 5; }); console.log(t.name, t.s.length, (100 * r1 / t.s.length).toFixed(2) + '/' + (100 * r5 / t.s.length).toFixed(2)); }
console.log((ms / n).toFixed(1), 'ms each,', b.length, 'bytes');
