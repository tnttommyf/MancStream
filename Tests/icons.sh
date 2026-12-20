#!/usr/bin/env bash
set -eu
sourceFile="${1:-References/IMG_7877.jpg}"
ios=Sources/Assets.xcassets
android=android/src/main/res
mkdir -p "$ios/AppIcon.appiconset" "$android/mipmap-anydpi-v26"
echo '{"info":{"author":"xcode","version":1}}' > "$ios/Contents.json"
catalog="$ios/AppIcon.appiconset/Contents.json"
echo '{"info":{"author":"xcode","version":1},"images":[' > "$catalog"
for spec in iphone:20:2 iphone:20:3 iphone:29:2 iphone:29:3 iphone:40:2 iphone:40:3 iphone:60:2 iphone:60:3 ipad:20:1 ipad:20:2 ipad:29:1 ipad:29:2 ipad:40:1 ipad:40:2 ipad:76:1 ipad:76:2 ipad:83.5:2 ios-marketing:1024:1; do
  IFS=: read -r device size scale <<< "$spec"
  pixels=$(awk "BEGIN{print $size*$scale}")
  file="$device-$size-${scale}x.png"
  convert "$sourceFile" -resize "${pixels}x${pixels}" "PNG24:$ios/AppIcon.appiconset/$file"
  printf '{"idiom":"%s","size":"%sx%s","scale":"%sx","filename":"%s"}' "$device" "$size" "$size" "$scale" "$file" >> "$catalog"
  if [ "$pixels" != 1024 ]; then echo ',' >> "$catalog"; fi
done
echo ']}' >> "$catalog"
for spec in mdpi:48:108 hdpi:72:162 xhdpi:96:216 xxhdpi:144:324 xxxhdpi:192:432; do
  IFS=: read -r density pixels canvas <<< "$spec"
  dest="$android/mipmap-$density"
  mkdir -p "$dest"
  convert "$sourceFile" -resize "$pixels" "PNG24:$dest/ic_launcher.png"
  convert "$sourceFile" -resize "$((canvas/2))" -background none -gravity center -extent "${canvas}x${canvas}" "PNG32:$dest/ic_foreground.png"
done
cat > "$android/mipmap-anydpi-v26/ic_launcher.xml" <<'XML'
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@android:color/black"/>
    <foreground android:drawable="@mipmap/ic_foreground"/>
</adaptive-icon>
XML
