// Offer a mathematical reading of a shared shape only when there is
// stroke evidence of that sign. Keep this separate from forced choices.
function penOperator(S,c,score){
  if(score<.26 || S.length>3 || !'ー十ニくノx>÷'.includes(c))return '';
  const [l,t,r,b]=box(S),w=r-l,h=b-t;
  if(w<=0)return '';
  if(c==='ー')return S.length===1 && h<.30*w?'-':'';
  if(c==='く' || c==='>'){
    if(w<=.24*h || w>=2.2*h || S.length>2)return '';
    // Check the two arms separately so that a curved vertical stem
    // on the bottom of a 4 does not turn a number into a comparison.
    let tx,ty,up,down;
    const left=c==='く';
    for(const path of S)for(const [x,y] of path){
      if(tx===undefined || (left?x<tx:x>tx)){tx=x;ty=y;}
      if(y===t)up=x;
      if(y===b)down=x;
    }
    if(Math.min(ty-t,b-ty)<.21*h || Math.min(Math.abs(up-tx),Math.abs(down-tx))<.43*w)return '';
    const dist=(x,y,X,Y)=>Math.abs((x-tx)*(Y-ty)-(X-tx)*(y-ty))/Math.hypot(X-tx,Y-ty);
    for(const path of S)for(const [x,y] of path)
      if(Math.min(dist(x,y,up,t),dist(x,y,down,b))>.16*Math.max(w,h))return '';
    return left?'<':'>';
  }
  if(c==='ノ' && S.length===1 && w>.25*h && w<1.42*h){
    const p=S[0],a=p[0],e=p[p.length-1];
    if((e[0]-a[0])*(e[1]-a[1])>=0)return '';
    let d=0;
    for(let j=1;j<p.length;j++)d+=Math.hypot(p[j][0]-p[j-1][0],p[j][1]-p[j-1][1]);
    if(Math.hypot(e[0]-a[0],e[1]-a[1])>.915*d)return '/';
  }
  if(c==='÷' && S.length===3)return '÷';
  if(S.length!==2)return '';
  if(c==='ニ' && h>.08*w && h<1.03*w && S.every(q=>{
    const [x,y,X,Y]=box([q]);
    return X-x>.42*w && Y-y<.45*(X-x);
  }))return '=';
  if(h<.37*w || h>2.31*w)return '';
  if(c==='十')return '+';
  if(c==='x')return '×';
  return '';
}

// A right square bracket has short horizontal extensions at both
// ends. A straight digit can otherwise be a strong competing guess.
function squareEnds(S){
  const [x,y,X,Y]=box(S),h=Y-y,w=X-x;
  if(h<=0 || w<.10*h || w>.67*h || S.length>4)return false;
  let a=X,b=x,c=X,d=x,mid=false;
  for(const stroke of S)for(const [u,v] of resample(stroke)){
    if(v-y<.14*h){a=Math.min(a,u);b=Math.max(b,u);}
    else if(Y-v<.14*h){c=Math.min(c,u);d=Math.max(d,u);}
    else if(v-y>.32*h && v-y<.68*h && u-x>.56*w)mid=true;
  }
  return mid && Math.min(b-a,d-c)>Math.max(.085*h,.36*w);
}

// Distinguish a stacked pair of dots from neighboring baseline marks.
// The final dot in a question or exclamation mark can be a single tap.
function penSign(S,c,p){
  if(p<.35 || S.length<2 || S.length>3 || !':;!?'.includes(c))return 0;
  const [l,t,r,b]=box(S),h=b-t;
  if(h<=0 || r-l>(c==='?' ? .75 : .52)*h)return 0;
  const rows=S.map(q=>box([q])).sort((u,v)=>u[1]-v[1]);
  const bottom=rows[rows.length-1];
  if(bottom[1]-t<.46*h || Math.max(bottom[3]-bottom[1],bottom[2]-bottom[0])>.52*h)return 0;
  if(c===':' || c===';'){
    if(rows.length!==2 || rows[0][3]>t+.52*h)return 0;
  }else if(Math.max(...rows.slice(0,-1).map(a=>a[3]))>bottom[1]+.10*h)return 0;
  return Math.min(1,(p-.35)/.45);
}

