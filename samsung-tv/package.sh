#!/bin/bash
# Builds the signed Samsung TV package (.wgt) to upload to Samsung's TV Seller Office.
# Needs Tizen Studio (with its TV extension) and a Samsung certificate profile made in
# its Certificate Manager. See README.md in this folder.
#
#   bash samsung-tv/package.sh Family_Dashboard     <- your certificate profile (Tizen saves "Family Dashboard" as Family_Dashboard)
set -euo pipefail
cd "$(dirname "$0")"
PROFILE="${1:?Give your certificate profile's name, like: bash samsung-tv/package.sh Family_Dashboard}"
TIZEN="${TIZEN:-$(command -v tizen || echo "$HOME/tizen-studio/tools/ide/bin/tizen")}"
[ -x "$TIZEN" ] || { echo "Can't find Tizen Studio's 'tizen' command. Is Tizen Studio installed in ~/tizen-studio?" >&2; exit 1; }
bash prepare.sh
VERSION=$(sed -n 's/.*version="\([0-9.]*\)" viewmodes.*/\1/p' config.xml)
rm -rf dist && mkdir dist
"$TIZEN" package -t wgt -s "$PROFILE" -o "$(pwd)/dist" -- "$(pwd)/build"
mv dist/*.wgt "dist/FamilyDashboard-SamsungTV-$VERSION.wgt"
echo
echo "Done: $(pwd)/dist/FamilyDashboard-SamsungTV-$VERSION.wgt"
