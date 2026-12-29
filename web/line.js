// Writing on without boxes: which strokes belong together, and what does the line say? Same steps as free.py.
// freeReader({scores, classes, same, small, sizes, geo, lm}): scores(strokes) -> one number per class; geo = geo.bin; lm = lineReader(bytes) of lm.js
//   .read(strokes, {before, fixed}) -> {text, chars: [{c, strokes, box}], reads}    strokes: in the order written, left to right; before: text already there; fixed: [{strokes, c}] = the user's own choices
//   .others(result, i) -> [{text, fixed}]: other readings of character i, also split in two or joined with its neighbour; pass its fixed to read() to choose one
function freeReader(o) {
  const M = 24, TAU = .3, WMAX = 1.9, LAM = .7, GEO = .5, BEAM = 10, TOP = 16, LIM = o.lim ?? -4.5, FAR = 12, { logp, ID, k: KC } = o.lm;
  const gv = new DataView(o.geo.buffer, o.geo.byteOffset), W = Float32Array.from({ length: o.geo.length >> 1 }, (_, i) => float16(gv.getUint16(2 * i, true))), FULL = Math.log(.95);
  const members = o.classes.map(c => { const g = [...(o.same.find(s => s[0] == c) || c)]; return [...g, ...g.flatMap(d => Object.keys(o.small).filter(s => o.small[s] == d && !'ゎヮ'.includes(s)))]; });
  const ids = new WeakMap(); let next = 0; const id = s => { if (!ids.has(s)) ids.set(s, next++); return ids.get(s); }; const memo = new Map();
  const Y = [new Float64Array(32), new Float64Array(32), new Float64Array(1)];
  function whole(x) {                                          // the geometry net: > 0 = these strokes look like one whole character
    let p = 0; for (let k = 0; k < 3; k++) { const m = k < 2 ? 32 : 1, n = k ? 32 : x.length, y = Y[k], b = p + m * n; for (let i = 0; i < m; i++) y[i] = W[b + i]; for (let j = 0; j < n; j++) { const v = x[j]; if (v) for (let i = 0, q = p + j; i < m; i++, q += n) y[i] += W[q] * v; } if (k < 2) for (let i = 0; i < m; i++) if (y[i] < 0) y[i] = 0; p = b + m; x = y; } return x[0];
  }
  function look(S) {                                           // the best classes of some strokes, as log-probabilities; remembered, because the line is read again after every stroke
    const key = S.map(id).join(); let r = memo.get(key); if (r) return r;
    const y = o.scores(S), t = []; let m = -1e9, z = 0; for (const q of y) if (q > m) m = q; for (const q of y) z += Math.exp(q - m); z = m + Math.log(z);
    for (let i = 0; i < y.length; i++) if (t.length < 8 || y[i] > t[7][0]) { let j = t.length; while (j && t[j - 1][0] < y[i]) j--; t.splice(j, 0, [y[i], i]); if (t.length > 8) t.pop(); }
    r = t.map(([q, i]) => [q - z, i]); if (memo.size > 4000) memo.clear(); memo.set(key, r); reads++; return r;
  }
  let reads = 0;
  function settle(B, H) {                                      // a stroke added later further left (a forgotten dot) goes to the strokes it stands with
    const q = []; let front = -1e9;
    B.forEach((b, i) => {
      if (q.length && front - b[2] > 1.1 * H) { const c = (b[0] + b[2]) / 2; let k = 0, d = 1e9; q.forEach((j, p) => { const v = Math.max(0, B[j][0] - c, c - B[j][2]) + .01 * Math.abs((B[j][0] + B[j][2]) / 2 - c); if (v <= d) { d = v; k = p; } }); q.splice(k + 1, 0, i); } else q.push(i);
      front = Math.max(front, b[2]);
    });
    return q;
  }
  function height(B) {                                         // the size of a character in this line: upper part of the local heights
    const h = B.map(b => { let a = 1e9, c = -1e9; for (const q of B) if (q[0] <= b[2] && q[2] >= b[0]) { a = Math.min(a, q[1]); c = Math.max(c, q[3]); } return Math.max(c - a, .8 * (b[2] - b[0])); }).sort((a, b) => a - b); return Math.max(h[Math.floor(.8 * (h.length - 1) + .5)], 1e-3);
  }
  function marks(w, h, y) {                                    // tiny strokes the network does not know: middle dot, full stop, comma
    const s = Math.max(w, h); if (s > .25) return []; const at = m => -(((y - m) / .18) ** 2) / 2; return s < .12 ? [['・', -.7 + at(0)], ['.', -.7 + at(.4)]] : [[',', -1.5 + at(.42)]];
  }
  function lattice(strokes, fixed = []) {
    const B0 = strokes.map(s => box([s])), H = height(B0), order = settle(B0, H), S = order.map(i => strokes[i]), B = order.map(i => B0[i].map(v => v / H)), n = S.length, L = [], R = [], where = new Map(order.map((i, p) => [i, p]));
    const F = fixed.map(f => { const p = f.strokes.map(i => where.get(i)); return { a: Math.min(...p), b: Math.max(...p) + 1, c: f.c }; }), must = new Set(F.flatMap(f => [f.a, f.b]));
    B.forEach((b, i) => L[i] = Math.max(b[2], i ? L[i - 1] : -1e9)); for (let i = n - 1; i >= 0; i--) R[i] = Math.min(B[i][0], i < n - 1 ? R[i + 1] : 1e9);
    const gap = Array.from({ length: n + 1 }, (_, i) => i && i < n ? R[i] - L[i - 1] : 1), c = gap.flatMap((g, i) => g > -TAU || must.has(i) ? [i] : []), C = c.length - 1;
    const mid = c.slice(1, -1).map(i => Math.min(.6, Math.max(-.3, gap[i]))).sort((a, b) => a - b), med = mid.length ? (mid[mid.length - 1 >> 1] + mid[mid.length >> 1]) / 2 : 0, xc = B.map(b => (b[0] + b[2]) / 2), yc = B.map(b => (b[1] + b[3]) / 2), seg = [];
    for (let a = 0; a < C; a++) {
      const row = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, inner = -.3;
      for (let m = 1; m <= M && a + m <= C; m++) {
        const i = c[a], j = c[a + m]; for (let q = c[a + m - 1]; q < j; q++) { x0 = Math.min(x0, B[q][0]); y0 = Math.min(y0, B[q][1]); x1 = Math.max(x1, B[q][2]); y1 = Math.max(y1, B[q][3]); } if (m > 1) inner = Math.max(inner, gap[c[a + m - 1]]);
        const w = x1 - x0, h = y1 - y0; if (m > 1 && (w > WMAX || j - i > 40)) break;
        const pin = F.filter(f => f.a < j && f.b > i); if (pin.length && !(pin.length == 1 && pin[0].a == i && pin[0].b == j)) continue;
        let s = 0, k = 0; const xm = (x0 + x1) / 2; for (let q = 0; q < n; q++) if (Math.abs(xc[q] - xm) < 2) { s += yc[q]; k++; }
        const b = Math.min(gap[i], .6), f = Math.min(gap[j], .6), y = (y0 + y1) / 2 - s / Math.max(k, 1), wd = Math.max(w, .1);
        const x = [Math.min(w, 3), h, Math.min(j - i, 20) / 10, inner, b, f, med, inner - Math.min(b, f), y, +(a == 0), +(j == n), m / 4, Math.min(Math.max(0, -b) / wd, 1.5), Math.min(Math.max(0, -f) / wd, 1.5), Math.min(1, Math.max(B[j - 1][2] - B[j - 1][0], B[j - 1][3] - B[j - 1][1])), Math.min(.6, Math.max(-1, j - i > 1 ? B[j - 1][0] - Math.max(...B.slice(i, j - 1).map(q => q[2])) : 0)), Math.min(1, Math.max(-1, yc[j - 1] - (y0 + y1) / 2))]; row.push({ a, b: a + m, i, j, x, w, h, y, g: whole([...x, 0, 0, 0]), pin: pin[0] });
      }
      const top = Math.max(...row.map(r => r.g)); seg.push(row.filter(r => r.g > LIM || r.g >= top || r.pin));
    }
    for (const row of seg) for (const r of row) {
      if (r.pin) { r.opts = [[r.pin.c, 0, ID.get(r.pin.c) || 0]]; r.g = 0; continue; }
      const t = look(S.slice(r.i, r.j)), v0 = Math.max(-12, t[0][0]), z = Math.log(Math.max(.02, r.w, r.h)), size = c => -Math.min((((z - (o.sizes[c] ?? FULL)) / .25) ** 2) / 2 + Math.log(.25), 8); r.g = GEO * whole([...r.x, v0 / 4, Math.min(12, t[0][0] - t[1][0]) / 4, 1]);
      const q = t.flatMap(([v, k]) => members[k].map((c, i) => [c, v - .05 * i])).sort((a, b) => b[1] - a[1]).slice(0, TOP); r.opts = q.map(([c, v]) => [c, v + size(c), ID.get(c) || 0]).sort((a, b) => b[1] - a[1]); if (r.j - r.i == 1) for (const [c, v] of marks(r.w, r.h, r.y)) r.opts.push([c, v + 1.4, 0]);
    }
    return { seg, C, order, B: B0 };
  }
  const after = (L, c, prev) => { const i = ID.get(c); return i ? L[i] : L[0] - 1.4 - (/[.,]/.test(c) && !/[0-9A-Za-z]/.test(prev || '') ? 3 : 0); };      // marks the text model does not know count as breaks
  const context = t => { const q = [...t].slice(-KC).map(c => ID.get(c) || 0); while (q.length < KC) q.unshift(0); return q; };
  function search(seg, from, to, before, ban) {                // the best way from cut to cut: shape + whole character? + text model
    const at = Array.from({ length: to + 1 }, () => []), top = new Float64Array(to + 1).fill(-1e9); at[from] = [{ ctx: context(before), s: 0, c: [...before].pop() }];
    for (let a = from; a <= to; a++) {
      const seen = new Set(), keep = []; at[a].sort((x, y) => y.s - x.s);
      for (const h of at[a]) { h.ctx = h.ctx || [...h.up.ctx.slice(1), h.i]; const k = h.ctx.join(); if (seen.has(k)) continue; seen.add(k); keep.push(h); if (keep.length == BEAM) break; }
      at[a] = keep; if (a == to) break;
      for (const h of keep) h.L = logp(h.ctx);
      for (const g of seg[a]) if (g.b <= to && g != ban) { const out = at[g.b]; for (const [c, v, i] of g.opts) for (const h of keep) { const s = h.s + v + g.g + LAM * (i ? h.L[i] : after(h.L, c, h.c)); if (s < top[g.b] - FAR) continue; if (s > top[g.b]) top[g.b] = s; out.push({ s, up: h, g, c, i }); } }      // far behind the best: hopeless
    }
    const r = []; for (let h = at[to][0]; h && h.g; h = h.up) r.unshift(h); return r;
  }
  function read(strokes, { before = '', fixed = [] } = {}) {
    reads = 0; if (!strokes.length) return { text: '', chars: [], reads, strokes, before, fixed }; const q = lattice(strokes, fixed), path = search(q.seg, 0, q.C, before);
    const chars = path.map(({ g, c }) => { const s = q.order.slice(g.i, g.j), b = s.map(i => q.B[i]); return { c, strokes: s, box: [Math.min(...b.map(v => v[0])), Math.min(...b.map(v => v[1])), Math.max(...b.map(v => v[2])), Math.max(...b.map(v => v[3]))], g }; });
    return { text: chars.map(v => v.c).join(''), chars, reads, strokes, before, fixed, q };
  }
  function others(r, i) {
    const { seg, order } = r.q, now = r.chars[i], out = [], T = r.chars.map(v => v.c), pick = g => order.slice(g.i, g.j), add = (from, to, list) => { const text = list.map(v => v.c).join(''); if (text != T.slice(from, to).join('') && !out.some(v => v.text == text && v.from == from && v.to == to)) out.push({ text, from, to, fixed: list }); };
    const fit = c => { const t = [...T]; t[i] = c; let s = 0, ctx = context(r.before + t.slice(0, i).join('')); for (let j = i; j < Math.min(t.length, i + KC + 1); j++) { s += after(logp(ctx), t[j], t[j - 1]); ctx = [...ctx.slice(1), ID.get(t[j]) || 0]; } return s; };
    if (now.g.pin) {                                           // the user's own choice: offer again what there was before it
      const q = read(r.strokes, { before: r.before, fixed: r.fixed.filter(f => !f.strokes.some(s => now.strokes.includes(s))) }), j = q.chars.findIndex(v => v.strokes.includes(now.strokes[0])); add(i, i + 1, [{ strokes: q.chars[j].strokes, c: q.chars[j].c }]); for (const v of others(q, j)) if (v.text != now.c) out.push(v); return out;
    }
    const opts = now.g.opts.map(([c, v]) => [c, v + LAM * fit(c)]).sort((a, b) => b[1] - a[1]).slice(0, 7); for (const [c] of opts) add(i, i + 1, [{ strokes: now.strokes, c }]);
    const split = search(seg, now.g.a, now.g.b, r.before + T.slice(0, i).join(''), now.g); if (split.length > 1) add(i, i + 1, split.map(h => ({ strokes: pick(h.g), c: h.c })));
    for (const [a, b] of [[i, i + 1], [i - 1, i]]) if (a >= 0 && b < T.length) { const g = seg[r.chars[a].g.a].find(q => q.b == r.chars[b].g.b); if (g) add(a, b + 1, [{ strokes: pick(g), c: [...g.opts].sort((x, y) => y[1] - x[1])[0][0] }]); }
    return out;
  }
  return { read, others, name: o.name };
}
if (typeof module != 'undefined') module.exports = { freeReader };
