# toyamakosen-syllabus-bot

高専機構の Web シラバス（MCC）を Discord のスラッシュコマンドから表示する Bot。既定では富山高専のシラバスを対象にしている。

`/syllabus` で学科・学年・科目名を選ぶと、授業科目・科目区分（専門/一般・必修/選択）・単位種別・単位数・担当教員・評価割合を返す。`詳細` をオンにすると概要も追加で表示する。

```
**○○工学（○○工学科）**
授業科目            ○○工学
科目区分            専門 / 必修
単位種別            履修単位
単位数              1
担当教員            ○○ ○○
評価割合            試験 100%
```

## 特徴

- `/syllabus` の 1 コマンドで完結
- 学科 → 学年 → 科目名の順に候補を絞り込む autocomplete
- 応答はチャンネル全員に公開（ephemeral にしない）
- 外部アクセスは TTL キャッシュ付き。起動時に科目インデックスを背景構築する
- DB やファイルに状態を持たない
- Node.js 22 以上で動作。Nix を使うと開発環境を固定できる

## クイックスタート

```bash
git clone <repository-url>
cd toyamakosen-syllabus-bot
npm install
cp .env.example .env
# .env の DISCORD_TOKEN を記入
npm run dev
```

本番起動はビルドしてから:

```bash
npm run build
npm start
```

`npm run dev` / `npm start` は `--env-file-if-exists=.env` で `.env` を読む。本番では systemd の `EnvironmentFile` など、任意の方法で環境変数を渡せばよい。

## Discord Bot の準備

