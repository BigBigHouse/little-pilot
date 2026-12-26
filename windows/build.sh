#!/bin/zsh
# macOS host: Go, Node.js, Python with Pillow, and makensis.
set -eu
cd "${0:a:h:h}"
build=$(mktemp -d /tmp/littlepilot-win.XXXXXXXX)
out="$PWD/output/little-pilot/windows"
stage="$build/app"
mkdir -p "$out" "$stage/runtime" "$stage/licenses" "$build/src"
if [[ -n "${PYTHON_ZIP:-}" ]]; then
  cp "$PYTHON_ZIP" "$build/python.zip"
else
  curl --fail --location --retry 2 https://www.python.org/ftp/python/3.13.12/python-3.13.12-embed-amd64.zip -o "$build/python.zip"
fi
echo "76f238f606250c87c6beac75dccd35ee99070a13490555936abb6cb64ecce3d0  $build/python.zip" | shasum -a 256 -c -
unzip -q "$build/python.zip" -d "$stage/runtime"
cp mac/engine.py flight.py "$stage/runtime/"
node mac/assets.mjs "$build" windows
mv "$build/board.html" "$stage/"
sips -s format png "$build/Pilot.svg" --out "$build/Pilot.png" >/dev/null
python3 -c 'from PIL import Image; import sys; Image.open(sys.argv[1]).save(sys.argv[2],format="ICO",bitmap_format="bmp",sizes=[(16,16),(32,32),(48,48),(64,64),(128,128),(256,256)])' "$build/Pilot.png" "$build/Pilot.ico"
cp windows/go.mod windows/go.sum windows/main_windows.go "$build/src/"
GOBIN="$build" go install github.com/akavel/rsrc@v0.10.2
"$build/rsrc" -arch amd64 -ico "$build/Pilot.ico" -o "$build/src/pilot.syso"
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go -C "$build/src" build -trimpath -ldflags "-s -w -H windowsgui" -o "$stage/LittlePilot.exe" .
goroot=$(go env GOROOT)
if [[ ! -f "$goroot/LICENSE" ]]; then goroot=${goroot:h}; fi
cp "$goroot/LICENSE" "$stage/licenses/Go.txt"
for module in github.com/jchv/go-webview2 github.com/jchv/go-winloader golang.org/x/sys; do
  lib=$(go -C windows list -m -f '{{.Dir}}' "$module")
  cp "$lib"/LICENSE* "$stage/licenses/${module:t}.txt"
done
sdk=$(go -C windows list -m -f '{{.Dir}}' github.com/jchv/go-webview2)/webviewloader/sdk
cp "$sdk/LICENSE.txt" "$stage/licenses/WebView2.txt"
installer="$out/LittlePilot-Setup-1.2.0-x64.exe"
makensis -V2 "-DBUILD=$build" "-DOUTPUT=$installer" windows/installer.nsi
echo "Staging: $stage"
shasum -a 256 "$installer"
