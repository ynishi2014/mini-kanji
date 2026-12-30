// One character at a time: what was written in a frame? strokes in frame units (0 to 1, y down).
// charReader({scores, classes, same, small}) -> .read(strokes) -> [[class, probability], ...] best first
//   .names(result, strokes, allow) -> up to 8 characters; size and place tell apart what has the same shape   .cands(...) -> [[character, log-probability], ...] for lm.js
// Close alphanumeric readings. Use the first stroke's curvature, the
// entrance, exit and overall path, in units of the ink's longest side.
// No pen speed or raw event count. Only the first two can trade places.
const penPairs={"0o":[1.2948,-0.0806,2.2134,0.0636,-0.8627,0.5472,-1.8288,0.3273,1.0649,5.6508,-1.1545,2.3195,2.8187,-0.242,-3.9914,-1.7018,0.4572,-0.2289,-0.7721,0.0516,5.5191,-0.9832,-0.9456,-0.7089,-0.3771,-0.644,-3.2473,1.4407,0.6282,-0.2485,0.7966,0.6635,0.3917,0.0431,-0.5221,0.0498,-0.2142,0.6906,0.1753,0.2852,1.6698,-0.0575],"2z":[-1.281,-0.4259,0.5515,-1.4329,1.1447,5.9926,-0.0204,2.5216,-0.0317,5.6098,-2.2334,2.6018,-1.0656,-6.6417,1.6123,-3.4596,-0.7069,-0.7859,0.8216,2.5653,-2.4601,-0.4626,-0.4676,0.4033,0.6825,1.4318,5.3437,0.3842,-3.2376,-0.983,2.7547,0.5152,3.6289,-0.8574,2.408,0.8064,-2.3788,2.5927,-0.4299,0.1817,1.5731,1.4822],"4Y":[-0.5183,-3.2681,11.354,0.6154,1.1536,-0.141,2.9307,2.2186,-2.1038,11.4147,-0.3733,-25.0221,-5.4678,-0.741,3.2253,2.6022,-0.9384,1.2311,2.5319,1.0761,-2.0032,0.6875,0.628,0.0268,5.8941,2.7943,0.2449,2.1557,-0.04,-1.1941,0.9777,-1.4814,0.9753,-1.3264,0.3202,-1.1686,0.3326,0.3012,1.1061,1.2464,1.5547,-17.1063],"5s":[1.7583,1.5963,4.1101,2.1651,-0.4661,-2.9234,0.0734,-0.6219,-2.7606,-9.4087,-3.7163,-3.8131,2.443,1.2043,-2.9767,-2.8762,-0.258,0.5285,0.4476,0.4921,1.9974,-0.0346,-0.6609,-0.5026,0.1789,-0.7648,-0.7661,-0.0436,-0.6214,3.9558,-0.9498,-0.5417,3.3565,-0.5144,-3.4631,0.7727,-1.8978,0.7853,0.133,-0.6265,-0.16,-3.9219],"6G":[-0.6077,0.342,0.0843,0.179,0.0585,2.4955,-2.2767,-0.2184,-2.6511,3.1761,-6.7496,6.271,1.5454,0.2287,-2.2863,2.0447,0.0741,0.2949,-2.2672,0.2876,4.4503,-0.2642,-0.2962,-0.2593,2.9546,-0.6134,2.1531,1.372,3.2529,3.1917,-0.9073,1.3852,-0.7148,1.2362,2.5144,1.6203,2.6028,-3.72,-0.4069,-4.3921,-0.6799,-0.8339],"6b":[-0.8186,0.3119,0.2974,0.0889,2.2762,-0.8596,-0.5257,-0.4751,3.3554,-5.1746,2.1795,30.5808,-4.1176,-0.883,-2.0264,5.2848,-1.4767,0.4785,0.0226,-1.0433,1.193,0.0808,0.3483,0.0224,1.8912,2.0693,0.1649,1.4258,-2.0348,1.0062,-0.7847,1.8447,-0.5749,0.3355,2.5241,0.2379,3.578,-0.7275,-0.7965,-2.8105,-1.0205,-11.4785],"7T":[0.3746,-2.953,0.3582,0.2034,-1.512,0.5021,-0.4216,0.7947,-2.6219,7.7117,-4.2853,-1.161,1.6493,-2.9952,1.6154,-2.2545,0.8443,-0.8924,0.025,-1.7185,-1.4981,0.5133,0.4833,-0.7306,0.969,0.2821,-0.2286,1.1753,-1.55,2.67,-2.5338,1.6015,-3.2151,3.1395,-1.4544,3.3621,-0.4732,-0.3831,-0.7176,-0.8599,-0.048,-2.4477],"9g":[-1.2546,3.0596,-1.1288,-0.8839,0.8231,2.1244,0.4906,2.2318,2.6225,-2.2718,1.8281,-1.2911,0.5623,0.2999,0.0623,3.4908,-2.1289,-0.7395,0.7748,0.8362,1.0924,-0.507,-0.2845,-0.2655,1.3181,-1.3709,0.331,-0.8124,2.7492,-0.034,-0.1556,-2.3041,-1.8563,2.2731,0.8158,3.9392,-1.5384,0.5828,-2.0257,-0.6353,1.1017,1.5688]};
// Direction and curvature along the resampled path. Bends are restricted
// to a single stroke. Steps between two strokes are never treated as ink.
function detailEvidence(paths,side,x,y,z) {
  let diag=0,flat=0,slope=0,cx=0,cy=0,mx=0,my=0;
  for(const q of paths) for(let i=0;i<q.length-3;i++) {
    const a=q[i],b=q[i+1],c=q[i+2],d=q[i+3];
    const dx=d[0]-a[0],dy=d[1]-a[1];
    const len=Math.max(Math.hypot(dx,dy),.00001*side);
    const u=dx/len,v=dy/len,w=Math.hypot(c[0]-b[0],c[1]-b[1])/side/z;
    const t=w*u*v;
    diag+=t;flat+=w*u*u;slope+=Math.abs(t);cx+=w*u*u*u;cy+=w*v*v*v;
    mx+=t*((c[0]-x)/side-.5);my+=t*((c[1]-y)/side-.5);
  }
  return [diag,flat,slope,cx,cy,mx,my];
}

