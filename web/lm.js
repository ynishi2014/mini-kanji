// The small text model (lm_export.py) and reading a whole line with it. lineReader(bytes) -> {logp(context ids) -> Float32Array, best(entries) -> text}
// entries: [{c: [[char, score], ...], fixed: char | null}]; score = the drawing's log-probability for that character
function lineReader(bytes, lam = 0.7, floor = -9, W = 8) {
  const v = new DataView(bytes.buffer, bytes.byteOffset), n = v.getUint32(0, true), H = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n))); let p = 4 + n;
  const f16 = h => { const s = h >> 15 ? -1 : 1, e = h >> 10 & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * f / 1024; };
  const C = [...H.chars], N = C.length + 1, ID = new Map(C.map((c, i) => [c, i + 1])), k = H.k, d = H.d, h = H.h;
  function mat(r, c) { const S = []; for (let i = 0; i < r; i++, p += 2) S.push(f16(v.getUint16(p, true))); const w = new Float32Array(r * c); for (let i = 0; i < r * c; i++) w[i] = S[i / c | 0] * ((bytes[p + (i >> 1)] >> (i & 1 ? 4 : 0) & 15) - 8); p += r * c + 1 >> 1; return w; }
  const vec = m => { const o = new Float32Array(m); for (let i = 0; i < m; i++, p += 2) o[i] = f16(v.getUint16(p, true)); return o; };
  const E = mat(N, d), A = mat(h, k * d), B = mat(d, h), a = vec(h), b = vec(N), memo = new Map();
  function logp(ctx) {                                         // ctx: the last k ids, 0 = start of the line
    const key = ctx.join(','); if (memo.has(key)) return memo.get(key);
    const x = new Float32Array(k * d); ctx.forEach((c, j) => x.set(E.subarray(c * d, c * d + d), j * d));
    const y = new Float32Array(h); for (let i = 0; i < h; i++) { let s = a[i]; for (let j = 0, o = i * k * d; j < k * d; j++) s += A[o + j] * x[j]; y[i] = s > 0 ? s : 0; }
    const z = new Float32Array(d); for (let i = 0; i < d; i++) { let s = 0; for (let j = 0, o = i * h; j < h; j++) s += B[o + j] * y[j]; z[i] = s; }
    const L = new Float32Array(N); let m = -1e30; for (let i = 0; i < N; i++) { let s = b[i]; for (let j = 0, o = i * d; j < d; j++) s += E[o + j] * z[j]; L[i] = s; if (s > m) m = s; }
    let t = 0; for (let i = 0; i < N; i++) t += Math.exp(L[i] - m); const lz = m + Math.log(t); for (let i = 0; i < N; i++) L[i] = Math.max(L[i] - lz, floor);
    if (memo.size > 5000) memo.clear(); memo.set(key, L); return L;
  }
  function best(entries, start = '') {                         // beam search over the whole line; start: text already there
    const c0 = [...Array(k).fill(0), ...[...start].map(c => ID.get(c) || 0)].slice(-k); let beam = [{ ctx: c0, s: 0, out: [] }];
    for (const e of entries) {
      const opts = e.fixed ? [[e.fixed, 0]] : e.c, next = [];
      for (const q of beam) { const L = logp(q.ctx); for (const [c, sc] of opts) { const id = ID.get(c) || 0; next.push({ ctx: [...q.ctx.slice(1), id], s: q.s + sc + lam * (id ? L[id] : floor), out: [...q.out, c] }); } }
      next.sort((x, y) => y.s - x.s); const seen = new Set(); beam = [];
      for (const q of next) { const key = q.ctx.join(','); if (seen.has(key)) continue; seen.add(key); beam.push(q); if (beam.length == W) break; }
    }
    return beam[0].out;
  }
  return { logp, best, ID, k };
}
if (typeof module != 'undefined') module.exports = { lineReader };
