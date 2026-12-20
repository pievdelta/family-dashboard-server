#!/bin/bash
# Builds the LG TV package (.ipk) for LG Seller Lounge. LG signs it when it's
# accepted, so there's no certificate to make. Needs Node (npx fetches LG's
# packaging tool, @webos-tools/cli, the first time).
#
#   bash lg-tv/package.sh
set -euo pipefail
cd "$(dirname "$0")"
bash prepare.sh
rm -rf dist && mkdir dist
npx -y -p @webos-tools/cli ares-package --no-minify -o dist build
ls -la dist
