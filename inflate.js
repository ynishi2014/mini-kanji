// Restore the exact packed weights once when the reader starts.
function from64(s) {
  const packed=s[0]=='!', payload=packed?s.slice(1):s;
  let b;
  if (Uint8Array.fromBase64) b=Uint8Array.fromBase64(payload);
  else {
    const raw=atob(payload);b=new Uint8Array(raw.length);
    for(let i=0;i<raw.length;i++)b[i]=raw.charCodeAt(i);
  }
  if(!packed)return b;
  const v=new DataView(b.buffer), out=new Uint8Array(v.getUint32(0,true)), tables=[null];
  let x=v.getUint32(4,true), p=9, i=0;
  for(let h=0;h<b[8];h++){
    const n=v.getUint16(p,true), slots=new Uint8Array(4096), f=[], start=[];
    p+=2;
    for(let k=0,u=0;k<n;k++){
      f[k]=v.getUint16(p,true);p+=2;start[k]=u;
      slots.fill(k,u,u+f[k]);u+=f[k];
    }
    const take=()=>{
      const u=x&4095,k=slots[u];
      x=(x>>>12)*f[k]+u-start[k];
      while(x<65536)x=x*256+b[p++];
      return k;
    };
    tables.push({take,n});
  }
  while(i<out.length){
    const z=v.getUint32(p,true), end=i+(z>>>8), t=tables[z&255];p+=4;
    if(!t){out.set(b.subarray(p,p+end-i),i);p+=end-i;i=end;}
    else if(t.n==256){while(i<end){out[i++]=b[p++];out[i++]=t.take();}}
    else while(i<end)out[i++]=t.take()|(t.take()<<4);
  }
  if(x!=65536||p!=b.length)throw Error('weight buffer');
  return out;
}