// Extra path information for a few upper/lowercase pairs. Use only
// for one-character requests. Running text has its own case estimator.
const soloPenWeights={"profile":"sample","trust":1.0,"weights":{"uU":[0.0,-1.3129,0.9625,-0.0541,0.4855,-0.1859,-0.7781,-0.3325,-1.746,1.5864,-0.3395,3.4017,-1.6684,-1.3251,-3.6444,-1.3336,-1.0142,-8.102,-3.5085,-0.2163,-0.0136,-0.0136,-0.0136,-0.1345,-18.1942,-0.4406,-0.7507,-22.6183,4.6704,4.7105,1.995,-0.3765,1.1149,0.3139,0.0425,0.8795,-0.0223,0.573,-0.113,0.2845,0.4834,0.3106,0.9475,-0.9867,-0.1144,-0.4145,2.2482],"wW":[-0.0361,-1.109,1.234,0.1762,0.7617,-0.8307,-0.4416,0.2219,-0.9441,1.7872,-2.1148,5.4925,-0.5319,-2.2341,3.3099,-2.7172,0.166,-15.8338,13.4774,0.0979,0.006,0.1429,-0.0185,-0.5892,7.366,1.1225,-1.6381,-8.7852,-3.1791,3.3684,-1.0957,-1.956,1.206,-0.0682,-0.2634,0.0857,-0.6903,0.5547,-0.1289,-0.0591,0.1579,-0.9645,0.2678,-0.305,-0.1701,-0.7938,-1.9162],"zZ":[-0.135,-0.9604,-0.2764,-0.278,0.0083,-1.286,0.0628,-0.8666,-0.7591,-1.84,-1.9259,3.6885,-2.5062,1.5664,-5.8869,1.0614,0.6831,-0.0413,-3.0215,-0.3772,-0.0977,-0.0977,0.0258,-0.3697,-10.1285,2.2298,6.8146,3.2576,8.3367,0.1122,-0.6731,-0.0868,0.6258,-1.2825,0.743,-1.6658,-0.0956,-0.6199,-0.4973,-0.2794,-0.6461,0.8837,-0.2091,1.5694,0.2138,0.7119,0.1845],"pP":[0.0276,1.0122,-0.6968,0.3324,-0.5452,0.2744,-0.697,2.771,1.5048,0.5559,6.8899,0.9126,-1.0421,1.6806,-1.8722,2.4939,-0.0124,4.0302,-13.6358,-0.0112,0.0371,-0.0408,0.1084,0.0703,-8.031,4.8422,-12.8206,-5.5538,-5.8711,4.0397,-0.6518,-0.8107,-0.6308,0.1208,0.0783,0.147,0.1934,-1.1408,0.1964,-1.0252,1.5112,-0.0082,0.6493,0.4684,-1.998,0.7818,-5.3696]}};
const soloLetter=new Map();
for(const [key,w] of Object.entries(soloPenWeights.weights)){
  soloLetter.set(key[0],w);soloLetter.set(key[1],w);
}
function soloGeometry(S){
  const v=outlineFeatures(S);
  const paths=S.map(resample), [l,t,r,b]=box(paths);
  const m=Math.max(1e-4,r-l,b-t),z=Math.max(.001,v[3]);
  const g=detailEvidence(paths,m,l,t,z),mom=[0,0,0,0,0,0];
  for(const q of paths)for(let j=1;j<q.length;j++){
    const [a,c]=q[j-1],[d,e]=q[j];
    const w=Math.hypot(a-d,c-e)/m/z;
    const x=((a+d)*.5-l)/m-v[8],y=((c+e)*.5-t)/m-v[9];
    mom[0]+=w*x*y;mom[1]+=w*x*x*x;mom[2]+=w*y*y*y;
    mom[3]+=w*x*x*y;mom[4]+=w*x*y*y;mom[5]+=w*x*x*y*y;
  }
  return [...v.slice(0,12),...g,...v.slice(20,25),...mom,...v.slice(25)];
}
function singleCaseHint(S){
  const basic=letterHint(S);
  let v;
  return c=>{
    const u=soloLetter.get(c);
    if(!u||S.length>5)return basic(c);
    if(!v)v=soloGeometry(S);
    const [sign]=letterEvidence.get(c);
    let x=u[v.length];
    for(let i=0;i<v.length;i++)x+=v[i]*u[i];
    return Math.max(-3,Math.min(3,sign*x));
  };
}

