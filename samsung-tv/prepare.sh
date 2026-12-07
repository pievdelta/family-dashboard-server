#!/bin/bash
# Puts the Samsung TV app together in samsung-tv/build/: the app's own files plus a
# copy of the server's TV page (web/tv.*) for the demo. Run from anywhere.
set -euo pipefail
cd "$(dirname "$0")"
rm -rf build && mkdir -p build/tv/web
cp config.xml index.html app.js app.css icon.png build/
cp ../web/tv.js ../web/tv.css ../web/demo.js ../web/icon-192.png build/tv/web/
cp -R ../web/demo ../web/wx build/tv/web/
# the page's /web/... addresses point at the app's copy instead, and its pictures too
sed -e 's#"/web/#"web/#g' \
    -e 's#<script src="web/demo.js"></script>#<script>window.FD_BASE = "";</script><script src="web/demo.js"></script>#' \
    ../web/tv.html > build/tv/tv.html
grep -q 'FD_BASE' build/tv/tv.html || { echo "prepare.sh: tv.html changed; update the sed line" >&2; exit 1; }
echo "Ready in $(pwd)/build"
