// model.bin (quant.py) -> {classes, net}: the network's layers with their weights as ordinary numbers
function float16(h) { const s = h >> 15 ? -1 : 1, e = h >> 10 & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * f / 1024; }
function unpackModel(b) {
  const v = new DataView(b.buffer, b.byteOffset), n = v.getUint32(0, true), h = JSON.parse(new TextDecoder().decode(b.subarray(4, 4 + n))); let p = 4 + n;
  for (const l of h.net) {
    const S = []; l.b = new Float32Array(l.o); for (let i = 0; i < l.o; i++, p += 2) S.push(float16(v.getUint16(p, true))); for (let i = 0; i < l.o; i++, p += 2) l.b[i] = float16(v.getUint16(p, true));
    const c = (l.t == 'd' ? 1 : l.i) * l.k * l.k, N = c * l.o; l.w = new Float32Array(N); for (let i = 0; i < N; i++) l.w[i] = S[i / c | 0] * (l.n == 8 ? v.getInt8(p + i) : (b[p + (i >> 1)] >> (i & 1 ? 4 : 0) & 15) - 8); p += l.n == 8 ? N : N + 1 >> 1;
  }
  return { classes: [...h.classes], net: h.net };
}
const from64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
// The network sees the finished picture, not the single strokes. When the dot of お is drawn flat it looks like a second bar, as in ま. But the bars of ま and あ cross the long stroke; the dot of お stands free at the upper right
function freeDot(strokes) {
  if (strokes.length < 2) return false;
  const S = strokes.map(resample), L = S.map(s => s.reduce((a, p, i) => i ? a + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0, 0)), m = L.indexOf(Math.max(...L)), [x0, y0, x1, y1] = box(S), H = Math.max(x1 - x0, y1 - y0);
  return S.some((s, i) => { if (i == m) return false; const [a, b, c, d] = box([s]); if (Math.max(c - a, d - b) >= .4 * H || (b + d) / 2 - y0 >= .45 * (y1 - y0)) return false; const at = S[m].filter(p => p[1] > b - .05 * H && p[1] < d + .05 * H).map(p => p[0]); return a > (at.length ? Math.min(...at) : S[m][0][0]) + .02 * H; });
}
function scorer(net, classes) {
  const K = [...classes], o = K.indexOf('お'), near = [K.indexOf('ま'), K.indexOf('あ')];
  return s => { const y = net(maps(s)); let t = 0; for (let i = 1; i < y.length; i++) if (y[i] > y[t]) t = i; if (near.includes(t) && freeDot(s)) y[o] += 3; return y; };
}
function engine(model, wasm) {                                 // base64 texts -> {classes, scores(strokes), name}; old browsers without WebAssembly SIMD still work, only slower
  const h = unpackModel(from64(model)); let net, name = 'WebAssembly'; try { net = wasmNet(from64(wasm), h.net); } catch (e) { name = 'JavaScript'; net = x => run(h.net, x); } return { classes: h.classes, scores: scorer(net, h.classes), name };
}
if (typeof module != 'undefined') module.exports = { float16, unpackModel, freeDot, scorer };