function outlineFeatures(S) {
  const paths=S.map(resample), [x,y,X,Y]=box(paths);
  const size=Math.max(1e-4,X-x,Y-y);
  const a=paths[0],b=paths[paths.length-1],v=penFeatures(S);
  for(const [line,i,j] of [[a,4,0],[b,31,27],[a,15,0],[b,31,16]]){
    v.push((line[i][0]-line[j][0])/size,(line[i][1]-line[j][1])/size);
  }
  const dist=(u,v)=>Math.hypot(u[0]-v[0],u[1]-v[1])/size;
  let chord=0,first=0,last=0,max=0;
  for(const q of paths) {
    let span=dist(q[0],q[31]);
    chord+=span;
    let length=0;
    for(let j=1;j<32;j++)length+=dist(q[j],q[j-1]);
    last=length-span;
    if(q===a)first=last;
    max=Math.max(max,last);
  }
  v.push(chord/Math.max(v[3],.001),max,first,last,dist(a[0],b[31]));
  const [l,t,r,d]=box([a]),u=Math.max(.001,r-l,d-t);
  for(let i=1;i<32;i+=4)v.push((a[i][0]-(l+r)/2)/u,(a[i][1]-(t+d)/2)/u);
  return v;
}
function outlineVote(r,S){
  if(r.length<2 || !S.length || S.length>5)return r;
  const [[a,p],[b,q]]=r,key=a<b?a+b:b+a,coef=penPairs[key];
  if(!coef || !q || Math.log(p/q)>=2.1)return r;
  const [x,y,X,Y]=box(S);
  if(Math.max(X-x,Y-y)<.3)return r;
  const v=outlineFeatures(S);
  let score=coef[v.length]+(key==='0o'?1.8:1);
  for(let i=0;i<v.length;i++)score+=v[i]*coef[i];
  const w=key==='0o'?.55:.28;
  const old=Math.log(p/q);
  const gap=(1-w)*old+w*Math.max(-5,Math.min(5,a<b?score:-score));
  // Keep the joint probability and membership of the top two. Any later
  // restriction to only letters or only numbers preserves its ordering.
  const mass=(p+q)/(1+Math.exp(-Math.min(old,Math.abs(gap))));
  const v1=Math.min(p,Math.max((p+q)/2,mass)),v2=Math.max(q,Math.min(v1,p+q-v1));
  const out=r.slice();
  out[0]=[gap<0?b:a,v1];out[1]=[gap<0?a:b,v2];
  return out;
}

