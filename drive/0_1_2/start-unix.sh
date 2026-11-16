#!/usr/bin/env sh
cd "$(dirname "$0")" || exit 1
if command -v node >/dev/null 2>&1; then
  node server.cjs
elif command -v python3 >/dev/null 2>&1; then
  python3 -m http.server 8787 --bind 127.0.0.1
else
  echo 'Node.js or Python 3 is required' >&2
  exit 1
fi
