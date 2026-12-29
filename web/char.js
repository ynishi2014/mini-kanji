// One character at a time: what was written in a frame? strokes in frame units (0 to 1, y down).
// charReader({scores, classes, same, small}) -> .read(strokes) -> [[class, probability], ...] best first
//   .names(result, strokes, allow) -> up to 8 characters; size and place tell apart what has the same shape   .cands(...) -> [[character, log-probability], ...] for lm.js
function charReader({ scores, classes: K, same: SAME, small: SMALL }) {
  const any = () => true, mem = c => [...(SAME.find(g => g[0] == c) || c)], place = S => { const [a, b, c, d] = box(S); return { s: Math.max(c - a, d - b), y: (b + d) / 2 }; };
  function read(strokes) { const y = scores(strokes); let m = -1e9, z = 0; for (const v of y) if (v > m) m = v; const e = Array.from(y, v => { v = Math.exp(v - m); z += v; return v; }); return e.map((v, i) => [K[i], v / z]).sort((a, b) => b[1] - a[1]); }
  function only(r, allow = any) { if (allow == any) return r; const q = r.filter(v => mem(v[0]).some(allow)), z = q.reduce((a, v) => a + v[1], 0) || 1; return q.map(v => [v[0], v[1] / z]); }
  function order(c, B) {
    const m = mem(c); if (!B) return m;
    if (c == 'o') return [...(B.s < .25 ? '。oO〇○' : B.s < .5 ? 'oO〇○。' : 'O〇○o。')];
    if (c == 'ー') return [...(B.y > .82 ? '_ー一-' : B.s < .35 ? '-ー一_' : 'ー一-_')];
    if (m.length > 1 && /[a-z]/.test(c) && c != 'l' && B.s >= .5) return [m[1], c, ...m.slice(2)];
    const s = m.flatMap(d => Object.keys(SMALL).filter(k => SMALL[k] == d && 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョ'.includes(k))); return B.s < .45 ? [...s, ...m] : [...m, ...s];
  }
  function dots(S, B) {                                        // one small stroke: punctuation, which the network does not know
    if (S.length != 1 || B.s >= .22) return []; const p = S[0], e = p[p.length - 1], x = e[0] - p[0][0], y = e[1] - p[0][1]; let n = 0; for (let i = 1; i < p.length; i++) n += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (B.s < .05) return [...(B.y > .62 ? '.。、・' : '・.。、')]; if (n > 2.2 * Math.hypot(x, y)) return B.y > .5 ? ['。'] : []; if (Math.abs(y) < .4 * Math.abs(x)) return [...'-ー_・']; if (B.y < .4) return [..."'、,"]; return [...(x * y > 0 ? '、,・' : ',、・')];
  }
  function names(r, S, allow = any) { const B = place(S), o = dots(S, B).filter(allow); for (const [c] of r.slice(0, 8)) o.push(...order(c, B).filter(allow)); return [...new Set(o)].slice(0, 8); }
  function cands(r, S, allow = any) { const B = place(S), o = [], t = Math.log(r[0][1]); dots(S, B).filter(allow).forEach((c, i) => o.push([c, t - .05 * i])); for (const [c, v] of r.slice(0, 12)) order(c, B).filter(allow).forEach((d, i) => o.push([d, Math.log(v) - .05 * i])); const seen = new Set(); return o.filter(([c]) => !seen.has(c) && seen.add(c)); }
  return { read, only, names, cands };
}
if (typeof module != 'undefined') module.exports = { charReader };
