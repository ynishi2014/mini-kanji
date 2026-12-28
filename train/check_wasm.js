// node check_wasm.js model.bin: WebAssembly against plain JavaScript on the same test strokes: answers, largest difference, time
const fs = require('fs'), src = fs.readFileSync(__dirname + '/../web/page.html', 'utf8'), b = fs.readFileSync(process.argv[2]);
const { maps, run, wasmNet } = new Function('module', fs.readFileSync(__dirname + '/../web/reader.js', 'utf8').split('if (typeof module')[0] + fs.readFileSync(__dirname + '/../web/wasm.js', 'utf8').split('if (typeof module')[0] + ';return { maps, run, wasmNet }')();
const f16 = eval(src.match(/f16=(h=>\{.*?\});\n/s)[1]), body = src.match(/function unpack\(\)\{([^]*?return h)\}/)[1].replace(/const b=Uint8Array.*?,v=new DataView\(b\.buffer\)/, 'const v=new DataView(b.buffer,b.byteOffset)');
const H = new Function('b', 'f16', body)(b, f16), W = wasmNet(fs.readFileSync(__dirname + '/../web/kernel.wasm'), H.net), top = y => y.indexOf(Math.max(...y));
let t = [0, 0, 0], n = 0, same = 0, d = 0; const X = JSON.parse(fs.readFileSync(__dirname + '/out/test.json')).slice(0, 4).flatMap(g => g.s.filter((_, i) => i % 3 == 0));
for (const s of X.slice(0, 20)) { run(H.net, maps(s)); W(maps(s)); }
for (const s of X) { const a = performance.now(), x = maps(s), c = performance.now(), u = run(H.net, x), e = performance.now(), v = W(x), g = performance.now(); t[0] += c - a; t[1] += e - c; t[2] += g - e; n++; same += top(u) == top(v); for (let i = 0; i < u.length; i++) d = Math.max(d, Math.abs(u[i] - v[i])); }
console.log(`${n} drawings, same answer ${same}, largest score difference ${d.toExponential(1)}; drawing the maps ${(t[0] / n).toFixed(2)} ms, JavaScript ${(t[1] / n).toFixed(2)} ms, WebAssembly ${(t[2] / n).toFixed(2)} ms`);
