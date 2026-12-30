// Decode the four-bit weights of a small spelling model. No stored user input.
function spellingNet(bytes,f16,classes=27,slots=4) {
  const d=bytes[0],h=bytes[1],extra=bytes[2],v=new DataView(bytes.buffer,bytes.byteOffset);
  let ptr=3;
  function array(n) {
    const a=new Float32Array(n);
    for(let i=0;i<n;i++,ptr+=2)a[i]=f16(v.getUint16(ptr,true));
    return a;
  }
  function layer(n,m,embed=false){
    const scale=array(n),b=embed?null:array(n),w=new Float32Array(n*m);
    for(let i=0;i<n*m;i++){
      w[i]=scale[i/m|0]*((bytes[ptr+(i>>1)]>>(4*(i&1))&15)-8);
    }
    ptr+=(n*m+1)>>1;
    if(embed)return w;
    return x=>{
      const out=new Float32Array(n);
      for(let i=0;i<n;i++){
        let val=b[i];
        for(let j=0;j<m;j++)val+=x[j]*w[i*m+j];
        out[i]=n==classes?val:Math.max(0,val);
      }
      return out;
    };
  }
  const table=layer(classes,d,true),start=layer(h,slots*d),next=extra?layer(extra,h):null,finish=layer(classes,extra||h);
  return ctx=>{
    const x=new Float32Array(slots*d);
    for(let j=0;j<slots;j++)x.set(table.subarray(ctx[j]*d,(ctx[j]+1)*d),j*d);
    const a=start(x);
    return finish(next?next(a):a);
  };
}

// The small text model (lm_export.py) and reading a whole line with it. lineReader(bytes) -> {logp(context ids) -> Float32Array, best(entries) -> text}
// entries: [{c: [[char, score], ...], fixed: char | null}]; score = the drawing's log-probability for that character
// Optional SIMD version of the small context network. Keep its memory independent
// of the image reader so either can be constructed and discarded on its own.
function textNet(bytes, layers) {
  if (!bytes) return null;
  try {
    const X = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    if (!X.dense) return null;
    let p = X.heap();
    const reserve = n => { const q = p; p = (p + n * 4 + 15) & ~15; return q; };
    const plan = layers.map(([w,b,r]) => {
      const i = w.length/b.length, o=b.length;
      return { w,b,r,i,o,weights:reserve(w.length),bias:reserve(o),out:reserve(o) };
    });
    const input=reserve(plan[0].i), extra=p-X.memory.buffer.byteLength;
    if (extra>0) X.memory.grow(Math.ceil(extra/65536));
    const F=new Float32Array(X.memory.buffer);
    for (const t of plan) { F.set(t.w,t.weights/4); F.set(t.b,t.bias/4); }
    return x => {
      let a=input;
      F.set(x,a/4);
      for (const t of plan) {
        X.dense(t.i,t.o,a,t.out,t.weights,t.bias,t.r);
        a=t.out;
      }
      return F.slice(a/4,a/4+plan[plan.length-1].o);
    };
  } catch { return null; }
}

