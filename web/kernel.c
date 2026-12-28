// The network's arithmetic for reader.js, compiled to WebAssembly SIMD: zig cc -target wasm32-freestanding ... (see build_wasm.sh)
#define EXPORT(n) __attribute__((export_name(#n)))
typedef float f; extern unsigned char __heap_base;
EXPORT(heap) int heap(void) { return (int)&__heap_base; }
static void relu(f *restrict y, int n) { for (int j = 0; j < n; j++) y[j] = y[j] > 0 ? y[j] : 0; }
// 1x1 convolution: every output map is a weighted sum of the input maps, four at a time
EXPORT(point) void point(int I, int O, int N, const f *restrict x, f *restrict y, const f *restrict w, const f *restrict b, int r) {
  for (int o = 0; o < O; o++, y += N, w += I) {
    f c = b[o]; for (int j = 0; j < N; j++) y[j] = c; int i = 0;
    for (; i + 4 <= I; i += 4) { const f *p = x + i * N, *q = p + N, *s = q + N, *t = s + N; f a0 = w[i], a1 = w[i + 1], a2 = w[i + 2], a3 = w[i + 3]; for (int j = 0; j < N; j++) y[j] += a0 * p[j] + a1 * q[j] + a2 * s[j] + a3 * t[j]; }
    for (; i < I; i++) { const f *p = x + i * N; f a = w[i]; for (int j = 0; j < N; j++) y[j] += a * p[j]; }
    if (r) relu(y, N);
  }
}
// K x K convolution with stride; dw: one input map per output map
EXPORT(conv) void conv(int dw, int I, int O, int K, int S, int n, int m, int h, const f *restrict x, f *restrict y, const f *restrict w, const f *restrict b, int r) {
  for (int o = 0; o < O; o++, y += m * m) {
    f c = b[o]; for (int j = 0; j < m * m; j++) y[j] = c;
    for (int i = dw ? o : 0; i < (dw ? o + 1 : I); i++) for (int a = 0; a < K; a++) for (int k = 0; k < K; k++) {
      f v = *w++; int e0 = 0, e1 = m; while (e0 * S + k - h < 0) e0++; while ((e1 - 1) * S + k - h >= n) e1--;
      for (int u = 0; u < m; u++) { int g = u * S + a - h; if (g < 0 || g >= n) continue; const f *p = x + (i * n + g) * n + k - h; f *q = y + u * m; if (S == 1) for (int e = e0; e < e1; e++) q[e] += v * p[e]; else for (int e = e0; e < e1; e++) q[e] += v * p[e * S]; }
    }
    if (r) relu(y, m * m);
  }
}
EXPORT(add) void add(int n, f *restrict y, const f *restrict x) { for (int j = 0; j < n; j++) y[j] += x[j]; }
