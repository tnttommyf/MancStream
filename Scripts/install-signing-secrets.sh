#!/usr/bin/env bash
# Usage: Scripts/install-signing-secrets.sh /path/to/MancStream-Release-Backup.gpg
# GnuPG prompts privately for the recovery code. Requires gh with Secrets write access.
set -euo pipefail
umask 077
repo=tnttommyf/MancStream
gh api "repos/$repo/actions/secrets/public-key" --silent
dir=$(mktemp -d)
trap 'rm -rf -- "$dir"' EXIT
gpg --decrypt "${1:?encrypted backup required}" | tar -xf - -C "$dir" release.p12 pass
test ! -L "$dir/release.p12" && test ! -L "$dir/pass"
keytool -exportcert -alias mancstream -keystore "$dir/release.p12" -storepass:file "$dir/pass" |
  openssl dgst -sha256 | grep -q 'a14dbc58cac9747983d5fd299b6fdfca7694f36e92790552071417e6edac8913$'
gh secret set ANDROID_STORE_PASSWORD -R "$repo" <"$dir/pass"
base64 <"$dir/release.p12" | tr -d '\n' | gh secret set ANDROID_KEYSTORE_BASE64 -R "$repo"
