#!/usr/bin/env bash
#
# Turn a finished `npm run build` into what a cPanel Node.js app runs:
#   .next (without the build cache), public, server.js, next.config.js,
#   and a package.json listing only what is needed at run time.
#
#   scripts/cpanel/package.sh <out-dir>
set -euo pipefail
out=${1:?usage: $0 <out-dir>}
[ -f .next/BUILD_ID ] || { echo "::error::No build found. Run npm run build first." >&2; exit 1; }

rm -rf "$out"; mkdir -p "$out/.next"
(cd .next && tar cf - --exclude=./cache --exclude=./dev --exclude=./trace --exclude=./trace-build .) | (cd "$out/.next" && tar xf -)
cp -r public server.js package-lock.json "$out/"

# The server reads next.config at start. As .js it needs no TypeScript there.
sed -e '/^import type/d' \
    -e 's/const nextConfig: NextConfig =/\/** @type {import("next").NextConfig} *\/\nconst nextConfig =/' \
    -e 's/^export default nextConfig;/module.exports = nextConfig;/' next.config.ts > "$out/next.config.js"
node -e 'require(require("path").resolve(process.argv[1]))' "$out/next.config.js"   # fails the build if the conversion broke it

node -e '
const p = require("./package.json");
const out = { name: "gems-frontend", version: p.version, private: true,
  scripts: { start: "node server.js" }, engines: { node: ">=20.9.0" }, dependencies: p.dependencies };
require("fs").writeFileSync(process.argv[1], JSON.stringify(out, null, 2) + "\n");' "$out/package.json"
find "$out" -name .DS_Store -delete
echo "Bundle ready in $out ($(du -sh "$out" | cut -f1))"
