#!/bin/bash
# needs the zig compiler (pip install ziglang); ZIG="python -m ziglang" ./build_wasm.sh
cd "$(dirname "$0")"; ${ZIG:-zig} cc -target wasm32-freestanding -mcpu=generic+simd128 -O3 -ffast-math -fno-builtin -nostdlib -Wl,--no-entry -Wl,--strip-all -Wl,-z,stack-size=32768 -Wl,--initial-memory=1048576 -o web/kernel.wasm web/kernel.c && ls -la web/kernel.wasm
