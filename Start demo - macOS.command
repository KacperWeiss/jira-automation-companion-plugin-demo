#!/bin/sh
cd "$(dirname "$0")" || exit 1
if ! command -v node >/dev/null 2>&1; then
  echo "This demo needs Node.js 18 or newer: https://nodejs.org"
  echo "To demo wymaga Node.js 18 lub nowszego: https://nodejs.org"
  exit 1
fi
exec node plugins/jira-companion-demo/scripts/app/start.mjs
