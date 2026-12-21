#!/usr/bin/env bash
# Fail closed on missing key, certificate mismatch or invalid signature.
set -euo pipefail
umask 077
expected=a14dbc58cac9747983d5fd299b6fdfca7694f36e92790552071417e6edac8913
input=${1:?unsigned APK required}
output=${2:?destination required}
keydir=${3:?private key directory required}
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
signer=${APKSIGNER:-apksigner}
"$signer" sign --ks "$keydir/release.p12" --ks-key-alias mancstream --ks-pass "file:$keydir/pass" --key-pass "file:$keydir/pass" --v4-signing-enabled false --out "$tmp/release.apk" "$input"
"$signer" verify --verbose --print-certs "$tmp/release.apk" >"$tmp/report"
grep -Fx "Signer #1 certificate SHA-256 digest: $expected" "$tmp/report"
test "$(grep -c 'certificate SHA-256 digest:' "$tmp/report")" = 1
python3 Tests/package.py "$tmp/release.apk"
mv "$tmp/release.apk" "$output"