function lineReader(bytes, lam = 0.7, floor = -9, W = 8, wasm = null) {
  const v = new DataView(bytes.buffer, bytes.byteOffset), n = v.getUint32(0, true), H = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + n))); let p = 4 + n;
  const f16 = h => { const s = h >> 15 ? -1 : 1, e = h >> 10 & 31, f = h & 1023; return e ? s * 2 ** (e - 15) * (1 + f / 1024) : s * 2 ** -14 * f / 1024; };
  const C = [...H.chars], N = C.length + 1, ID = new Map(C.map((c, i) => [c, i + 1])), k = H.k, d = H.d, h = H.h;
  function mat(r, c) { const S = []; for (let i = 0; i < r; i++, p += 2) S.push(f16(v.getUint16(p, true))); const w = new Float32Array(r * c); for (let i = 0; i < r * c; i++) w[i] = S[i / c | 0] * ((bytes[p + (i >> 1)] >> (i & 1 ? 4 : 0) & 15) - 8); p += r * c + 1 >> 1; return w; }
  const vec = m => { const o = new Float32Array(m); for (let i = 0; i < m; i++, p += 2) o[i] = f16(v.getUint16(p, true)); return o; };
  const E = mat(N, d), A = mat(h, k * d), B = mat(d, h), a = vec(h), b = vec(N), memo = new Map();
  // A whole line gives extra evidence for related scripts, especially in strings
  // of numbers and letters. Apply the same adjustment to both writing modes.
  const kind = c => !c ? 0 : /[0-9]/.test(c) ? 1 : /[A-Z]/.test(c) ? 2 : /[a-z]/.test(c) ? 3
    : /[ぁ-ゖ]/.test(c) ? 4 : /[ァ-ー]/.test(c) ? 5 : c >= '一' || '〇々'.includes(c) ? 6 : c == '-' ? 7 : 8;
  const types = [0, ...C.map(kind)];
  function bonus(a,b) {
    const latin = x => x == 2 || x == 3, part = x => x == 1 || x == 2 || x == 7;
    let z = latin(b) ? 0.5 : 0;
    if (a == 1 && b == 1) z += 1.6;
    else if (latin(a) && latin(b)) z += 0.83 + (a == 2 && b == 2 ? 0.6 : 0);
    else if (a == 5 && b == 5) z += 1.1;
    else if (a == 6 && b == 6) z += 0.65;
    else if (a != b && part(a) && part(b)) z += 0.95;
    if (a == 3 && b == 3) z += .36;
    if (a == 3 && b == 2) z -= .4;
    if (a == 0 && b == 2) z += .5;
    return z / .7;
  }
  const bonusTable = Array.from({ length: 9 }, (_, a) => Float32Array.from(types, b => bonus(a,b)));
  const fast = textNet(wasm, [[A,a,1],[B,new Float32Array(d),0],[E,b,0]]);
  // Reward an English continuation when the surrounding letters are also
  // consistent with a word. Avoid applying word-specific pressure to codes.
  const spell=spellingNet(from64("DEgA3yV9J1EnYSmgJI4lUCiuJ5cpyiZyJkwntiUcKYkmzSbjJ20sLCaGJ5kn2yZ3KFwokCe9JyklGb1peliM+5toqKKJFTE1SIVyhoeJgVq7UbJe64zkmOj0o8QnKiPWaRSReGQZU+yKanmZZ/mH6IGGmWc+N5gUuutCG3ZLxLeoUUu22mwTeklhiq2IhxmP55l15bqHGHJ3fCmjRFr1eXcpUXlVkUqba96Kn6itaV11p8d3uH/T2Hb2zJTdexVXrJn4GEH8O+XIHrSY1XtSd/M/u7N0XMFNj/6SAzEANP8wtDJ6Mj0wkDFEMBEy8jC9MIMxUzOYMZAutjJ+MuowuzF3MbE1DDD+MNAzajAYMawwUDQVM1MvETHKLykzCTTUMj4xJDM5NM8wIjS7MAszSTTVNBQyby8vMHcxZTT/LSY1GjOaMyEv4TF4Mcsxpi1YM5UwWzDNLl01CjEdM08tPDLXLrowmTSxNkEuZ7YctY+ymLQqtkix2bVVs8+yRbYCtL+vC7VGtbyxa7g/tuK08bIZtFm4C7N0tSK2T7HnswaxfbU1ttqzsbQstcu5CLjJthmtzbUota6wC7C6smu1mLvEtzq1wLLVtHW2nrjIsm64x7agtwiyWLgbsxe23rLotme04bTFtHq4BLjatfyp9LZxsBqywbbuuPGwxnWohoh315XIh3lo1naY2IqM73xKWemNp4aZmYl5lpeXiWd7eq+5rIetabfCiWdqqIeYh5mHiZpqyYuKark294g8s4mGaIU6qJiGeIiHl6x3mZl7YcapmpaLhZRrXeuoiYaoqImHWHd2nnV5qd6xdHh3ua3YtZV6eIiJiqp25nSah7hzxVZ3qqiVPbhnUUroqIh5mHl4ebqIh2qpp6LchiyIgco4OKsymIeKmZiHanmImpJbx8do+qhsu7JrdpbbmIiYh4iImZeJqHiJpqmnZJi4hOnPqmNXV5icaImJJ1fKdqqKyKfJWXVq+GLHindoiXiaeHmGiZh4aneXe+/3naS11HqXXGJ4iImIl4iYiZmGmYd4d5l5eYi1ek06r203iZh4h4eJd3mImqaWioy5WKmGO2pDZfVXt4eHl4l3aYhpeIuWVnajx2hmHMa9wzuVZ3aLiHh5RVpqfpI5+mm4X6qb1oiLc71MiXuYlHl7h4uBV0ielGbGR5tql06chthzqna4iIZ3mYaHh4eImlNnmbqHaK7055ZnZ5i4i2iYR4qZh4qn7KWolaqmiUiBbrvLiKiZh4eIeVeIh3mJaHxpykY8hqZ4P5uyGLt3SWq5hnp6eZl5pXp4qIZIuJhpeYhnh5mYiXiJi5Z3d3mZYYmLiplpmHiGeshoeHd4iId4mHiGiql2vcx7e5lr2G9pQ6FXh6h3mJh5i4uZl1p59+lmppaGt2vumYqPiIiIdoiHiZeGh3m2eUmBa4OZqJWIebR7l4iZh5h4had1eZh1lO2Urxlng6u2W6Wpp5eYl5h4uIaYmXumlUGreVu3impa64hmiIeHiHiHl3Z5d2iYtY1nhniNacqPdEdVmIiHiYiHl6l5d4mHd6WZmWo7xrOPi2Vrt5iImJiKeYV5qJppmmpoblOsSJds+OqFGO6nemVtSqqHZlqYqKq5d6eKWYyJqXhsykeWd7p3aIuKh2mJa9waRZ73QSnIlGroWad3pUt4SJqNfYzK5kXIv7ioUyLYx5VrxneYpoh3xpiIaFiH1jOnxYlqlnr2zafviYiJh3iXeWiYeWh4ZclnSYhMUciZ10dHeYd4mHiJZYd4h2m3Nktbll+Uo0yo2v6Bt3mWloiJl6ppt5qJF2eGi5ZoJlhkRYdZlol4d4h3eHiIiHuYmsqoeGdpiaZotLr5mHeIh4mIena5l4xpeYvotoqZeKkaS3yHmXmId3eXiHmXd5iZXDgtWVt5Sk3Nj81aiIiIiIiIiIeIh5iIi4d3hnqHF3d4vTmmhnhpeomYVonMZ6p3R5qWWIu3qarE+HR5aZiJdpqXWHqWeHqIqma7l7NlS9+aV1y8h5aYmJqIyZhog4bc5vdWd5e2tnaZhoc8mIiJh4mHl5mahoiJlXRppauohBaHfHqahoiXd3mHajmIaJhLaqt5OXvb46dobKeft3eYipiHqIeImXmqZ4ucU6hnRymr2Nv5eKiLpq1YXIa4ZyaZs/onY6ial4l2NfmvWHpJajrcxKmZuLV7SbybiHd5aUY6eiz6qWiXd4l3eqmJqJl7iJq0Ojfucddoy4pYiblomXV7qo2Gp6uYSOqYrYej+JHi1Uy+V6eKd5p3VoeKeJd4h5iHOImIcZuYZRiImHiHiIh4mHiHlomYp2JqyimHhfekZZeHmId4iYmJdph4h4mat8d32HiYI5intV9WeKl3iImZaJZ2eIiIqIRYhNHcq1nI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"),f16), wordCache=new Map();
  const indices=new Int8Array(N), lower=[];
  for(let j=0;j<26;j++){
    const id=ID.get(String.fromCharCode(97+j));
    lower.push(id);
    indices[id]=j+1;
    indices[ID.get(String.fromCharCode(65+j))]=-j-1;
  }
  function latinScores(word) {
    let key=0;
    for(const c of word)key=27*key+c;
    if(wordCache.has(key))return wordCache.get(key);
    const y=spell(word);
    let m=-Infinity,z=0;
    for(let j=1;j<=26;j++)m=Math.max(m,y[j]);
    for(let j=1;j<=26;j++)z+=Math.exp(y[j]-m);
    const norm=m+Math.log(z/26);
    for(let j=1;j<=26;j++)y[j]-=norm;
    if(wordCache.size>=1024)wordCache.clear();
    wordCache.set(key,y);
    return y;
  }
  function continueWord(ctx,L) {
    if(!indices[ctx[k-1]] || ctx.some(id=>types[id]===1 || types[id]===7))return;
    let caps=0,n=0;
    for(let j=3;j>=0&&indices[ctx[j]];j--){
      if(indices[ctx[j]]<0)caps++;
      n++;
    }
    if(caps>=2||n<1)return;
    let prior=0;
    const word=[0,0,0,0];
    for(let i=4-n;i<4;i++){
      const c=Math.abs(indices[ctx[i]]);
      if(word[3])prior+=latinScores(word)[c];
      word.shift();word.push(c);
    }
    prior-=1.5;
    if(prior<=-2)return;
    const y=latinScores(word);
    for(let j=0;j<26;j++){
      const d=Math.max(-2,Math.min(2,y[j+1]));
      L[lower[j]]+=0.65*(Math.max(0,prior+d)-Math.max(0,prior));
    }
  }


  // Blend the spelling of katakana with the ordinary context model.
  // Compare probabilities within the script. Bound the effect on a
  // rare name even when the two models disagree.
  const kanaNet=spellingNet(from64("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iKf5tmmloWaFiWiIiImIiJiXl4h4iXmIh4iol5VGmpmH6nqJtkZ/djbcqEVnd4d4iXiJiIiXh5iIlpiYmJiHm7nIR7hzeZiqaI+XNpyI/Wd5iIiHiHeIiHd4eWiImHmJiJiHeHh3eIiXdod4RovMdxKFWcqZiHiIiGmYh5iYl7p0eIaniIdmkVZ0XGiXeXRWmG6ViopkyGmleGiIiYmYd6iIeoSVd4d2V6qIpstKc4pZWZSlgxWEhsk73Nl4hpeHl4iIiHmomZaImZeYdpeIhtuFeHWYilhqbLeYvGeYeCthmIl5iWmIp5mIgWp7fqu0hqdHqXG1lh0pqVqXShSjdNeNskobd2iJmHiGl4mIZnt2eZiUlaqISl1VgpWie1i5yUK0irdpn3hViHh3iIiIh4iId1h0iImXqHp5uZZopogYiImGhpmXu6lpqMhoiXiJeIiIeJiHiWh5l4qZiJeXuHeamYdsineJiPy1rJp5JkWoiWeJiHmIh6iIh7hmiWl9u3eJFWY0eGtkuYl/inukhp1mab5tiHeIiXqZlpmYhpt2h2apl0iLVI19P2mJtaImc1Vdtj8hF2lWiHeYh3mIiJiHiJeXh3mHh4iIunloaYl2rLaXgrNnihrDsdtqeHh4eYmKiJmXhnloeop2p4iZvdWkVW4oinqHXvZ2+Vi36GeKeIiHh4d5mIiYqIiImJiJd6iXmXuKS6t5lZXGeWc7hxTqvD02iViIiImIh5iXeXl5iYZ2qId4iny6t3hUOWqZxKWNhdZXialhiGmKiXmIiJeWt4mXiZV6mIdnloo5qYhnunW3ZXG/loVMbLh6mWeJiYmph6mYp4enhoWYqGt5dmi5a/1HhUh5p1dTqto3eHiHmGeZyoiIqHmIZapa1Xlkt3ZKhpuWtpOFtiq6YbuVhaM4uFpniHeJiYmYl5iIi6eJiIh5ynl4WoiajbbI+lqyuGTI3ldG7WxmemiYh3mYiJiWhbpGeZOX6HV1hjWltW5j2BaJd5i5mHtZhWiGeIh3iIiIiIh5WXmJiWp3d6d1iXandnlYh5mXabK1u/tZiWmriHeYiIiIiJiYeYeJeYl4mIqZeZmYRaulZKbKwjhryGlb93eFiWeZiYiXd5iHmWuHlYeWmnlndreYhu6KqEVnRUZbh6p0esRviIeHmIqYh5eYZXl5tlSouHdmdu0ah8R3/Is2loZbS7nG6qvsiImIeImImIeYiJiZiZeZiYmYh5lomXmWuYY5lYe2Kl2ZaXkXiXeJiYmJiJiImHiHiHeHeIl5qYc1oXWqF0qItmaWvXchd5WUiYeIeHiId4mYipqIepqpaJeIppVYlGmHmHa337l9drqhhE66imiKiIqYl5iIVKdoqZOp1VmJ1mScfYd0OspYuIuZmWaJ5KoVeHeJiXmZh4iXh5p3dqaWl3hngWp5KId7qoS2Z1dylktHuke1iWeImYeHmJp4dpZ2yJmYyGqKXGh8mWhUt3dp23eojKw7no+Zd6eah6a4eXebdsiadrTFaGitZ7eaZrXmWWjPeJaJdqbYSnWdeYiYeImJiHiIiVeYaIaYaJeKiZh3mMaKfJR5kW6tdKmo5krJiImJmYiIiJiIh2iJiXl3iXWHZoiotmt4Wollk/tniIZV2WgXd8l2d6R0qGhol8pId5VlrFh4lsmVdnRVmlh6M1iIqRlVdNdEeleaiYuYd6imqVmJiZiIeKiYp1xY2liKlFlXZ0Faoa249nYXiXh4iXmZl5mml4iIiIt3iaeJiJepWotnaZhWnjXJHmVmTVSaiWiZiIqJd5iXeHiYiImImHl5ZohnaJSXpXiJmaho/tZ1pqaNeKl3eYiImJl4eViJmYmXmKiWeKdlpmt2uKmllGiVk0o9NOG2imiKiYmHeImGaXiJiImXuXiWl8Wld6FqmKmY2lmpijlJlSiOiXiIiImJiIiIh4mJh6eImIh5eMiVWWiWeIe6z7iFQ1eyy8VFiXd4d3qIh5h3d3iZiHd5iIeYeraKmJhmyJZqSItLizeL/Lt4mHiIiHmJmIiIh4hoaYd3mJiJp5amd5lXSGh4gVhqhYijYoineZh3aImXmZiHenaYZoeIWKmoh4W52suX23w3aWiZ1Vl5VxiKiImJiJiIiIiIiJeIiKeYd4mJeJeIeYiXeHmYOLWGNJh32Pp0h4h3iJaYl4iIaKh5mWp3uIeoeIt2a3pqhX92dkokjGiZtuZqeVeamYqah5h4had2eIRmpnpbbMY5mlhX34dnPIdaW7ppc3dCg9p2l4FHmjhMlqmWl4Z4mHh6h3eHmYhoiYh3iIh5iJioqImHiIh5eImHiIiJeXeZh3mIh7ipqHvLo0d7pZiF+mp1d0amuqSamHmZiIeImYeIiIh2iHiIqHmYdkyFeHe6ZouJmmcnWPMutlr5iXmJeHmIiZeHiWl3mGeIiIhpd/OKNnpHm2qeqmYZmpeJancneHeImIiIh5iIaHiXeImIh4d4amd4ioiJaIdoqZwaQ0t4WHZqemiZmXqKmJaWlXh4mminqJdodmkTZ5eU539Mk3z46rySVDhYmXiIiImIl4iJaIl3aJeZyHmKN5WT2maamsbFd0gdhmi3m0uCiHiJeIiImJmGhoeZl3uKmJeIY3dK6kiG+Fc79lhJ7chofFSUiYiYiXmZiIeHm3eph4homYiHjNhYqshmnomZqFtao/mJxZl2iHeYmXiZl3h3hnqHmJWWd5Z3W5l3aXikS2XGN0cn+mkqm7mHiIV3mWqKmImKeZs1WJd3l6pXpR3XlNedmY21WIl2mbsm0mZkh4h5mXmYqHmHpLxZmHiliKd2kyep1Jl4iaWcJkRtqmoXZXkailiZmXp5d5mmqFqZqphmiGlph6pTRoWT1jVdlJh4ySfan5e8h4h6mXiIp3qHiYhGlFeF6nYXlblldnpoa64lyXeIqXcTmSZniGh5mYl3iJmXt2d4mYh5uXiJw5moh7lkvjkbyBw41ruqOou3eXaIeYmIh5mHd6eYhrd3mYaImnkoS5GGlJhVu0lUi5kY1WSWi0iJiXuIh6iWqYuHmJeGmHhorF/Jhni3yZk6jSnqM+FZyTFoiHiZiZmYmJiHl3eZeoeJmHeYp2ZJqpWWmWp4hzGXQqqBG6aD5DpMNlU2MzRnNFA0yTQaMww0lDN+NPE1WzVxNFM0LzXqMgI2ZjN+NXA0TDawM+81jzMRNDA1wDNeMmAyYDeRM900QzYyNZY19zT0M2ozpzMPNO80pDSVNawzXTYCNhUzqDZ3NqcyETW/M90ywTQvNW41pzSFNuA1mjJUNIw0nTN9Mz009DULM1kzuzVMMsA4zzVkOy86SDstOHs6ezknOik8zjxCO70wgSzvLUlBlzcyOCS1U7aOtF6wMrvstvm+Q7ECu7O+SL5ztwG+MLiBvTm1TrhBOzW6Xb0twD69bMCNsGe6FLk1wyW8vMJutde4QDNqsiG5gLe6v7C577oXuVS3o7tuvjG8wL5iLQq3urhxv1C8574nvWq8pL2ZtNq4ErrSuXi8CbzsvgLAejUmMaA6VrH1tAG9m8KrPeW6KT6dqD44Q73GMJG3sjgbO6A2Sy2AxEvFCsV5eIh3h3eJmYd4iId5mIh2OZmHaIeJdokZiXh3iYd4gohoiIiIVoWHR1aXd4h52LRHZlWZh3OKibiWbJeqeKt1ediphUaWeId3F0dXaZd2prY0d3qXeHi7uHaWZXpMZHaHdVGIVmlpl6dmpauWZaaXZbl1R2l3Wat4FpaFW5SmbqVVmUiNioS4l7VZVml2R3iqpjaZVdR2h2TlFVd3aEikWFiWdGdYucV4eFeKdGd6eKp7W6e6dnqpergmF5aUWEhnN6dHVrZlY1hViNKVOImFVLNjpVOElxid5h1Zy4rXmarINpR2RWcomUZURzamd9tmeZeZp1mYiWNma391dodUmnN6NneJaYqZWChqeIZ3eIZnaJZ7lYxUXFmKWGdNWHd1WIJmTIh0N3logzl0p/RumEhCVHZ0mIm4llebqrRMUmh5pp2nqGWFUXdpeYVSxkeGZ4R2eWxIbnhXhpipl6eYg1OHlomUu3loWo0zZW1XW1VldohnmdOSmEtDiGQ5lG6nFyZXlYObeYZLd7ajxjbIlLeXiqe4ZqlFRkp702Oyl6wjpoS3y4ZYiGf3utpriVfRuHiHrJaJpZh1q3t8iVtXZBaVlWR6lJKZRodraMioSYcoVmiYhGWHt4d5rIe2XJaUmZZbqlmXV6NnXoiViZx2i0emdWebV4mo5icZh6ZYOadHiHadk2eFSWipdleImGd0dnVnVJmHc3bEpEtFmbpsmpgbRnmGd3iWdUl6iXd3eViJh3iZlod6RIdZaYWGqWepd2kXdnhWTIl6d1eJpohqlieZiXamN8tcOpifaImYdmV2dngpXWdWiESGd2aJmGmYWGSWdWR3aoWXdpqWlCSFa+aGdnhXaliIy1GaqIiVRbhzZ2g0VXmciks4JJZ1SomSVXyUZ8J3M5VqhmdneVVXaZd4qLZbZYtmF6N4hoN9WYiVWJV1ZWqoqrSXiISIp42M5qZjmkyou4rrMYp2q4Zkt5S6JYNVd62amWk1qKaMiYJ7mmV5dPpkqJefeFtqdpmGs4SmZGuVRYZpo5yGhzeYd+c4aLd2mFl6lSimiteampl1i3dXeGeUd4xUi7eYaKiWV6obWJaN5Xipp1mmh0t3dXhIaKF4d816aHlHV2jMmEdkmYqjmpmIK6zHaKmSR1uIm2dWdhVod2ZquIqIaallWaaHaKmIyEmaeHGsdoizWLezZSlFlUyXiWobJHeWaWyVWH6YZ7ZnZUVoZkdqeVtrd7hUh3ZqhVmIecdqaJRouKpYebR0VpaZZFZqiJh3iG9ZuJWYhMiIhZmXYpuIiZaUmYd3GYRkV4l5aTlCtoVaaodYq4Zqo0hBKYdVd3mMZ0lmqFZ4lXd3RpdXdliIVqdphteVZ6dVZ2mVZ6eKlJRooUiJmFmkWIeIq+ZapXpWrHhjdXdXZpO3a5uHeEiJZbZXWFZ7eaxV+nJZWbdpeVqJSGiZY5ZHXYRLdXSYVHazKkuaKFdZpHVZeXxnWMekdlghRcmTNZR9V5eMyId0o2u6U444mFXUhXhrqTeEKqeZe2mFRbqWxZYaR3OYmJh0iKVZOKWChlU7loVDiHSnNVendHOmFEZ1V7V2iJRItXenXKOnuIZndpqkh3qmZod2aadohXqZZ3WHhnuHeYiJl1hrh4R3qJebdnhheJR3mIh6dodpdXeEdyV3dUhnY4eXeJpeZEYYlnVHV4ZoWHaHl3dYWDeMhlqll7hlqbl7iJY5j9eHaKklckaXZYnnpSZ6Z6popoZMc6pmdlpGWZZ5anp4mJWLgZd3aaeIdWeVWXuVWkaambxYiFWIaXpWWZaYlml4eKp4SXib5mZuqnxos2fNzHZ1wSSGgpRZmmhmWmoqh3eXaJupm3mWQXealFp2mJqoVoi1eHZYuImDObdqzaVKV3lKXWmVRWeYiFM2pcVYi2GISGemZ5eLW3mL17WXhod8qxeMV6mJmFqWR5iIhoOnukaYSGiTZ3ZWvVuPhyqMVxubSZeV9oNVh3o4iYiPdppGZkOqWLXDg2pGhXVpdHOXKWlZiEVBZpk7SNhamGllWFV5SaaIanhXV5N3x0a0dlc3c2Woenl3iVinSoqGRapZdIw29lPIdHGHjxVrSJY09lmHOMWIdHXYOTWjKndlN4VGfqt4ZGmZeFl8J2umxpdpg3tpd3aWRopfiFe5prNGlFpJQ2N4VXViO3i3m3WZWXhYZWZlhIeHlmSnhXRHZndnfHlJFlV4c1loplaGZ2ijaXZoXYdXbIF4dIOJh4pHh4Z7h3OHVoVnZnmJiniWVoVpeae2aaeKxmaH17aHmpqieXaEaXmFdZZ6Gpt9WCY1ZzdlmjpTRWd3q1mFV3u2lqbWd1iZpoV4eYimVImDdVZ2o2a3h2ZmtWeKb3qHRnpmd5lolXaphlOkWZtqSYd3aLR3iYdndomGiHeVeHaUiKhodliJiIeWp4h0qZeWaaZ6toevZ3e3equBxjaUeeuDlpWGRop5aDNFaGh2t4eVV3i6p1iEeEvEaIdql2h5lVmt0WgpZEdThnjalWmVl2Y3fIW2hntpk0Zlg2Z4laJpeIm0aJmaV4hmd2F2Z2ZnhpeIp3d5d7WXh5mIimiaaIV4Z2mHh2XWeKh4ppunWKaTiKqjh3eFbbhohZGHK4iadTk3d6dWmFl4iWhpind1p7umibe4pliZrJd3h2iGRFYyZleHpkTGl1I3RnhqeXopFUZndGeIlTdYZ2eiZ0VYS4dZaVF1eGWKdqdTiHWUlqiSV3Z4eVV5aHijl4iYaoSH2JV4lZW6aKiSfMuTeCJjmO2Tg6OUJINqJyZsVVs3vGpTQ0k2vChllmvBe3R2ZmmHqXeYZ4lWUkhUdmeJpUS4p1VGZpZVilsbFhh5hIloglWIeEeyQ1dJSJe5S4F7VYSKhnZHepVjeZaElqZ8hGiaamNlh3NpeoRUiol3clXGh3eke5hCiqmli4x2KXSFFYhXVTaHVXs1inhlaYp3mjmFdoqmaIJJ22pqiXpqU3h3eEZqeRiaeGeXaJZaV6p2nIo5ZXd3d3iLh7V2dniHpIh5Woena2N2WlRFemxKq1Vkl3aFVzW5tayoF8bWdWiWeDR1mVlmjWdOmItbN0mkNLiXN2poGZxLapeLt3VL2Oe4iEWnp5VpYqdkyXd+hXjUgnhXeFdrcmdnlWhHryeYhYSmxmhKaohXiokpbqWmibd4VJZ5aoiqmFQpOXd7SXiKVokWW4gcunhzl3V1OYZoZXyrilXmZWuVqlwxXEdpprlohlWIkpcWpHiGWDTGlktmSZtJqYfG1MdtdYQqRUJWRWpjZ2V1VGZlVVh2mIZneZh3Rodkh3eGiGa4eIR3mIlnjGpIF0ZoVldnVVZmaFelR0ZJdJ2CVKtohDODJ4iIdFenenWGtXM2l26Ycym3RZdHGWSVVoZWt5dGqJholoN5e3fYaFeIyINYV3doddhmdFunpzd651vFOZlJa2aFZox3Foeqacmhq1tqp1ZGY6aka6Wja2nJeli5l6WGtamquimpTIg1hXZqZmqUVlrXY6pbqZeKaWZodR2pYomWrJm0mqWUhquLmJ1Y2EeJYyVrSZlW1Xd5qZm4iie5ekNntaRHV4OWc7iqSYaRl0apx0ykG3o3OkY1Z457MYeIh+ik+XxrqXhGdpe0WbiGVnWoVRaZ14UluKUrxFlsSjc1Y3aORjWod4a5mVSZiMlXiISndnjWiYhjh5V5V5ureUdpZ6WHeGa1h2d4dWFWSJhmZ4dVdVdVZ3RnVSZrZ2m3JnZkWYd8ZmUl91SFdlNYZll3hZiJR5VoGIhoiXZZh3i6ppqYVpsoi4p2iXdXZoSWp4mWh2SXWZimiGd6eKeGOnV4aYF3dneJiKhWmXV2h6aVh5ZmZ2WYZaR1haekioaWaGaJpqinl2Y3h5mJlqmYd3iIiYhXmGeZGZepeIh2hZeIiJeJp3eYiYdXqGl3iUd1VnhlZmWVSXeTd3YViFZGlzKYZXqIlmRXQ2cpR3iJi4pHeVhZeEaoaEeXh1h1kymZlnl0NHhYRpZVllh6doVWpxSYaEeImIpJl1lmaYhoNbgml1WEVWWldYNXYpZoSBd1Q5NEiGdSmDYTxjq3QYp2NIRXZiZ2SCc0SXdWV1SiKHiJppcSeJdoiHmWZnqIlUNGOVZIWJaJmoqoWGZ4aEc3ZFV4lkh1pTlmgXZkE2hnR3VilmVqaJRDNyJYakd3iGt6lmhnaYhHhncUeXiJdpiXqJd4l4lImXl5Kph3Z3iHg5aJqXeHh5eXmYZ3mnlop0iVR6iGdXYiFXeZh3kUWZZohzmYWFmYVhZ4KVYUWJZYiZWXeXd5iWeIiFmHZld2UymXqXiYJVeXaHc5iViIiHdEiRmJF0iWeZl2hmhnmZeYV3ZLhlVleEIndFp4eRRXpVq1OZd4aZtHRGkpVyVblliIhYhKV4hoa3ilWIiWZYh4emiWeHhHiJiXt0f8aIhosnRoVZhHeXekhmdneIhbl2fXxoinmJeqjJiGiniNqJnouOh9yYuNaZOZupmam3qGwZyMeWuGi5i5t7aImJeWqIqIh4h4moeIyJfXarhpi2iDh5l4inl5hqGKenh6h3qImQ=="),f16,86);
  const kanaIds=[..."アイウエオカガキギクグケゲコゴサザシジスズセゼソゾタダチヂツヅテデトドナニヌネノハバパヒビピフブプヘベペホボポマミムメモヤユヨラリルレロワヲンヴーァィゥェォッャュョヮヵヶ"].map(c=>ID.get(c)),toKana=new Uint8Array(N);
  kanaIds.forEach((id,i)=>toKana[id]=i+1);
  function continueKana(ctx,L) {
    if(!toKana[ctx[3]])return;
    const q=[0,0,0,0];
    for(let j=3;j>=0&&toKana[ctx[j]];j--)q[j]=toKana[ctx[j]];
    const v=kanaNet(q);
    let x=0,y=0;
    for(let j=0;j<kanaIds.length;j++){
      x+=Math.exp(v[j+1]);y+=Math.exp(L[kanaIds[j]]);
    }
    x=Math.log(x/kanaIds.length);
    y=Math.log(y/kanaIds.length);
    for(let j=0;j<kanaIds.length;j++){
      const id=kanaIds[j], r=v[j+1]-x-1.2*(L[id]-y);
      L[id]+=0.3*Math.max(-2.0,Math.min(2.0,r));
    }
  }

  const numbers=new Set([...'0123456789〇一二三四五六七八九十百千万数何半'].map(c=>ID.get(c)).filter(Boolean));
  const counters=[...'カヵケヶか箇'].map(c=>ID.get(c)),units=[...'月所国条年日'].map(c=>ID.get(c));
  const nativeWa=[...'くぐクグ'].map(c=>ID.get(c)),wa=[...'わゎワヮ'].map(c=>ID.get(c));
  const vowels=[...'ぁぃぅぇぉあいうえおァィゥェォアイウエオ'].map(c=>ID.get(c));
  const palatal=[...'きぎしじちぢにひびぴみり'].map(c=>ID.get(c));
  const glide=[...'ゃゅょ'].map(c=>ID.get(c));
  function kanaSize(prev,L) {
    const type=types[prev];
    if(type!==4 && type!==5)return;
    if(type===4 && !palatal.includes(prev))for(const id of glide)L[id]-=1.75/.7;
    const j=type===4?0:10;
    for(let i=j;i<j+5;i++){
      const a=vowels[i],b=vowels[i+5];
      L[a]=Math.max(L[a],L[b]-2.5/.7);
    }
  }
  function counter(ctx,L){
    const prev=ctx[k-1];
    if(numbers.has(prev)) {
      for(const id of counters)L[id]=Math.max(L[id],-2.9/.7);
    }
    if(!ctx[k-2] && (prev===counters[0] || prev===counters[2])) {
      L[units[0]]=Math.max(L[units[0]],-1.55/.7);
    }
    if(numbers.has(ctx[k-2]) && counters.includes(prev)){
      for(let j=0;j<units.length;j++) {
        const id=units[j];
        L[id]=Math.max(L[id],(j?-1.65:-.20)/.7);
      }
    }
    const index=nativeWa.indexOf(prev);
    if(index>=0){
      const j=index<2?0:2;
      L[wa[j+1]]=Math.max(L[wa[j+1]],L[wa[j]]-0.55/.7);
    }
  }
  const shared=[...'へべぺ工夕力八口二一'].map((c,j)=>[ID.get(c),ID.get('ヘベペエタカハロニー'[j])]);
  function scriptContext(ctx,L){
    const a=ctx[k-1], b=ctx[k-2], t=types[a];
    if(!a && !b){
      for(const [i,j] of shared)L[i]=Math.max(L[i],L[j]-(types[i]===4?0:.26)/.7);
    }
    if(t===6){
      if(!b && shared.some(pair=>pair[0]===a)){
        for(let i=1;i<N;i++)if(types[i]===6)L[i]=Math.max(L[i],-4.65/.7);
      }
      for(let n=3;n<shared.length;n++){
        const [i,j]=shared[n];
        L[i]=Math.max(L[i],L[j]+.20/.7);
      }
    }
    if(t===5 && types[b]===5){
      const [i,j]=shared[0];
      L[i]=Math.max(L[i],L[j]-.62/.7);
      L.loanEnd=a!==ID.get('ッ');
    }
    if(!b && (a===shared[0][0] || a===shared[1][0] || a===shared[2][0])){
      for(let i=1;i<N;i++)if(types[i]===4)L[i]+=.80/.7;
      const [i,j]=shared[0];
      L[i]=Math.max(L[i],L[j]+.68/.7);
      const e=vowels[3];
      L[e]=Math.max(L[e],L[vowels[8]]-.82/.7);
    }
  }
  const signs=[...'+×÷/<>='].map(c=>ID.get(c));
  const decimal=[...'0123456789'].map(c=>ID.get(c));
  const jpDigits=[...'一二三四五六七八九十'].map(c=>ID.get(c));
  const jpScale=[...'十百千万億'].map(c=>ID.get(c));
  const jpUnit=[...'年回月日人枚本名時分巻度組個台円口'].map(c=>ID.get(c));
  function numberContext(ctx,L){
    const a=ctx[k-1],b=ctx[k-2];
    if(types[a]===1){
      L.number=ctx.every(i=>!i || types[i]===1 || types[i]===7 || signs.includes(i));
      if(!L.number){
        for(let j=k-2;j>=0;j--){
          const d=types[ctx[j]];
          if(d===2 || d===3){L.codeX=d===2?'X':'x';break;}
          if(d!==1 && d!==7)break;
        }
      }
    }
    if(!b && (types[a]===2 || types[a]===3))L.variable=true;
    if(signs.includes(a) && (types[b]===1 || (a===signs[6] && (types[b]===2 || types[b]===3)))){
      for(const i of decimal)L[i]=Math.max(L[i],-1.1/.7);
    }
    if(jpDigits.includes(a)){
      for(const i of jpScale)L[i]=Math.max(L[i],-2.55/.7);
      for(const i of jpUnit)L[i]=Math.max(L[i],-3.75/.7);
    }
  }
  function opHint(L,c,i,sign){
    if(sign==='×' && c===L.codeX)return Math.max(0,-1.18-.7*L[i]);
    if(c!==sign || c==='-')return 0;
    if(L.number)return Math.max(0,(c==='×'?-2.16:-1.05)-.7*L[i]);
    if(L.variable && c==='=')return Math.max(0,-2.1-.7*L[i]);
    return 0;
  }
  const pairs=new Uint16Array(N);
  for(const [l,r] of ['()','[]','{}','「」'])if(ID.has(l)&&ID.has(r))pairs[ID.get(l)]=ID.get(r);
  // A label with a closing parenthesis and no opener needs strong
  // shape evidence. Otherwise it can replace a J in a product code.
  function listItem(ctx,score){
    const a=types[ctx[k-1]];
    return score>-0.15 && !ctx[k-2] && a>=1 && a<=3 ? 4.5 : 0;
  }
  function logp(ctx) {                                         // ctx: the last k ids, 0 = start of the line
    const key = ctx.join(','); if (memo.has(key)) return memo.get(key);
    const x = new Float32Array(k * d); ctx.forEach((c, j) => x.set(E.subarray(c * d, c * d + d), j * d));
    let L, m = -1e30;
    if (fast) {
      L = fast(x);
      for (let i=0; i<N; i++) if (L[i] > m) m=L[i];
    } else {
    const y = new Float32Array(h); for (let i = 0; i < h; i++) { let s = a[i]; for (let j = 0, o = i * k * d; j < k * d; j++) s += A[o + j] * x[j]; y[i] = s > 0 ? s : 0; }
    const z = new Float32Array(d); for (let i = 0; i < d; i++) { let s = 0; for (let j = 0, o = i * h; j < h; j++) s += B[o + j] * y[j]; z[i] = s; }
    L = new Float32Array(N); for (let i = 0; i < N; i++) { let s = b[i]; for (let j = 0, o = i * d; j < d; j++) s += E[o + j] * z[j]; L[i] = s; if (s > m) m = s; }
    }
    let t = 0; for (let i = 0; i < N; i++) t += Math.exp(L[i] - m); const lz = m + Math.log(t), prev=types[ctx[k-1]], extra = bonusTable[prev];
    // Extremely common digits or initials should not erase strong stroke
    // evidence. Unusual katakana sequences are normal in names and loans.
    const run=prev==5 && types[ctx[k-2]]==5;
    const lead=prev===0?types[ctx[k-2]]:0;
    for (let i=0;i<N;i++) {
      let v=Math.max(L[i]-lz,floor)+extra[i];
      if(lead && lead===types[i]){
        if(lead===1)v+=(ctx[k-3]?1.45:types[ctx[k-4]]===1?1.6:0.0)/.7;
        else if(lead===5)v+=1.6/.7;
      }
      if(types[i]==prev) {
        if(prev==2)v=Math.min(v,0.0/.7);
        if(run)v=Math.max(v,-3.2/.7);
      }
      L[i]=v;
    }
    continueWord(ctx,L);
    continueKana(ctx,L);
    counter(ctx,L);
    kanaSize(ctx[k-1],L);
    scriptContext(ctx,L);
    numberContext(ctx,L);
    // Match a nearby opener. Let the pen evidence decide whether the
    // user has already finished the group.
    for(let j=k-2;j>=0;j--){
      const close=pairs[ctx[j]];
      if(close && ctx.lastIndexOf(close)<j){
        L.mate=close;L.pairGain=Math.min(7.5,2.6-.7*L[close]);
        break;
      }
    }
    if (memo.size > 5000) memo.clear(); memo.set(key, L); return L;
  }
  // A subsequent dot supports a run of initials or version numbers.
  function again(ctx){
    const t=types[ctx[k-1]];
    return !ctx[k-2] && (t===2 || t===1) && types[ctx[k-3]]===t ? 1.9 : 0;
  }
  function bracketHint(L,score){
    return L.pairGain*Math.max(0,Math.min(1,(score+2.25)/1.35));
  }
  // Use the upper quartile so that a small letter does not set its own
  // standard. Without frame coordinates no adjustment is made.
  const forms=[...'ぁぃぅぇぉっゃゅょゎァィゥェォッャュョヮヵヶ'], original=[...'あいうえおつやゆよわアイウエオツヤユヨワカケ'];
  function framedSize(entries){
    const z=entries.map(e=>e.c).filter(t=>t?.size>0).sort((x,y)=>x.size-y.size);
    if(z.length<2)return null;
    const size=Math.max(.38,Math.min(.90,z[Math.floor(.75*z.length)].size));
    const y=z.filter(t=>t.size>=.85*size).map(t=>t.middle).sort((x,y)=>x-y);
    const middle=y.length?y[(y.length-1)>>1]:.50;
    return {size,middle:Math.max(.45,Math.min(.64,middle))};
  }
  function reducedKana(opts,ref){
    if(!opts.size)return opts;
    const middle=ref?ref.middle:.50;
    const centered=Math.max(-.32,Math.min(1,(opts.middle-middle-.020)/.10));
    const small=ref?Math.max(-1,Math.min(1,(.80-opts.size/ref.size)/.20)):0;
    // In a uniformly small row reduce the absolute size prior. A letter
    // is still a full-size kana even when the writer uses half a frame.
    const compact=ref?Math.min(1,Math.max(0,(.63-ref.size)/.15)):0;
    const delta=small*(1.12+.52*compact)+centered*1.15-.66*compact;
    if(!delta)return opts;
    let result;
    for(let i=0;i<opts.length;i++){
      const [c,v]=opts[i], index=forms.indexOf(c);
      if(index<0)continue;
      const j=opts.findIndex(item=>item[0]===original[index]);
      if(j<0)continue;
      const w=opts[j][1],offset=Math.max(v+delta,w-delta)-Math.max(v,w);
      if(!result)result=opts.slice();
      result[i]=[c,v+delta-offset];
      result[j]=[original[index],w-delta-offset];
    }
    return result||opts;
  }
  // A word with exactly one ambiguous character can be checked against
  // both neighbors. Change at most one position. Never touch the user's
  // selected text, add an unavailable letter, or change the stroke cuts.
  const latinMask=spellingNet(from64("DGBAPSIUKIUoYChuKLUmTSr9K0IqLiaYKAwpWCiaKOkl7yZiKhcskSgJKbgoAypHKQYpFif1KMgo7Hw0uf6uF4WWbNhV9/ZsVIFnY62nRiv1r9moY2OUZlSOmvS1p3hvNnuHqfiIl2l0pUiXc3kWU3LzuKTMiYo4cmZRqXpjMYmCrChXehKIWLY2FEV9LqhOwxrYYWZ3v5uBtbhqG1eqps02bFaRiZeK6BZKZp+7aYhbu3v7VlmWeYGoe5t4eMN9QW5542NLkWt6T/y3Hi04YqlkxLGGWp24cZhUdjQMNIM2pDT2MsYwjzQ/Nl40EzRdN8cyRDWILlo06jPnMVox7zKMMZQxvTFdMdo2QjL7Nmk1oDH5M7k1DjFhM6gzKjXHNb40EzSJNHcyRjWmNGczHzJ5M7MxczMZMgE3bTGmNDkzujZkNG01JDQJMhMyQDWyNMY0szImMy81lDD7Mo4yijIuM64xkTAYOAUy7TQFNuIwGTExMR80YTHHNe8xdjOKMgYyYTIMMl0xgzH9MQk0XDVfNNQwqDQkMwM2GbqsuAC5ErhQtd217bSfulO4X7n/uCa4m7eYsL+5Dbb7tGi0o7Nmtqy0/rSytvO41bUDuXG6ebh2uPi4xLNftd+2Ablpuri4dLnZuje4ebvtuIu3l7UvuBy0xriltcK5/7avtw26DLqjuAG757jTtHmzt7VyuSi2QbjIt666VrT8tPmxxbXWuMmw07MivGe3IbYcuz+zTLXxsF23fbaWuki2QrU5th6yvbNdtKy1BLJ6tFm65Ll6ts6z6baJtjq4u21Ztqh4yqtopnmbqIqrkxNGhoWWiZmYaJaZeIaHiIiJd4eIeIqYmHiIdzmHplaop5dq7LeDlvloS7SemHp3eYiYiZmHmZeYdoiYeZiYyomZmGu5aXuZuWaPd6mXZ5eJl3mHaJm5iYeIiYiJuWuIiHuGqFhXe8eKhGR1oXdNqJiXeaipmImpmHmHhoiImHh4Z4aHp5eGWFaZd3iK3ppmhGucycppQvzJM0N4VnV3uYmHhpaKt4lIl5d3lYGneqZm92wduzvSpjqaZpNdq5hMuJuKZpdpp3h3aYepiHeYdpiIaWeJyp22dzd6np9paH3IWoeYmGimWHmYenl4mImIiGiHiIZnl4eIlp+YeXqdhlZ2x9dKmJiIiHeZl5iId4iYiIeJiJd4mYh0pYiYV4lymoebavenzp1Ku41Ulb1bh4amiZdmhoaJiXiGaJepaHd2pMXYhVrZent91xp9evp6iJt6mmiYqneZaHiHaYmXi4qYlXhrtnmKhRmqp3iHmpd4mIiXeIeIh4mIiYh4eHl2eKuIfKhkhqpZp51qgjhKub9os4hMakKnZ5RFmol2h6mKd4eJmHh4i0l5aXt6q2a1h6fPq5e4VzdVmZmYeXioiIeHmHh4l2VpmXmZR6FHmdV3GEi6zt39VDPpe+RZl2F1ONeKh8d5domIiIeIiIiIiJeHiIiKeHiadleXq2yviOWqhcinhSVXqXt5hpd5hoaZiIeYWJd2erfmuWcYabGtl6iYmNmHiGh3iYmXisiYd4aId4h6h5eYmIlpaZdZq+1mTNghLmwqyla+yYt4l2mMiYaZqoh3d4eoh3WH2HyWmah4lKyFZCjMPcmbiIiLQVNn13aXiJd1WIp4mHiHiIiHiYmZmYmHtWm5ubeH2Bfiab+DmWh3W8aLaIeJmHmGqZmIiKh3h5hIiXh2rqF5YqxsPk17xReNmz53NCebiYmYmYeYZZapmWeoZpbLh1a4jHSUqLW7SmUbp1Ode014lmydi4mYmZeJd3iIiHiZeYeKiYZoLJiMWGk9tBfLKbVzqpt5uoiraGeZuGeHqpmXmKp5xq2blbqIMXRRe1rCi6R3Z2WpmXiYZ4lqiJiYqHiIh4eIiGiId5d3qHiZuHi7W5uMd5hYefibeqijiGmJiYeYpnlod4eIiZiImWaFmbioueuWNIRlzY2FVx53x4nFaIhoiIeWh4h4eJeXWGiKipoUmdl5qoXIeYjYmKqIiYmYh5qZiYmXeJiImXeZiIiJmIeHmGaKh4aXd2aJqWx3uVihg7hZt5rJhYeap5lnmKeoWHapiIZ1iXiJl5iHzXxpl8ppNTPYvPlmhGbXp3F1rHyJZWZjmZh4eIl3eIqnZmeLhZKRu6mpqt2JeYvdd3d4mZZ6iHd5emiHeIeZiHeJiItpmJeJ+aqaeFjGh2enmNe2h5iJeJiJdoeIiHiXeIiaeIipqbm4SJy7x6OcXOuTdGSHZ/nad8jHWLmodpe5Z3eYmJh5eXiYa367hZl8jmZNNDYXeqiIdleXmZiIeHqXiHiImImJeIiYh4iHqnmYl6hZhbqWqFmnvVVPJjuZmlxJlHl5ibp3h3mmmXuKhWiJ2IZWqlqvfZTbwme6tqmZdqqJh4iZeIh5iIiJmIiYZ3iJiHeIh4iZiYeYiHeoiJuLumh2ipf8ti14nWdKetd5xqqniIh5d2eHzWR9hWirqUWb6ZkWeJl5mIhpmYd5iphpeZeIeXeYZ3aZimeHdoebh2Z3t31nhzqnR4zZFpGkfDnGish8unqYqbeod4aZeGZ2eZeZiXh3eJiHd2eaF5dXiU7TSudd7MqriUpmirp673tXme1suql3h4mJqal5iHmJqYiXeIiLrJuXeIqJy4xXiduceIiZiHeIeJmIh4eImHiLdXeYt5d72X+yfJdkoUmJmouoNnmph4eYmFmWVJepqImZWUpTr2ZFhNl4mK1pqJmXmniImJmXmYaHhnd4h3eHqIN4d3WZWXmFqrq3mZq4WY7BqnhYiGUsmHhJaHhqiYl5mKh5SHiHqsmJdHz8HWyol5eXi5qYZ4d4m6iHaIeYiYiId4eYiHeXmLmYaFibmHuL27N3xqvJlxk7dqdnuXiZh5mZaWaHWYi2qKiXi5xy68bbRrpC+KXWzb2ZKZu6iWWYy6l6h5eIiHmHZoapiGaGZYeKd1aFSmeXl2mIzOWZkhfMu763dJeaaJloiMnKh5iYiXeYiHaZaneHNaW3qHvIhqWjhcfBmot6GrXImZmXioaIh4mXd4mJaJa0mqq5lLgTh5lZeFhoiIZ5e2mniJp3iIiXmJhph3eKiHmIe3irV4iOWHcZLvlketWruCikdombhbyJeYmKiIiYd3iZh4eHeIdpiYh3qJurZ4iamYZn90p8qIh52XcuWKd4iGenyl5Y+atp2M13aJq4q4t3Rid7yKmdZna3d6qJd3hnd3eYiXWGiImIiIh4l4p4h2iJmYZZuqeJv5Y6RmeEqXmJdohpiIiIeHiIiJaXmXiXhoeomoiYhnt3mqubzoQbqmZ8/LxqdknMZmbJh3d2iIh4iIiJl4iYiIeHellay6qUepma6Dmsu4mlZRhIqIp6Zpp6h5aImHeHiIqJmIqJVJZ1d3abmlGIfMl2eHa63XZFiIiJqHeHd3iIeXiHmoiZmXiGmZiIlmeIGEtIf8dVa5iaiXqpaIeKiVeXiJh3iJmomIZpmHenmKdWN6Z5x4x5anI/hreb67aLmnmImImHiYl4homJiYZGmpl6l02LloZhmYh4dViImZqHd4iZiJd4mJiId4mpeGWXa3XYZpWPeFeKm51mmniquMqLaHpmWKuYqYZ4anh5eIeJeImIiKaph5h5ioeop8h4dZtxVkiXWphnqYvbiZiJdod413h7ppmYZFd6uv6mYxPGrJl6iHprdYiJenmImZh5eIiYmGiYeJaYp5aX7ItlycqaY7UvMbn0WFiIanl5Z5mYmIiYepipaYaHeHeaiHeXd4eXeGh3mZjIiniZOKiJW10dWVlcZ6W8uIp2iapcV0iZeXiKubh3p3iadn1vczIbfII/jD88u5q7aGlJqWl4uIh6eWipioiJiZm2uKi4toiJvJelNpqah6n7y1qn2VLKiJiIl3dZVnenWGioqXe+x9liuFhvmd5pdpl5h5mLeHiYiZiXiGiXiYeHuLyXSKqZjptY+lZbvVZou6d3iJuIeoeZeYZpymdpl4ipiGiGiJh3Z4eImoeYl6lbdHNqOWaHmEa+O133d2WIl7SYqpl3mKp6mniZloZ21sqnWIg2z+M8yJRpV4NZmndoqJinh6l3p5iGl4l2l5pmeJmak6RYVHaYtbWGV7d5hxJ1fTdTgrdrZKlqh5iIdniHiIiIiJiIh4mIiHeHeJiJeXd3S6+YhaaXVrbKq4Z1iYh3iJiJaHiYmJd3mXqJhplYi4h5lKtvRiOhOobNvItl9ptullmoa6qJiJiYeIiInpiIt6d597hpyGyZmXt4ZSiod5iniIh4h4eImZeId4epeXeXeIeoiHeIhpeploXKrBjKm5bYpae1jK17pYiWm4lJl4p4l6l4aWeJmolWSYJT2sWKdpFGvcSoWFiap6WJt3emepd3WIaqdmd3qbmKdrh4lSpci6XUeChJnNiVgdhIyMlJVElopqqbd4WJl2aHd3eauZeZyE2D4YrZ7me5iZfoaIpI+5a4psh6qZh5l2h5ibmXRpSki7uppLvHqepoy5n5moe2l7dKZplZiHiIt4l3WYmYemaHZrm5a1anrXW7l1V6N+KtnEjyZGdmnaa8eVyYrLuWeIiph4iZyb5ZVkmYnIQZqRmqhme3h7dXmImIiIeJiIiIiIeJmHp3ipupWYWZnGSYW4ppqZiuaWHI/pVsZXipioeWdoeqiGWXh3iHioiHl5iIeXd4y7ZVmGmc90sz5Gpne3tpVIXqpplpemmLiXaImHiHqZiVd5uLWlG5aed52I9lVoTcaWeJp3ZJmYh4iZl6iHeIe4iIaIgXm6qnaqxcqDu7qsppOWqqiXl5eXmIh4iIiYiIaoiniWaHeXiYypaImUk27N2riTVouagWeIiIh4lmZ4iJiGeHioZmmpeHd5aGaJdnZ2c3+fq7v+Na5einZ2aVi6aqeIdniYiImXmHqHiYhou5emaYe8q3ShiI5DiENmFOfVXLtmZVmWuJhpmaiIiLiJiIiahaSGmJiZiXp8a5alrokd4qmXeHiYmZh4l3mYiXeJeZiFd2eaaqm6R7PNm7g8t5T8vH2YVUmTiXepiJiIiHioeYloXJiWa3a7aKmYanRMeUOH1ll4Z3qJqNhYi6yG96aad6q2jKeYiYeHeJmIeXdniZqVnYpFSHnHun1HF5mWlYlIatpol5mZhZmYiWmJl2tpqKp2lly2hqg1mavYuoSGb3iJhYp7haeIeJd4iIh3eIeKh5ZXfHSLh4iXGUjddXYta4asWnh5l4h1t2iZlnl4qGd5e5mVaHd6qBqVeJczeYhsiMlqq5iLl3dZl3l6mpiJqYmYiYeJiIeneHhpiLqKh5d1pGu5XHqEWG+0KJSbmZSlmHh2iYaaipeJeYiIiIeXiXiYiZqne5mZiIuqN2X3uPuId2xsmJdneZeHd3jTaeNAg3TzSLMEc3DTcMM4I0ZDhLMpU0TjFvNjM5rTWcNzozszXYMnQwCDahNEg0jTPsMMc2NjQLNBs1YTiWN0Y1mzNHNrk43TZ1N2U4BjIbNYstxzGyNtczITa/MwE3ZTanNr8ywDe5Njk22zUjNB01UzaJNUs4XjRRMwIxCTRLLQCz4DJJNSqYnSvAL7gvzzZDNF80YTfkMRmrn7aFpck1gDF7oPQooi+ILpg2YC1NMJUs5zSYGRS0hKzfNws2gDFGr3iwFjYHNRQyFDheMucwxi98Jx40HDGUM4kwxjhLM8o1OzLyLe0wNjUdNB8gyKrhM+kyVDWXNoszDy6bqimJiZRoGYh4hzh5aImYeHh5a5enSki3iolmZVp4VpWnaKeYZZioiWmIemhXhXd3eYp4hpV6h2lmOYd1SIqHqZdFVZVouseaqjmoaWiFqrdri4hWKZiHkXmVSHmIaYWXaZZpl2iUV0g5p2h4ebl5iSiZmHiGeHhqqYKJeHhGeIkXSmFoZ4eGmSmFlWiKiGVnMomqmZR4eYiIk3WJiYSnhWmZSGgXeEckmJcnl1iEg3tFqWhnlYh5iZiJNpY6ZmuZSJaaaZq5yGd3hkp3WXcpeJdnmqjFl0qayBeoyWakuISXdXSquZhHa4qhSnl2VXaHlqaplohndFiol4GomohneZiIaZdnNnmYlneHWol6aEd5aJmYZnZnJIeZeohaZ2eIhnuJWDmGeHmHeHhoiYmKmJmImIiGWYarh4eIeJdoiWiIild4lUl2hRdnh5Vpl3mHiHqGhFjJWHWIRxZpiIiahagXlymGmap5mlmGhIZql4hql5WKZYWIlJZpeYSWqmqJaZh3eHRoiKiHpWhoh3OodWl2l4WXhndFeIdoiHhnmpYXiIeIdEiJinaHZmqYhieaiHiHh4SIeXiERYhodYaHhYiZdyS4qGmJeZhHmomWl4WVqHdomGdYVpapUjhqhBeHWTcxZRWWlmqqRnK6ODSEpmqJeIZUKVSJg4jFOFWbi3gxJah5lJiHulh8eHlKmXyGaXdYhFeHJ2Y5mDh5WXd5pUpYdmmHarSHmUaBmXlmZrY3OVp2dqiJeJdHVoial4GIOoWWqChmmImZlWrLRZYZiWmRmHc0doRpiGtIp0RlinlGh4V3d6qXeYuqpqaoaWqaiVFpdIiHZ3tpWKiKd6l2SommZ0tHmHeXmLp1WCd3aIiolYWnJ1aIqZaVmGRzuJmqV8h4R4VVNpmSkolyd2WKRGiFWKpHVko3aWlmZEkxV5mKdqiIZHJ4aWmqg5iJZ2hnmLp6Y6l7hXqXprSGlmWGiIgniZKGd2i4iDmHl3qEeTi3eYVmcidThleoMYgnt6WaW1h3mHaHh3h2l4iIdkdKdoaKeIdnWIiphYV3eBN4eZiHhniXVZhSaHmphYmZiYiFaJeah5eWh0hXKGmIZ5p5ipuniCnTl7o5immoWad3d3p6qnZ3dYF7ZTt6SFmLhkdYdjqolliIinl5mXRriWhoWoGoqpdXd6d6dHV3eadlbHqJdlloWEeZaKh1p3lYqok0mRlneaVnSqmYmHZmiZaKmnqImHeGh4ioiYiWiYmYl6ppcoO4aJKHmYh4R5e1eJp3iZh5VymYp2Z4l6mmZ6lWgbW4jYinWKaHZEt6q4eIm6aZV4hpeZlZaLuHk2dZa5l2aIWJeKhpeImKmpmahJd2eJh3aZeXhpp5l4iYmVd3dphqiJoXl6k1iHWGioWYmIiVhJiHaJhXeYSrhpaoloZ1hIh3aZp2iGmFh3RlhrhzqJaahnh4hnaWmJlXVxlVhYiYWJpYlqeWh5l3hGmJmneImRdXmFZmqZuamHaHiZmJlkaoh4eUiHlWeJmZeSiJpnmHmEiJtKjIdih1iYiYiZe4d5WIiBonZ7eYlbZmaIuZWImpayh4pWqIhKeJlHh3aFmoiYiYWomZeWiXi4iXdHmaaYSpq5mnd4qZqJmIh2mbh4F5iYt1mJkoiIiIpWh5V7eCd6N6c2k5d4dqWmeIiGh4Z5eTmoR5qBhTOGhoeoh3d5qISGp4ZpKJd3eYmIeLmImJhEmGd3WZZ4mGp4qamliIeJl5iqGndll2iIdZKmhoaHaWeIWZplF4aoh5h4xTdmZ6tJZqZkiWQ0jFm1hpTpXMWlFZt3aWyVaTKbiHZ5ukiMaJWViWJ5iUZExogqhEOJplNJmYaXl3alGYqHaHqYh4l3l5q5eXpbqkeYeHR5eXh6qKmISJWJd2lomlhmKZeYhYuGVpN4V2hYh3h4hYhIeKiThIWIhohYGXh2OJiZdYiYWJeWmXlpl4eYSIh1l4dZd4mGVplDEolXp5V6aJhmJnhWZmZYiGmGmIWolyZomniZaGmKhneoh4WHhalmelaWmniIh5qIeKiIeKiYGpeXOjlmiHiHmoiYiIc3maiXiHqFh7iXd3kmephYgmiDR4mmiImaZ3enN2uGZ4lmV6i4g2yEh4h4hneZi3loiKq2SJwbd7Z1d5h6iIhphnmalJiIlHmXaJlJapl4h5glqbSYeJeRiYOJh4hIZ3eKWrWXmVdpFbaFp3h5mYWBp4l5aKeiiHZZiXeImIeWeWiDh5h3lXlImIh1ZmmHp4dpV4dWN4iHd3iWloZ2mViYeViZaIhYmBlniJmom6iXaXpmqBiWmIg0aJZplmh2dIiJQWVZiFdpdGiYlTh5louYeXNqc5eIdndoeHp1doh4iJmaV2aJd2mXaVeahniWGHmYmmiYqHd4d5Z4lZiGdHaXiGiaZZWYmGVXdlh4ZHGJeZepineXWIl4d3mHiHiHh5d3qHeIh4h4l4aYiIWHiIiIiIaoh3eWSIh2unaFe5ihlpmqZ6eamGp3eqmXl2eFeYmKuZuoiHWLl3qJeZemdUmJtmRqRoimiFWGaLKJN5ZopkiIh4mZKJaHmnd4WmmkSIqYiCF6sXimlZOJuXmIiIhXeHKWp2iImHeYl7SUqUqnmFtrZ4lIxFN4FmhamjSWq5iqV9nTrKlHKrl5NLqopGl+iGpYSYZ4qhqmK4R2aKiKddiaepVpZ5ZmmFibt2dommWlqneoaHp4h4mahaeJqnmpmWjHGjmJaEWHZ4h5iVl5mKaEiXmGiJeWWIm5eVqGZ6aLM2gYpYI0aFqXh4RXh4iWZ5hndnqKeGioNzbLmCRod3Vye7hIdLi3eVmqmhdoiZZWg5l5FYeYmphDgneTp6mXioiWZjh6SYapbIdVZncnhnmGhmmaZ4eHppeUhmeqGYdneIZ3aJaXp3mHdoOXaXqHR3iomGiniJh3uah4d4mHZ4qoh5eZdnhJd4lZt3hZuYioeZmomHgZaGaXiHmJiUeHeHh2aZg3hzeEmId3l4iIZ5lWikd4WHkkeKZ5iXqKhziYgXd5d5R2l6eGeIlYdnZ3iYiJmHiCF2eLaLh3h7h4VrqJpkZ0d4GpcZc5iWh1SXZ1l3uGeKaZh2mIk1mVmXl4ZZNYhodVKIVJlnaVl3KXaWZsd5h5OWp4h5qIaHhZqoKHd7p2Z6mWhpiXd5iJWHl1p4F5h3GUWYh4d6ybq5p3Srh2VXdDViUaSIJXqVu2dSdoenlYd3hpumiJh1mCiXa0hnp3h4qXeXiIaIh3aHl3N1qJh5dYdGpDlkeaiXeZllaZhreWpniWp4k0iXdnaYqImpmIeWqReYiXdqdVaBgYZYIVmal5Joh0l6iWmXl2iqaIZpiYiHiappiZiFdIV3lnhrmodoiHZ4qTRHgmmGtnhiqGJYF3dIKHJWlGhlNqh4k4pipFdpKVl5hpd4NIp2aTd5d4lbeJlziZhmV3iJVpY5SGl2iZpEl4eEh6ilh5i3mWmZhaR4ioZ4iISpyaeYlHgVmIeHd2aZZlhYeadDp4l2Z3ilh2p6eYeRWpmllrk4ZXlXmnh5cVt4pJl3SImGeYmZaVm4uqmKeIeoiliIZomYokeYaXVHGniZe5WnibKZiZOZiItpk2pnqHeaR5d5iZiWiIhod5SnmkiXhpmKWWiESHdpk4lnZ3l4iilFiWmZh3V2lhd3SYeViFZ4o4iImZapiXiFqYl2iYhmloVllmeZejmiloZqmEeHhpekeKuKaKaIZliJamhWm7eVh5d0h4aZVml4homlFlZIiHmIl3h4d3h1l4holWd4aYiGh4hkhop5eHmYiXeIqHdxh3d3mXlohFRZqYmYeIipeVlGiHSJaYhGWYh3iYZnqZh2p6RmdjZommN5Z3eYhpmId2aBmmh2qXOYdqeXhXgauniYaMg6h5eYd4k5iUOpZ4qVkYd3eYFmV4aYplWYdzd4iGd2momWtniammZkmGp4qEqJd1y2e5Zqd5hohagniXqHa3V4c5aKanh7eHamepeZibiGaKmHehh5k4dWa3haxmdmeFmHc3mrqFSIiot7dxiGuGiKpnmphTiZiLh6p7aIl3iDdYdpl2WWZ6i3Z8grpzNwMvYz1jLjMiAyCDRaNK8zJDK7MWU0CjTsMxQzAzK0MmQ0iTJvMaIy8DF3NKMx7DCSMY/FFjjkrYGrgawIOMi5krYItGYy2r2puF03rzDbOWE0VbbBwKo5yTadNvq4W7qcu4+9JrwZvdeKi5iPh8q5iriNmJqIuImmm3moyqy4apaZScmXiXiLhoh7aIFKe5ZZWKqEmaaWeLWKiZSjaWZZlod1lZiWeZp6lbaGeYt0d5hmQll6qGZ4d0eXWTi1d5GoZLd2WGY0OJdWWYaYl3p3uIWGt3l4WJpFW1gZGotXmFaWmLdoaaR2d5VUdZmKeWiIl1Y3N4lGiIiqtlhYl5ehhruKaHk1l4V1ZoeagTm1enp6mXiqVod3d5iHpKdpZmiGmHV2uIaIiUinUlWni5R2mEVkSJeXirpHd1VoKbV1kpdZy1WJezT2h3tjZnqKipyZi1dXeIlZmZhop3kYlkuCiIeneGhXpkV5moV2mIZxl2Wocpl3h6hpmIZrmWiGV5mXiIdYo5qjI2c4imhhR4d2h2irWqdGl4WKdZiYlWt5mYd6dYlml4qJd3Z2aHqJhnZUiHZqN9homndpd3dJd2alh3YZWHVmpmZIu0pmiXiIVXh4opdYuEV5OYh5GRpnh5tojraKd4akYnqXd7eIm5l3haVyihWGmHiYdXh5KWmXWHaJR3iIZkibWJileZmWdqakOnR5eZl2ibhYl0gZZ6uEh3g4SamGJmS4i2eIeIeaqISXkmdGZ1iWV3iViCqLpnOIhkd6eVh6cYo4enixZ5Z3WWmKhJiVvGaminiVpHZ3andoh3Z6h4l5iJTSRInGh6apVYOpqIhlWjhIWDdIg5WmeXi5pmlcFYWqSVVYeGZ1j2enhpRnxFaGeGl4WYh2Z3Zmh1pmiHVnRoiGebl5d4lmpKVkiBWIqHiXhHeYFmqXiKiTeIlnd0mWlod4aIh0mmdYl5G3k5eFe3a2WRhZqZxhmJY6t6l4mZdYlmOjZ3a6xWmWcakpinXFSHZGGFmneKZ3upi4d8uZcbVGiqlxtoZ3dleKhJoWdnW7eYqZtHSXant3qphUpoi6abZTaJnJaKazRVdJaEpGqTl7V0kXtXh2nHZrWGZnISZ4tnaJqolTl2hnVJmYaWtpa3V2iBeIdZerZWanZmhoU7dWYXd6pJiKh5r3VnQsjVeUeTUXFVeoNESTTleGV1ZWNip3lWt0ZEc3WllHlq2XdJfHhmmpd5SbZmdkWsWmf2pXp2ZXenlnlli4ZWclqobnaqd6WHmIiHaEdxa4edWjIQ=="),f16,27,6),kanaMask=spellingNet(from64("DGBAViKxJLknyygTJt0m1iWoJU0nDSUIJgUobCdaJ7AmsSdKJ64neic1J28lNicDKDQo/CZQJskm7Se5JuonbScpKXsnoigvJUQn5yU2KFQkLyZ+JEQnFSZnJvgnEih6J4AnEybOKIkn4igBJ4MnBCY2KEYmQCjwKMYoTSYFKFUpkie2JvAm/CUtKGYlwCijKMQlOycXJNUq7icaKYQoZiljKFkoGip5Kr8qqyxmKvjiqjV6ikeuWGL8JHx3d1qCkWdFmFcUlhJ3d6bHGVtsOxerFldur4KdVhlGuzm9hJhb32lkxlMm/1u1s7cddjlr1HFHJoaMu2QemWmYeCFFiH27m2htuxiGZidWeRiHqFhZ95bMN09onYz5lXNkzvusdqNYqaz44fUmQ5vqSHlRsmR7m0E4tqe6SkdHeZj4aGWfzCzUiTl9uR3ZZ21r7PO5nDuGmaT5uJQ3+K6K2aVXmovI9JoVqqp67GgUynqKeqYs5sWBnHZWtZXBqN0uprWd34pWk3X5+h1JmJV/R5d5mp+kqUoVeB6mvTUalo57S2xcmx+nWkV4+InNRhp1nqPWphasjoKq42Mmj3lqd1ZkbIjBm4FsnamFrKYVSqNlt4smGnOn53d7WIV79xQ1umNWixRnaoWmiCFumZalq0F5uDtrmBRomimphxZvZxSIqRt5m0S4aYdon4qDWWtmGXqMqmg5p3WVGll9rBbSGm1pj3uadXaLb0yme1mLn0ubhRvH1bm2ami5yL+Uyp+YJKymexaWhJuFjCvL5G+YnRqY2EdYp3s4nzdZPIt4g5wcdZkTPsVh2YXtMfQzghfJiKp7e0Xca58VbEyTW2gzTxTMSsiIPRnsWYt4nYpmd/pVQ2vPbcuaNpd9G5umeZe/qIzJRkz5yXp32qF4RZR5dfemtRyGiU4yuzMmNqYxJDVmN/U0ADhpNv8zjzXIN9sz3zOFMFo2cDb2NZYzxTSkNLM1kjelMrY1PThzNpkydjbpNFM11zHPNNw3HjYBOD8zczRbMrUydTRxMdAxczVWNbk2bTVUMsE2PzLRNLQ2xDQaNgw0sTUyNh42ZTUWOG447zF8NZwzBzQONIk0mTPnNvo03zSYMX424TgMNDk2dDaDNF8zgDVxMkY1WzGeNsk0ADb9NCU3FDcCN9I0CDc9NO419jbjN6y0ibk9um6zD7i7tz+4RbiTucyyQbdIu920G7blsVS237aiuFi3j7rfuZa4vbqhtBu58btTuFS0O7g7t/i5qLJKuXe7EbX7ufu1G7Z9tru2r7eBsF6xB7a6uG22VbkZtTa8frRbuGS6Kryutjaz6rsDul66NbW6uWS5XrE4t1y3VrQBt7O2hLR8vLu0XriKsfG1MbuItDS5Srott5e0F7eGsEOy5bCUt/S0H7eBtky7DbsXuri2ertNtf629biQvId5doibiIdKkyNKGMjBs4QSoraIh3WnlpiKl4d3iHlpdoiIiHhph6mIiJmIiIiIiMiWd4ireCX96NN46Yo1Ga+N4alYmYeZaen1nFaKiKiXiHd5iKiniHd4eKineImIh6iXmXmIiOnlilh5iamWd2d5mnrYmIenmM/0k90YhJqNdrt3WZeniWl4aHmHiIl4eIh5h5iIh5h4iHiIeHl4qIiViVvNd38vWYaJeHeZjHd5d5mXiIh4iIiZeIiYiFh5q8laRXF46IZ4aHiZeIiIiHh4iIiIiIiIiXh5h4h4mJmJiYl4h4m4pFlpia7EeJZUGN2Xo4d5aHd5lWa6yHiIeJmIh5iYiGiIeWyXqXWaab+Ja3l5h4h3mXeXiIiIiIiIiIiJd5iIiJmJeJd3mKmIhneah4bBqYhobrq4mpqmRYq1WXqcWpiImImIeKaIdoeXd9iVi6xpp4+7lYNG1JaZqXWnh3iIeImHiJiYqaiZqbKGll6KmdXFt0EoiZd4iHepeYiYiIiIiXiIiIiIiHh6iIiIiHeImZiJiKeYhmmqlma5F6pmipaVena1i4dnl3ipd4mId4iZmIiIZ3iIiYd7hZqVZ8Vf24Z92paouJVpl4aZh5iIl5h5dld5iceddiZXhYi8iflkFKeKmJaIeYiYiIeIiHh5mKiIh5iIiIiIiLm2dziLWTq8aTv3b4hopsn9TJqpWJpqipiHiXmIiXiJiImImIh4iImImZq4eDa7i+f3eFpsireaiMZYeoqHZseZqHh5h4iHiKhpiXmYh/jGZkhe2JdInGfpmIiHeXiYh4mIh5mYiIh4iJiIiJiHh4eIiJiIh3iId2bvasXum4eqa5iJp5m4eId3d6mIiKiJmMmmRmeLt1qSo/vWvnloWneZp5eHeHaIh4iIiJh4h4iId4eIiIdqdniWd0iMmcqapf1pdp1/NJlbRKyIi4h2eViqiYiIh4iHiKiHd5eImIdXh5dkqSLqYs0XbIlamXeYioiIiJeJiXl4iJiIiHiYmIiIiHd4mYmHiHtq4lqd+MWTuiPKh1lph6l3mKiJeIiZd3m5mpXCqfhodlbGpZeXiXeYiYiXiHiIh2h5d5iXh2h6domImEOIZ32XVBiMm+a2lqWUuCbKmZmYiIiIiGhqdqiYl4iYeHeIeJeIaHmZiEl6eHd1qqifK8SXEqmXimmbeoeYeHmIh3h5h4iIiIiJl4iIiKmniIeJmLmVtIhVp4Y3GmZ6iJd4mmaZmIiIiIiIiJiIeHh4iMVBuqhoxXmIeJmJh4iImIiIiIiYiIiIiJiXeJmJiJiHeJlmiRWLrnrYaGdWe0fJt4iYd4h3eIiXeIh4iIh4iImImIiIiYh4iJiZl4iJiGXYNqOXF5indXiIZ4mJl5h4iXl5iJiIiJiIiYeJiImphWeslnphhSh69It4RqWPlZaXiXeYeHh5iJiHiImJiZmHiLq3Z2eamY/MlZZyl2eWZtFXxZiGiJdKuHd5h4iHaHh5h7qYlnE6sxm0nJWSmkG/uoeIaYh4l3h5iIeHh4h4h4iIiIiId5mJiESqmky6ho06Rqz6iKaUqEWZh3iJl5mHh3iJh4iIiHh5iJmHh5iXh3iIiEiLp6qWhsX5e2lYa6W1x2V7eWd5eHiImHuWhbR4Z/rkVVpcuKipmIaYimmJeJiHmHiIeIiIiIh4d5mIh3eoiHaZiladiBlc1pipdni3iIiJiIiJeXh4eIiIiKiIh4iIeFVFasySqOZxdLw8RKeIeXeYeYeniHiId2h4h5mIiGhqh5mIh6mYqph4h/q1VHdrqGgXdadbZohMuIl5qYZ5mneIeWd1qauINve4cqtEclpYafiYlrSzqyWqenmIh3h4h2laZ6mHmHlXvFmKeHo4zUl7irp1zhiMeWpFzzibeFhH7kiqiXhlzDiamnh4iJh4mJmIh4eIiJmqdoa7iG3qtfxbiqt6pbjZjIeYiZeJeVhbc6d2mJh4lqN6Yc/SvZZNdM10zWUYXpqXVKqVZ4d6d3qHlniJeHh4iVWLmKqoh9i5VUimeGyxGTpDc5tploeYhnh4domYiHh4h5iIh5mYiYeHiRmFhTWIdplnqJa3moiYhoiZiHiIiIiIiYh5hoiYiHlpl4eXh5a2u61UpYemV3m9f5eGl3d4dnh5h4iIl4h3iIh4d3mXiIiId2e6/IqptpaWh1mXl4iIiIiIiIiIiIiHmKmIhmeJiep2SXiYiug7Flqne4loiJiJtpiIiJd4h4iIiJiXiJh4h4iIiIqoi4ZY2Lfp495oQbJ1uCXbxYeIeIh3d2eIiIiYhnh5h4iIiIeIiIiHmJiId4iYiKqrdGlJsdk5q8bpppeZl4eYiIiIh5iIiImJl4iId7i2hoiJetVSM+n3cZeiSGz4N5eoiGp5WrdmZpaJlteTZSx9q7GelehY9Yd3h3eHhYeIh4eIl3h5iIiIh4mIh4iYmMiKxZiIRjaWk/mGOKiJiJeoeYiJmIiImHiIiIiHmHh5h4iIiIh5l4iIh4m4h2eJmIcrE32U05W/MttVVJdqeqiqiomYiIiJmJeaericifZEdr2GlpeXiHiYh4mYiJmIiYiIiIiIiIh4iYeJiJmGemaIiodmx5O9m5ZRt4esloeXmYd3h5eYmIiIh3h5iJiIl4d4iIiHh6mnaHaJiJi60jJCtL+3gXjD2qeIp2aomoiIeJmJiHeIl5mJp2qLh3iHp41zo6gvV6i3uHdoanh6lpmHd4h5iJiIiJmId3aIeHeqmnmbiIXIqLsShsV7q5OJc5eZmHeZh3h6l5h3hqimeJaHmOeIk2bWGquHxJiHZ4mIeIeIiJiJiJiIiIiId5iIiGuYmJZ4iHmaihp1VZd4d4eYiJiIiIiHiIiJh5iIiIiIiYiIh5mYmIiIiImYiHiJmadfi2hploamZ1iHpoiXiXiIl5mWZ3eKeLiWdZqYRmanZ9iYRDr1mIxXjoinZ4h2aImIh4h4iIiHeIiIiHiImImIh4mJhoaIeKWodLcYk5Vmp1moh3h3eIl5l3h4iImId3iJiah4mKh2eLWchrzvN785aIV4hYtnYZeHp2eYd3iJiJiIh5iIeIiIibqGiWh5un2Ukc/lnoiIiId6ioeJiIiIiIh5iImIh4iIiIeIl5iXmHeZh9UoPGVD5fc3rFbbjoh4mXiIh3iIhol4hoeouJpleIylMYZFZKWzuyO7imqJd4iHmWhqd6iIp4mIhoh4mEaIq4y2dvi3aiI6wne4uHRIqoe2iIh3dXl6iKiHl3h5h5mIh4iIh5iIiKmXeHZ4ibipa7/VtYtZppXVdWx2ZYZseoiYipiIiImZqYiYaMiLgmG0fHiWXIaGSIiXaXiJd4mImXl4iHiIiJmYiHeGmJmIiLkSpeUyuZmIiImIiIiJiIiIiIiYiImYmHiIiKiHd8eneGmKiYdoEkopx79mGGiLuIiFiGa5h4iIeIl3mHh5h6mXh5mHmJiHh/jVV3aJqYh6dHt2qYd5l5iIhoiJl5iIiJiIiJl3mLeom4jIqKhId4GMqYiIh4eIh4iJiJiIiIiIiIiIiIiIeYmXmHqniYl4qMVEy8xxpXeZeJh5h3iIeIh3iIiIiIh4iJmYiIiImKdnlmdXeFGjp+N2d6iXyVaoy4mYh5iHh4iIiIiHiIiIiIiIh4iIiIiIiXl5mImYelp5TKqnl/nqZml4dZSGiFZcS4iIiJiYh5iXl3l4mYjXh2yjt435NYoyu5l7h6p5eZeIiYiHiYh4h4eIh6mYaIZ5iCOnf4alNmzHWXQ0OZeXiIdpiYh4iIiIiIh5iJh4iJqXiId4h4dpmYWIaWuVejnxtpmJeXloqYeZiHd4dnd6hoiIeHh5h5mWaePUjrvB3nx5qJiYV5i4mIm4emh5iJmIh4iJiIiIiImYd3eJiIiYiHh4eGnW/HiniohGqViauoeHiXiIh4iIiJiIiKiHdnd4l4mYjIeIubJO+5Kd35eIeHmKiXiXiIiIh2h7hqiHhvbFeph5qapq6Go4cYmYiJeIeJmJh5mYmYiJeJiIiIiIiJmJmMaHZEpoq6+ueEuWi4enh3iZi4iXh4iHh3mIh4h4l4iIiIiIiIiIh4eIeKh3l5aZZ6abSonKUZpnx5lLjKmJiIh5ioiIh4eIiKeGdYeIlzzY+bTLcpmohnaJmJeYd4iIh4h4h5iIh3h5iJmHiIiHh4eJiaiHh5eqhqfXl7VzZZW4t4R7+5eImHeYhoiIiIiIiIiYiJiIh5iYiIh5mWmvevt3SoqVpoinmoeIh4iIl4h4eIiHiHl5d4iYeMiImcumV6GKGplZ1qdlilSadnh4iImHl6mYaYeHmNV2U2dJmG2HO4ZB+Jh2h3iZmYiIh4h4h4iId5iIiImJeIiYmJeIl2eHqcVI+0iyp4psdbmWiJh4h4mIl3iIiJh3eYiIeGeHiGV7qFiJd/mjYct6OmeoqIdcmJiod3iIaHiJeIiHh3eYmIeJmKiWd6mbqYnZJ4S3gZeYmIWIeZeYmXiYd3mIiIiImIiHiIiIiHeIh3iHd5dWeLhmloqWmpwYaImHmIe4p4eHeIiJmHh5iImYaEVLQai2WbipdZdIg4iXiHiIiJiJh4iIiIh5iImHiLw33zUUOhY4lDeHODUxczgcOhoxTDe9NJ052jnpNRw53TRvNSM78TUxOGE2rDVBOBI1EDY3OlkzkzSEOIk4UDiNOfc1CjRoNG41qDkQOvw3jjGINkk5gDe5Nag4UTkcOc80izE9NUU49TsJNfk08TXhNF83GDjAOEE42zXNOdI2JjVdOd4xuydvtc+maTHAM2It1TTgNKIpMqKJsquwazBKsFUwGTCIN+M0XrJNMdE1x68mNwk1TzbfMm4uYioXOFg2PbPfNZQ0hzb2MNQr5p3ILBMvvbdmMZs4WqTcNQc04ywDKdcsTzdNNN031jCetKAt4zAOspkhKi7Mq5aymTGadoV1mniJlIeYdJiHaGaZlXqnepZ2inZDZ4kXiGhYhTaIi4loiVhYeolpqmSIiEm2lzdkl3eoNaeml2qIead3d3h6aJZliHOIiYqliHOIZqiVK2FGeoZpeXl3ZoOWZldphYZ2RniImJemhYdoeIWJlpi4eIWIeWdmh4emiJqFkaiZSnmJaJdjR4iYZqeYhpZ3Vlh5qZqXiIO5mIZ5gaipiKdEaYh2iFiWi0WYepepV5mYaHh2glqZh3eJeYlnqZOnloqXhoiJqaWmgYi4ebaIqYhJaIaEiIl1eXdYepdpuIZ2moWIWXk5eZi3l4h4eJiIZndqeGmYhWhqinZ5dZm4dZhpaXVpdlcYiWqpeHhYd4WJgpqIeJeYeJepdmSXWGebRWipZVSqSVp6mpWYpIimZix8VLRpJmV3SWRFh6ypWHiZy0hRqYmdiTSXdqGXaneHNomYejh4WoSIiJt4hmdreIZBSJeTZmZnl2d3l1c4eJVCiJqomEl3WomEqIaZp1aoh4hoaIeGppZneYeYeEmHWIloiYh3mZiBd3S3homGl4aYlYd3mJlIh3lJRph4iHinpUeKenaqqpONxnSjZUSaiGk4dXqYepORxXc2dneHoVq0JYxKhqp0d5mJXKWGg3OWdopYiYhXlnMXaXpzeXWaSZdHWYhpmGgyeZlphqiSlVmYeGmIiJZ4mHRplWh4eYiZl0mHi4doeHdqinZ2eWZFqKp3m7d4iEmbankWl5ipuLp6c4VIWImJmGZqiXZ3m3qJh4d6V5eXeWeHiJh5g5h4iZeZeomIiGh0aJo4iZeYd6mGp6SXYXeIhnqoeHZ4aFd6h5iLWYhml4iIdnhYeXaGeWiJaFt5iIamh4dpiXdEiIhniXh4aHdXGYaXmXmHZnibhmlpmXi4WKixR2dYiIiXk2p0eJmmeZNIirhYuJaViIZ3OZVGaIiziKp3iLaXt4h4h4mZmJlqd4mHhYiFeJOIiXiGd3lpiJiKeIaIOIhmZ5hmepeIV5mXWXaZZ4GHmHmTlYdlm6mpe5lZpEgYiGWZiXlXeZiHaFszVnu01Zpocyijdbd6dnmLa3pohmioumOpdZppa3iahGk1mZenWVh6QqmJepmZSIZ6mpp0FqmIQleqmGqaaWV5hmd6MmNoiLlXd4iZh6h3mZiZiHmWiKJ5Z4iHeLl4ZoeZh3WHaHlnmZV4l5eIeUh2OYcVSJOHd5iXZlqJiYZoeYiKiYlZdYiYiHiZdYaXmJloh5d1iTVoJ3lXWZJZeLhmiZZphIdZGreImHeJh3lneJh1eWeJOZeKhoiahqZZFpd2ZoiYiWiImJiHeKp5aIaViIh3YohoSJiIhpiHaIp2mciXOHdqmIxpiJiKaomHiplaiIhGaXeogmV4mYiIiYhXeJGnKYmIeIdqZniZeGdYJZeKmXmniXeThYdzd3GUiZinlXnIanx4h4lniKl1eHqVWKl4aaeJhHiYiHuJiKkXhziXmWRoSIk6g3mZh1h4hnSYdne3iHd3SHmIapaJeHZ1mKdniHeGd1iGNpeGm6uIiYepmJlml4mVdxaKioZ4iIuoi7Z6ipqYpnh4mGeXiGpzd5mIuJd3mWaqh4iZWqmHh3VYdKlmaJd4aFd5aYeZaZGGiWc3Z4h2cWeYh5mkeKh6h5WHSmV4mWiYd5lnl4iolZiTh4mGd4iXmKiYeXdIZmlHlphkiVmHiEeWeImJiGlVhnmVmIeBaIioh5OWiLapeJWnhZm3spp8mHhHiJS5hop5hkh5dWg6WGSWdnGJdUl4p5mFiXVamJNXhoaWeFWIuIdFaZRpeYqniIRmaYiomonEuXc3WZlXV1GFiSl3mlh5iYmZp5R3hHSEJymYdmmKaIWnhms3iIOGm5E5Zolzh4eah0V4iIiXmalyeoNyZnh5V4iISXSZk2iXl3molIqZmIqZiVh6iDQahph4d5mYZUhahpVmmXh5d4SWiGh4mImJaGmFqJhmeJqId5KIl2h4hopIdneIhIeadYmXaXh4SIaImVqYlomWWJmoeYSIgYaJh4iIhmh4iViJhnFIV5l4hnmlnEaoZ3eIeZiXa5NyaJaJlnhmZldpSIiJdZd5p1d5eJiWgXR3iVdHl3uZNqeoeYmqWpaqd4ikeXeoaGRZh3dBhotXlJeJqaZ2jGh5SHmZaIiZV4u2aImoFpiHiJh5lYhYmphnqIeXiZaFWpeGiZqGa2d4iYN5lpiWWKe2iGh5dahnqKeKaFhpx2hoanaXpnioRUh7NKcpiGmLWaloJrmJpKh0lhiHmIh5mJhlaGiGpoendqhoe2aYmImpdIhhaHmJdGiahHhYmYiXd1doiFeYiWc3i5lnmWh1eqWHVnl5WGWIaJeGmZeod4NXl4lZhERYeqmZeIiJVXl2d5mYZ2eZmHaHhIdnqaF2g4iXiJdIZ5aImIZ3mIaZh4iYlYaHdyeIeIh2eKdneHeJeIhai3ioeIZ2l3iFl0aGiJiIWIm4WXFmiJmHh4i1pmWLiYWZiYl5l6mXmXeKeYaoWIiIiYiBh4loWJeXl3iJWJNmp0eZiLp5d4aIeHV5uTmHmW6WaIyIh4m4VGpDdmnJwpqJeViamaiJVaqYiol3eYY9dKeHmHmkuJMSqXiThmmZaIh3lYmXiJpJd6hWGZiVmaqWm3g6g5dKaKhpgWdnh4l3hnOHinmIWRyDllmJl5h5mJWol4Z2aJSHdYc3iGWJiYdneaaZiIeFd3aXiJdIaHqFaZeYiZaYdZiWGZgph4eYeLZxd1RodUmXepd6mZd4dYmIdzaEqIN2hmmUhmqViZeWh4h5eYFYpnaniJh3Z4pomJhjhViKSHmJmGd4emiIi7eFiHh3d4mXdld1aLN4qaSGeGqYiYFmhml6hoeBl2hoWIs6mIiKanhoaIiGhmV6eWiHl5N4aVmHiUZ4mXaZmJmHdYh3g5aKm4llmoh5l4d3iKiZcXiXiYh5R5eJd4mIZ4d4aKeIeYeFiKSYiIeYd5iHp3iGc2WGl3dnmKiad4pnKGmHaYiGmYt2l4eXd1ZxeVmGKqeHiUdpmXeYd4Z4mpiHl4eIlYmGhVeHmJmXd1mYmIOEimqHhXWIqqqGiXN6poiVh6h3aolpiHl3iIqpRnR0iHiYiKSoqnWXlxg5dqR4e3qWaan4tqhcl4eX1npVJ2h2dZmfaYWYs5FYe5opqKqpmWi1aoeIR5d7dUhmV5l3eXdhR1l2aHe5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"),f16,86,6);
  const regularKana=new Map([...'ァィゥェォャュョッヮヵヶ'].map((c,i)=>[c,'アイウエオヤユヨツワカケ'[i]]));
