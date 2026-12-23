#!/bin/bash
# iPhone に入れる（署名の期限が切れる前の入れ直しも同じ）。iPhone はロックを解除しておく
set -euo pipefail
cd "$(dirname "$0")"
export DEVELOPER_DIR="${DEVELOPER_DIR:-/Applications/Xcode.app/Contents/Developer}"

for key in DEVELOPMENT_TEAM API_HOST; do
  grep -Eq "^$key *= *[^ ]" Local.xcconfig 2>/dev/null || {
    echo "ios/Local.xcconfig に $key を書いてください（Config.xcconfig の先頭を参照）" >&2
    exit 1
  }
done

list=$(mktemp)
trap 'rm -f "$list"' EXIT
xcrun devicectl list devices --timeout 20 --json-output "$list" >/dev/null
device="${1:-$(/usr/bin/python3 -I -c '
import json, sys
devices = json.load(open(sys.argv[1]))["result"]["devices"]
phones = [d["hardwareProperties"]["udid"] for d in devices if d["hardwareProperties"].get("deviceType") == "iPhone"]
if len(phones) != 1:
    sys.exit(f"iPhone が {len(phones)} 台見つかりました。1 台だけつなぐか、ID を引数で渡してください")
print(phones[0])' "$list")}"

xcodebuild -quiet -project FitnessHealth.xcodeproj -scheme FitnessHealth \
  -destination "id=$device" -derivedDataPath build \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration build
xcrun devicectl device install app --device "$device" \
  build/Build/Products/Release-iphoneos/FitnessHealth.app
