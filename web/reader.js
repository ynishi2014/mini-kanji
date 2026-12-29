// Reads one handwritten character from pen strokes. strokes = [[[x, y], ...], ...] in screen units. Same steps as strokes.py and model.py.
const G = 48, M = 40, P = 32, T = 3;
function resample(p) {
  const d = [0]; for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = d[d.length - 1], o = []; let j = 0;
  for (let i = 0; i < P; i++) { const t = L * i / (P - 1); while (j < p.length - 2 && d[j + 1] < t) j++; const a = p[j], b = p[Math.min(j + 1, p.length - 1)], f = L ? Math.min(1, Math.max(0, (t - d[j]) / (d[j + 1] - d[j] || 1))) : 0; o.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
  return o;
}
function box(S) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const s of S) for (const [x, y] of s) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return [a, b, c, d]; }
function maps(strokes) {
  let S = strokes.map(resample), [x0, y0, x1, y1] = box(S); const big = Math.max(x1 - x0, y1 - y0) || 1;
  S = S.map(s => { const [a, b, c, d] = box([s]); return Math.max(c - a, d - b) < .04 * big ? s.map((_, i) => { const t = (i / (P - 1) - .5) * .04 * big; return [(a + c) / 2 + t, (b + d) / 2 + t]; }) : s; });      // a tap has no length: make it a short stroke, as prep2.py does
  [x0, y0, x1, y1] = box(S);
  const w = Math.max(x1 - x0, 1e-3), h = Math.max(y1 - y0, 1e-3), L = Math.max(w, h), kx = (w / L) ** 0.75 * M / w, ky = (h / L) ** 0.75 * M / h, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, c = (G - 1) / 2;
  const o = new Float32Array(8 * G * G), add = (d, x, y, v) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, q = d * G * G + j * G + i; o[q] += v * (1 - a) * (1 - b); o[q + 1] += v * a * (1 - b); o[q + G] += v * (1 - a) * b; o[q + G + 1] += v * a * b; }, lim = v => Math.min(G - 1.001, Math.max(0, v));
  for (const s of S) for (let i = 1; i < P; i++) {
    const ax = (s[i - 1][0] - cx) * kx + c, ay = (s[i - 1][1] - cy) * ky + c, dx = (s[i][0] - cx) * kx + c - ax, dy = (s[i][1] - cy) * ky + c - ay, n = Math.hypot(dx, dy); if (!n) continue;
    const g = (Math.atan2(dy, dx) / (Math.PI / 4) + 8) % 8, d = Math.floor(g) % 8, f = g - Math.floor(g);
    for (let t = 0; t < T; t++) { const x = lim(ax + dx * (t + .5) / T), y = lim(ay + dy * (t + .5) / T), v = n / T; add(d, x, y, v * (1 - f)); add((d + 1) % 8, x, y, v * f); }
  }
  const k = [-2, -1, 0, 1, 2].map(i => Math.exp(-i * i / (2 * .75 * .75))), z = k.reduce((a, b) => a + b), t = new Float32Array(8 * G * G), r = new Float32Array(8 * G * G);
  const u = k.map(v => v / z);                                // blur: every point spreads to its neighbours, first sideways, then up and down; empty places cost nothing
  for (let d = 0; d < 8; d++) for (let y = 0; y < G; y++) for (let x = 0, q = (d * G + y) * G; x < G; x++) { const v = o[q + x]; if (v) for (let i = Math.max(-2, -x), e = Math.min(2, G - 1 - x); i <= e; i++) t[q + x + i] += u[i + 2] * v; }
  for (let d = 0; d < 8; d++) for (let y = 0; y < G; y++) for (let x = 0, q = (d * G + y) * G; x < G; x++) { const v = t[q + x]; if (v) for (let i = Math.max(-2, -y), e = Math.min(2, G - 1 - y); i <= e; i++) r[q + x + i * G] += u[i + 2] * v; }
  for (let i = 0; i < r.length; i++) if (r[i]) r[i] = Math.min(1, r[i] * 1.6);
  return r;
}
// Layers: {t:'c' ordinary | 'p' 1x1 | 'd' depthwise, i, o, k, s, r relu, w weights, b biases, a: 1 = keep this input for a shortcut, 2 = add it back}
function run(net, x) {
  let n = G, keep;
  for (const l of net) {
    if (l.a == 1) keep = x;
    const { t, i: I, o: O, k: K, s: S, w: W, b: B } = l;
    if (t == 'p') {
      const N = n * n, y = new Float32Array(O * N);
      for (let o = 0; o < O; o++) { const q = o * N; for (let j = 0; j < N; j++) y[q + j] = B[o]; for (let i = 0; i < I; i++) { const v = W[o * I + i], p = i * N; if (v) for (let j = 0; j < N; j++) y[q + j] += v * x[p + j]; } if (l.r) for (let j = q; j < q + N; j++) if (y[j] < 0) y[j] = 0; }
      x = y;
    } else {
      const h = l.v ? 0 : K >> 1, m = l.v ? 1 : Math.ceil(n / S), y = new Float32Array(O * m * m), dw = t == 'd';
      for (let o = 0; o < O; o++) for (let i = dw ? o : 0; i < (dw ? o + 1 : I); i++) for (let a = 0; a < K; a++) for (let c = 0; c < K; c++) {
        const v = W[(dw ? o : o * I + i) * K * K + a * K + c]; if (!v) continue;
        for (let u = 0; u < m; u++) { const yy = u * S + a - h; if (yy < 0 || yy >= n) continue; const p = (i * n + yy) * n - h + c, q = (o * m + u) * m; for (let e = 0; e < m; e++) { const xx = e * S + c - h; if (xx >= 0 && xx < n) y[q + e] += v * x[p + e * S]; } }
      }
      for (let o = 0; o < O; o++) for (let j = o * m * m; j < (o + 1) * m * m; j++) { y[j] += B[o]; if (l.r && y[j] < 0) y[j] = 0; }
      x = y; n = m;
    }
    if (l.a == 2) for (let j = 0; j < x.length; j++) x[j] += keep[j];
  }
  return x;
}
if (typeof module != 'undefined') module.exports = { resample, box, maps, run };
