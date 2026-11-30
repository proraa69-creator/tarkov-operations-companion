#!/bin/bash
# The players' iPhone app in the iOS Simulator, for testing (owner, 30.11.2026: «Тебе нужно еще запустить iPhone приложение
# для тестирования. iPhone приложение, которое для клиентов»). Run on the Mac from the repository's folder:
#
#   npm run mac:ios                 # the newest iPhone simulator
#   npm run mac:ios -- "iPhone 17"  # a simulator by name
#
# Builds the current code (as the release does: build:renderer + cap sync ios), builds the Xcode project for the simulator
# with no signing, installs and starts it. Talks to https://raidos.app like the real app.
set -euo pipefail
cd "$(dirname "$0")/../.."
say() { printf '\n== %s\n' "$*"; }

[ "$(uname)" = "Darwin" ] || { echo "Это скрипт для Mac."; exit 1; }
command -v xcodebuild >/dev/null || { echo "Нет Xcode: установите его из App Store и откройте один раз."; exit 1; }

say "Зависимости"
[ -d node_modules/@capacitor/cli ] || npm ci

say "Сборка приложения"
VITE_TARKOV_API_URL=https://raidos.app npm run build:renderer
npx cap sync ios

say "Симулятор"
WANT="${1:-}"
SIM="$(xcrun simctl list devices available -j | node -e '
  let s = ""; process.stdin.on("data", (d) => (s += d)).on("end", () => {
    const want = process.argv[1] || ""
    const all = Object.entries(JSON.parse(s).devices)
      .filter(([runtime]) => runtime.includes("iOS"))
      .flatMap(([runtime, list]) => list.map((d) => ({ ...d, runtime })))
      .filter((d) => d.name.startsWith("iPhone") && (!want || d.name === want))
    all.sort((a, b) => b.runtime.localeCompare(a.runtime, "en", { numeric: true }) || b.name.localeCompare(a.name, "en", { numeric: true }))
    if (all[0]) console.log(all[0].udid + " " + all[0].name)
  })' "$WANT")"
[ -n "$SIM" ] || { echo "Нет подходящего симулятора iPhone: Xcode → Settings → Components → iOS."; exit 1; }
UDID="${SIM%% *}"
echo "Симулятор: ${SIM#* }"
xcrun simctl boot "$UDID" 2>/dev/null || true
open -a Simulator

say "Сборка для симулятора"
DERIVED="build/ios-simulator"
xcodebuild -project ios/App/App.xcodeproj -scheme App -configuration Debug -sdk iphonesimulator \
  -destination "id=${UDID}" -derivedDataPath "$DERIVED" CODE_SIGNING_ALLOWED=NO build -quiet
APP="$(find "$DERIVED/Build/Products" -maxdepth 2 -name "*.app" -type d | head -1)"
[ -n "$APP" ] || { echo "Сборка не найдена в ${DERIVED}"; exit 1; }
BUNDLE="$(/usr/libexec/PlistBuddy -c 'Print :CFBundleIdentifier' "$APP/Info.plist")"

say "Установка и запуск"
xcrun simctl install "$UDID" "$APP"
xcrun simctl launch "$UDID" "$BUNDLE"
echo "Запущено: ${BUNDLE} на ${SIM#* }."