function charReader({ scores, classes: K, same: SAME, small: SMALL }) {
  const any = () => true, mem = c => [...(SAME.find(g => g[0] == c) || c)], place = S => { const [a, b, c, d] = box(S); return { s: Math.max(c - a, d - b), y: (b + d) / 2 }; };
  // A caller may first inspect the single-letter result, then ask
  // for the sentence alternatives. Cache the two only while it is live.
  const plain=new WeakMap();
  function read(strokes,solo=true){
    strokes=penInput(strokes);
    const y=scores(strokes,solo),base=rank(y),v=solo?outlineVote(base,strokes):base;
    if(y.plain)plain.set(v,rank(y.plain));
    else if(v!==base)plain.set(v,base);
    return v;
  }
  function rank(y) { let m = -1e9, z = 0; for (const v of y) if (v > m) m = v; const e = Array.from(y, v => { v = Math.exp(v - m); z += v; return v; }); return e.map((v, i) => [K[i], v / z]).sort((a, b) => b[1] - a[1]); }
  const reduced=new Map();
  for(const [c,base] of Object.entries(SMALL)){
    const glyph=(SAME.find(g=>g.includes(base))||base)[0];
    reduced.set(glyph,[...(reduced.get(glyph)||[]),c]);
  }
  function only(r,allow=any){
    if(allow==any)return r;
    const v=filtered(r,allow);
    if(plain.has(r))plain.set(v,filtered(plain.get(r),allow));
    return v;
  }
  function filtered(r,allow) { const q = r.filter(v => mem(v[0]).some(allow)||reduced.get(v[0])?.some(allow)), z = q.reduce((a, v) => a + v[1], 0) || 1; return q.map(v => [v[0], v[1] / z]); }
  function visualOrder(c, B) {
    const m = mem(c); if (!B) return m;
    if (c=='リ' && B.ink && riTurn(B.ink)) return ['り','リ'];
    if (c == 'o') return [...(B.s < .25 ? '。oO〇○' : B.s < .5 ? 'oO〇○。' : 'O〇○o。')];
    if (c == 'ー') return [...(B.y > .82 ? '_ー一-' : B.s < .35 ? '-ー一_' : 'ー一-_')];
    if (m.length > 1 && /[a-z]/.test(c) && c != 'l' && B.s >= .5) return [m[1], c, ...m.slice(2)];
    const s = m.flatMap(d => Object.keys(SMALL).filter(k => SMALL[k] == d && 'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョ'.includes(k))); return B.s < .45 ? [...s, ...m] : [...m, ...s];
  }
  function smallDots(S, B) {                                        // one small stroke: punctuation, which the network does not know
    if (S.length != 1 || B.s >= .22) return []; const p = S[0], e = p[p.length - 1], x = e[0] - p[0][0], y = e[1] - p[0][1]; let n = 0; for (let i = 1; i < p.length; i++) n += Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]);
    if (B.s < .05) return [...(B.y > .62 ? '.。、・' : '・.。、')]; if (n > 2.2 * Math.hypot(x, y)) return B.y > .5 ? ['。'] : []; if (Math.abs(y) < .4 * Math.abs(x)) return [...'-ー_・']; if (B.y < .4) return [..."'、,"]; return [...(x * y > 0 ? '、,・' : ',、・')];
  }
  function dots(S,B,hasFrame) {
    const primary=hasFrame && S.length===1 && penMark(S[0],B.s,B.y);
    const shown=smallDots(S,B);
    return primary ? [primary,...shown.filter(c=>c!==primary)] : shown;
  }
  function order(c,B) {
    const v=visualOrder(c,B);
    for(const mark of reduced.get(c)||[])if(!v.includes(mark))v.push(mark);
    if (!B?.prefer || !letterEvidence.has(c) || (c=='o' && B.s<.25)) return v;
    const indices=v.flatMap((x,i)=>letterEvidence.has(x)?[i]:[]);
    if (indices.length==2) {
      const [i,j]=indices;
      if(B.prefer(v[i])<0)[v[i],v[j]]=[v[j],v[i]];
    }
    return v;
  }
  // Secondary readings compete for eight visible slots. Keep the original
  // winner. Avoid filling the first three positions with different circles.
  function hand(r,S,allow,hasFrame) {
    const B=place(S),hint=hasFrame?letterHint(S):singleCaseHint(S),seen=new Set(),out=[];
    B.ink=S; B.prefer=c=>hint(c,hasFrame?B.s:0);
    const insert=(c,score,slot)=>{
      if(allow(c)&&!seen.has(c)){
        seen.add(c);out.push({c,score,slot});
      }
    };
    const t=Math.log(r[0]?.[1]||1);
    for(const [j,c] of dots(S,B,hasFrame).filter(allow).entries())insert(c,t-.05*j,-1+j*.05);
    for(const [i,[glyph,p]] of r.slice(0,8).entries()){
      const values=order(glyph,B);
      const forms=reduced.get(glyph);
      if(hasFrame && forms){
        const rare='ヵヶゎヮ'.includes(forms[0]);
        const high=Math.min(.1,Math.max(0,1.1*(.48-B.y)));
        const low=Math.max(0,1.1*(B.y-.54));
        const tiny=B.s<Math.min(.535,(rare?.40:.45)+low)-high;
        values.sort((a,b)=>(tiny?1:-1)*(Number(forms.includes(b))-Number(forms.includes(a))));
      }
      if(glyph=='o' && B.s>=.25){
        values.sort((a,b)=>Number(!'oO'.includes(a))-Number(!'oO'.includes(b)));
      }
      for(const [j,c] of values.filter(allow).entries()){
        const slot=i+j*.05+(j>=2&&'lo'.includes(glyph)?1.4:0)+(j>=1&&SMALL[c]&&B.s>=.5?(i?2.2:1.2):0);
        insert(c,Math.log(p)-.05*j,slot);
      }
    }
    out.sort((a,b)=>a.slot-b.slot);
    let high=Infinity;
    return out.slice(0,8).map(({c,score})=>[c,high=Math.min(high,score)]);
  }
  function names(r,S,allow=any,hasFrame=true) {
    return hand(r,penInput(S),allow,hasFrame).map(v=>v[0]);
  }

  // Keep a few alternatives from each writing system for the line reader.
  // Restrict size corrections to readings which actually have a small form.
  const largeKana = new Set(Object.values(SMALL));
  const type = c => /[0-9]/.test(c) ? 1 : /[A-Z]/.test(c) ? 2 : /[a-z]/.test(c) ? 3
    : /[ぁ-ゖ]/.test(c) ? 4 : /[ァ-ー]/.test(c) ? 5 : c >= '一' || '〇々'.includes(c) ? 6 : 0;
  // A short horizontal bar or a pair of dots has useful geometric evidence.
  // Retain all its readings, even if the neighboring digits are very confident.
  function separator(S,B,r) {
    const c=r[0][0];
    if (S.length==1 && c=='ー' && B.s<.60) {
      const [x,y,X,Y]=box(S);
      if (Y-y<.31*(X-x)) return 'ー一-_';
    }
    if (S.length==2 && (c==':' || c==';') && B.s<.72) {
      const [x,y,X,Y]=box(S);
      if (X-x<.62*(Y-y) && S.every(q=>{const [,a,,b]=box([q]);return b-a<.48*(Y-y)})) return ':;';
    }
    return '';
  }
  function cands(r,S,allow=any,withText=true,hasFrame=true) {
    S=penInput(S);
    if(!withText)return hand(r,S,allow,hasFrame);
    r=plain.get(r)||r;
    const hint=letterHint(S);
    if (!r.length) return [];
    const B = place(S), t = Math.log(r[0][1]), out = [], seen = new Set(), count = new Uint8Array(7);
    if(!hasFrame || B.s>.16)out.op=penOperator(S,r[0][0],r[0][1]);
    if(hasFrame && B.s>.18){out.size=B.s;out.middle=B.y;}
    const scale = .9 * Math.max(-1,Math.min(1,(.51-B.s)/.17));
    const mark = withText ? separator(S,B,r) : '';
    const pen=hasFrame && S.length===1 && penMark(S[0],B.s,B.y);
    const sign=hasFrame && B.s>.22?penSign(S,r[0][0],r[0][1]):0;
    let n = 0;
    function offer(c,s) {
      if (!allow(c) || seen.has(c)) return;
      seen.add(c);
      if (withText) {
        const k = type(c);
        count[k]++;
        if (++n > 10 && (!k || count[k] > 2)) return;
        if (mark && c!==pen && !mark.includes(c)) s -= 3.25;
        if (c===']' && squareEnds(S))out.bars=true;
        if (sign && c===r[0][0])s+=sign*1.85;
        if (c===pen) s += '。、'.includes(c)?3.0:8.5;
        if (c==='り' && r[0][0]==='リ' && riTurn(S)) s += 2.25;
        if (SMALL[c]) s += scale;
        else if (largeKana.has(c) || c==='工' || c==='力') s -= scale;
      }
      if(withText && letterEvidence.has(c))s+=0.85*Math.log(2/(1+Math.exp(-hint(c,B.s,0.68,1))));
      out.push([c,s]);
    }
    dots(S,B,hasFrame).filter(allow).forEach((c,i) => offer(c,t-.05*i));
    if(pen==='。' && B.s<.12)offer('.',t+2.5);
    for (const [c,v] of r.slice(0,withText ? 40 : 12))
      order(c,B).filter(allow).forEach((d,i) => offer(d,Math.log(v)-.05*i));
    if(S.length<=5)initialPen(out,hint);
    return out;
  }
  return { read, only, names, cands };
}
if (typeof module != 'undefined') module.exports = { charReader };
