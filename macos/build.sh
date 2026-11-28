#!/usr/bin/env bash
# SQL Dojo Mac 앱을 만듭니다 → sql-dojo/dist/SQL Dojo.app
#   macos/build.sh          빌드만
#   macos/build.sh --open   빌드한 뒤 앱 열기
# 레슨(content/)이나 화면(app/)을 고친 뒤에는 이 스크립트를 다시 돌려야 앱에 반영됩니다.
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DOJO="$(dirname "$HERE")"
APP_NAME="SQL Dojo"
EXECUTABLE="SQLDojo"
BUNDLE_ID="local.sqldojo.app"
VERSION="1.0.0"
BUILD="$DOJO/.build"
APP="$DOJO/dist/$APP_NAME.app"

# 앱이 열려 있어도 빌드합니다. 열려 있는 창은 그대로 두고 파일만 바꾸므로, 새 버전은 앱을 다시 열 때 적용됩니다.
RUNNING=0
if pgrep -x "$EXECUTABLE" >/dev/null; then RUNNING=1; fi

mkdir -p "$BUILD" "$DOJO/dist"
swift build -c release --package-path "$HERE" --scratch-path "$BUILD/swift"
BIN="$(swift build -c release --package-path "$HERE" --scratch-path "$BUILD/swift" --show-bin-path)"

STAGE_DIR="$(mktemp -d "$BUILD/stage.XXXXXX")"
STAGE="$STAGE_DIR/$APP_NAME.app"
mkdir -p "$STAGE/Contents/MacOS" "$STAGE/Contents/Resources/web"
cp "$BIN/$EXECUTABLE" "$STAGE/Contents/MacOS/$EXECUTABLE"
chmod +x "$STAGE/Contents/MacOS/$EXECUTABLE"

# 웹 파일(레슨·화면·PostgreSQL 엔진)을 앱 안에 넣습니다. 앱은 이 폴더 없이도 혼자 동작합니다.
cp "$DOJO/index.html" "$STAGE/Contents/Resources/web/"
cp -R "$DOJO/app" "$DOJO/content" "$DOJO/vendor" "$STAGE/Contents/Resources/web/"
find "$STAGE/Contents/Resources/web" -name '.DS_Store' -delete

swift "$HERE/make-icon.swift" "$BUILD/AppIcon.iconset" >/dev/null
/usr/bin/iconutil -c icns "$BUILD/AppIcon.iconset" -o "$STAGE/Contents/Resources/AppIcon.icns"

cat > "$STAGE/Contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleExecutable</key><string>$EXECUTABLE</string>
  <key>CFBundleIdentifier</key><string>$BUNDLE_ID</string>
  <key>CFBundleName</key><string>$APP_NAME</string>
  <key>CFBundleDisplayName</key><string>$APP_NAME</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleShortVersionString</key><string>$VERSION</string>
  <key>CFBundleVersion</key><string>$(date +%Y%m%d%H%M)</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundleDevelopmentRegion</key><string>ko</string>
  <key>LSMinimumSystemVersion</key><string>13.0</string>
  <key>LSApplicationCategoryType</key><string>public.app-category.education</string>
  <key>NSPrincipalClass</key><string>NSApplication</string>
  <key>NSHighResolutionCapable</key><true/>
  <key>NSMicrophoneUsageDescription</key><string>영어 설명 연습에서 내 답을 녹음해 다시 들어 보기 위해 마이크를 사용합니다. 녹음은 이 Mac 밖으로 나가지 않습니다.</string>
  <key>NSAppTransportSecurity</key><dict><key>NSAllowsLocalNetworking</key><true/></dict>
  <key>NSHumanReadableCopyright</key><string>개인 학습용 도구. PostgreSQL 엔진: PGlite (Apache-2.0).</string>
</dict>
</plist>
PLIST
/usr/bin/plutil -lint "$STAGE/Contents/Info.plist" >/dev/null

/usr/bin/codesign --force --sign - "$STAGE"
/usr/bin/codesign --verify --deep --strict "$STAGE"

if [[ -d "$APP" ]]; then
  rm -rf "$BUILD/previous.app"
  mv "$APP" "$BUILD/previous.app"
fi
mv "$STAGE" "$APP"
rmdir "$STAGE_DIR"
echo "만들었습니다: $APP  ($(du -sh "$APP" | cut -f1))"

if [[ "$RUNNING" == 1 ]]; then
  echo "앱이 실행 중입니다. 종료(⌘Q)한 뒤 다시 열면 새 버전이 적용됩니다. 진도는 그대로입니다."
elif [[ "${1:-}" == "--open" ]]; then
  /usr/bin/open "$APP"
fi
