// Compare the strongest internal gap with both outer gaps.
// Bounds around each potential cut come from the neighboring groups of overlapping strokes.
function cutFeatures(B, c, gap, a, m, i, j, w, h, y0, y1) {
  const bounds = (l, r) => {
    let x = Infinity, X = -Infinity, y = Infinity, Y = -Infinity;
    for (; l < r; l++) {
      const z = B[l];
      x = Math.min(x,z[0]); X = Math.max(X,z[2]);
      y = Math.min(y,z[1]); Y = Math.max(Y,z[3]);
    }
    return [x, y, X, Y];
  };
  const side = q => {
    if (!q) return [0, 0, 0, 0];
    const d=q[3]-q[1], cross=Math.min(q[3],y1)-Math.max(q[1],y0);
    return [Math.min(1.5,q[2]-q[0]),Math.min(1.5,d),Math.max(-1,Math.min(1,cross)),Math.min(1,Math.abs(q[3]-y1))];
  };
  const before = a ? bounds(c[a-1],i) : null;
  const after = a+m+1 < c.length ? bounds(j,c[a+m+1]) : null;
  let inside=[0,0,0,0];
  if (m>1) {
    let at=c[a+1];
    for (let p=a+2; p<a+m; p++) if (gap[c[p]]>gap[at]) at=c[p];
    const l=bounds(i,at), r=bounds(at,j);
    inside=[Math.min(1,l[2]-l[0],r[2]-r[0]),Math.min(1.5,l[3]-l[1],r[3]-r[1]),
            Math.max(-1,Math.min(1,Math.min(l[3],r[3])-Math.max(l[1],r[1]))),Math.min(1,Math.abs(r[3]-l[3]))];
  }
  return [...side(before),...side(after),...inside];
}

