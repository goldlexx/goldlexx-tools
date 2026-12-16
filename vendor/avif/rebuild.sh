#!/usr/bin/env bash
# Linux x86_64, Bash, Node 24, Python 3/pip, curl, patch, tar (gzip/xz).
# Explicit maintainer-only operation, never used during a site build.
set -euo pipefail
out=$(cd "$(dirname "$0")" && pwd)
work=$(mktemp -d)
echo "Working directory (retain until verified): $work"
cd "$work"
curl -fLsS https://storage.googleapis.com/webassembly/emscripten-releases-builds/linux/523b29e1b99a61069a2fa9f9d3cc9be1c4c53d4d/wasm-binaries.tar.xz -o sdk.txz
curl -fLsS https://storage.googleapis.com/aom-releases/libaom-3.15.3.tar.gz -o aom.tgz
curl -fLsS https://codeload.github.com/jamsinclair/jSquash/tar.gz/b7fa9ac9ec02f224847ad23d19d115f9e296a368 -o jq.tgz
curl -fLsS https://codeload.github.com/AOMediaCodec/libavif/tar.gz/v1.4.2 -o avif.tgz
curl -fLsS https://codeload.github.com/webmproject/libwebp/tar.gz/e2c85878f6a33f29948b43d3492d9cdaf801aa54 -o webp.tgz
python -m pip download --only-binary=:all: cmake==3.31.6 ninja==1.11.1.4
sha256sum -c "$out/inputs.sha256"
python -m pip install --no-index --target=tc *.whl
for p in aom avif jq webp; do mkdir "$p"; tar xf "$p.tgz" --strip-components=1 -C "$p"; done
tar xf sdk.txz
patch -p1 < "$out/decoder.patch"
set -eu
export PATH="$PWD/tc/cmake/data/bin:$PWD/tc/bin:$PWD/install/emscripten:$PATH" EM_CONFIG="$PWD/install/emscripten_config" EMCC_CORES=6 PYTHONPATH="$PWD/tc"
sed -i "s|^NODE_JS = .*|NODE_JS = '$(which node)'|" "$EM_CONFIG"
emcc --version
cm() { emcmake cmake -G Ninja -DCMAKE_BUILD_TYPE=Release -DBUILD_SHARED_LIBS=OFF "$@"; }
cm -S aom -B ba -DAOM_TARGET_CPU=generic -DENABLE_DOCS=0 -DENABLE_TESTS=0 -DENABLE_EXAMPLES=0 -DENABLE_TOOLS=0 -DCONFIG_RUNTIME_CPU_DETECT=0 -DCONFIG_WEBM_IO=0 -DCONFIG_MULTITHREAD=0 -DCONFIG_AV1_HIGHBITDEPTH=1
ninja -C ba -j6 aom
cm -S webp -B bw -DWEBP_USE_THREAD=OFF
ninja -C bw -j6 sharpyuv
for part in enc dec; do
  extra=()
  args=(-DAVIF_CODEC_AOM_ENCODE=OFF)
  if [[ $part = enc ]]; then
    extra=(bw/libsharpyuv.a)
    args=(-DAVIF_CODEC_AOM_DECODE=OFF -DAVIF_LIBSHARPYUV=SYSTEM -DLIBSHARPYUV_INCLUDE_DIR:PATH=$PWD/webp -DLIBSHARPYUV_LIBRARY:FILEPATH=$PWD/bw/libsharpyuv.a)
  fi
  cm -S avif -B bv-$part -DAVIF_CODEC_AOM=SYSTEM -DAOM_LIBRARY:FILEPATH=$PWD/ba/libaom.a -DAOM_INCLUDE_DIR:PATH=$PWD/aom -DAVIF_LIBYUV=OFF "${args[@]}"
  ninja -C bv-$part -j6 avif
  codec=jq/packages/avif/codec
  em++ -std=c++17 -O3 -flto -Iavif/include --pre-js "$codec/pre.js" --bind -sFILESYSTEM=0 -sALLOW_MEMORY_GROWTH=1 -sTEXTDECODER=0 -sENVIRONMENT=web,worker -sEXPORT_ES6=1 -sDYNAMIC_EXECUTION=0 -sMODULARIZE=1 -sSTACK_SIZE=5242880 -sINITIAL_MEMORY=16777216 -o avif_$part.js "$codec/$part/avif_$part.cpp" bv-$part/libavif_internal.a ba/libaom.a "${extra[@]}"
done
sha256sum -c "$out/outputs.sha256"