// A small pen contact is located in writing units, before normalizing
// it to the full input square. Keep the shape of a loop or a comma.
function penMark(stroke,scale,y) {
  if(!stroke.length || scale>.27 || y<.25 || y>1.26)return '';
  const a=stroke[0], b=stroke[stroke.length-1];
  let n=0;
  for(let i=1;i<stroke.length;i++)
    n+=Math.hypot(stroke[i][0]-stroke[i-1][0],stroke[i][1]-stroke[i-1][1]);
  const x=b[0]-a[0], d=b[1]-a[1],loop=n>2.2*Math.hypot(x,d);
  if(scale<.056 || (loop && scale<.085))
    return y<.69?'・':'.';
  if(loop && y<.68 && scale<.12)return '・';
  if(y<.67)return '';
  if(loop)return '。';
  if(Math.abs(d)<.47*Math.abs(x) || Math.abs(x)<.18*Math.abs(d))return '';
  return x*d>0?'、':',';
}

// A descending stroke with a short upturn on the left supports り.
// A single connected stroke is ambiguous; preserve both readings.
function riTurn(S) {
  if(S.length<2 || S.length>8)return false;
  const [x,y,X,Y]=box(S),w=X-x,h=Y-y;
  if(h<=0 || w<.12*h || w>1.6*h)return false;
  for(const s of S) {
    const [l,t,,b]=box([s]);
    if(l>x+.4*w || b<y+.28*h || b>y+.87*h || b-t<.21*h) continue;
    const q=resample(s);
    let i=0;
    for(let j=1;j<q.length;j++)if(q[j][1]>q[i][1])i=j;
    if(i==0 || i==q.length-1 || q[i][0]>x+.54*w)continue;
    const edge=q[0][1]<q[q.length-1][1]?q[q.length-1]:q[0];
    const dx=(edge[0]-q[i][0])/h,dy=(q[i][1]-edge[1])/h;
    if(dx>-.07 && dy>.018 && dy+.48*Math.max(0,dx)>.07)return true;
  }
  return false;
}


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
// The long stroke of お reaches both the top and bottom. A separate
// short stroke on its upper right can look like the second bar of ま.
// Check the whole three-stroke pattern even if お already leads by a little.
function freeDot(strokes) {
  if (strokes.length != 3) return false;
  const S = strokes.map(resample);
  const len = s => s.reduce((a,p,i) => i ? a+Math.hypot(p[0]-s[i-1][0],p[1]-s[i-1][1]) : a, 0);
  const L = S.map(len), m = L.indexOf(Math.max(...L));
  const [x0,y0,x1,y1] = box(S), H = Math.max(x1-x0,y1-y0), main = S[m];
  const [,u,,v] = box([main]);
  if (L[m] < 1.8*H || v-u < .6*H || !H) return false;
  return S.some((s,i) => {
    if (i == m || L[i] > .61*H) return false;
    const [a,b,c,d] = box([s]);
    if (Math.max(c-a,d-b) > .55*H || (a+c)/2-x0 < .6*(x1-x0) || (b+d)/2-y0 > .49*(y1-y0)) return false;
    const [l,,r] = box([S[3-i-m]]);
    if (r-l < .24*H || (l+r)/2-x0 > .55*(x1-x0)) return false;
    const at = main.filter(p => p[1] > b-.05*H && p[1] < d+.05*H).map(p => p[0]);
    return a > (at.length ? Math.min(...at) : main[0][0]) + .08*H;
  });
}
// Letter pairs share one visual class. Estimate evidence for the
// uppercase member using only the user's strokes and an optional scale.
const letterEvidence=new Map();
for(const [pair,w] of Object.entries({"cC":[0.0,0.6149,0.2614,-0.3338,-0.9643,-2.6601,0.2424,0.815,-1.1142,5.6405,-5.2365,1.6413,2.4734,-1.7948,-0.1766],"oO":[0.0,-2.1816,0.5763,-0.7048,0.5213,0.6017,-0.9094,0.4538,1.2481,1.1495,6.2398,12.9076,3.6059,-3.4603,-0.2647],"sS":[-0.4988,-2.1784,-7.5194,0.4461,0.0162,-0.7395,-0.7019,-0.8283,-3.4912,-1.3311,4.2624,30.7224,3.6408,-0.1843,-0.1484],"uU":[0.0,-3.8521,2.8179,-0.1996,0.918,-0.3621,-2.0581,-1.6354,-0.1116,4.156,6.6957,11.8101,3.1168,-3.3092,-0.1371],"vV":[0.8313,-1.782,4.5028,-0.2937,-12.5312,-2.5258,-1.3472,0.181,2.1999,3.8756,5.7394,12.8769,3.8261,-8.8418,-0.1336],"wW":[0.2517,1.8513,2.9899,0.223,0.3113,-3.718,2.5204,0.3507,-0.6978,3.307,-8.0473,14.4014,3.4408,-8.7814,0.0719],"xX":[1.4145,-1.6312,1.4615,0.2521,0.4267,-0.3052,-0.1675,0.1066,-1.6533,3.2677,3.5945,8.4224,3.8375,-7.6457,-0.1412],"zZ":[0.8493,-1.6585,-2.1693,-0.4353,-0.1715,-2.9748,1.3547,-0.8723,-1.3849,-4.7058,3.1108,24.6681,3.5393,-3.0173,-0.0891],"kK":[0.57,1.3033,-2.6203,0.7724,-0.7466,-0.8636,-0.8478,-0.4569,7.1746,-2.9615,-0.2956,6.3853,-0.9888,-2.5518,0.0785],"pP":[0.1722,1.6139,-2.3187,0.2103,-1.6384,0.8135,-3.2671,4.1299,3.4119,4.8498,16.9104,2.4517,-1.8041,-7.3682,0.0948],"lI":[0.7236,0.0979,-8.7845,-0.9632,4.2815,-2.9742,-0.2776,-1.9108,0.0395,12.2568,-1.498,19.5427,-2.1204,-0.1461,0.1397]})) {
  letterEvidence.set(pair[0],[-1,w]);
  letterEvidence.set(pair[1],[1,w]);
}
// Shape evidence, before the size of the writing area was applied.
function initialPen(opts,hint){
  for(const [c] of opts)if('ckopsuvwxz'.includes(c)){
    const w=letterEvidence.get(c)[1];
    if(!opts.initial)opts.initial={};
    opts.initial[c]=[hint(c),w[12],w[14]];
  }
}
function penFeatures(S) {
  const paths=S.map(resample), [x,y,X,Y]=box(paths), side=Math.max(1e-4,X-x,Y-y);
  let length=0,mx=0,my=0,xx=0,yy=0;
  for(const q of paths)for(let j=1;j<q.length;j++) {
    const [a,b]=q[j-1], [c,d]=q[j];
    const w=Math.hypot(c-a,d-b)/side, u=((a+c)/2-x)/side, v=((b+d)/2-y)/side;
    length+=w;mx+=w*u;my+=w*v;xx+=w*u*u;yy+=w*v*v;
  }
  const [a,b]=paths[0][0], p=paths[paths.length-1], [c,d]=p[p.length-1];
  const z=length||1;mx/=z;my/=z;
  return [S.length,(X-x)/side,(Y-y)/side,length,(a-x)/side,(b-y)/side,(c-x)/side,(d-y)/side,mx,my,
    Math.sqrt(Math.max(0,xx/z-mx*mx)),Math.sqrt(Math.max(0,yy/z-my*my))];
}
function letterHint(S) {
  let p;
  return (c,size=0,unit=.68,scale=1)=>{
    const item=letterEvidence.get(c);
    if (!item || S.length>5) return 0;
    if(!p)p=penFeatures(S);
    const [sign,w]=item;
    let v=w[13];
    for(let i=0;i<12;i++) v+=w[i]*p[i];
    if(size>0)v+=w[12]*scale*Math.max(-1,Math.min(1,Math.log(size/unit)-w[14]));
    return Math.max(-3,Math.min(3,sign*v));
  };
}

