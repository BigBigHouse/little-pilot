#!/bin/zsh
set -eu
cd "${0:a:h:h}"
build=$(mktemp -d "$TMPDIR/littlepilot.XXXXXXXX")
out="$PWD/output/little-pilot"
name="小小飞行家"
contents="$build/image/$name.app/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources" "$build/Pilot.iconset" "$out"
cp mac/Info.plist "$contents/"
node mac/assets.mjs "$build"
cp "$build/board.html" "$contents/Resources/"
sips -s format png "$build/Pilot.svg" --out "$build/Pilot.png" >/dev/null
for n in 16 32 128 256 512; do
  sips -z $n $n "$build/Pilot.png" --out "$build/Pilot.iconset/icon_${n}x${n}.png" >/dev/null
  sips -z $((2*n)) $((2*n)) "$build/Pilot.png" --out "$build/Pilot.iconset/icon_${n}x${n}@2x.png" >/dev/null
done
iconutil -c icns "$build/Pilot.iconset" -o "$contents/Resources/Pilot.icns"
swiftc -target arm64-apple-macosx14.0 -O mac/main.swift -o "$contents/MacOS/LittlePilot"
python3 -m PyInstaller --log-level WARN --onedir --windowed --paths "$PWD" --target-arch arm64 \
  --distpath "$build/dist" --specpath "$build" --workpath "$build/work" \
  --name PilotEngine mac/engine.py
engine="$build/dist/PilotEngine.app/Contents"
mv "$engine/MacOS/PilotEngine" "$contents/MacOS/"
mv "$engine/Frameworks" "$contents/"
ditto "$engine/Resources" "$contents/Resources"
codesign --force --sign - "$contents/MacOS/PilotEngine"
codesign --force --sign - "$build/image/$name.app"
codesign -vv --strict --deep "$build/image/$name.app"
ln -s /Applications "$build/image/Applications"
hdiutil create -quiet -volname "$name" -srcfolder "$build/image" -format UDZO "$build/$name.dmg"
cp "$build/$name.dmg" "$out/$name.dmg"
echo "$build/image/$name.app"
