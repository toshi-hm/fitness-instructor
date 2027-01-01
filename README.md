# fitness-instructor

[housekeeper](https://github.com/toshi-hm/housekeeper) の食事と連動する、個人用の運動管理 PWA。

- housekeeper の献立から「食べた量」を記録し、摂取 kcal と運動の消費 kcal を並べて見る
- した運動をそのまま記録し、同じ日の 2 回目も別の記録として足す。直後なら取り消せる
- 器具なしの自重メニュー（短い休憩のインターバルを含む）から 1 回で予定や記録を入れ、5分・10分・いつもの長さを選べる。予定の回数は前回の結果に合わせて少しずつ増やす。体調や続けた日数、空いている部位を見てメニューをおすすめする（運動の無い日は「今日」にも出す）。できなかった予定が残っていれば、今日に移すか見送れる
- よくやる運動をマイメニューに保存し、名前の変更・削除や、1回で予定・記録への追加ができる
- 今日から7日間の運動する日を選び、自重メニューをまとめて予定に入れる。直後ならまとめて取り消せる
- 1 日・1 週間の目標と進み具合（輪を押すと直近の値と目標の設定）、体重・体組成（体脂肪率や筋肉量など、目標体重に届く時期の目安）・運動・歩数・睡眠・食事のグラフ（7 / 30 / 90 日）を見る
- 筋トレは、種目ごとに回数・セット・重量を登録する。始める前の予定も、実施したあとの記録も直せる
- 「記録」で、鍛えた部位を体の図・セット数・最後に行った日で見る。図の部位を押すと、効く種目を「やり方」で探せる
- 「記録」で、種目ごとの自己ベストと達成日、直近30日の更新を見る（実施済みの直近300件）
- 「設定」で期間を選び、運動と体調の記録を CSV で保存する
- 「記録」で、直近12週の運動した日と、直近300件の履歴内で続いた週数を見る。過去の運動を探して今日の予定に入れ直せる。日ごとの表や運動した日の日付を押すと、その日を「今日」タブで開く
- 「記録」で、運動した日数・続いた週・合計時間の節目と達成日、次の節目までの残りを見る（運動を終えた直後に新しく届いた節目も知らせる）
- 「記録」で、今週と先週の同じ曜日までの運動・歩数・睡眠・体重を比べる（歩数は前日まで）
- 「やり方」タブと種目名から手順・注意点・横スクロールで360°回せて止めたりゆっくり動かしたりできる図を見て、きついとき・楽になったときの種目を選び、そのまま今日の予定に入れる。運動モードでは、前回が楽だった種目の次の段階も知らせる
- 運動モードで種目をその場で足し、動く図を見ながらセットごとにチェックし（種目を1セットずつ順番に回すことや、実施前にやさしい種目・次の段階へ替えることもできる）、残りの時間・回数と次の種目を大きな数字とアイコンで見せ、秒で数える種目・回数の種目と休憩を計り（声での案内や、休憩後の自動開始にも対応）、実際の回数や重量を残す。最高を更新したら知らせる。始める前の準備運動と、終わったあとのストレッチを部位に合わせて案内する。種目ごとに前回の記録と伸びを見る
- Muse が食事・体調・運動の記録を読み、運動を提案し、同意を得て Google カレンダーに登録し、実施を記録する
- 確定した運動を Google カレンダーに登録し、カレンダー側での変更を取り込む

構成とタスクは [PLANS.md](PLANS.md)、Muse 用の API 仕様は [public/muse-guide.md](public/muse-guide.md)。

## 開発

```bash
bun install
bun run dev      # ローカルの D1 を使う。URL は起動時に表示される
bun run check    # format / lint / 型 / テスト
```

Cloudflare の操作には [cf](https://developers.cloudflare.com/cf/) を使う（設定は `cloudflare.config.ts`）。Node.js 22.19 以上が必要。

`.dev.vars`（git 管理外）に、`.prod.vars`（下記）と同じ項目を書く。`APP_TOKEN` と `MUSE_TOKEN` は 32 文字以上で、本番とは別の値にする。

## 画面の作り

- 部品は `src/ui.tsx`（モーダル、アコーディオン、メニュー、スイッチ、スライダーなど）、色とガラスと動きは `src/index.css`。
- アイコンは `src/icons.ts` に集め、`Icon` で描く。アイコンだけで見せる値には、読み上げ用の名前を付ける（`Stat`）。文字は `src/index.css` の段階（見出し `text-head`、本文 `text-body`、補足 `text-note`、数値 `text-figure`、単位 `text-unit`）を使う。
- 余白は 8px の倍数だけを使う（テストで確認）。幅 1024px 以上でサイドバーを常に出す。
- 種目のやり方は `src/howto.ts`、図の姿勢と動きの計算は `src/figure.ts`（省いた側の手足は自動で補い、`alternate` で左右を入れ替え、`front` で正面から見た図にする）。種目を足したら `public/muse-guide.md` の一覧にも足す（テストで確認）。
- スワイプは `src/swipe.ts`。「今日」は日付、週の棒グラフは週、他の画面はタブを切り替える。タブの上をすべらせる、シートを下へ、メニューを左へ払う操作もある。グラフと横に長い表は対象外（`data-swipe="off"`）。
- 「今日」は、前回この端末で見た内容をすぐ出し、最新が届くまでは見るだけにする（`src/stored.ts`。ログアウトで消える）。
- 配色・ガラスの透け具合・アニメーションは端末ごとの設定。iPhone の「視差効果を減らす」にも従う。

## ログイン

housekeeper と同じメールアドレスとパスワードを使う（2 段階認証が有効ならコードも必要）。`HOUSEKEEPER_USER_ID` の本人だけが入れる。
housekeeper のパスワードを変えても、ログイン済みの端末はログアウトしない。端末を失くしたときは `APP_TOKEN` を変える。

## 本番の準備

1. **Cloudflare**

   ```bash
   bunx cf auth login
   bunx cf d1 create --name fitness-instructor --primary-location-hint apac
   ```

   表示された ID を `package.json` の `config.d1_database_id` に書く（公開してよい値）。続けて:

   ```bash
   cat > .prod.vars <<EOF
   APP_TOKEN=$(openssl rand -hex 32)
   MUSE_TOKEN=$(openssl rand -hex 32)
   HOUSEKEEPER_API_URL=https://<project-ref>.supabase.co/functions/v1/menu-api
   HOUSEKEEPER_PUBLISHABLE_KEY=<housekeeper の Supabase の publishable key>
   HOUSEKEEPER_USER_ID=<housekeeper の Supabase → Authentication → Users の自分の UID>
   EOF
   bun run deploy --secrets-file .prod.vars
   ```

   2 回目からは `bun run deploy` だけでよい。

   値は 1Password のアイテム `fitness-instructor` で管理する。初回だけ次を実行し、成功したら `.prod.vars` を消す。

   ```bash
   eval $(op account add --signin)   # このマシンで初めて op を使うとき。2 回目からは eval $(op signin)
   bun run secrets:save
   ```

   `APP_TOKEN` はログイン状態を保つ鍵で、入力することはない。変えると全端末がログアウトする。
   以後は 1Password の値を編集し、`bun run secrets:push` で Cloudflare に反映する。

2. **housekeeper**: housekeeper の設定 → AI エージェント連携でトークンを発行し、1Password のアイテムに入れて `bun run secrets:push`。
   - `HOUSEKEEPER_TOKEN`: `hkp_...`

3. **Google カレンダー**: Google Cloud で Calendar API を有効にし、OAuth クライアント（ウェブ アプリケーション）を作る。
   - 対象は **Personal mode** にする。「テスト」のままだと 7 日で接続が切れる。
   - リダイレクト URI は `https://<Worker の URL>/api/google/callback`。

   `GOOGLE_CLIENT_ID` と `GOOGLE_CLIENT_SECRET` を 1Password のアイテムに入れて `bun run secrets:push`。

   アプリの設定 →「接続する」。接続はサーバーに保存されるので、Mac で 1 回行えば iPhone でも使える。

4. **Muse**: 「カスタムコネクタを作って」と頼み、`https://<Worker の URL>/muse-guide.md` を渡す。
   `MUSE_TOKEN` はチャット欄ではなく、認証情報の入力欄に入れる。最初は読み取り（`GET /api/days`）だけ試す。
   つながらない場合は、アプリの「Muse に相談（コピー & 貼り付け）」を使う。

5. **iPhone**: Safari で開き、共有 →「ホーム画面に追加」。

## iPhone のヘルスケア

PWA はヘルスケアを読めないため、iPhone から送る。方法は 2 つあり、送り先と `HEALTH_TOKEN` は同じ。

### 専用アプリ（`ios/`）

PWA の全画面と、ヘルスケアの送信を 1 つにしたアプリ。画面は公開中の PWA を表示するので、PWA を更新すれば入れ直さなくても新しくなる。タブバーとヘルスケアの画面は iOS の部品（Liquid Glass）で、`src/native.ts` が選択中のタブとシートの開閉をアプリに伝える。ログインは Safari やホーム画面の PWA とは別に必要。Google カレンダーの接続だけは、アプリ内の画面を Google が断るため Safari で行う。

ヘルスケアの画面と同じ計算（HealthKit の統計）で、iPhone と Watch の重なりを除いた合計を送る。開くたびに直近 30 日分を送り直すので、送れなかった日もあとから埋まる。ショートカットの「ヘルスケアを送る」アクションでも送れる。

Apple Watch のランニング・ウォーキング・サイクリング・ハイキング・水泳のワークアウトも、距離・時間・消費を実施済みの運動として記録する。同じ日に同じ種目の記録が手入力であればそのままにし、予定があれば実施済みにする。一度取り込んだものは、アプリで直しても削除しても、次の送信で元に戻らない。筋トレは、種目ごとの記録と二重になるため取り込まない。

アプリを開かずに反映するには、iPhone のショートカット → オートメーション →「Apple Watch ワークアウト」→「終了時」で、「ヘルスケアを送る」をすぐに実行する。iPhone がロック中で読めなかった分は、次にアプリを開いたときに届く。

1. Xcode を一度開いて追加部品を入れ、設定 → Apple Accounts で自分のアカウント（無料でよい）にサインインする。
2. `ios/Local.xcconfig`（git 管理外）に `DEVELOPMENT_TEAM` と `API_HOST` を書く。
3. iPhone をケーブルでつないで信頼し、設定 → プライバシーとセキュリティ → デベロッパモードをオンにする。
4. `ios/install.sh` を実行する。初回は iPhone の設定 → 一般 → VPN とデバイス管理で、開発元を信頼する。
5. アプリに `HEALTH_TOKEN` を貼り付け、ヘルスケアの読み取りを許可する。

無料の署名は 7 日で切れ、アプリが開かなくなる。`ios/renew.sh --setup` を一度実行すると、Mac が 9〜21 時に 3 時間ごとに期限を確かめ、残り 2 日を切ったら入れ直す。iPhone が見つからなければ Mac に通知を出し、1 時間以内につなげばそのまま入れる（解除は `--remove`）。手で入れ直すなら `ios/install.sh`。期限はアプリの画面に出る。切れている間は、PWA の「体調」で手入力するか、次のショートカットを使う。あとでアプリから送ると、正しい合計に置き換わる。

### ショートカット（予備）

歩数とアクティブエネルギーの検索では、「ソース」に Apple Watch だけを指定する。指定しないと、iPhone と Watch の両方が数えた分が二重になる。専用アプリを使う間は、自動実行を止めておく（後から送った値で置き換わるため）。

専用の `HEALTH_TOKEN`（32 文字以上、空白なし）を 1Password のアイテムに加えて `bun run secrets:push`。このトークンでは記録の読み取りはできない。

`POST /api/healthkit` に `Authorization: Bearer <HEALTH_TOKEN>` を付け、次の JSON を送る。どれも省略でき、空と 0 は無視する（手入力の値は消えない）。体重・歩数・消費の読めない値は、その項目だけを飛ばし、届いた値を返事の文で知らせる。同じ日に何度送っても、最後の値になる。

| キー                                        | 値                                                                                     |
| ------------------------------------------- | -------------------------------------------------------------------------------------- |
| `weight_kg`                                 | 最新の体重 1 件                                                                        |
| `steps` / `active_kcal`                     | 「日」でグループ化した今日の合計                                                       |
| `sleep_start` / `sleep_end` / `sleep_value` | 直近 2 日の睡眠サンプルの開始・終了（時刻を含む ISO 8601）・種類。改行区切りで同じ件数 |
| `date`                                      | 省略すると日本時間の今日                                                               |

iPhone はロックから 10 分たつとヘルスケアを読めなくなる（[Apple の説明](https://support.apple.com/guide/security/protecting-access-to-users-health-data-sec88be9900f/web)）。ロック中の空振りを次の実行で埋めるには、過去 7 日を検索し、次も送る。

| キー                                         | 値                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------ |
| `days`                                       | 検索した日数（`7`）。端の日は途中からの値なので、今日と過去 5 日だけを保存する |
| `weight_date` / `steps_date` / `active_date` | 各値の開始日（時刻を含む ISO 8601）。値と同じ件数の改行区切り                  |

体重・体脂肪率（`body_fat_pct` / `body_fat_date`）・BMI（`bmi` / `bmi_date`）・除脂肪体重（`lean_mass_kg` / `lean_mass_date`）・心拍数（`heart_rate` / `heart_rate_date`）・基礎代謝量（`bmr_kcal` / `bmr_date`）は、同じ日の最後の値を使う。専用アプリは、心拍数を、体脂肪率か除脂肪体重を書き込んだ体重計のアプリの分だけ送り、基礎代謝量は送らない。基礎代謝量や、筋肉量・骨量・内臓脂肪などヘルスケアに項目が無いものは「体調」で入力するか、体重計アプリの画面を Muse に渡して記録する。

睡眠は、前日 18 時から当日 18 時までの重なりを除いた合計を、サーバーで計算する。
