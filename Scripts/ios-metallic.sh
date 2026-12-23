#!/bin/sh
set -eu
dest="${TARGET_BUILD_DIR}/${UNLOCALIZED_RESOURCES_FOLDER_PATH}/Web"
cd "$SRCROOT"
for id in 11 12 13 14 15; do
    cp "iOSMetallic/full-$id.jpg" "$dest/"
done
for name in design.js style.css; do
    cat "Web/$name" "iOSMetallic/$name" > "$dest/$name"
done
cp iOSMetallic/style.css "$dest/metallic.css"
python3 Scripts/ios239.py "$dest"
