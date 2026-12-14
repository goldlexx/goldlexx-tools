#!/usr/bin/env bash
# Build-only, never run in a user's browser. Ship corresponding source beside AAC binary.
set -euo pipefail
out="${1:-dist-audio}"
test -d "$out"
pkg=node_modules/@mediabunny/aac-encoder
test -f "$pkg/src/bridge.c"
test -f "$pkg/README.md"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bundle"
fetch_source() {
  local name="$1" url="$2" ref="$3"
  git init -q "$work/$name-git"
  git -C "$work/$name-git" fetch --no-tags --depth=1 "$url" "$ref"
  local sha
  sha="$(git -C "$work/$name-git" rev-parse 'FETCH_HEAD^{commit}')"
  if [[ "$ref" =~ ^[0-9a-f]{40}$ ]]; then test "$sha" = "$ref"; fi
  git -C "$work/$name-git" archive --format=tar --prefix="$name/" "$sha" | tar -xf - -C "$work/bundle"
  printf '%s %s %s\n' "$name" "$sha" "$url" >> "$work/bundle/SOURCE-REVISIONS.txt"
}
fetch_source ffmpeg https://github.com/FFmpeg/FFmpeg.git 60a2818f76dcd1fee3155b1791304af104a0fc1b
fetch_source mediabunny https://github.com/Vanilagy/mediabunny.git refs/tags/v1.66.7
# Confirm the upstream bridge and TypeScript sources match the pinned npm package.
diff -r "$pkg/src" "$work/bundle/mediabunny/packages/aac-encoder/src"
mkdir -p "$work/bundle/npm-aac-encoder"
cp -r "$pkg/src" "$pkg/licenses" "$pkg/LICENSE" "$pkg/README.md" "$pkg/package.json" "$work/bundle/npm-aac-encoder/"
cp "$pkg/README.md" "$work/bundle/BUILD-INSTRUCTIONS.md"
cat > "$work/bundle/README.txt" <<'EOF'
Corresponding source for GOLDLEXX AUDIO's optional AAC-LC encoder.
Mediabunny AAC extension 1.66.7 (MPL-2.0); FFmpeg AAC encoder (LGPL-2.1-or-later).
The FFmpeg tree is unmodified, at the exact revision recorded in SOURCE-REVISIONS.txt.
The upstream build instructions specify Emscripten 4.0.21 and the WASM hash.
The npm extension source is checked against the upstream source tree.
Build the bridge and FFmpeg as described in BUILD-INSTRUCTIONS.md, then build
the Mediabunny package. The separate same-origin worker can be replaced in a
local copy of the static site without changing the app API.
The browser's native AAC encoder, if supported, is independent of this archive.
EOF
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C "$work/bundle" -czf "$out/AAC-ENCODER-SOURCES.tar.gz" .
(cd "$out" && sha256sum AAC-ENCODER-SOURCES.tar.gz > AAC-ENCODER-SOURCES.sha256 && sha256sum -c AAC-ENCODER-SOURCES.sha256)
tar -tzf "$out/AAC-ENCODER-SOURCES.tar.gz" > "$work/list.txt"
grep -Fx './ffmpeg/libavcodec/aacenc.c' "$work/list.txt"
grep -Fx './mediabunny/packages/aac-encoder/src/bridge.c' "$work/list.txt"
grep -Fx './npm-aac-encoder/licenses/ffmpeg/COPYING.LGPLv2.1' "$work/list.txt"
grep -Fx './BUILD-INSTRUCTIONS.md' "$work/list.txt"
du -h "$out/AAC-ENCODER-SOURCES.tar.gz"
