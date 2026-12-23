#!/bin/bash
# iPhone に入れる（署名の期限が切れる前の入れ直しも同じ）。iPhone はロックを解除しておく
# 終了コード 2 は、iPhone が見つからないとき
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
phones = [d["hardwareProperties"]["udid"] for d in devices if d["hardwareProperties"].get("deviceType") == "iPhone"
          and d["hardwareProperties"].get("reality") != "simulated"
          and d["connectionProperties"].get("tunnelState") != "unavailable"]
if not phones:
    print("iPhone が見つかりません。つないでロックを解除してください", file=sys.stderr)
    sys.exit(2)
if len(phones) != 1:
    sys.exit(f"iPhone が {len(phones)} 台見つかりました。1 台だけつなぐか、ID を引数で渡してください")
print(phones[0])' "$list")}"

app=build/Build/Products/Release-iphoneos/FitnessHealth.app
# 残っているプロファイルを外さないと使い回され、入れ直しても期限が延びない
if [ -f "$app/embedded.mobileprovision" ]; then
  old=$(security cms -D -i "$app/embedded.mobileprovision" 2>/dev/null | plutil -extract UUID raw -)
  rm -f "$HOME/Library/Developer/Xcode/UserData/Provisioning Profiles/$old.mobileprovision"
fi

xcodebuild -quiet -project FitnessHealth.xcodeproj -scheme FitnessHealth \
  -destination "id=$device" -derivedDataPath build \
  -allowProvisioningUpdates -allowProvisioningDeviceRegistration build
xcrun devicectl device install app --device "$device" "$app"
# renew.sh が、iPhone に入っている版の期限を読む
cp "$app/embedded.mobileprovision" build/installed.mobileprovision
