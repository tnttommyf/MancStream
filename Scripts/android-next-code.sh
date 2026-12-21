#!/usr/bin/env bash
# Release 2.2.3 used 9. Remote tags are the shared counter across build machines.
set -euo pipefail
refs=$(git ls-remote --tags --refs origin 'refs/tags/android-release-code-*')
highest=9
while read -r sha ref; do
  if [[ "$ref" =~ ^refs/tags/android-release-code-([1-9][0-9]*)$ ]]; then
    code=${BASH_REMATCH[1]}
    if ((code > highest)); then highest=$code; fi
  fi
done <<< "$refs"
((highest < 2100000000)) || exit 1
echo "$((highest+1))"
