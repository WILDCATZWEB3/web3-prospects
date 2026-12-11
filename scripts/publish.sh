#!/usr/bin/env bash
# Copy the latest prospects.json into the site, validate it, commit and push.
# Render rebuilds and redeploys automatically on push.
# Usage: scripts/publish.sh [path/to/prospects.json]
set -euo pipefail
cd "$(dirname "$0")/.."
SRC="${1:-/workspace/web3-prospects/prospects.json}"
cp "$SRC" public/prospects.json
node scripts/validate.mjs
git add public/prospects.json
if git diff --cached --quiet; then echo "No changes to publish."; exit 0; fi
COUNT=$(node -e "console.log(require('./public/prospects.json').length)")
git commit -q -m "Update prospects: ${COUNT} total"
git push -q origin main
echo "Pushed ${COUNT} prospects. Render will redeploy in about a minute."
