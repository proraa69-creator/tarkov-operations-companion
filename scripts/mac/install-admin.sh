#!/bin/bash
# «Админ панель» for macOS: build, sign ad hoc, install into /Applications and keep it in the Dock (owner, 30.11.2026:
# «Это приложение сразу установи и добавь в нижнюю панель на маке»). Run on the Mac from the repository's folder:
#
#   npm run mac:admin
#
# Again after an update: it builds the new version and replaces the installed one; the Dock keeps its place.
# Needs Node 24 and the Xcode command line tools (codesign). No Apple account: the app is signed for this Mac only.
set -euo pipefail
cd "$(dirname "$0")/../.."

APP_NAME="Админ панель"
INSTALLED="/Applications/${APP_NAME}.app"
say() { printf '\n== %s\n' "$*"; }

[ "$(uname)" = "Darwin" ] || { echo "Это скрипт для Mac."; exit 1; }
command -v codesign >/dev/null || { echo "Нет codesign: установите Xcode command line tools (xcode-select --install)."; exit 1; }

say "Зависимости"
# node_modules of another system (a copy from Windows) would pack a broken app: always Mac's own.
[ -f node_modules/electron/install.js ] || npm ci
# Electron 44 no longer fetches its own program on npm ci (no install script): its install.js does, once.
if [ ! -x node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ]; then
  rm -rf node_modules/electron/dist
  node node_modules/electron/install.js
fi
[ -x node_modules/electron/dist/Electron.app/Contents/MacOS/Electron ] || { echo "Electron не скачался: повторите команду."; exit 1; }

say "Сборка панели"
VITE_TARKOV_API_URL=https://raidos.app npm run build:admin

say "Сборка приложения для Mac"
ARCH="$(uname -m)"; [ "$ARCH" = "x86_64" ] && ARCH=x64
VERSION="$(node -p "require('./package.json').version")"
ELECTRON="$(node -p "require('./node_modules/electron/package.json').version")"
rm -rf release-mac-admin
npx electron-builder --mac --"$ARCH" --config admin-app/mac/electron-builder.yml \
  -c.electronVersion="$ELECTRON" -c.extraMetadata.version="$VERSION"
# Any .app: the Mac keeps «й» of the name in another Unicode form, and find does not match it (30.11.2026).
BUILT="$(find release-mac-admin -maxdepth 2 -name '*.app' -type d | head -1)"
[ -n "$BUILT" ] || { echo "Сборка не найдена в release-mac-admin"; exit 1; }

say "Подпись для этого Mac"
codesign --force --deep --sign - "$BUILT"
codesign --verify --deep "$BUILT"

say "Установка в «Программы»"
osascript -e "tell application \"${APP_NAME}\" to quit" >/dev/null 2>&1 || true
rm -rf "$INSTALLED"
ditto "$BUILT" "$INSTALLED"
xattr -dr com.apple.quarantine "$INSTALLED" 2>/dev/null || true

say "Dock"
# The Dock keeps a path either as written or percent-encoded: both are looked for, so a reinstall adds no second icon.
ENCODED="$(node -p "encodeURI(process.argv[1])" "$INSTALLED")"
DOCK="$(defaults read com.apple.dock persistent-apps 2>/dev/null || true)"
if printf '%s' "$DOCK" | grep -qF -e "${INSTALLED}" -e "${ENCODED}"; then
  echo "Уже в Dock."
else
  defaults write com.apple.dock persistent-apps -array-add \
    "<dict><key>tile-data</key><dict><key>file-data</key><dict><key>_CFURLString</key><string>${INSTALLED}</string><key>_CFURLStringType</key><integer>0</integer></dict></dict></dict>"
  killall Dock
  echo "Добавлено в Dock."
fi

say "Запуск"
open "$INSTALLED"
echo "Готово: ${INSTALLED}, версия ${VERSION}."
