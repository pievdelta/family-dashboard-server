#!/bin/bash
# Family Dashboard Server for Linux: Ubuntu, Debian, Raspberry Pi OS (64-bit)
# and others that use systemd.
#
# Install or update (run as yourself, not with sudo; it asks for your password):
#   curl -fsSL https://github.com/pievdelta/family-dashboard-server/releases/latest/download/install-linux.sh | bash
# Remove the program (settings are kept):
#   curl -fsSL https://github.com/pievdelta/family-dashboard-server/releases/latest/download/install-linux.sh | bash -s -- --uninstall
# Remove the program and its settings:
#   ... | bash -s -- --uninstall --delete-settings
#
# What goes where:
#   ~/.local/share/family-dashboard/            program (Node, server versions)
#   ~/.local/share/family-dashboard/Settings/   config.txt, keys, logs
#   /etc/systemd/system/family-dashboard.service starts it when the computer starts
#
# It updates itself from the setup page afterwards, just like the Mac version.
#
# For testing a build before it is released:
#   FD_BUNDLE=/path/to/family-dashboard-server-X.Y.Z.tar.gz bash install-linux.sh
set -euo pipefail

REPO="pievdelta/family-dashboard-server"
NODE_MAJOR=24
SERVICE="family-dashboard"
UNIT="/etc/systemd/system/$SERVICE.service"

say() { printf '\n\033[1m%s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mFamily Dashboard: %s\033[0m\n' "$*" >&2; exit 1; }

if [ "$(id -u)" = "0" ]; then
  die "Run this as the person the server should run for, without sudo. It asks for your password when it needs it."
fi
[ "$(uname -s)" = "Linux" ] || die "This installer is for Linux. Mac and Windows have their own installers."
command -v systemctl >/dev/null 2>&1 || die "This computer doesn't use systemd, so the installer can't set the server to start by itself."
for c in curl tar sha256sum; do
  command -v "$c" >/dev/null 2>&1 || die "This needs '$c'. On Ubuntu, Debian or Raspberry Pi OS: sudo apt install $c"
done

APP_HOME="${XDG_DATA_HOME:-$HOME/.local/share}/family-dashboard"
DATA="$APP_HOME/Settings"
NODE="$APP_HOME/runtime/bin/node"
ME="$(id -un)"

# ---- uninstall -------------------------------------------------------------------
if [ "${1:-}" = "--uninstall" ]; then
  say "Removing Family Dashboard Server"
  sudo systemctl disable --now "$SERVICE" 2>/dev/null || true
  sudo rm -f "$UNIT"
  sudo systemctl daemon-reload
  rm -rf "$APP_HOME/runtime" "$APP_HOME/versions" "$APP_HOME/downloads" "$APP_HOME/launcher.js" "$APP_HOME/package.json" "$APP_HOME/current.json"
  if [ "${2:-}" = "--delete-settings" ]; then
    rm -rf "$APP_HOME"
    say "Removed, settings too."
  else
    say "Removed. Your settings are still in $DATA (delete that folder if you don't need them)."
  fi
  exit 0
fi

# ---- what to install ----------------------------------------------------------------
case "$(uname -m)" in
  x86_64|amd64) ARCH=x64 ;;
  aarch64|arm64) ARCH=arm64 ;;
  *) die "This computer's processor ($(uname -m)) isn't supported. On a Raspberry Pi, use the 64-bit Raspberry Pi OS (Pi 3, 4, 5 and newer)." ;;
esac

WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

if [ -n "${FD_BUNDLE:-}" ]; then
  BUNDLE="$FD_BUNDLE"
  VERSION=$(basename "$BUNDLE" | sed -E 's/^family-dashboard-server-([0-9.]+)\.tar\.gz$/\1/')
else
  say "Finding the newest version"
  VERSION=$(curl -fsSL "https://api.github.com/repos/$REPO/releases/latest" | sed -nE 's/.*"tag_name": *"v([0-9.]+)".*/\1/p' | head -1)
  [ -n "$VERSION" ] || die "Couldn't reach GitHub to find the newest version. Check the internet connection and try again."
  BASE="https://github.com/$REPO/releases/download/v$VERSION"
  BUNDLE="$WORK/family-dashboard-server-$VERSION.tar.gz"
  curl -fsSL "$BASE/family-dashboard-server-$VERSION.tar.gz" -o "$BUNDLE"
  curl -fsSL "$BASE/SHA256SUMS" -o "$WORK/SHA256SUMS"
  (cd "$WORK" && grep " family-dashboard-server-$VERSION.tar.gz\$" SHA256SUMS | sha256sum -c - >/dev/null) \
    || die "The download didn't match its checksum. Try again."
fi
[ -f "$BUNDLE" ] && [ -n "$VERSION" ] || die "No server bundle to install."
say "Installing Family Dashboard Server $VERSION for $ME"

mkdir -p "$APP_HOME/runtime/bin" "$APP_HOME/versions" "$DATA/logs"