// Recover a short gap between two pen contacts moving in the same
// direction. Only the classifier sees this copy. Selection, correction,
// rendering and undo continue to use the user's original stroke indices.
function bridgeGaps(S,size){
  if(size<=0 || S.length<2)return S;
  function near(q,i,d){
    const a=q[i];
    for(let j=i+d;j>=0 && j<q.length;j+=d){
      const b=q[j],x=d*(b[0]-a[0]),y=d*(b[1]-a[1]),h=Math.hypot(x,y);
      if(h>=size*.055)return [x/h,y/h];
    }
    return null;
  }
  let out=null,largest=0;
  for(let j=1;j<S.length;j++){
    const left=S[j-1],right=S[j],n=left.length-1;
    if(n<1 || right.length<2)continue;
    const a=left[n],b=right[0],x=b[0]-a[0],y=b[1]-a[1],d=Math.hypot(x,y);
    if(d<.014*size || d>0.2*size)continue;
    const u=near(left,n,-1),v=near(right,0,1);
    if(!u || !v)continue;
    const before=(x*u[0]+y*u[1])/d,after=(x*v[0]+y*v[1])/d;
    if(Math.min(before,after)<.53 || before+after<1.51)continue;
    largest=Math.max(largest,d/size);
    if(!out)out=S.slice();
    // Avoid taking a chain of unrelated short marks for a single turn.
    out[j-1]=left.concat(right);
    out[j]=null;
    j++;
  }
  if(!out)return S;
  const q=out.filter(Boolean);
  q.short=largest<.05;
  return q;
}

