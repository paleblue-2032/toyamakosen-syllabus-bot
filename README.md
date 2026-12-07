# toyamakosen-syllabus-bot

富山高専（国立高等専門学校機構 Web シラバス）の科目情報を Discord のスラッシュコマンドで表示する bot。

`/syllabus` に学科・学年・科目名を入れると、授業科目・科目区分（専門/一般 / 必修/選択）・単位種別・単位数・担当教員・評価割合を返す。`詳細` をオンにすると概要も追加で表示する。

```
**電子情報基礎（電子情報工学科）**
授業科目            電子情報基礎
科目区分            専門 / 必修
単位種別            履修単位
単位数              1
担当教員            山口 晃史
評価割合            試験 100%
```

`詳細` をオンにすると、上の 6 項目に「概要」が加わる。

## 使い方

### コマンド

```
/syllabus 学科:<候補から選択> 学年:<1〜5 / 専1〜専2> 科目名:<候補から選択> [詳細:<オン/オフ>]
```

- オプションは **学科 → 学年 → 科目名** の順。学科と科目名は入力に応じたサジェストが出る。
- 学科を選ぶと、その学科の科目名だけが候補に出る。学年を選ぶと、その学年の科目だけに絞られる。
- 結果は**全員に見える**（ephemeral にしない）。
- `詳細` をオンにすると、既定の 6 項目に加えて「概要」を表示する。

サジェストは入力中の文字で絞り込める。学科名の一部（例: `電子`）でも候補が出る。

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

## 仕組み

国立高等専門学校機構の Web シラバス（MCC）を直接取得する。富山高専は `school_id=17`。

| 用途 | ページ |
| --- | --- |
| 学科一覧 | `/Pages/PublicDepartments?school_id=17` |
| 科目一覧 | `/Pages/PublicSubjects?school_id=17&department_id=<学科>&year=<年度>&lang=ja` |
| 科目詳細 | `/Pages/PublicSyllabus?school_id=17&department_id=<学科>&subject_id=<番号>&year=<年度>&lang=ja` |

- すべて GET のクエリだけで取得できる。ASP.NET の `__VIEWSTATE` は不要。
- 本科は `subject_id`、専攻科は `subject_code` でリンクされる。一覧のリンクをそのまま使う。
- 一覧のリンク年度は科目ごとに異なる場合がある（例: 2026 年度の一覧に 2025 年度の科目が混ざる）。リンクの `year` を尊重する。
- 学年は科目一覧の週時数セル（`c1m`〜`c7m`）から推定する。`c6` は専 1 年、`c7` は専 2 年。

### キャッシュ

| 対象 | TTL | 備考 |
| --- | --- | --- |
| 学科の科目一覧 | 6 時間 | 学科 × 年度 |
| 科目詳細 | 24 時間 | LRU 200 件 |

起動時に全 10 学科の科目一覧をバックグラウンドで構築する。サジェストはローカルのインデックスだけを引き、外部へはアクセスしない。

## 環境変数

`.env.example` を参照。`.env` は git 管理外（`.gitignore` 済み）。

| 変数 | 内容 |
| --- | --- |
| `DISCORD_TOKEN` | Bot トークン（必須） |
| `DISCORD_GUILD_ID` | コマンドを登録するギルド ID（任意）。未指定ならグローバル登録 |
| `SYLLABUS_DEFAULT_YEAR` | 既定の開講年度（任意）。未指定なら 4〜12 月は今年度、1〜3 月は前年度 |
| `LOG_LEVEL` | `debug` / `info` / `warn` / `error`（既定 `info`） |

本番は systemd の `EnvironmentFile` から渡す。開発時は `npm run dev` / `npm start` が `--env-file-if-exists=.env` で読む。

```bash
cp .env.example .env
# DISCORD_TOKEN を記入
```

## 開発

Nix で環境を揃えている。

```bash
nix develop
npm install --include=dev
npm test
npm run typecheck
npm run build
```

`NODE_ENV=production` だと dev 依存が入らないので `--include=dev` を付ける。

実データでの確認（Discord トークン不要）:

