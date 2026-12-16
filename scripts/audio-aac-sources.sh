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
fetch_source mediabunny https://github.com/Vanilagy/mediabunny.git 58f25e184a75d9a83406c5d2e5c20d385aee325f
# Confirm the upstream bridge and TypeScript sources match the pinned npm package.
diff -r "$pkg/src" "$work/bundle/mediabunny/packages/aac-encoder/src"
mp3=node_modules/@mediabunny/mp3-encoder
diff -r "$mp3/src" "$work/bundle/mediabunny/packages/mp3-encoder/src"
lame=lame-3.100.tar.gz
mirror=https://deb.debian.org/debian/pool/main/l/lame/lame_3.100.orig.tar.gz
hash=ddfe36cab873794038ae2c1210557ad34857a4b6bdc515785d1da9e175b1da1e
grep -Fq "$hash" "$mp3/README.md"
curl --fail --silent --show-error --location --retry 2 --max-time 180 --proto '=https' --proto-redir '=https' "$mirror" -o "$work/bundle/$lame"
(cd "$work/bundle" && echo "$hash  $lame" | sha256sum -c - && tar -tzf "$lame" lame-3.100/libmp3lame/lame.c lame-3.100/COPYING)
printf '%s %s %s\n' "$lame" "$hash" "$mirror" >> "$work/bundle/SOURCE-REVISIONS.txt"
mkdir -p "$work/bundle/npm-mp3-encoder"
cp -r "$mp3/src" "$mp3/licenses" "$mp3/LICENSE" "$mp3/README.md" "$mp3/package.json" "$work/bundle/npm-mp3-encoder/"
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
Native browser codecs are independent of this archive.

Also contains the MP3 encoder (Mediabunny 1.66.7 MPL-2.0, LAME 3.100 LGPL v2+).
Extract lame-3.100.tar.gz. Use npm-mp3-encoder/README.md to rebuild LAME
and its bridge under mediabunny/packages/mp3-encoder with Emscripten 4.0.21.
For either codec, build Mediabunny at its root as described upstream.
Extract /AUDIO-RELINK.tar.gz and enter goldlexx/. With Node 24, run
npm ci --ignore-scripts. Replace dist/ under node_modules/@mediabunny/
aac-encoder or mp3-encoder with the matching rebuilt package dist/.
Run IMAGE_TOOLS_DIRECTION=audio AUDIO_PRODUCTION=true npm run build
and serve dist-audio on localhost with a fresh browser profile. Check a
WAV to M4A or MP3 conversion. Rebuilding regenerates worker and SW hashes.
Keep the ABI or adapt your copy. Update provenance when redistributing.
Modification for your own use and reverse engineering to debug those
modifications are permitted; applicable open-source rights are not limited.
EOF
tar --sort=name --mtime=@0 --owner=0 --group=0 --numeric-owner -C "$work/bundle" -czf "$out/AAC-ENCODER-SOURCES.tar.gz" .
(cd "$out" && sha256sum AAC-ENCODER-SOURCES.tar.gz > AAC-ENCODER-SOURCES.sha256 && sha256sum -c AAC-ENCODER-SOURCES.sha256)
tar -tzf "$out/AAC-ENCODER-SOURCES.tar.gz" > "$work/list.txt"
grep -Fx './ffmpeg/libavcodec/aacenc.c' "$work/list.txt"
grep -Fx './mediabunny/packages/aac-encoder/src/bridge.c' "$work/list.txt"
grep -Fx './npm-aac-encoder/licenses/ffmpeg/COPYING.LGPLv2.1' "$work/list.txt"
grep -Fx './BUILD-INSTRUCTIONS.md' "$work/list.txt"
for entry in lame-3.100.tar.gz npm-mp3-encoder/src/lame-bridge.c npm-mp3-encoder/licenses/lame/COPYING npm-mp3-encoder/README.md; do
  grep -Fx "./$entry" "$work/list.txt"
done
sha=$(git rev-parse HEAD)
git archive --format=tar.gz --prefix=goldlexx/ --output="$out/AUDIO-RELINK.tar.gz" "$sha"
tar -tzf "$out/AUDIO-RELINK.tar.gz" goldlexx/package-lock.json goldlexx/scripts/audio-static.mjs goldlexx/src/audio/app.ts
(cd "$out" && sha256sum AUDIO-RELINK.tar.gz > AUDIO-RELINK.sha256 && sha256sum -c AUDIO-RELINK.sha256 && sha256sum *-SOURCES.tar.gz AUDIO-RELINK.tar.gz)
echo "AUDIO application source $sha"
