# PHOTO AVIF: pinned local single-threaded codec

Production uses only these generated factories and WASM, never the npm codec
binaries. The npm package remains the source of the jSquash option defaults,
loader and TypeScript declarations. No postinstall, runtime download from third
parties or cloud conversion. The full notice inputs are in ../legal/notices.

Reason: the stock @jsquash/avif 2.1.1 Makefile pins AOM 3.7.0 without a
backport; both stock binary version strings agree. The NVD record for
[CVE-2024-5171](https://nvd.nist.gov/vuln/detail/CVE-2024-5171) lists versions
through 3.9.0. This is a dependency finding, not proof of exploitation or a
complete security assessment. See [AOM 3.15.3](https://aomedia.googlesource.com/aom/+/b141d9c45db236335351c8a4b2a14b3ade27c937/CHANGELOG).

Run `bash vendor/avif/rebuild.sh` from Linux x86_64 with an empty temporary
workspace (allow 2 GiB), Node 24, Python/pip, Bash, patch, curl, GNU tar,
xz and sha256sum. The script downloads the exact upstream sources and
Emscripten 3.1.57 toolchain, verifies inputs before compiling, applies the
marked decoder adaptation, builds ST libaom and separate libavif 1.4.2
encode/decode integrations and verifies the four outputs. The SharpYUV
archive is linked only to the encoder. No upstream source is modified
outside the temporary tree. Review and remove that tree when finished.
Ordinary application builds use the checked-in pair. The static build checks
both the vendor files and the emitted WASM hashes for PHOTO and combined.
