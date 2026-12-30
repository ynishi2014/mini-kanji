// Reads one handwritten character from pen strokes. strokes = [[[x, y], ...], ...] in screen units. Same steps as strokes.py and model.py.
const G = 48, M = 40, P = 32, T = 3;
// Suppress a single far sample that immediately returns to the path.
// Only modify private copies. Dash, dot and pen endpoints are preserved.
function suppressJump(q,size){
  const ratio=.13,margin=.56,limit=2.25;
  if(q.length<7 || size<=0)return q;
  const length2=(a,b)=>(a[0]-b[0])**2+(a[1]-b[1])**2;
  const dist2=(ratio*size)**2;
  let out;
  for(let i=2;i+2<q.length;i++){
    const a=q[i-1],p=q[i],b=q[i+1];
    const left=length2(a,p);
    if(left<=dist2)continue;
    const d=Math.min(left,length2(b,p));
    if(d<=dist2||length2(a,b)>margin*margin*d)continue;
    if(d<=limit*limit*Math.max(length2(a,q[i-2]),length2(b,q[i+2])))continue;
    if(!out)out=q.slice();
    out[i]=[(a[0]+b[0])*.5,(a[1]+b[1])*.5];
    i++;
  }
  return out||q;
}

// A word can be much wider than its letters. For a row, use the total
// height and each stroke's own width as the local unit of length.
function penInput(S,line=false,cache){
  if(!S.some(q=>q.length>=7))return S;
  const [x,y,X,Y]=box(S),width=X-x,height=Y-y;
  let out;
  for(let i=0;i<S.length;i++){
    const q=S[i];
    if(q.length<7)continue;
    let unit=Math.max(width,height);
    if(line){
      const [a,,b]=box([q]);
      unit=Math.max(b-a,height);
    }
    // Reuse completed strokes so that freeReader can reuse their scores.
    // A taller letter can change the scale. Recheck when that happens.
    const prev=cache?.get(q);
    const hit=prev && prev.unit===unit && prev.count===q.length;
    const t=hit?prev.t:suppressJump(q,unit);
    if(cache&&!hit)cache.set(q,{unit,count:q.length,t});
    if(t!==q){
      if(!out)out=S.slice();
      out[i]=t;
    }
  }
  return out||S;
}

