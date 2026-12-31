#!/usr/bin/env bash
# Installs and starts the systemd unit. Run as root from a checkout located at APP_DIR.
set -euo pipefail

UNIT=heroes-of-the-fallen-realm.service
APP_DIR=/opt/heroes-of-the-fallen-realm
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

if [[ $EUID -ne 0 ]]; then
  echo "This script must run as root." >&2
  exit 1
fi
if [[ "$(dirname "$SRC_DIR")" != "$APP_DIR" ]]; then
  echo "Expected the repository at $APP_DIR (found $(dirname "$SRC_DIR"))." >&2
  exit 1
fi

install -m 0644 "$SRC_DIR/$UNIT" "/etc/systemd/system/$UNIT"
systemctl daemon-reload
systemctl enable --now "$UNIT"
systemctl --no-pager status "$UNIT" || true
