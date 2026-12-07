#!/bin/bash
# 生成可分发的 macOS 安装包（.dmg）。
#
# 为什么不用 electron-builder 的 dmg 目标：它构建时要去下载辅助组件，
# 这台机器连不上外网；用系统的 hdiutil 自己做，完全离线、结果一致。
#
#   bash tools/make-dmg.sh              用 dist/mac-arm64/CyberFishTank.app 生成
#   bash tools/make-dmg.sh <app路径>    指定别的 .app
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP="${1:-$ROOT/dist/mac-arm64/CyberFishTank.app}"
OUT="$ROOT/dist/CyberFishTank-mac-arm64.dmg"
STAGE="$(mktemp -d /tmp/cyber-tank-dmg.XXXXXX)"

if [ ! -d "$APP" ]; then
  echo "✗ 找不到 $APP，先跑 npm run dist"
  exit 1
fi

# 暂存目录里放应用本体 + 一个指向「应用程序」的软链
cp -R "$APP" "$STAGE/"
ln -s /Applications "$STAGE/Applications"

rm -f "$OUT"
hdiutil create \
  -volname "CyberFishTank" \
  -srcfolder "$STAGE" \
  -ov -format UDZO \
  "$OUT" >/dev/null

rm -rf "$STAGE"

echo "✓ 生成 $OUT"
ls -lh "$OUT" | awk '{print "  大小：" $5}'
