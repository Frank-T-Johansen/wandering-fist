#!/usr/bin/env bash
set -euo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"
root=$(git rev-parse --show-toplevel)
cd -- "$root"
ref=${1:-HEAD}
commit=$(git rev-parse --verify --end-of-options "${ref}^{commit}")
version=$(git describe --tags --always "$commit")
if [[ ! $version =~ ^[A-Za-z0-9][A-Za-z0-9._-]*$ ]]; then
    echo "Invalid release filename version: $version" >&2
    exit 1
fi
if [[ -n $(git status --porcelain) ]]; then
    echo 'Warning: only committed files will be packaged.' >&2
fi
mkdir -p dist
archive="dist/wandering-fist-${version}.zip"
tmp=$(mktemp "dist/.archive.XXXXXX")
trap 'rm -f -- "$tmp"' EXIT
git archive --format=zip --prefix=wandering-fist/ --output="$tmp" "$commit"
mv -f -- "$tmp" "$archive"
sha256sum "$archive" > "$archive.sha256"
printf 'Created %s\n' "$archive"