# ---- Node, checked against nodejs.org's checksums --------------------------------------
NBASE="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
curl -fsSL "$NBASE/SHASUMS256.txt" -o "$WORK/NODESUMS" || die "Couldn't reach nodejs.org to download Node."
NFILE=$(grep -o "node-v[0-9.]*-linux-$ARCH.tar.gz" "$WORK/NODESUMS" | head -1)
[ -n "$NFILE" ] || die "nodejs.org has no Node $NODE_MAJOR for this processor ($ARCH)."
if [ ! -x "$NODE" ] || [ "$("$NODE" --version 2>/dev/null)" != "$(echo "$NFILE" | sed -E 's/node-(v[0-9.]+)-.*/\1/')" ]; then
  echo "Downloading ${NFILE%.tar.gz}"
  curl -fsSL "$NBASE/$NFILE" -o "$WORK/$NFILE"
  (cd "$WORK" && grep " $NFILE\$" NODESUMS | sha256sum -c - >/dev/null) || die "The Node download didn't match its checksum. Try again."
  tar -xzf "$WORK/$NFILE" -C "$WORK" "${NFILE%.tar.gz}/bin/node"
  cp "$WORK/${NFILE%.tar.gz}/bin/node" "$NODE.new" && chmod 755 "$NODE.new" && mv -f "$NODE.new" "$NODE"
fi
echo "Node $("$NODE" --version)"

# ---- this version's code ---------------------------------------------------------------
if [ ! -f "$APP_HOME/versions/$VERSION/server.js" ]; then
  mkdir -p "$WORK/x"
  tar -xzf "$BUNDLE" -C "$WORK/x"
  rm -rf "$APP_HOME/versions/$VERSION"
  mv "$WORK/x/family-dashboard-server-$VERSION" "$APP_HOME/versions/$VERSION"
fi
cp "$APP_HOME/versions/$VERSION/launcher.js" "$APP_HOME/launcher.js"
echo '{ "type": "module" }' > "$APP_HOME/package.json"

# run this version; keep the one before it to fall back on
"$NODE" -e '
  const fs = require("fs"), path = require("path");
  const [home, v] = process.argv.slice(1);
  const file = path.join(home, "current.json");
  let s = {}; try { s = JSON.parse(fs.readFileSync(file, "utf8")); } catch (e) {}
  const prev = s.version && s.version !== v && fs.existsSync(path.join(home, "versions", s.version, "server.js")) ? s.version : (s.previous || "");
  const out = { version: v, previous: prev === v ? "" : prev, pending: Boolean(prev && prev !== v), startedTries: 0, bad: (s.bad || []).filter(b => b !== v) };
  fs.writeFileSync(file, JSON.stringify(out, null, 2) + "\n");
' "$APP_HOME" "$VERSION"

# a starting config.txt (the setup page and the app fill in the rest)
if [ ! -f "$DATA/config.txt" ]; then
  cp "$APP_HOME/versions/$VERSION/config.example.txt" "$DATA/config.txt"
  chmod 600 "$DATA/config.txt"
fi
PORT=$(sed -n 's/^PORT=\([0-9][0-9]*\).*/\1/p' "$DATA/config.txt" | head -1)
PORT=${PORT:-3000}

# ---- start it now and whenever the computer starts ----------------------------------------
say "Setting it to start with the computer (your password may be asked for)"
cat > "$WORK/unit" <<EOF
[Unit]
Description=Family Dashboard Server
After=network-online.target
Wants=network-online.target

[Service]
User=$ME
Environment="FD_HOME=$APP_HOME"
Environment="FD_DATA=$DATA"
Environment="PATH=$APP_HOME/runtime/bin:/usr/local/bin:/usr/bin:/bin"
WorkingDirectory=$DATA
ExecStart="$NODE" "$APP_HOME/launcher.js"
Restart=always
RestartSec=10
StandardOutput=null
StandardError=append:$DATA/logs/launcher-errors.log

[Install]
WantedBy=multi-user.target
EOF
sudo install -m 644 "$WORK/unit" "$UNIT"
sudo systemctl daemon-reload
sudo systemctl enable "$SERVICE" >/dev/null 2>&1
sudo systemctl restart "$SERVICE"

# let phones and the TV reach it if the ufw firewall is on
if command -v ufw >/dev/null 2>&1 && sudo ufw status 2>/dev/null | grep -q "Status: active"; then
  sudo ufw allow "$PORT/tcp" comment "Family Dashboard" >/dev/null
  sudo ufw allow 1900/udp comment "Family Dashboard discovery" >/dev/null
  echo "Opened port $PORT in the firewall."
fi

for i in $(seq 1 40); do
  curl -s -o /dev/null "http://localhost:$PORT/setup" && break
  sleep 1
done
curl -s -o /dev/null "http://localhost:$PORT/setup" \
  || die "The server didn't start. Its log is in $DATA/logs/ (also: journalctl -u $SERVICE)."

IP=$(hostname -I 2>/dev/null | awk '{print $1}')
say "Family Dashboard Server $VERSION is running."
echo "Finish setting it up in a web browser:"
echo "  on this computer:      http://localhost:$PORT/setup"
[ -n "$IP" ] && echo "  from another computer: http://$IP:$PORT/setup"
echo
echo "Settings are in $DATA"
echo "It starts by itself when the computer starts, and updates from the setup page."
if command -v xdg-open >/dev/null 2>&1 && [ -n "${DISPLAY:-}${WAYLAND_DISPLAY:-}" ]; then
  xdg-open "http://localhost:$PORT/setup" >/dev/null 2>&1 || true
fi