// Writing on without boxes: which strokes belong together, and what does the line say? Same steps as free.py.
// freeReader({scores, classes, same, small, sizes, geo, lm}): scores(strokes) -> one number per class; geo = geo.bin; lm = lineReader(bytes) of lm.js
//   .read(strokes, {before, fixed}) -> {text, chars: [{c, strokes, box}], reads}    strokes: in the order written, left to right; before: text already there; fixed: [{strokes, c}] = the user's own choices
//   .others(result, i) -> [{text, fixed}]: other readings of character i, also split in two or joined with its neighbour; pass its fixed to read() to choose one
function freeReader(o) {
  const cleanCache=new WeakMap();
  const M = 24, TAU = .3, WMAX = 1.9, LAM = .7, GEO = 0.5, BEAM = 10, TOP = 16, LIM = o.lim ?? -5.5, FAR = 12, { logp, ID, k: KC } = o.lm;
  const gv = new DataView(o.geo.buffer, o.geo.byteOffset), W = Float32Array.from({ length: o.geo.length >> 1 }, (_, i) => float16(gv.getUint16(2 * i, true))), FULL = Math.log(.95);
  const members = o.classes.map(c => { const g = [...(o.same.find(s => s[0] == c) || c)]; return [...g, ...g.flatMap(d => Object.keys(o.small).filter(s => o.small[s] == d))]; });
  const ids = new WeakMap(); let next = 0; const id = s => { if (!ids.has(s)) ids.set(s, next++); return ids.get(s); }; const memo = new Map();
  const Y = [new Float64Array(28), new Float64Array(28), new Float64Array(1)];
  function whole(x,p=0,width=28) {                                          // the geometry net: > 0 = these strokes look like one whole character
    for (let k = 0; k < 3; k++) { const m = k < 2 ? width : 1, n = k ? width : x.length, y = Y[k], b = p + m * n; for (let i = 0; i < m; i++) y[i] = W[b + i]; for (let j = 0; j < n; j++) { const v = x[j]; if (v) for (let i = 0, q = p + j; i < m; i++, q += n) y[i] += W[q] * v; } if (k < 2) for (let i = 0; i < m; i++) if (y[i] < 0) y[i] = 0; p = b + m; x = y; } return x[0];
  }
  function shortKana(c,r){
    const low=Math.max(-.55,Math.min(1,(r.y-.035)/.13));
    const z=Math.max(r.w,r.h);
    // A low but full-height letter is not necessarily small.
    if('ゃゅょゎっッャュョヮ'.includes(c))
      return .88*low-Math.max(0,Math.min(1.35,8*(z-.86)));
    return .88*low;
  }
  function look(S) {                                           // the best classes of some strokes, as log-probabilities; remembered, because the line is read again after every stroke
    const key = S.map(id).join(); let r = memo.get(key); if (r) return r;
    const y = o.scores(S,false), t = []; let m = -1e9, z = 0; for (const q of y) if (q > m) m = q; for (const q of y) z += Math.exp(q - m); z = m + Math.log(z);
    for (let i = 0; i < y.length; i++) if (t.length < 8 || y[i] > t[7][0]) { let j = t.length; while (j && t[j - 1][0] < y[i]) j--; t.splice(j, 0, [y[i], i]); if (t.length > 8) t.pop(); }
    r = t.map(([q, i]) => [q - z, i]); if (memo.size > 4000) memo.clear(); memo.set(key, r); reads++; return r;
  }
  let reads = 0;
// Features of an insertion point for a possible accent, dot or other late stroke.
// Only use the prefix seen so far. Coordinates are expressed in line-height units.
function returnCuts(B,H,q,b,front,accept) {
  const [x,y,X,Y]=b, cx=(x+X)/2, cy=(y+Y)/2;
  const back=(front-X)/H, w=(X-x)/H, h=(Y-y)/H;
  if (q.length<2 || back<.22 || Math.max(w,h)>.55 && back<1.08) return;
  let max=-Infinity, r=Infinity;
  const L=q.map(i=>max=Math.max(max,B[i][2]));
  function side(k,step) {
    let [l,u,r,d]=B[q[k]],n=1;
    while(n<24) {
      k+=step;
      if(k<0||k>=q.length)break;
      const [a,b,c,f]=B[q[k]];
      if(a-r>.085*H||l-c>.085*H||Math.max(c,r)-Math.min(a,l)>1.34*H)break;
      l=Math.min(a,l);r=Math.max(c,r);u=Math.min(b,u);d=Math.max(d,f);n++;
    }
    return [(r-l)/H,(d-u)/H,n/8,(cy-u)/H,(cx-l)/H];
  }
  for(let k=q.length-1;k>0;k--) {
    r=Math.min(r,B[q[k]][0]);
    const margin=(r-cx)/H, delta=(cx-L[k-1])/H;
    if(margin<-.35||margin>1.5||delta< -1.25||delta>.65||margin+delta<-.4)continue;
    const a=B[q[k-1]],z=B[q[k]];
    const f=[Math.min(3,back),w,h,margin,delta,margin+delta,(front-r)/H,
      (cx-a[2])/H,(cy-a[3])/H,(a[2]-a[0])/H,(a[3]-a[1])/H,
      (z[0]-cx)/H,(cy-z[1])/H,(z[2]-z[0])/H,(z[3]-z[1])/H,
      ...side(k-1,-1),...side(k,1)];
    accept(k,f.map(t=>Math.min(3,Math.max(-3,t))));
  }
}

function settle(B,H,check=true) {
  const q=[];
  let front=-1e9;
  B.forEach((b,i)=>{
    const far=front-b[2]>1.1*H;
    let pos=q.length, best=far ? -4 : -1.0;
    if(check) returnCuts(B,H,q,b,front,(k,x)=>{
      const score=whole(x,1765,12);
      if(score>best) {pos=k;best=score;}
    });
    // Longer jumps may be an entirely missing stroke, not a small mark.
    if(far && pos==q.length) {
      const c=(b[0]+b[2])/2;
      let d=Infinity;
      q.forEach((j,k)=>{
        const a=B[j],v=Math.max(0,a[0]-c,c-a[2])+.01*Math.abs((a[0]+a[2])/2-c);
        if(v<=d){pos=k+1;d=v;}
      });
    }
    q.splice(pos,0,i);
    front=Math.max(front,b[2]);
  });
  return q;
}

  function height(B) {                                         // the size of a character in this line: upper part of the local heights
    const h = B.map(b => { let a = 1e9, c = -1e9; for (const q of B) if (q[0] <= b[2] && q[2] >= b[0]) { a = Math.min(a, q[1]); c = Math.max(c, q[3]); } return Math.max(c - a, .8 * (b[2] - b[0])); }).sort((a, b) => a - b); return Math.max(h[Math.floor(.8 * (h.length - 1) + .5)], 1e-3);
  }
// The neighboring long strokes give a baseline, even if a dot is the
// last tap on the canvas. Exclude strokes centered on that tap.
function freeMark(S,B,i,x,w,h) {
  const size=Math.max(w,h);
  if(size>.27 || x[4]<-.05 || x[5]<-.05 || B.length<2)return '';
  const z=B[i],m=(z[0]+z[2])/2;
  let top=Infinity,bottom=-Infinity;
  for(let j=0;j<B.length;j++){
    const b=B[j];
    if(j===i || Math.abs((b[0]+b[2])/2-m)>2.4 ||
       Math.max(b[2]-b[0],b[3]-b[1])<.38)continue;
    top=Math.min(top,b[1]);bottom=Math.max(bottom,b[3]);
  }
  if(bottom-top<.45)return '';
  const y=.5+(z[1]+z[3]-top-bottom)*.5;
  return penMark(S[i],size,y);
}

  function marks(w, h, y) {                                    // tiny strokes the network does not know: middle dot, full stop, comma
    const s = Math.max(w, h); if (s > .25) return []; const at = m => -(((y - m) / .18) ** 2) / 2; return s < .12 ? [['・', -.7 + at(0)], ['.', -.7 + at(.4)]] : [[',', -1.5 + at(.42)]];
  }
  // A confirmed character owns exactly the strokes the user selected. A later
  // pen mark may cross them in the tentative drawing order. Keep each selection
  // together at its median position, preserving the order inside that selection.
  // The page remembers how many strokes were present at confirmation.
  // A user can select a voiced kana first and finish its dots afterwards.
  // Add only new marks when they strongly increase the selected character’s
  // shape probability. Do not move ink between two existing selections.
  function completed(strokes,fixed,before) {
    let plain;
    const used=new Set(fixed.flatMap(f=>f.strokes));
    return fixed.map(f=>{
      if (!Number.isInteger(f.at)||f.at<=0||f.at>=strokes.length) return f;
      const suffix=f.c.normalize('NFD').slice(-1);
      const max=suffix=='\u3099'?2:suffix=='\u309a'||'おむij'.includes(f.c)?1:0;
      if (!max) return f;
      const latin=f.c=='i'||f.c=='j';
      const [x,y,X,Y]=box(f.strokes.map(k=>strokes[k])), size=Math.max(X-x,Y-y);
      function near(k) {
        if(k<f.at||used.has(k)||!size) return false;
        const [a,b,c,d]=box([strokes[k]]);
        if (latin) return Math.max(c-a,d-b)<.92*size && (a+c)/2>x-.55*size &&
          (a+c)/2<X+.72*size && (b+d)/2>y-2.7*size && (b+d)/2<y+.27*size;
        return Math.max(c-a,d-b)<.48*size && (a+c)/2>x+.28*(X-x) && (a+c)/2<X+.74*size &&
          (b+d)/2>y-.65*size && (b+d)/2<y+.58*size;
      }
      const possible=[];
      for(let k=f.at;k<strokes.length&&possible.length<5;k++)if(near(k))possible.push(k);
      if(!possible.length)return f;
      const shape=ids=>{
        const best=look([...f.strokes,...ids].map(k=>strokes[k]));
        return best.find(([,k])=>members[k].includes(f.c))?.[0] ?? -12;
      };
      const current=shape([]);
      if(current>-.8)return f;
      let change, score=-Infinity;
      function test(ids) {
        if (ids.length>1) {
          const [a,b,c,d]=box(ids.map(k=>strokes[k]));
          if(Math.max(c-a,d-b)>.68*size)return;
        }
        const v=shape(ids), rated=v-1.15*(max-ids.length);
        if(v> -2.3 && v>current+.8 && rated>score) {change=ids;score=rated;}
      }
      for(let i=0;i<possible.length;i++){
        test([possible[i]]);
        if(max==2) for(let j=0;j<i;j++)test([possible[j],possible[i]]);
      }
      // Very short strokes can be ambiguous in isolation. If the line
      // reader independently placed these marks, keep its boundaries.
      if(!change || change.length<max) {
        plain=plain||read(strokes,{before}).chars;
        const match=plain.find(h=>f.strokes.every(k=>h.strokes.includes(k)));
        if(match && (match.c==f.c || match.g.opts.some(([c])=>c==f.c))) {
          const ids=match.strokes.filter(k=>!f.strokes.includes(k));
          if(ids.length && ids.length<=max && ids.every(near) && (!change||ids.length>change.length))
            change=ids;
        }
      }
      return change ? {...f,strokes:[...f.strokes,...change]} : f;
    });
  }

  function pinnedOrder(order,fixed) {
    if (!fixed.length) return order;
    const owner=new Map(), at=new Map(order.map((id,i)=>[id,i]));
    for (const {strokes} of fixed) {
      const ranks=strokes.map(k=>at.get(k)).sort((a,b)=>a-b);
      const middle=ranks[(ranks.length-1)>>1];
      for (const k of strokes) owner.set(k,at.get(k)==middle ? strokes : []);
    }
    return order.flatMap(k=>owner.get(k) || [k]);
  }
  function validPins(fixed,n) {
    const used=new Set();
    return fixed.filter(f=>{
      if (!f?.c || !Array.isArray(f.strokes) || !f.strokes.length ||
          new Set(f.strokes).size!=f.strokes.length ||
          f.strokes.some(k=>!Number.isInteger(k)||k<0||k>=n||used.has(k))) return false;
      f.strokes.forEach(k=>used.add(k));
      return true;
    });
  }

  function lattice(strokes, fixed = [], initial=null, single=false) {
    const B0 = strokes.map(s => box([s])), H = height(B0), order = pinnedOrder(initial || settle(B0, H),fixed), S = order.map(i => strokes[i]), B = order.map(i => B0[i].map(v => v / H)), n = S.length, L = [], R = [], where = new Map(order.map((i, p) => [i, p]));
    const F = fixed.map(f => { const p = f.strokes.map(i => where.get(i)); return { a: Math.min(...p), b: Math.max(...p) + 1, c: f.c, n: p.length }; }), must = new Set(F.flatMap(f => [f.a, f.b]));
    // A brief pen lift can split a character near its widest point.
    // Retain the joint candidate when the endpoints touch. The shape
    // model and language model will still score both possibilities.
    const touch=new Uint8Array(n);
    for(let j=1;j<n;j++){
      if(order[j]!==order[j-1]+1)continue;
      const u=S[j-1][S[j-1].length-1],v=S[j][0];
      if(u && v && Math.hypot(u[0]-v[0],u[1]-v[1])<=H*0.072)touch[j]=1;
    }
    function interrupted(r){
      if(r.j-r.i>6 || r.b===r.a+1 || r.x[3]>.10 || r.w>1.72)return false;
      for(let k=r.a+1;k<r.b;k++)if(!touch[c[k]])return false;
      return true;
    }
    const protectedCuts = new Set();
    for (const f of F) for (let i=f.a+1;i<f.b;i++) protectedCuts.add(i);
    B.forEach((b, i) => L[i] = Math.max(b[2], i ? L[i - 1] : -1e9)); for (let i = n - 1; i >= 0; i--) R[i] = Math.min(B[i][0], i < n - 1 ? R[i + 1] : 1e9);
    const gap = Array.from({ length: n + 1 }, (_, i) => i && i < n ? R[i] - L[i - 1] : 1), c = gap.flatMap((g, i) => (g > -TAU && !protectedCuts.has(i)) || must.has(i) ? [i] : []), C = c.length - 1;
    const mid = c.slice(1, -1).map(i => Math.min(.6, Math.max(-.3, gap[i]))).sort((a, b) => a - b), med = mid.length ? (mid[mid.length - 1 >> 1] + mid[mid.length >> 1]) / 2 : 0, xc = B.map(b => (b[0] + b[2]) / 2), yc = B.map(b => (b[1] + b[3]) / 2), seg = [];
    // At least two wide intervals and no later strokes inserted
    // back into an earlier character. Both views preserve fixed cuts.
    const wide=mid.length>=2 && mid[mid.length-2]>0.34 && order.every((j,k)=>j===k);
    const groupScore=wide ? x=>whole(x,2246,28) : whole;
    for (let a = 0; a < C; a++) {
      if(single && a){seg.push([]);continue;}
      const row = []; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, inner = -.3;
      for (let m = 1; m <= M && a + m <= C; m++) {
        const i = c[a], j = c[a + m]; for (let q = c[a + m - 1]; q < j; q++) { x0 = Math.min(x0, B[q][0]); y0 = Math.min(y0, B[q][1]); x1 = Math.max(x1, B[q][2]); y1 = Math.max(y1, B[q][3]); } if (m > 1) inner = Math.max(inner, gap[c[a + m - 1]]);
        const w = x1 - x0, h = y1 - y0; if (m > 1 && (w > (single?2.60:WMAX) || j - i > 40)) break;
        const pin = F.filter(f => f.a < j && f.b > i); if (pin.length && !(pin.length == 1 && pin[0].a == i && pin[0].b == j)) continue;
        let s = 0, k = 0; const xm = (x0 + x1) / 2; for (let q = 0; q < n; q++) if (Math.abs(xc[q] - xm) < 2) { s += yc[q]; k++; }
        const b = Math.min(gap[i], .6), f = Math.min(gap[j], .6), y = (y0 + y1) / 2 - s / Math.max(k, 1), wd = Math.max(w, .1);
        const x = [Math.min(w, 3), h, Math.min(j - i, 20) / 10, inner, b, f, med, inner - Math.min(b, f), y, +(a == 0), +(j == n), m / 4, Math.min(Math.max(0, -b) / wd, 1.5), Math.min(Math.max(0, -f) / wd, 1.5), Math.min(1, Math.max(B[j - 1][2] - B[j - 1][0], B[j - 1][3] - B[j - 1][1])), Math.min(.6, Math.max(-1, j - i > 1 ? B[j - 1][0] - Math.max(...B.slice(i, j - 1).map(q => q[2])) : 0)), Math.min(1, Math.max(-1, yc[j - 1] - (y0 + y1) / 2))]; x.push(...cutFeatures(B,c,gap,a,m,i,j,w,h,y0,y1)); row.push({ a, b: a + m, i, j, x, w, h, y, g: groupScore([...x, 0, 0, 0]), pin: pin[0] });
      }
      const top = Math.max(...row.map(r => r.g)); seg.push(row.filter(r => single ? r.b===C : r.g > LIM || r.g >= top || r.pin || interrupted(r) ||
        (r.j===r.i+1 && r.j<n && Math.max(r.w,r.h)<.12 &&
         r.x[4]>=0 && r.x[5]>=0 && freeMark(S,B,r.i,r.x,r.w,r.h)==='・')));
    }
    const attached=new Set(),punct=[];
    for (const row of seg) for (const r of row) {
      if (r.pin) { r.opts = [[r.pin.c, 0, ID.get(r.pin.c) || 0]]; r.g = 0; continue; }
      const t = look(S.slice(r.i, r.j)), v0 = Math.max(-12, t[0][0]), z = Math.log(Math.max(.02, r.w, r.h)), size = c => -Math.min((((z - (o.sizes[c] ?? FULL)) / .25) ** 2) / 2 + Math.log(.25), 8); r.peak=v0; r.gap=Math.min(16,t[0][0]-t[1][0]); r.g = 1.0 + GEO * groupScore([...r.x, v0 / 4, Math.min(12, t[0][0] - t[1][0]) / 4, 1]);
      // A short low stroke could belong to a multi-stroke letter.
      if(r.j-r.i>1 && ((v0>-.65 && '!?%:;ij'.includes(members[t[0][1]][0])) ||
         (r.h<.5 && v0>-.2 && r.g>2 && r.j-r.i===2)))
        for(let k=r.i;k<r.j;k++)attached.add(k);
      const q = t.flatMap(([v, k]) => members[k].map((c, i) => [c, v - .05 * i])).sort((a, b) => b[1] - a[1]).slice(0, TOP); const hint=letterHint(S.slice(r.i,r.j)); const ri=members[t[0][1]][0]==='リ' && riTurn(S.slice(r.i,r.j));
      r.opts = q.map(([c,v])=>[c,v+size(c)+(o.small[c]?shortKana(c,r):0)+(ri&&c==='り'?2.25:0)+(letterEvidence.has(c)?0.85*Math.log(2/(1+Math.exp(-hint(c,Math.max(r.w,r.h),0.83,0)))):0),ID.get(c)||0]).sort((a, b) => b[1] - a[1]); 
      if(r.i===0 && r.j<=5)initialPen(r.opts,hint);
      if(r.opts.some(q=>q[0]===']') && squareEnds(S.slice(r.i,r.j)))r.bars=true;
      const sign=members[t[0][1]][0];
      if(Math.max(r.h,r.w)>.20 && r.j-r.i<=3){
        r.op=penOperator(S.slice(r.i,r.j),sign,Math.exp(v0));
        if(r.op==='-' && Math.abs(r.y)<.27){
          const opt=r.opts.find(q=>q[0]==='-');
          if(opt)opt[1]=Math.max(opt[1],v0+1.13-.5*((z-Math.log(.62))/.43)**2);
        }
      }
      if(r.h>.22 && Math.min(r.x[4],r.x[5])>0 && ':;!?'.includes(sign)){
        const strength=penSign(S.slice(r.i,r.j),sign,Math.exp(v0));
        const opt=r.opts.find(q=>q[0]===sign);
        if(strength && opt){
          if(sign===':' || sign===';'){
            const z=Math.log(Math.max(r.h,r.w));
            const compact=v0+1.25-.5*((z-Math.log(.50))/.33)**2;
            opt[1]+=strength*Math.max(0,compact-opt[1]);
          }
          opt[1]+=strength*2.45;
        }
      }
      if (r.j-r.i==1) {
        for(const [c,v] of marks(r.w,r.h,r.y))r.opts.push([c,v+1.4,0]);
        let p=freeMark(S,B,r.i,r.x,r.w,r.h);
        if(!p && r.peak>-.65 && r.opts[0][0]==='、' && Math.max(r.w,r.h)<=.35 &&
           freeMark(S,B,r.i,r.x,Math.min(r.w,.27),Math.min(r.h,.27))==='、')p='、';
        if(p)punct.push([r,p]);
      }
    }
    for(const [r,p] of punct)if(!attached.has(r.i)){
      const id=ID.get(p)||0;
      // A detached short comma should not overlap a neighboring glyph.
      if(p==='、' && (r.x[4]<0 || r.x[5]<0))continue;
      let sc=2.1;
      if(p==='・'){
        // A late tap after the last character has no right-hand
        // context yet. Wait until that evidence is available.
        if(r.b===C || order[r.i]===n-1)continue;
        // A second nearby contact is common for a voicing mark.
        const z=B[r.i],nearby=k=>{
          const u=B[k];
          return u && Math.max(u[2]-u[0],u[3]-u[1])<.17 &&
            Math.hypot(u[0]+u[2]-z[0]-z[2],u[1]+u[3]-z[1]-z[3])<.56;
        };
        if(nearby(r.i-1) || nearby(r.i+1))continue;
        sc=r.x[4]>=0.03 && r.x[5]>=0.03 && order[r.i]===r.i?6.25:1;
      }else if(!id || (p==='。' && Math.max(r.w,r.h)<.12)){
        // A decimal point or comma should touch a plausible number or
        // Latin letter in the lattice of alternative segmentations.
        let supported=false;
        for(let k=Math.max(0,r.a-M);k<=r.b && k<C && !supported;k++)
          for(const g of seg[k])if((g.b===r.a || k===r.b) &&
              (g.pin || g.peak>-.9) && /[0-9A-Za-z]/.test(g.opts[0][0])){
            supported=true;break;
          }
        if(!id){
          if(!supported)continue;
          sc=4.8;
        }else if(supported){
          const point=r.opts.find(t=>t[0]==='.');
          if(point)point[1]=Math.max(point[1],3.5);
          else r.opts.push(['.',3.5,0]);
        }
      }

      const vv=r.opts.find(t=>t[0]===p);
      if(vv)vv[1]=Math.max(vv[1],sc);
      else r.opts.push([p,sc,id]);
    }
    return { seg, C, order, B: B0, H };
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
      for (const g of seg[a]) if (g.b <= to && g != ban) { const out = at[g.b]; for (const [c, v, i] of g.opts) for (const h of keep) { const credit=g.op?o.lm.opHint(h.L,c,i,g.op):0;
        const back=h.due && !(c>='0' && c<='9')?h.due:0;
        const s = h.s + v + g.g + credit - back + (h.L.loanEnd && c==='へ' && g.b===to && !g.pin?1.13:0) + (i===h.L.mate && !g.pin?o.lm.bracketHint(h.L,c===']'&&g.bars?0:g.peak+v-g.opts[0][1]):0) + (c===')' && !g.pin && g.opts[0][0]===c ? o.lm.listItem(h.ctx,g.peak):0) + (c==='.'?o.lm.again(h.ctx):0) + LAM * (i ? h.L[i] : after(h.L, c, h.c)); if (s < top[g.b] - FAR) continue; if (s > top[g.b]) top[g.b] = s; out.push({ s, up: h, g, c, i, due:c===g.op?credit:0 }); } }      // far behind the best: hopeless
    }
    const r = []; for (let h = at[to][0]; h && h.g; h = h.up) r.unshift(h); return r;
  }
  // If the pen returned to an earlier letter, count matching late
  // voicing marks as evidence along with the shape and the language.
  function returnBonus({order,B,H},path) {
    if(H<=0)return 0;
    let score=0;
    for(const {c,g} of path) {
      if(g.pin)continue;
      const end=c.normalize('NFD').slice(-1);
      const count=end==='\u3099'?2:end==='\u309a'?1:0;
      if(!count || g.j-g.i<=count)continue;
      const ids=order.slice(g.i,g.j-count),marks=order.slice(g.j-count,g.j);
      const start=marks[0],last=Math.max(...ids);
      if(start<=last+1 || count===2 && marks[1]!==start+1)continue;
      let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity;
      for(const j of ids) {
        const a=B[j];
        l=Math.min(l,a[0]);t=Math.min(t,a[1]);r=Math.max(r,a[2]);b=Math.max(b,a[3]);
      }
      let near=Infinity,front=-Infinity;
      for(let j=last+1;j<start;j++) {
        near=Math.min(near,B[j][0]);front=Math.max(front,B[j][2]);
      }
      const x=Math.min(...marks.map(j=>B[j][0])),y=Math.min(...marks.map(j=>B[j][1]));
      const X=Math.max(...marks.map(j=>B[j][2])),Y=Math.max(...marks.map(j=>B[j][3]));
      const size=Math.max(b-t,r-l);
      if(size<.16*H || front-X<.18*H || Math.max(X-x,Y-y)>.62*H)continue;
      const u=(x+X)/2,v=(y+Y)/2;
      if(u>l+.32*(r-l) && u<r+.72*size && v<t+.60*size && v>t-.72*size) {
        score+=near-X>.025*H && X-x<=.55*H && Y-y<=.42*H ? 6 : 3;
      }
    }
    return score;
  }

  // A wide single letter may look like two complete shapes separated by
  // whitespace. Reconsider it only on a fresh canvas with no pinned text.
  // Compare the winner and runner-up among different visual classes,
  // including the strongest of the separated groups.
  function oneLetter(strokes,q,path) {
    if(path.length<2 || path.length>3 || q.C>M || strokes.length>40)return path;
    const [l,t,r,b]=box(strokes);
    if(r-l>2.60*q.H || b-t>=3*q.H)return path;
    // Two well-recognized letters of comparable height normally belong
    // apart. A diacritic or a dot can be much shorter than its base.
    const short=path.some(o=>o.g.h*q.H<0.45*(b-t));
    if(!short && path.reduce((a,o)=>a+o.g.peak,0)>=-0.8*path.length)return path;
    // Preserve a small low or leading mark as punctuation. An upper
    // right mark can be part of a kana. A narrow vertical stroke with
    // a dot directly underneath it may be an exclamation mark.
    for(const {g} of path)if(Math.max(g.h,g.w)*q.H<.30*(b-t)){
      const [x,y,X,Y]=box(q.order.slice(g.i,g.j).map(i=>strokes[i]));
      if(x+X>l+r && y+Y<2*t+.75*(b-t))continue;
      if(r-l<.20*(b-t) && y+Y>2*t+1.4*(b-t))continue;
      return path;
    }
    const found=q.seg[0].find(g=>g.b===q.C);
    const all=found||lattice(strokes,[],q.order,true).seg[0]?.[0];
    if(!all || all.gap<2 || all.peak<=-.32)return path;
    const only=Array.from({length:q.C},(_,i)=>i?[]:[all]);
    const whole=search(only,0,q.C,'');
    if(!whole.length)return path;
    const loss=path[path.length-1].s-whole[0].s;
    const next=Math.max(...path.map(h=>h.g.gap));
    if(2*all.gap-next-loss<=5.0)return path;
    if(!found)q.seg[0].push(all);
    return whole;
  }

  function read(strokes, { before = '', fixed = [] } = {}) {
    reads = 0; if (!strokes.length) return { text: '', chars: [], reads, strokes, before, fixed };
    const rawInk=strokes;
    strokes=penInput(strokes,true,cleanCache);
    if (fixed.length) fixed=completed(strokes,validPins(fixed,strokes.length),before);
    let q = lattice(strokes,fixed), path = search(q.seg,0,q.C,before);
    // Preserve the ordinary reading when the alternative placement does not
    // improve the evidence for the line. Share already evaluated glyphs.
    if (q.order.some((j,i)=>i!=j)) {
      const initial=settle(q.B,q.H,false);
      if (initial.some((j,i)=>j!=q.order[i])) {
        const alt=lattice(strokes,fixed,initial), route=search(alt.seg,0,alt.C,before);
        const quality=path=>{
          if(!path.length || path.filter(h=>h.g.pin).length!=fixed.length)return -Infinity;
          for(const h of path)if(h.g.pin && h.g.j-h.g.i!=h.g.pin.n)return -Infinity;
          return path[path.length-1].s;
        };
        if (quality(route)+returnBonus(alt,route)>=quality(path)+returnBonus(q,path)) {q=alt;path=route;}
      }
    }

    if(!before && !fixed.length)path=oneLetter(strokes,q,path);
    if(path.length>=3 && path.length<=25){
      const text=path.map(h=>h.c),ctx=path.map(h=>({c:h.g.opts,fixed:h.g.pin,extent:Math.max(h.g.w,h.g.h)}));
      const next=o.lm.reconsider(text,ctx,before);
      if(next!==text)for(let i=0;i<path.length;i++)path[i].c=next[i];
    }
    const chars = path.map(({ g, c }) => { const s = q.order.slice(g.i, g.j), b = s.map(i => q.B[i]); return { c, strokes: s, box: [Math.min(...b.map(v => v[0])), Math.min(...b.map(v => v[1])), Math.max(...b.map(v => v[2])), Math.max(...b.map(v => v[3]))], g }; });
    return { text: chars.map(v => v.c).join(''), chars, reads, strokes:rawInk, before, fixed, q };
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
    // Fill empty slots in the correction menu. Keep every existing option
    // (including split and merge). This never enters automatic decoding.
    const paired=new Set();
    const suggest=c=>{
      if(out.length<10 && ID.has(c))add(i,i+1,[{c,strokes:now.strokes}]);
    };
    const partner=c=>{ if(c!=now.c) {paired.add(c);suggest(c);} };
    const c=now.c, base=c.normalize('NFD')[0];
    if (/[ぁ-んァ-ヶ]/.test(c)) {
      for (const mark of ['', '\u3099', '\u309a']) partner((base+mark).normalize('NFC'));
      if(o.small[c]) {
        partner(o.small[c]);
        partner((o.small[c]+'\u3099').normalize('NFC'));
      }
      else for(const [small,large] of Object.entries(o.small))if(large==c)partner(small);
    }
    if (/[a-zA-Z]/.test(c)) {
      partner(c.toLowerCase());partner(c.toUpperCase());
    }
    if ('oO0〇'.includes(c)) for(const v of '0oO〇')partner(v);
    if ('lI1'.includes(c)) for(const v of '1lIi')partner(v);
    const neighbors=T.slice(Math.max(i-2,0),i+3).join('');
    const latin=/[a-zA-Z]/.test(neighbors);
    if (latin && now.strokes.length==1 && now.g.h<1.05 && now.g.w<.96) {
      suggest('i');
      if(now.g.w<.46 && now.g.h>.75) suggest('j');
    }
    // Keep the first three suggestions stable, then group the other
    // readings of the same letter or kana ahead of unrelated shapes.
    if (paired.size && out.length>3) {
      const tail=out.splice(3);
      tail.sort((a,b)=>Number(paired.has(b.text))-Number(paired.has(a.text)));
      out.push(...tail);
    }
    // Reconsider the cut between two neighbors. The default split and
    // merge operations only change how many characters are displayed.
    if(out.length<10){
      const choices=[];
      for(const a of [i-1,i]){
        const left=r.chars[a]?.g, right=r.chars[a+1]?.g;
        if(!left||!right||left.pin||right.pin)continue;
        const pairs=seg[left.a].filter(g=>g.b!=left.b&&g.b<right.b&&
          seg[g.b].some(h=>h.b==right.b));
        if(!pairs.length) continue;
        const alt=seg.slice();
        alt[left.a]=pairs;
        for(const g of pairs) alt[g.b]=seg[g.b].filter(h=>h.b==right.b);
        const before=r.before+T.slice(0,a).join('');
        const path=search(alt,left.a,right.b,before);
        if(path.length!=2)continue;
        const ref=search(seg,left.a,right.b,before);
        if(!ref.length)continue;
        const cost=ref[ref.length-1].s-path[1].s;
        if(cost<16) choices.push({a,path,cost});
      }
      for(const {a,path} of choices.sort((u,v)=>u.cost-v.cost)){
        if(out.length>=10)break;
        add(a,a+2,path.map(h=>({strokes:pick(h.g),c:h.c})));
      }
    }

    // An unfinished i or j may have been grouped into a neighbour.
    // Offer a two-letter split with the missing mark still to come.
    if(split.length==2 && out.length<10 && (latin||split.some(h=>/[a-z]/i.test(h.c)))){
      const choices=[];
      for(const j of [0,1]){
        const g=split[j].g;
        if(g.j-g.i!=1 || g.w>.52 || g.w>.92*g.h || g.h<.20 || g.h>1.12)continue;
        const other=split[1-j], opts=other.g.opts.filter(([v])=>/[a-z]/i.test(v));
        const rest=/[a-z]/i.test(other.c)?other.c:opts[0]?.[0];
        if(!rest)continue;
        const v=g.h>.86?'j':'i', list=split.map((h,k)=>({strokes:pick(h.g),c:j==k?v:rest}));
        choices.push({list,key:g.w+.35*Math.abs(.52-g.h)-(rest==other.c ? .14 : 0)});
      }
      choices.sort((a,b)=>a.key-b.key);
      if(choices.length)add(i,i+1,choices[0].list);
    }


    // A suggested boundary can also restore a voiced character.
    // Keep the assignment of pen strokes from the proposed split.
    if(out.length<10){
      for(const v of [...out]){
        if(out.length==10)break;
        if(v.fixed.length==1 && v.from+1==v.to)continue;
        for(const [j,f] of v.fixed.entries()){
          if(out.length==10)break;
          if(!/[ぁ-んァ-ヺ]/.test(f.c))continue;
          const root=(o.small[f.c]||f.c).normalize('NFD');
          if([...root].length!=1)continue;
          const voiced=(root+'\u3099').normalize('NFC');
          if(ID.has(voiced))add(v.from,v.to,v.fixed.map((g,k)=>k==j?{...g,c:voiced}:g));
        }
      }
    }


    // Reconsider more shapes only for the character the user tapped.
    if(out.length<10){
      const ink=penInput(r.strokes,true,cleanCache),scores=o.scores(now.strokes.map(k=>ink[k]),false), top=[];
      for(let k=0;k<scores.length;k++){
        if(top.length==28 && scores[k]<=scores[top[27]])continue;
        let j=top.length;
        while(j && scores[top[j-1]]<scores[k])j--;
        top.splice(j,0,k);
        if(top.length>28)top.pop();
      }
      const katakana=/[ァ-ー]/.test(neighbors), hiragana=/[ぁ-ゖ]/.test(neighbors);
      const digits=/[0-9]/.test(neighbors);
      const local=v=>(latin&&/[A-Za-z]/.test(v)) || (digits&&/[0-9]/.test(v)) ||
        (katakana&&/[ァ-ー]/.test(v)) || (hiragana&&/[ぁ-ゖ]/.test(v));
      const seen=new Set([c,...out.map(x=>x.text)]), more=[];
      for(const k of top)for(const v of members[k]){
        if(seen.has(v)||!ID.has(v)||!local(v))continue;
        seen.add(v);
        more.push([v,.32*scores[k]+LAM*fit(v)]);
      }
      more.sort((a,b)=>b[1]-a[1]);
      for(const [v] of more) {
        suggest(v);
        if(out.length>=10)break;
      }
    }

    return out;
  }
  return { read, others, name: o.name };
}
if (typeof module != 'undefined') module.exports = { freeReader };