function resample(p) {
  const d = [0]; for (let i = 1; i < p.length; i++) d.push(d[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
  const L = d[d.length - 1], o = []; let j = 0;
  for (let i = 0; i < P; i++) { const t = L * i / (P - 1); while (j < p.length - 2 && d[j + 1] < t) j++; const a = p[j], b = p[Math.min(j + 1, p.length - 1)], f = L ? Math.min(1, Math.max(0, (t - d[j]) / (d[j + 1] - d[j] || 1))) : 0; o.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); }
  return o;
}
function box(S) { let a = 1e9, b = 1e9, c = -1e9, d = -1e9; for (const s of S) for (const [x, y] of s) { a = Math.min(a, x); c = Math.max(c, x); b = Math.min(b, y); d = Math.max(d, y); } return [a, b, c, d]; }
// Avoid rounding clean corners. A noisy trace has frequent changes
// of direction even after uniform resampling. Cap the contribution of
// each turn so a single sharp corner has little influence.
function steadyPen(S, size) {
  let movement=0, turns=0;
  for(const q of S){
    let u,v;
    for(let i=1;i<q.length;i++){
      const x=q[i][0]-q[i-1][0], y=q[i][1]-q[i-1][1];
      movement+=Math.sqrt(x*x+y*y);
      if(i>1){
        const dx=x-u,dy=y-v;
        turns+=Math.min(.01*size,Math.sqrt(dx*dx+dy*dy));
      }
      u=x; v=y;
    }
  }
  if(turns<=0.13*movement)return S;
  // Never change the endpoints or mutate the user's positions.
  return S.map(q=>q.map((pt,i)=>{
    if(!i||i==q.length-1)return pt;
    const x=((q[i-1][0]+q[i+1][0])*.5-pt[0])*0.6;
    const y=((q[i-1][1]+q[i+1][1])*.5-pt[1])*0.6;
    const t=Math.min(1,0.009*size/(Math.sqrt(x*x+y*y)||1e-20));
    return [pt[0]+t*x,pt[1]+t*y];
  }));
}
// A very short pair of taps or a small closed ring at upper right can
// vanish on the 48x48 grid. Restore their visual weight on the input to
// the classifier only. The displayed ink and stroke ownership are untouched.
function upperMarks(S,x,y,X,Y,size) {
  if(S.length<2 || S.length>7 || Y-y<.45*size || X-x<.22*size)return S;
  const marks=[];
  for(let i=0;i<S.length;i++){
    const q=S[i], [a,b,c,d]=box([q]), w=(c-a)/size,h=(d-b)/size,r=Math.max(w,h);
    if(r>.22)continue;
    const u=((a+c)/2-x)/(X-x),v=((b+d)/2-y)/(Y-y);
    if(u<.40||v>.45)continue;
    let len=0;
    for(let k=1;k<q.length;k++)len+=Math.hypot(q[k][0]-q[k-1][0],q[k][1]-q[k-1][1]);
    const curved=len/size>2.15*r;
    const close=Math.hypot(q[0][0]-q[P-1][0],q[0][1]-q[P-1][1])/size<.57*r;
    const circle=curved && close && r>.042 && Math.min(w,h)>.50*r;
    marks.push({i,r,u,v,a:(a+c)/2,b:(b+d)/2,circle});
  }
  if(!marks.length)return S;
  let out=S;
  for(const p of marks) {
    const {a,b,i,r,u,v,circle}=p;
    let q;
    if(circle && r<0.17 && u>.56 && v<.36){
      const scale=Math.min(2.5,0.17/r);
      q=S[i].map(([x,y])=>[a+(x-a)*scale,b+(y-b)*scale]);
    }else if(!circle && r<0.11 && S.length>=3 && marks.some(z=>{
      if(i===z.i || z.circle)return false;
      if((Math.abs(i-z.i)>1 || z.r>.118))return false;
      if((Math.max(i,z.i)!==S.length-1 || Math.abs(z.r-r)>.065))return false;
      const dx=(a-z.a)/size,dy=(b-z.b)/size;
      if((Math.abs(dx)<Math.max(.072,.72*Math.max(r,z.r)) || marks.some(o=>o.i!==i && o.i!==z.i && !o.circle && Math.min(Math.hypot(o.a-a,o.b-b),Math.hypot(o.a-z.a,o.b-z.b))<.14*size)))return false;
      return Math.abs(dx)>.045 && Math.abs(dx)<.30 && Math.abs(dy)<.24 &&
        (u+z.u)>.99 && (v+z.v)<.69;
    })){
      q=S[i].map((_,j)=>{
        const t=(j/(P-1)-.5)*0.11*size;
        return [a+.92*t,b+t];
      });
    }
    if(q) {
      if(out===S)out=S.slice();
      out[i]=q;
    }
  }
  return out;
}

// Isolated dots can be part of a letter. Consider only tiny contacts that
// lie against an existing long stroke. Do not change the input array.
function cleanContacts(S,x,y,X,Y,size,limit=0.044,near=0.03,many=0.094,protection=1) {
  if(S.length<2)return S;
  const taps=[],body=[];
  for(let i=0;i<S.length;i++){
    const [a,b,c,d]=box([S[i]]);
    const r=Math.max(c-a,d-b)/size;
    if(r<=limit){
      taps.push({i,x:(a+c)/2,y:(b+d)/2});
    }else if(r>.20){
      body.push(i);
    }
  }
  if(!taps.length||!body.length)return S;
  const drop=[];
  for(const t of taps){
    // Keep distinct dots high on the right, unless they form a dense cluster.
    const distance=u=>Math.hypot(t.x-u.x,t.y-u.y)/size;
    const cluster=taps.filter(u=>distance(u)<.145).length;
    if(protection && cluster<3 && t.x>x+.42*(X-x) && t.y<y+.49*(Y-y) &&
       taps.some(u=>distance(u)>.075 && distance(u)<.32 &&
                   u.x>x+.38*(X-x) && u.y<y+.47*(Y-y)))continue;
    const radius=(cluster>=3?many:near)*size;
    const close=body.some(i=>S[i].some(p=>{
      const a=t.x-p[0],b=t.y-p[1];
      return a*a+b*b<radius*radius;
    }));
    if(close)drop.push(t.i);
  }
  return drop.length?S.filter((_,i)=>!drop.includes(i)):S;
}

function maps(strokes,turn=0) {
  const [a0,b0,a1,b1]=box(strokes);
  let S = steadyPen(strokes.map(resample),Math.max(a1-a0,b1-b0)||1), [x0, y0, x1, y1] = box(S); const big = Math.max(x1 - x0, y1 - y0) || 1;
  S = upperMarks(S,x0,y0,x1,y1,big);
  S = cleanContacts(S,x0,y0,x1,y1,big);
  S = S.map(s => { const [a, b, c, d] = box([s]); return Math.max(c - a, d - b) < .04 * big ? s.map((_, i) => { const t = (i / (P - 1) - .5) * .04 * big; return [(a + c) / 2 + t, (b + d) / 2 + t]; }) : s; });      // a tap has no length: make it a short stroke, as prep2.py does
  // Use the same cleaned strokes and tap placement in all views.
  // Canvas coordinates grow downwards. A uniform scale is immaterial.
  if(turn)S=S.map(s=>s.map(([x,y])=>[x+(y-y0)*turn,y-(x-x0)*turn]));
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
  // Only where there is ink: the direction of the pen is not used. All eight inputs get the same picture.
  for (let i = 0, N = G * G; i < N; i++) { let v = 0; for (let d = 0; d < 8; d++) v += r[d * N + i]; v = Math.min(1, v); for (let d = 0; d < 8; d++) r[d * N + i] = v; }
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
