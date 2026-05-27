#!/usr/bin/env bash
set -e

if [ ! -d node_modules ]; then
  echo "Dependencies not installed. Run: npm install"
  exit 1
fi

# Disable Astro telemetry for this run only — no data sent, nothing written to disk
ASTRO_TELEMETRY_DISABLED=1 npm run build
npx -y serve dist --listen 8000
