// Runs the same layers as run() in reader.js, but in WebAssembly. wasmNet(bytes, net) -> function(maps) -> scores
function wasmNet(bytes, net) {
  const X = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports, al = v => v + 15 & ~15; let p = al(X.heap()); const put = [];
  for (const l of net) { l.pw = p; p = al(p + 4 * l.w.length); l.pb = p; p = al(p + 4 * l.b.length); }
  let n = G, big = 8 * G * G; const plan = net.map(l => { const m = l.t == 'p' ? n : l.v ? 1 : Math.ceil(n / l.s), q = [n, m]; n = m; big = Math.max(big, l.o * m * m); return q; });
  const A = [0, 1, 2].map(() => { const q = p; p = al(p + 4 * big); return q; }), need = p - X.memory.buffer.byteLength; if (need > 0) X.memory.grow(Math.ceil(need / 65536)); const F = new Float32Array(X.memory.buffer);
  for (const l of net) { F.set(l.w, l.pw / 4); F.set(l.b, l.pb / 4); }
  return x => {
    F.set(x, A[0] / 4); let a = A[0], b = A[1], c = A[2], keep = 0, N = 0;
    net.forEach((l, i) => {
      const [n, m] = plan[i]; if (l.a == 1) keep = a;
      const to = [a, b, c].find(q => q != a && q != keep);
      if (l.t == 'p') X.point(l.i, l.o, n * n, a, to, l.pw, l.pb, l.r); else X.conv(l.t == 'd' ? 1 : 0, l.i, l.o, l.k, l.s, n, m, l.v ? 0 : l.k >> 1, a, to, l.pw, l.pb, l.r);
      N = l.o * m * m; if (l.a == 2) { X.add(N, to, keep); keep = 0; } a = to; [b, c] = A.filter(q => q != a);
    });
    return F.slice(a / 4, a / 4 + N);
  };
}
if (typeof module != 'undefined') module.exports = { wasmNet };