```bash
nix develop --command npx tsx scripts/live.ts
# 学科・学年・科目名を指定する場合
nix develop --command npx tsx scripts/live.ts 15 1 電子情報基礎
```

## デプロイ

kanon-server に相乗りする。既存の `commandcode-discordbot` / `gemini-discordbot` / `toyamakosen-bus-bot` には触らない。

```bash
sudo bash deploy/install-server.sh
sudo nano /srv/toyamakosen-syllabus-bot/.env   # DISCORD_TOKEN を記入
sudo botctl restart syllabus
sudo botctl logs syllabus
```

`install-server.sh` は冪等。既存の `.env` は上書きしない。`botctl` に `syllabus` の case が無ければ追加する（既存はバックアップを取る）。

### 既存サービスへの影響を避ける設定

`deploy/toyamakosen-syllabus-bot.service` で次を効かせている。

| 設定 | 目的 |
| --- | --- |
| `DynamicUser=yes` | 専用の使い捨てユーザーで動かし、他 bot と権限を共有しない |
| `MemoryHigh=192M` / `MemoryMax=320M` | 8GB のうち上限を固定し、既存 bot を圧迫しない |
| `Nice=10` / `CPUSchedulingPolicy=batch` | CPU 競合時に既存サービスを優先 |
| `ProtectSystem=strict` + 書き込み先なし | ファイルを一切書けない |
| `CapabilityBoundingSet=` / `NoNewPrivileges` | 特権昇格の余地を消す |
| `ProtectHome` / `ProtectProc=invisible` | 他ユーザーのホームとプロセスを見せない |
| `Restart=always` + `RestartSec=5` | 落ちても既存に影響しない範囲で自動復帰 |

bot 自身は状態を持たない（DB もファイルも書かない）ので、書き込み権限は不要。

## Discord への導入

1. Discord Developer Portal で **新しい Application** を作る（既存 bot のトークンは使わない）。
2. Bot タブでトークンを発行する。Intent は **Guilds** だけでよい（Message Content は不要）。
3. OAuth2 URL Generator で `bot` と `applications.commands` を選び、次の権限を付けて招待する。
   - チャンネルを見る
   - メッセージを送信
   - 埋め込みリンク
4. 招待後は追加設定不要。`DISCORD_GUILD_ID` を設定した場合はそのギルドに即時登録、未設定ならグローバル登録（反映まで数分〜最大 1 時間）。

> 既存 bot とトークンを共用してはいけない。同じトークンで別プロセスがログインすると interaction が分散し、`commands.set` で既存コマンドが消える。

招待 URL の例（`<APPLICATION_ID>` を置き換える）:

```
https://discord.com/oauth2/authorize?client_id=<APPLICATION_ID>&permissions=19456&scope=bot%20applications.commands
```

`19456` は「チャンネルを見る」「メッセージを送信」「埋め込みリンク」の合計。

## サーバー管理

`botctl` に操作を一本化している。

```bash
sudo botctl deploy commandcode   # pull + nix build + restart
sudo botctl restart syllabus
sudo botctl status syllabus
sudo botctl logs syllabus
```

`/etc/sudoers.d/90-cmd-maintenance` は次の 1 行だけ。

```
paleblue_2032 ALL=(root) NOPASSWD: /usr/local/sbin/botctl
```

- `botctl` は root 所有 755。引数は `deploy|restart|status|logs` と `commandcode|kosen|syllabus|fileshare` の固定リストのみ。
- `git` / `nix` はリポジトリの所有者として実行するので、root 所有ファイルはできない。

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
| `deploy/` | systemd unit・インストーラ |

## トラブルシューティング

| 症状 | 確認 |
| --- | --- |
| bot が反応しない | `sudo botctl logs syllabus`、`DISCORD_GUILD_ID`、招待権限 |
| コマンドが出ない | グローバル登録の反映待ち（数分〜最大 1 時間）。ギルド登録なら即時 |
| 科目が見つからない | 学科と学年を確認。サジェストに出る科目名をそのまま選ぶ |
| 概要が出ない | `詳細` オプションをオンにする |
| 取得に失敗する | サイト構造の変更か一時的な障害。`npx tsx scripts/live.ts` で切り分ける |
