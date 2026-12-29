#!/bin/sh
# Build public images only from the isolated fixture. Never capture a live Orca window.
set -eu
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
STORE_SHOTS="$work" node scripts/panel-smoke.cjs
node scripts/render-slides.mjs "$work"
