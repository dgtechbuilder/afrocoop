#!/usr/bin/env bash
# Freeze a copy of the game as a version players can choose in Settings.
#   tools/snapshot-version.sh <id> <git ref>      e.g. tools/snapshot-version.sh round-school origin/main
# Then add (or keep) its entry in versions/list.js and a picture in versions/images.
set -euo pipefail
id=${1:?version id, such as round-school}; ref=${2:?git ref to copy}
[[ $id =~ ^[a-z0-9-]+$ && $id != latest && $id != images ]] || { echo "Use lower-case letters, digits and hyphens, and not 'latest' or 'images'." >&2; exit 1; }
cd "$(git rev-parse --show-toplevel)"
sha=$(git rev-parse --short "$ref^{commit}")
out=versions/$id
rm -rf "$out"; mkdir -p "$out"
git archive "$ref" index.html style.css src assets vendor | tar -x -C "$out"
# point the copy at the shared settings and version list
sed -i.bak -e '/versions\/list\.js/d' -e '/versions\/picker\.js/d' "$out/index.html"
sed -i.bak -e "s#^\( *\)<script src=\"src/pad.js\"></script>#&\n\1<script src=\"../list.js\"></script>\n\1<script src=\"../picker.js\" data-version=\"$id\"></script>#" "$out/index.html"
rm "$out/index.html.bak"
grep -q "data-version=\"$id\"" "$out/index.html" || { echo "Couldn't add the version picker: no pad.js line in $ref's index.html." >&2; exit 1; }
grep -q "\"$id\"" versions/list.js || echo "Now add \"$id\" to versions/list.js."
echo "$out is a copy of $ref ($sha)."
