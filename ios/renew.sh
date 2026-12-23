#!/bin/bash
# 署名の期限が近づいたら入れ直す。iPhone が見つからなければ通知し、1 時間つながるのを待つ
# 定期実行の登録: ios/renew.sh --setup ／ 解除: ios/renew.sh --remove
set -uo pipefail
cd "$(dirname "$0")"
label=fitness-health.renew
plist="$HOME/Library/LaunchAgents/$label.plist"

case "${1:-}" in
  --setup)
    times=""
    for hour in 9 12 15 18 21; do
      times+="<dict><key>Hour</key><integer>$hour</integer><key>Minute</key><integer>0</integer></dict>"
    done
    mkdir -p "${plist%/*}"
    cat >"$plist" <<XML
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>$label</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>$PWD/renew.sh</string></array>
<key>StartCalendarInterval</key><array>$times</array>
</dict></plist>
XML
    plutil -lint "$plist" || exit 1
    launchctl bootout "gui/$UID/$label" 2>/dev/null
    launchctl bootstrap "gui/$UID" "$plist"
    exit
    ;;
  --remove)
    launchctl bootout "gui/$UID/$label"
    rm -f "$plist"
    exit
    ;;
esac

notify() {
  osascript -e 'on run {message}' \
    -e 'display notification message with title "Fitness 送信" sound name "Glass"' -e 'end run' "$1"
}

expires=$(security cms -D -i build/installed.mobileprovision 2>/dev/null |
  plutil -extract ExpirationDate raw - 2>/dev/null)
until=$(date -juf %Y-%m-%dT%H:%M:%SZ "$expires" +%s 2>/dev/null) || until=0
((until - $(date +%s) > ${RENEW_BEFORE_DAYS:-2} * 86400)) && exit 0
limit=$(date -r "$until" "+%-m/%-d %H:%M")

for ((i = 0; i < 120; i++)); do
  ./install.sh >build/renew.log 2>&1
  code=$?
  if ((code == 0)); then
    notify "入れ直しました。あと 7 日使えます"
    exit 0
  elif ((code != 2)); then
    notify "入れ直せませんでした（期限 $limit）。iPhone のロックを解除しておくと、次の回にやり直します"
    exit 1
  fi
  ((i == 0)) && notify "iPhone を Mac につないでロックを解除してください。アプリの期限は $limit です"
  sleep 30
done
