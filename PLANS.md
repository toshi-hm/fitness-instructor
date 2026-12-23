# fitness-instructor 計画

housekeeper の食事と連動する、個人用の運動管理 PWA。

## 構成

```
iPhone / Mac (PWA) ──cookie──┐
                             ├─ Cloudflare Worker ── D1（運動・健康・食べた量）
Muse (Custom Connector) ─Bearer┤      ├─ housekeeper menu-api（献立の読み取りのみ）
iPhone ショートカット ─Bearer──┘      └─ Google Calendar（予定の登録・同期）
```

- 健康データは housekeeper の DB に置かない（あちらは世帯で共有されるため）。
- housekeeper の献立には kcal が無い。Muse が 1 人前の kcal とたんぱく質を推定し、
  本人が「食べた量（人前）」を記録する。摂取量 = 推定値 × 食べた量。
- Muse は提案・実施記録・健康記録に加え、本人の同意を得て予定の確定とカレンダー登録ができる（同意の確認は Muse への指示で守る）。
- 登録は必ずこのアプリを通し、予定の二重登録を防ぐ。削除・設定・Google の接続は本人だけができる。

## タスク

1. [x] 土台: Vite + React + Worker + D1、lint / 型 / テスト / CI
2. [x] 認証: housekeeper のアカウントで本人確認 → 本人用 cookie、Muse 用 Bearer トークン
3. [x] housekeeper 連動: 献立の取得、食べた量、摂取 kcal
4. [x] 運動: 提案 → 予定 → 実施 / 見送り、手動追加
5. [x] 健康: 体重・睡眠・体調・メモ
6. [x] Muse 連動: API ガイド、HTTP を使わないコピー & 貼り付け
7. [x] Google カレンダー連動: OAuth、登録・更新・削除、変更の取り込み
8. [x] PWA 画面: 今日 / 記録 / 設定
9. [x] 検証: 自動テスト、ブラウザでの通し確認、第三者レビュー
10. [x] 本番: Cloudflare へデプロイ
11. [x] ヘルスケア連動: iPhone のショートカットから体重・睡眠・歩数・アクティブエネルギーを受け取る
12. [x] 目標と進み具合、週の運動の棒、記録のグラフ
13. [x] 運動モード、前回の記録と種目の伸び、過去の運動のくり返し
14. [x] ガラス調の画面、アニメーション、サイドバー、PC / スマホ両対応
15. [x] スワイプでの切り替え（日付、週、タブ、シートとメニュー）
16. [x] 種目ごとの回数の登録と修正、「やり方」タブ
17. [x] 起動の高速化: 前回の内容の表示、カレンダーの同時読み込み、JS の軽量化と長期キャッシュ
18. [ ] 実接続: housekeeper / Google / Muse / iPhone のホーム画面（README の手順 2〜5。本人の操作が必要）