// Compare one Latin run with the same letters read as two words. The
// spelling net only supplies supporting evidence for an available capital.
function potentialBreak(chars,entries,before,emit) {
  const n=chars.length;
  if(n<6||n>25 || !latinMask || /[A-Za-z]$/.test(before))return;
  if(!/^[A-Za-z][a-z]+$/.test(chars.join('')))return;
  const proposals=[];
  for(let i=3;i<=n-3;i++) {
    const e=entries[i],c=chars[i],cap=c.toUpperCase();
    if(e.fixed)continue;
    const a=e.c.find(a=>a[0]===c),b=e.c.find(a=>a[0]===cap);
    if(!a||!b||b[1]<a[1]+.65)continue;
    const gap=b[1]-a[1];
    proposals.push([i,cap,gap]);
  }
  if(!proposals.length)return;
  const seq=chars.map(c=>Math.abs(indices[ID.get(c)]));
  function value(i,start,end){
    const read=j=>j<start||j>=end?0:seq[j];
    const v=latinMask([read(i-3),read(i-2),read(i-1),read(i+1),read(i+2),read(i+3)]);
    let m=-Infinity,z=0;
    for(let j=1;j<v.length;j++)m=Math.max(m,v[j]);
    for(let j=1;j<v.length;j++)z+=Math.exp(v[j]-m);
    return Math.max(-3,Math.min(3,v[seq[i]]-m-Math.log(z/(v.length-1))));
  }
  function follow(start,end){
    const a=[0,0,0,0];
    let s=0;
    for(let i=start;i<end;i++){
      if(i>start)s+=Math.max(-3,Math.min(3,latinScores(a)[seq[i]]));
      a.shift();a.push(seq[i]);
    }
    return s;
  }
  const joined=seq.map((_,i)=>value(i,0,n)),base=joined.reduce((a,b)=>a+b,0),forward=follow(0,n);
  const sizes=entries.map(e=>e.c?.size||0),heights=sizes.slice(1).sort((a,b)=>a-b);
  const ref=heights[Math.floor(heights.length*.5)];
  for(const [i,cap,gap] of proposals){
    let l=0,r=0;
    for(let j=0;j<i;j++)l+=j>=i-3?value(j,0,i):joined[j];
    for(let j=i;j<n;j++)r+=j<i+3?value(j,i,n):joined[j];
    if(l+r-base<2.5 || l/i<.5 || r/(n-i)<.5)continue;
    const f=follow(0,i)+follow(i,n)-forward;
    const z=ref>0&&sizes[i]>0?Math.max(-1,Math.min(1,Math.log(sizes[i]/ref)*3)):0;
    emit(i,cap,gap,l+r-base,f,z);
  }
}

  // The first letter of a word often has two visual readings. A capital
  // favored by context can still be small compared with this writer's
  // other letters. Use only a lower-case alternative offered by the pen.
  function adjustInitial(chars,entries,before){
    const n=chars.length;
    if(n<4||n>25||/[0-9A-Za-z-]$/.test(before)||entries.some(e=>e.fixed))return chars;
    if(!/^[CKOPSUVWXZ][a-z]{2,}(?:[A-Z][a-z]{2,})?$/.test(chars.join('')))return chars;
    const c=chars[0],lo=c.toLowerCase(),q=entries[0].c,pen=q?.initial?.[lo];
    if(!pen)return chars;
    // In a single word a large initial is common even with little
    // size evidence. Be stricter except for letters with a tall stem.
    if(!'kp'.includes(lo)&&!chars.slice(1).some(t=>/[A-Z]/.test(t)))return chars;
    const a=q.find(t=>t[0]===lo),b=q.find(t=>t[0]===c);
    if(!a||!b||a[1]<b[1]-.10)return chars;
    const size=e=>e.c?.size||e.extent||0;
    const side=size(entries[0]),heights=[];
    if(!side)return chars;
    for(let j=1;j<n;j++){
      const h=size(entries[j]);
      if(!h)continue;
      const prior='cenorsuvxz'.includes(chars[j])?-.24:'bdfghjklpqty'.includes(chars[j])?.24:0;
      heights.push(Math.log(h)-prior);
    }
    const k=heights.length;
    if(k<3)return chars;
    heights.sort((a,b)=>a-b);
    const ref=(heights[k>>1]+heights[(k-1)>>1])*.5;
    const [stroke,slope,mid]=pen;
    const rel=Math.max(-1,Math.min(1,ref-Math.log(side)+mid));
    if(.85*(stroke+slope*rel)<.90)return chars;
    const out=chars.slice();
    out[0]=lo;
    return out;
  }
  function reconsider(chars,entries,before){
    return adjustInitial(checkRun(chars,entries,before),entries,before);
  }

  function checkRun(chars,entries,before){
    const out=checkSpelling(chars,entries,before);
    if(out!==chars || entries.some(e=>e.fixed))return out;
    let best=2,change=-1,capital;
    potentialBreak(chars,entries,before,(i,c,gap,lift,forward,relative)=>{
      const s=Math.min(3,gap)+relative+.4*Math.min(8,lift)+.35*Math.max(-5,Math.min(5,forward));
      if(s>best){best=s;change=i;capital=c;}
    });
    if(change<0)return chars;
    const v=chars.slice();v[change]=capital;return v;
  }
  function checkSpelling(chars,entries,before){
    const n=chars.length;
    if(n<3 || n>25)return chars;
    const text=chars.join('');
    const latin=n>=5 && latinMask && /^[A-Za-z][a-z]+$/.test(text);
    const katakana=kanaMask && /^[ァ-ヶー]+$/.test(text);
    if(!latin && !katakana)return chars;
    if(before && (latin?/[A-Za-z]$/:/[ァ-ヶー]$/).test(before))return chars;
    const net=latin?latinMask:kanaMask;
    const [extra,weight,threshold,minimum,margin]=latin?[0.0, 0.45, 0.55, 1.0, 1.0]:[0.25, 0.18, 0.55, 0.7, 1.0];
    const token=c=>latin?Math.abs(indices[ID.get(c)]):toKana[ID.get(c)];
    const ids=chars.map(c=>ID.get(c)),seq=chars.map(token);
    if(seq.some(t=>!t))return chars;
    const context=c=>[...Array(k).fill(0),...[...before].map(c=>ID.get(c)||0),...ids.slice(0,c)].slice(-k);
    const clipped=q=>Math.max(-3,Math.min(3,q));
    function evaluate(i){
      const v=net([seq[i-3]||0,seq[i-2]||0,seq[i-1]||0,seq[i+1]||0,seq[i+2]||0,seq[i+3]||0]);
      let m=-Infinity,z=0;
      for(let j=1;j<v.length;j++)m=Math.max(m,v[j]);
      for(let j=1;j<v.length;j++)z+=Math.exp(v[j]-m);
      const lz=m+Math.log(z/(v.length-1));
      for(let j=1;j<v.length;j++)v[j]-=lz;
      return v;
    }
    function fit(i,id){
      const ctx=context(i);let score=0;
      for(let j=i;j<Math.min(i+1+k,n);j++){
        const a=j===i?id:ids[j];
        score+=.7*logp(ctx)[a];
        ctx.shift();ctx.push(a);
      }
      return score;
    }
    let base=0,change=-1,best=threshold,letter;
    const values=[];
    for(let i=0;i<n;i++){
      const q=evaluate(i);
      values.push(q);base+=clipped(q[seq[i]]);
    }
    for(let i=0;i<n;i++){
      const e=entries[i];
      if(e.fixed)continue;
      const current=chars[i],original=seq[i];
      const w=e.c.find(a=>a[0]===current)?.[1];
      if(w===undefined)continue;
      let prior;
      for(const [c,v] of e.c){
        if(c===current || v<w-6.4 || !ID.has(c))continue;
        const next=token(c);
        if(!next || (latin && (c===c.toUpperCase())!==(current===current.toUpperCase())))continue;
        if(!latin && (regularKana.get(c)||c)===(regularKana.get(current)||current))continue;
        const ev=values[i][next],lift=ev-values[i][original];
        if(ev<=.1 || lift<=.25)continue;
        let d=clipped(ev)-clipped(values[i][original]);
        seq[i]=next;
        for(let j=Math.max(0,i-3);j<=Math.min(n-1,i+3);j++)if(i!==j)
          d+=clipped(evaluate(j)[seq[j]])-clipped(values[j][seq[j]]);
        seq[i]=original;
        if((base+d)/n<minimum || d<margin)continue;
        if(prior===undefined)prior=fit(i,ids[i]);
        const lm=fit(i,ID.get(c))-prior;
        if(v-w+lm < -6)continue;
        const sc=v-w+.45*lm+extra*Math.min(4,lift)+weight*Math.min(8,d);
        if(sc>best){best=sc;change=i;letter=c;}
      }
    }
    if(change<0)return chars;
    const out=chars.slice();out[change]=letter;return out;
  }

  function best(entries, start = '', preview = 0) {                         // beam search over the whole line; start: text already there
    const ref=framedSize(entries);
    const c0 = [...Array(k).fill(0), ...[...start].map(c => ID.get(c) || 0)].slice(-k); let beam = [{ ctx: c0, s: 0, out: [] }];
    for (let j=0; j<entries.length; j++) {
      const e=entries[j];
      const opts = e.fixed ? [[e.fixed, 0]] : reducedKana(e.c,ref), next = [];
      for (const q of beam) { const L = logp(q.ctx); for (const [c, sc] of opts) { const id = ID.get(c) || 0; const credit=!e.fixed && e.c.op?opHint(L,c,id,e.c.op):0;
        const back=q.due && types[id]!==1?q.due:0;
        next.push({ ctx: [...q.ctx.slice(1), id], due:credit && c===e.c.op?credit:0, s: q.s + sc + credit - back + (L.loanEnd && c==='へ' && j+1===entries.length && !e.fixed?1.13:0) + (id===L.mate && !e.fixed?bracketHint(L,c===']'&&e.c.bars?0:sc):0) + (c===')'&&!e.fixed?listItem(q.ctx,sc):0) + (c==='.'?again(q.ctx):0) + ((types[q.ctx[k-1]]==1 && types[id]==1) ? Math.min(-0.5,lam*L[id]) : lam*(id ? L[id] : floor)+(!id && (c==='.'||c===',') && [1,2,3].includes(types[q.ctx[k-1]]) ? 1.45 : 0)), out: [...q.out, c] }); } }
      next.sort((x, y) => y.s - x.s);
      // The first choice must be the one that Next will immediately insert.
      // Retain one occurrence of each current letter before pruning contexts.
      if (preview && j+1==entries.length) {
        const chosen=reconsider(next[0].out,entries,start);
        const menu=new Set([chosen[j]]);
        if(preview===1)return [...menu];
        for(const q of next) {
          menu.add(q.out[j]);
          if(menu.size===preview)break;
        }
        return [...menu];
      }
      const seen = new Set(); beam = [];
      for (const q of next) { const key = q.ctx.join(','); if (seen.has(key)) continue; seen.add(key); beam.push(q); if (beam.length == W) break; }
    }
    return reconsider(beam[0].out,entries,start);
  }
  return { logp, best, ID, k, again, listItem, bracketHint, opHint, reconsider };
}
if (typeof module != 'undefined') module.exports = { lineReader };