function peakConfidence(v){
  let best=-Infinity,sum=0;
  for(let i=0;i<v.length;i++)if(v[i]>best)best=v[i];
  for(let i=0;i<v.length;i++)sum+=Math.exp(v[i]-best);
  return 1/sum;
}
function scorer(net, classes) {
  const K = [...classes], o = K.indexOf('お'), mu = K.indexOf('む');
  function view(s,solo=false){
    const y = net(maps(s));
    if(!solo)return dotted(s,y);
    let a=-Infinity,b=-Infinity,first=0,second=0;
    for(let i=0;i<y.length;i++){
      const q=y[i];
      if(q>a){b=a;second=first;a=q;first=i;}
      else if(q>b){b=q;second=i;}
    }
    if(a-b<=.8 && !/[ぁ-ー]/.test(K[first]+K[second])){
      y.plain=dotted(s,y.slice());
      const left=net(maps(s,0.1)),right=net(maps(s,-0.1));
      for(let i=0;i<y.length;i++)
        y[i]+=0.8*((left[i]+right[i])*.5-y[i]);
    }
    return dotted(s,y);
  }
  function dotted(s,y){
    if (s.length == 3) {
      let t = 0;
      for (let i = 1; i < y.length; ++i) if (y[i] > y[t]) t = i;
      if (t != mu && y[t]-y[o] < 4.5 && freeDot(s)) y[o] += 4;
    }
    return y;
  }
  return (s,solo=true)=>{
    if(s.length<2)return view(s,solo);
    const [x,y,X,Y]=box(s),q=bridgeGaps(s,Math.max(X-x,Y-y));
    if(q===s)return view(s,solo);
    const original=view(s);
    const joined=view(q);
    return peakConfidence(original)>(q.short ? .95 : 1.5)*peakConfidence(joined)?original:joined;
  };
}

function engine(model, wasm) {                                 // base64 texts -> {classes, scores(strokes), name}; old browsers without WebAssembly SIMD still work, only slower
  const h = unpackModel(from64(model)); let net, name = 'WebAssembly'; try { net = wasmNet(from64(wasm), h.net); } catch (e) { name = 'JavaScript'; net = x => run(h.net, x); } return { classes: h.classes, scores: scorer(net, h.classes), name };
}
if (typeof module != 'undefined') module.exports = { float16, unpackModel, freeDot, scorer };
