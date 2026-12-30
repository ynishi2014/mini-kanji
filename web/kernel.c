// Kernels for the 48x48 direction-map reader. SIMD is optional; reader.js remains the fallback.
#include <wasm_simd128.h>
#define EXPORT(n) __attribute__((export_name(#n)))
typedef float f;
typedef v128_t V;
extern unsigned char __heap_base;
EXPORT(heap) int heap(void) { return (int)&__heap_base; }
#define LOAD(x) wasm_v128_load(x)
#define STORE(x,v) wasm_v128_store((x),(v))
#define PLUS(a,b) wasm_f32x4_add(a,b)
#define TIMES(a,b) wasm_f32x4_mul(a,b)
#define SET(x) wasm_f32x4_splat(x)
static inline V activation(V a,int relu) {
    return relu ? wasm_f32x4_max(a,SET(0)) : a;
}
static inline f dot(int n,const f *x,const f *w) {
    V a=SET(0),b=SET(0),c=SET(0),d=SET(0);
    int i=0;
    for (;i+16<=n;i+=16) {
        a=PLUS(a,TIMES(LOAD(x+i),LOAD(w+i)));
        b=PLUS(b,TIMES(LOAD(x+i+4),LOAD(w+i+4)));
        c=PLUS(c,TIMES(LOAD(x+i+8),LOAD(w+i+8)));
        d=PLUS(d,TIMES(LOAD(x+i+12),LOAD(w+i+12)));
    }
    a=PLUS(PLUS(a,b),PLUS(c,d));
    for (;i+4<=n;i+=4) a=PLUS(a,TIMES(LOAD(x+i),LOAD(w+i)));
    f sum=wasm_f32x4_extract_lane(a,0)+wasm_f32x4_extract_lane(a,1)+
          wasm_f32x4_extract_lane(a,2)+wasm_f32x4_extract_lane(a,3);
    for (;i<n;i++) sum+=x[i]*w[i];
    return sum;
}
// Dense layer, also used by the text model.
EXPORT(dense) void dense(int I,int O,const f *x,f *y,const f *w,const f *b,int relu) {
    for(int i=0;i<O;i++,w+=I) {
        f v=dot(I,x,w)+b[i];
        y[i]=relu && v<0 ? 0 : v;
    }
}
// N = 24x24, 12x12, 6x6: accumulate one tile of 36 pixels in registers.
EXPORT(point) void point(int I,int O,int N,const f *restrict x,f *restrict y,
                         const f *restrict w,const f *restrict b,int relu) {
    if (N==1) { dense(I,O,x,y,w,b,relu);return; }
    for(int o=0;o<O;o++,w+=I,y+=N) {
        int j=0;
        for(;j+36<=N;j+=36) {
            V a[9];
            for(int k=0;k<9;k++) a[k]=SET(b[o]);
            const f *p=x+j;
            for(int i=0;i<I;i++) {
                V weight=SET(w[i]);
                #pragma unroll
                for(int k=0;k<9;k++) a[k]=PLUS(a[k],TIMES(weight,LOAD(p+4*k)));
                if(i+1<I)p+=N;
            }
            for(int k=0;k<9;k++) STORE(y+j+4*k,activation(a[k],relu));
        }
        for(;j<N;j++) {
            f v=b[o];
            for(int i=0;i<I;i++) v+=w[i]*x[i*N+j];
            y[j]=relu && v<0 ? 0 : v;
        }
    }
}
static f patches[12*9*24*24];
// Stride-2 input convolution. Reuse sampled pixels across output channels.
static void stem(int I,int O,const f *x,f *y,const f *w,const f *b,int relu) {
    f *p=patches;
    for(int i=0;i<I;i++,x+=48*48) for(int a=-1;a<=1;a++) for(int k=-1;k<=1;k++) {
        for(int r=0;r<24;r++,p+=24) {
            int row=2*r+a;
            if(row<0) {
                for(int t=0;t<24;t++)p[t]=0;
            } else {
                const f *line=x+row*48;
                p[0]=k<0 ? 0 : line[k];
                for(int t=1;t<24;t++)p[t]=line[2*t+k];
            }
        }
    }
    point(I*9,O,576,patches,y,w,b,relu);
}
// The padded image is local to this WebAssembly instance.
static f tile[26*32];
static inline V pixels(const f *x,int stride) {
    if(stride==1)return LOAD(x);
    return wasm_i32x4_shuffle(LOAD(x),LOAD(x+4),0,2,4,6);
}
static void depth(int O,int S,int n,int m,const f *x,f *y,const f *w,const f *b,int relu) {
    for(int j=0;j<32;j++) tile[(n+1)*32+j]=0;
    for(int o=0;o<O;o++,x+=n*n,y+=m*m,w+=9) {
        for(int r=0;r<n;r++) {
            f *p=tile+32*(r+1);
            for(int j=0;j<n;j++) p[j+1]=x[r*n+j];
            p[n+1]=0;
        }
        for(int r=0;r<m;r++) {
            // At width six, recompute two columns to avoid a scalar tail.
            for(int j=0;j<m;j+=4) {
                int col=j+4>m ? m-4 : j;
                const f *p=tile+S*(32*r+col);
                V v=SET(b[o]);
                #pragma unroll
                for(int a=0;a<3;a++) {
                    #pragma unroll
                    for(int k=0;k<3;k++) v=PLUS(v,TIMES(pixels(p+a*32+k,S),SET(w[3*a+k])));
                }
                STORE(y+r*m+col,activation(v,relu));
            }
        }
    }
}
// This scratch space is independent of the 3 x 3 path. Top rows and
// left padding are never overwritten. Refresh the other two edges.
static f tile5[28*32];
static void depth5(int O,int S,int n,int m,const f *x,f *y,const f *w,const f *b,int relu) {
    for(int j=0;j<32;j++) tile5[(n+2)*32+j]=tile5[(n+3)*32+j]=0;
    for(int o=0;o<O;o++,x+=n*n,y+=m*m,w+=25) {
        for(int r=0;r<n;r++) {
            f *p=tile5+32*(r+2);
            for(int j=0;j<n;j++) p[j+2]=x[r*n+j];
            p[n+2]=p[n+3]=0;
        }
        for(int r=0;r<m;r++) {
            // At width six, recompute two columns to avoid a scalar tail.
            for(int j=0;j<m;j+=4) {
                int col=j+4>m ? m-4 : j;
                const f *p=tile5+S*(32*r+col);
                V v=SET(b[o]);
                #pragma unroll
                for(int a=0;a<5;a++) {
                    #pragma unroll
                    for(int k=0;k<5;k++) v=PLUS(v,TIMES(pixels(p+a*32+k,S),SET(w[5*a+k])));
                }
                STORE(y+r*m+col,activation(v,relu));
            }
        }
    }
}
EXPORT(conv) void conv(int dw,int I,int O,int K,int S,int n,int m,int h,
                       const f *x,f *y,const f *w,const f *b,int relu) {
    if(!dw && I<=12 && n==48 && m==24 && K==3 && S==2 && h==1) {
        stem(I,O,x,y,w,b,relu);return;
    }
    if(dw && m==1 && h==0 && K==n) {
        for(int o=0;o<O;o++,x+=n*n,w+=n*n) {
            f v=b[o]+dot(n*n,x,w);
            y[o]=relu && v<0 ? 0 : v;
        }
        return;
    }
    if(dw && K==5 && h==2 && n<=24 && m>=4 && n==m*S && (S==1 || S==2)) {
        depth5(O,S,n,m,x,y,w,b,relu);return;
    }
    if(dw && K==3 && h==1 && n<=24 && m>=4 && n==m*S && (S==1 || S==2)) {
        depth(O,S,n,m,x,y,w,b,relu);return;
    }
    for(int o=0;o<O;o++)for(int r=0;r<m;r++)for(int j=0;j<m;j++) {
        f v=b[o];
        for(int i=dw?o:0;i<(dw?o+1:I);i++)for(int a=0;a<K;a++)for(int k=0;k<K;k++) {
            int row=r*S+a-h,col=j*S+k-h;
            if(row>=0 && row<n && col>=0 && col<n)
                v+=x[(i*n+row)*n+col]*w[(((dw?o:o*I+i)*K+a)*K+k)];
        }
        y[(o*m+r)*m+j]=relu && v<0 ? 0 : v;
    }
}
EXPORT(add) void add(int n,f *restrict y,const f *restrict x) {
    for(int j=0;j<n;j++)y[j]+=x[j];
}
