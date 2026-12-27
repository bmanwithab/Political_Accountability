#!/bin/sh
# Run inside the static source directory with an empty output directory.
set -eu
out=${1:?Specify an output directory}
mkdir -p "$out/assets"
cp index.html "$out/index.html"
for file in *.css *.js; do
    hash=$(sha256sum "$file" | cut -c1-20)
    asset="assets/${file%.*}.$hash.${file##*.}"
    grep -Fq "=\"$file\"" "$out/index.html" || { echo "Unreferenced $file" >&2; exit 1; }
    cp "$file" "$out/$asset"
    sed -i "s|=\"$file\"|=\"$asset?rev=2\"|g" "$out/index.html"
done
# Empty records until the first update runs.
mkdir -p "$out/live"
for file in votes records bills status ballot; do echo '{}' > "$out/live/$file.json"; done
# Reject an HTML reference missed by the Docker copy list.
if grep -E '(src|href)="[a-zA-Z0-9_.-]+\.(css|js)"' "$out/index.html"; then
    echo "Unversioned resource in deployment" >&2
    exit 1
fi
build=$(sha256sum "$out/index.html" | cut -c1-12)
sed -i "s|<!-- deployment-id -->|<br />Build $build|" "$out/index.html"
echo "Georgia Record build $build"