1. [Discord Developer Portal](https://discord.com/developers/applications) で **New Application** を作る。
2. **Bot** タブでトークンを発行する。Privileged Gateway Intents は不要（Guilds のみ使用）。
3. **OAuth2 → URL Generator** で `bot` と `applications.commands` を選び、次の権限を付ける。
   - チャンネルを見る
   - メッセージを送信
   - 埋め込みリンク
4. 生成された URL でサーバーに招待する。

招待 URL の例（`<APPLICATION_ID>` を置き換える）:

```
https://discord.com/oauth2/authorize?client_id=<APPLICATION_ID>&permissions=19456&scope=bot%20applications.commands
```

`19456` は「チャンネルを見る」「メッセージを送信」「埋め込みリンク」の合計。

> 既存 Bot とトークンを共用しないこと。同じトークンで複数プロセスがログインすると interaction が分散し、コマンド登録が上書きされる。

## 使い方

### コマンド

```
/syllabus 学科:<候補から選択> 学年:<1〜5 / 専1〜専2> 科目名:<候補から選択> [詳細:<オン/オフ>]
```

- オプションは **学科 → 学年 → 科目名** の順。
- 学科と科目名は入力に応じたサジェストが出る。学科名の一部でも絞り込める。
- 学科を選ぶとその学科の科目だけ、学年を選ぶとその学年の科目だけが候補になる。
- 結果は全員に見える形で投稿される。
- `詳細` をオンにすると既定の 6 項目に「概要」が加わる。

### 表示する項目

| 項目 | 内容 |
| --- | --- |
| 授業科目 | シラバスの授業科目名 |
| 科目区分 | 専門 / 一般 と 必修 / 選択 |
| 単位種別 | 履修単位 / 学修単位 |
| 単位数 | 単位数 |
| 担当教員 | 担当教員（複数は読点区切り） |
| 評価割合 | 総合評価割合（試験・発表・課題など） |
| 概要 | `詳細` オンのときだけ |

## 環境変数

`.env.example` を参照。`.env` は git 管理外。

| 変数 | 必須 | 内容 |
| --- | --- | --- |
| `DISCORD_TOKEN` | ✓ | Bot トークン |
| `DISCORD_GUILD_ID` | | コマンドを登録するギルド ID。未指定ならグローバル登録 |
| `SYLLABUS_DEFAULT_YEAR` | | 既定の開講年度。未指定なら 4〜12 月は今年度、1〜3 月は前年度 |
| `LOG_LEVEL` | | `debug` / `info` / `warn` / `error`（既定 `info`） |

`DISCORD_GUILD_ID` を指定するとそのギルドに即時登録される。未指定のグローバル登録は反映まで数分〜最大 1 時間かかる。

## 仕組み

高専機構の共通 Web シラバス（MCC）を直接取得する。ASP.NET の `__VIEWSTATE` は不要で、すべて GET のクエリだけで取得できる。現在の既定値は富山高専（`school_id=17`）。

| 用途 | ページ |
| --- | --- |
| 学科一覧 | `/Pages/PublicDepartments?school_id=<school_id>` |
| 科目一覧 | `/Pages/PublicSubjects?school_id=<school_id>&department_id=<学科>&year=<年度>&lang=ja` |
| 科目詳細 | `/Pages/PublicSyllabus?school_id=<school_id>&department_id=<学科>&subject_id=<番号>&year=<年度>&lang=ja` |

- 本科は `subject_id`、専攻科は `subject_code` でリンクされる。一覧のリンクをそのまま使う。
- 一覧のリンク年度は科目ごとに異なる場合がある（例: 2026 年度の一覧に 2025 年度の科目が混ざる）。リンクの `year` を尊重する。
- 学年は科目一覧の週時数セル（`c1m`〜`c7m`）から推定する。`c6` は専 1 年、`c7` は専 2 年。
- 科目詳細ページは URL の `year` を無視して常に最新年度の内容を返すため、表示年度はページ本文から取得する。

### キャッシュ

| 対象 | TTL | 備考 |
| --- | --- | --- |
| 学科の科目一覧 | 6 時間 | 学科 × 年度 |
| 科目詳細 | 24 時間 | LRU 200 件 |

起動時に全学科の科目一覧をバックグラウンドで構築する。サジェストはローカルのインデックスだけを引き、外部へはアクセスしない。

### 他校のシラバスに切り替える

`src/constants.ts` の `SYLLABUS.schoolId` / `SYLLABUS.schoolName` と `DEPARTMENTS` を対象校に合わせる。`department_id` はシラバスの学科一覧ページで確認できる。フッターの学校名（`src/format.ts`）とコマンド説明（`src/bot.ts`）も必要に応じて変更する。

取得と表示は Discord なしで確認できる:

```bash
npx tsx scripts/live.ts <department_id> <grade> <科目名>
```

## 開発

Node.js 22 以上。Nix を使う場合は `nix develop` で環境を揃えられる。

```bash
npm install --include=dev
npm test
npm run typecheck
npm run build
```

`NODE_ENV=production` だと dev 依存が入らないため `--include=dev` を付ける。

`test/` は node:test + tsx。取得済みの HTML fixture を使うため、ネットワークなしでパーサと整形を検証できる。

実データでの確認（Discord トークン不要）:

```bash
npx tsx scripts/live.ts
# 学科・学年・科目名を指定する場合
npx tsx scripts/live.ts <department_id> <grade> <科目名>
```

## デプロイ

`deploy/` に systemd + Nix で動かす例を置いている。パス・ユーザー名・サービス名は環境に合わせて読み替える。

`deploy/install-server.sh` は次をまとめて実行する。リポジトリ URL と `/srv/toyamakosen-syllabus-bot` はスクリプト内で固定、`ADMIN_USER` の既定値は `paleblue_2032`（環境変数で変更可）。別の環境で使う場合は先に書き換える。

1. `/srv/toyamakosen-syllabus-bot` に clone（既にあれば `git pull --ff-only`）
2. `nix build .#default -o result` でビルド
3. `.env` を作成（既存は上書きしない、root 600）
4. `deploy/toyamakosen-syllabus-bot.service` を `/etc/systemd/system/` に設置して `daemon-reload`
5. `botctl` に `syllabus` のサブコマンドを追加（`/usr/local/sbin/botctl` がある場合のみ）
6. `DISCORD_TOKEN` が入っていれば有効化して起動

```bash
sudo bash deploy/install-server.sh
sudo nano /srv/toyamakosen-syllabus-bot/.env   # DISCORD_TOKEN を記入
sudo systemctl enable --now toyamakosen-syllabus-bot
```

手動で行う場合は、`git clone` で `/srv/toyamakosen-syllabus-bot` に配置し、`nix build .#default -o result` の後に上記 3〜4 を実行する。

サービスは `EnvironmentFile` で `.env` を読み、次の設定で権限とリソースを絞っている。

| 設定 | 目的 |
| --- | --- |
| `DynamicUser=yes` | 専用の使い捨てユーザーで実行する |
| `MemoryHigh=192M` / `MemoryMax=320M` | メモリ使用量の上限を固定する |
| `Nice=10` / `CPUSchedulingPolicy=batch` | CPU 競合時に他サービスを優先する |
| `ProtectSystem=strict` + 書き込み先なし | ファイルを一切書けないようにする |
| `CapabilityBoundingSet=` / `NoNewPrivileges` | 特権昇格の余地を消す |
| `Restart=always` + `RestartSec=5` | 落ちても自動で復帰させる |

bot 自身は状態を持たない（DB もファイルも書かない）ので、書き込み権限は不要。

## 構成

| パス | 内容 |
| --- | --- |
| `src/index.ts` | 起動エントリ |
| `src/bot.ts` | Discord 接続、`/syllabus` の登録・応答・autocomplete |
| `src/client.ts` | シラバスサイトへの HTTP クライアント（timeout・サイズ上限・リトライ） |
| `src/parse.ts` | 科目一覧・科目詳細 HTML のパーサ |
| `src/index-store.ts` | 科目インデックス、検索、キャッシュ呼び出し |
| `src/cache.ts` | TTL + LRU キャッシュ、single-flight |
| `src/format.ts` | 表示項目の整形と分割 |
| `src/constants.ts` | 学科表・年度計算・TTL など |
| `test/` | node:test + tsx。実 HTML fixture を使うパース・整形テスト |
| `test/fixtures/` | 取得済みの実ページ |
| `scripts/live.ts` | 実サイトで表示を確認するスクリプト |
| `deploy/toyamakosen-syllabus-bot.service` | systemd unit（サンドボックス・メモリ上限付き） |
| `deploy/install-server.sh` | clone・ビルド・unit 設置・`botctl` 登録をまとめて行うスクリプト |

## トラブルシューティング

| 症状 | 確認 |
| --- | --- |
| bot が反応しない | `journalctl -u toyamakosen-syllabus-bot`、招待権限、`DISCORD_GUILD_ID` |
| コマンドが出ない | グローバル登録の反映待ち（数分〜最大 1 時間）。ギルド登録なら即時 |
| 科目が見つからない | 学科と学年を確認し、サジェストの科目名をそのまま選ぶ |
| 概要が出ない | `詳細` オプションをオンにする |
| 取得に失敗する | サイト構造の変更か一時的な障害。`npx tsx scripts/live.ts` で切り分ける |
