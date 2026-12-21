#!/usr/bin/env bash
# Fail closed on missing key, certificate mismatch or invalid signature.
set -euo pipefail
umask 077
expected=a14dbc58cac9747983d5fd299b6fdfca7694f36e92790552071417e6edac8913
input=${1:?unsigned APK required}
output=${2:?destination required}
keydir=${3:?private key directory required}
if [[ ! -s "$keydir/release.p12" || ! -s "$keydir/pass" ]]; then
  echo 'Missing MancStream 2.2.2 release key or password. Restore the original backup.' >&2
  exit 1
fi
cert=$(keytool -exportcert -alias mancstream -keystore "$keydir/release.p12" -storepass:file "$keydir/pass" | openssl dgst -sha256)
[[ "${cert##* }" == "$expected" ]] || { echo 'Wrong MancStream release key' >&2; exit 1; }
tmp=$(mktemp -d)
trap 'rm -rf -- "$tmp"' EXIT
signer=${APKSIGNER:-apksigner}
"$signer" sign --ks "$keydir/release.p12" --ks-key-alias mancstream --ks-pass "file:$keydir/pass" --v4-signing-enabled false --out "$tmp/release.apk" "$input"
"$signer" verify --verbose --print-certs "$tmp/release.apk" >"$tmp/report"
grep -Fx "Signer #1 certificate SHA-256 digest: $expected" "$tmp/report"
test "$(grep -c 'certificate SHA-256 digest:' "$tmp/report")" = 1
python3 Tests/package.py "$tmp/release.apk"
badging=$("${AAPT:-aapt}" dump badging "$tmp/release.apk")
code=$(Scripts/android-next-code.sh)
prefix="package: name='com.mancstream.iptv' versionCode='$code' "
[[ "$badging" == "$prefix"* ]] || { echo "Expected com.mancstream.iptv versionCode $code" >&2; exit 1; }
# Atomically reserve the number before making the signed APK available.
# A concurrent publisher must never deliver the same code, even at the same commit.
tag="android-release-code-$code"
git -c user.name='MancStream Release' -c user.email='noreply@users.noreply.github.com' tag -a "$tag" -m "Android $code $(openssl dgst -sha256 < "$tmp/release.apk")" HEAD
git push --porcelain origin "refs/tags/$tag" | grep -q "^\*"
mv "$tmp/release.apk" "$output"
