#!/usr/bin/env bash
set -euo pipefail
work="$(mktemp -d)"
node --check js/app.bundle.js
node tools/build-jp-reviewed-services.cjs
node tools/test-tosakuroshio-split.cjs
node tools/test-ueno-tokyo-line.cjs
node tools/test-japan-multiple-operators.cjs
node tools/test-jr-sanyo-destinations.cjs
node tools/audit-jr-namuwiki-destinations.cjs
node tools/test-jr-namuwiki-destinations.cjs
node tools/test-service-route-resolver.js
node tools/audit-jp-network.cjs "$work/network.json"
node tools/bind-jp-through-ids.cjs
node tools/test-jp-chunk-cache.cjs
node tools/test-jp-service-tracks.cjs
node tools/test-jp-national-transfer-neighbors.cjs
node tools/test-jp-named-interchange-play.cjs
node tools/test-jp-route-local-transfer-labels.cjs
node tools/test-japan-operating-choice-visibility.cjs
npm install --ignore-scripts --no-audit --no-fund --prefix "$work" playwright-core@1.56.1
export SUBTYPE_PLAYWRIGHT="$work/node_modules/playwright-core"
SUBTYPE_BROWSER="$(command -v google-chrome)"
export SUBTYPE_BROWSER
node tools/audit-jp-engine.cjs "$work/run.json"
node tools/check-jp-engine.cjs "$work/network.json" "$work/run.json"

node tools/check-jp-profiles.cjs "$work/run.json"
node tools/check-jp-rgb.cjs "$work/run.json"
