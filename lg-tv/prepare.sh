#!/bin/bash
# Puts the LG TV (webOS) app together in lg-tv/build/. It uses the Samsung app's
# screens (samsung-tv/index.html, app.js, app.css, which work on both) plus a copy
# of the server's TV page for the demo.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf build && mkdir -p build
bash ../samsung-tv/prepare.sh >/dev/null
cp -R ../samsung-tv/build/tv build/
cp ../samsung-tv/app.js ../samsung-tv/app.css build/
cp ../samsung-tv/icon.png build/tv-icon.png
# Samsung's TV library isn't on LG TVs; the brand picture is the plain icon
sed -e '/\$WEBAPIS/d' -e 's#src="icon.png"#src="largeIcon.png"#' ../samsung-tv/index.html > build/index.html
rm build/tv-icon.png
cp appinfo.json icon.png largeIcon.png build/
echo "Ready in $(pwd)/build"
