# 富山高専シラバス Discord Bot 方針

Discord のスラッシュコマンドで富山高専のシラバスを表示する Bot の設計メモ。実装前の計画。

## 要件

- 富山高専のシラバスを取得する
- スラッシュコマンドで各項目を表示する
- 結果は全員に見えるようにする（ephemeral にしない）
- 今あるサーバーに同居させる
- 他の要素を壊さない
- シラバスは内容が多いので、コマンドのオプションで項目を選べるようにする

## 結論

- 新規の独立した Discord Bot アプリ（新トークン）を作り、既存ギルドに招待して同居させる
- 物理サーバーは kanon-server に別 systemd サービスとして同居する
- 既存の `commandcode-discordbot` / `gemini-discordbot` / `toyamakosen-bus-bot` のコード・unit・コマンド登録には一切触らない
- 既存 Bot のトークンを使い回さない

### トークンを共用してはいけない理由

同じトークンで別プロセスがログインすると interaction がどちらかに分散する。さらに `commands.set` を実行すると、その Bot のコマンド一覧が置き換わり、既存コマンド（`/kosen` など）が消える。必ず新しい Discord Application を作る。

## 参照した既存プロジェクト

| プロジェクト | 参考にする点 |
| --- | --- |
| `toyamakosen-bus-bot` | 1 コマンド構成、`deferReply()` → `editReply()`、`DISCORD_GUILD_ID` 任意、node:test + tsx、`scripts/live.ts`、DynamicUser + メモリ上限 + Nice + batch、`botctl`、日本語 README |
| `commandcode-discordbot` | Nix flake + systemd + `botctl deploy`、`.env` は root 600、EnvironmentFile 経由 |
| `gemini-discordbot` | 既存サービスには触らない分離方針 |

3 つとも「別リポジトリ・別サービス・別ユーザー」の型。この型を踏襲する。

## シラバス取得元

高専機構の共通 Web シラバス（MCC）。富山高専は `school_id=17`。

- トップ: `https://syllabus.kosen-k.go.jp/`
- 学科一覧: `/Pages/PublicDepartments?school_id=17`
- 科目一覧: `/Pages/PublicSubjects?school_id=17&department_id=15&year=2026&lang=ja`
- 科目詳細: `/Pages/PublicSyllabus?school_id=17&department_id=15&subject_id=0003&year=2026&lang=ja`
- 検索: `/Pages/PublicSearchResult?keyword=...&school_id=17&year=2026&lang=ja&before_page=PublicDepartments`

### 学科 ID

| department_id | 学科 |
| --- | --- |
| 12 | 機械システム工学科 |
| 13 | 電気制御システム工学科 |
| 14 | 物質化学工学科 |
| 15 | 電子情報工学科 |
| 16 | 国際ビジネス学科 |
| 17 | 商船学科 |
| 21 | エコデザイン工学専攻 |
| 22 | 制御情報システム工学専攻 |
| 23 | 国際ビジネス学専攻 |
| 24 | 海事システム工学専攻 |

### 取得方法の特徴

- すべて **GET のクエリだけで取得可能**
- ASP.NET の `__VIEWSTATE` は不要
- POST もヘッドレスブラウザも要らない
- 年度は 2015〜2026
- 年度ページ内の科目リンクには 2025 など別年度の `year` が混ざるため、リンクの `year` をそのまま使う
- robots.txt は 404（制限なし）。ただし公開サイトなので UA 明示・低頻度・キャッシュ前提で礼儀を守る

## コマンド設計

```
/syllabus show subject:<autocomplete> [section:<choice>] [week:<1-16>]
/syllabus search keyword:<text> [department:<choice>] [year:<choice>]
/syllabus list department:<choice> [year:<choice>] [grade:<1-5>]
/syllabus info
```

### show

- `subject` は現在年度の全学科インデックスから autocomplete
- ラベルは `電子情報基礎（電子情報・0003）`
- 内部値は `15:0003:2026` のように埋め込む
- 自由入力された場合はサイト検索にフォールバック
- `section` の choices:
  - `概要`（既定）: 基本情報＋到達目標＋評価割合
  - `基本情報`
  - `到達目標`
  - `ルーブリック`
  - `教育方法`
  - `授業計画`
  - `評価割合`
  - `MCC`
  - `学科目標`
  - `すべて`
- `week` は `授業計画` の週指定。指定時はその週の内容と週目標だけを返す

### search

- サイト全文検索
- 年度をまたいだ結果を上位 20 件、リンク付きで表示
- `department` は結果のクライアント側フィルタ

### list

- 学科の科目一覧
- `grade` で学年を絞る（週時数セルから推定）
- 省略時は分割して返す

### info

- 出典・年度・学科一覧・使い方の説明

既存コマンドと衝突しない `/syllabus` を採用。開発中は `DISCORD_GUILD_ID` でギルド登録して即時反映、本番はグローバル登録も可。

## 表示ルール

- 応答は常に公開。`deferReply()` / `followUp()` に `ephemeral` を付けない（付ける場合も `false` を明示）
- 概要は Embed 1 枚
  - タイトル＝科目名
  - URL＝シラバス詳細
  - 基本情報・到達目標・評価割合
  - footer に出典と取得時刻
- 長い項目は本文を約 1,900 字ずつ分割し、最大 3 メッセージ
- 2,000 字制限を超えない
- `授業計画` は四半期ごとに「第 N 週 / 内容 / 週目標」
- 16 週で収まらなければ分割
- 表（ルーブリック・評価割合・MCC）は行ごとのテキスト
- コードブロックは使わず、バッククォート混入の事故を避ける
- `allowedMentions: { parse: [] }` で `@everyone` の誤爆を防ぐ
- 専攻科などで項目が存在しない場合は「この項目は登録されていません」と明示
- `section:すべて` は最大 3 メッセージ。それでも収まらない場合はリンクと「項目指定で見てください」を返す

## 内部構成

```
src/index.ts           Discord 接続・コマンド登録・ハンドラ
src/constants.ts       school_id=17, 学科表, TTL, UA, 上限
src/client.ts          fetch（timeout, retry, size cap, host 固定）
src/parse/subjects.ts  科目一覧 HTML → SubjectRef[]
src/parse/syllabus.ts  詳細 HTML → Syllabus
src/parse/search.ts    検索結果 HTML → SearchHit[]
src/index-store.ts     autocomplete 用インデックス（起動後に背景構築）
src/cache.ts           TTL + 件数上限 + single-flight
src/format.ts          section 別ペイロード生成・分割
scripts/live.ts        実サイトで表示確認（Discord 不要）
test/fixtures/*.html   取得済み HTML
test/*.test.ts
```

### パーサ

HTML パースは `cheerio` を推奨。純 JS で、ASP.NET の崩れた HTML や rowspan 付きの MCC 表に強く、セレクタでテストしやすい。

主なセレクタ:

| 用途 | セレクタ |
| --- | --- |
| 科目一覧 | `#sytablenc` |
| 授業計画 | `#lessonsTable` |
| ルーブリック | `#MainContent_SubjectSyllabus_hyouka` |
| 評価割合 | `#MainContent_SubjectSyllabus_wariaiTable` |
| MCC | `#MainContent_SubjectSyllabus_mccTable` |
| 検索結果 | `#searchResult` |

### パースの注意

- `<br>` は改行に変換してからテキスト化
- `&nbsp;`・全角空白を正規化
- `subject_id` は先頭ゼロを保つため文字列で扱う
- URL は固定ホスト＋検証済みパラメータのみ
- `URLSearchParams` を使い、ユーザー入力をそのまま URL に連結しない

## キャッシュ・負荷対策

| 対象 | TTL | 備考 |
| --- | --- | --- |
| 科目インデックス（10 学科） | 6 時間 | 起動後にバックグラウンド構築。autocomplete はローカルフィルタのみ |
| 科目詳細 | 24 時間 | LRU 200 件 |
| 検索 | 10 分 | |

- 同時 fetch 2
- 10 秒タイムアウト
- 5xx/ネットワークは 1 回リトライ
- レスポンス 2MB 上限
- インデックス未構築時の autocomplete は空を返してログに残す（3 秒制限を守る）
- `show` 実行時に無ければその場で構築してから処理する
- メモリは MemoryHigh=192M / MemoryMax=320M を想定。既存 Bot を圧迫しない

## エラー処理

| 状況 | 応答 |
| --- | --- |
| 取得失敗 | 「シラバスを取得できませんでした。時間をおいて試してください」＋詳細リンク＋ログ |
| 科目が見つからない | サイト検索の候補または検索 URL を提示 |
| サイト構造変更でパース結果が空 | 「形式が変わった可能性」とリンクを返し、Bot は落とさない |
| 起動時 | サイトに依存しない（インデックス構築が失敗してもログインは継続） |

## テスト方針

サーバー未接続でも進められる。

- ネットワークなしの fixture テスト
  - 学科一覧
  - 科目一覧
  - 詳細
  - 検索
  - 空項目
  - rowspan
  - 長文分割
  - 年度計算
  - autocomplete 正規化
- `scripts/live.ts` で実サイトの取得と整形を確認（Discord トークン不要）
- `npm run typecheck` / `npm test` / `npm run build` / `nix build`
- サーバー接続後の手動確認
  - 2 アカウントで公開表示
  - `section` / `week` の全パターン
  - 2000 字超の分割
  - レート制限
  - journalctl

## 同居デプロイ

### Discord Application

- 新規 Discord Application（Bot）
- Intent は Guilds のみ、Message Content は不要
- 招待権限は「チャンネルを見る」「メッセージを送信」「埋め込みリンク」（合計 19456）
- scope は `bot` + `applications.commands`

### サーバー

- リポジトリ `toyamakosen-syllabus-bot` → `/srv/toyamakosen-syllabus-bot`
- `.env` は root 600 で `DISCORD_TOKEN` と `DISCORD_GUILD_ID`
- unit 名は `toyamakosen-syllabus-bot.service`

unit は bus bot と同じサンドボックスに、次の上限を追加:

| 設定 | 値 |
| --- | --- |
| `DynamicUser` | `yes` |
| `ProtectSystem` | `strict` |
| 書き込み先 | なし |
| `NoNewPrivileges` | `true` |
| `SystemCallFilter` | `@system-service` |
| `MemoryHigh` | `192M` |
| `MemoryMax` | `320M` |
| `Nice` | `10` |
| `CPUSchedulingPolicy` | `batch` |
| `Restart` | `always` |

Nix flake は bus bot をコピーし、pname と `npmDepsHash` を更新する。

### botctl

`botctl` に `syllabus` の case を 1 つ追加する（unit と dir の対応、usage 更新）。

- `/usr/local/sbin/botctl` をバックアップしてから root 755 で設置
- `bash -n` と `botctl status commandcode` / `kosen` / `syllabus` で確認
- sudoers は変更不要

注意点: 既存の `install-server.sh` を再実行すると botctl が上書きされ、syllabus の case が消える。再実行時は新 Bot のインストーラを再実行するか、既存 2 リポジトリの botctl にも同じ case を同期する。

デプロイ前後で `free -m`、`systemctl status`、`journalctl` を確認。既存 unit は restart しない。

### ロールバック

```bash
systemctl disable --now toyamakosen-syllabus-bot
```

unit を削除し、botctl をバックアップから戻す。既存 3 サービスには影響なし。

## 実装順

1. fixture 取得＋パーサ＋テスト
2. インデックス・キャッシュ
3. コマンド＋整形＋公開応答
4. live script / typecheck / test / nix build
5. サーバー接続後に systemd 登録＋2 アカウントで公開確認
6. 余力があればセレクトメニューでの項目切替・ページ送り（v1 は options だけで完結）

## リスクと対策

| リスク | 対策 |
| --- | --- |
| サイト構造変更 | パーサ分離＋fixture＋リンク fallback |
| 過負荷 | キャッシュ＋低頻度＋UA 明示 |
| Discord 文字数制限 | section/week＋自動分割 |
| 既存 Bot への影響 | 別アプリ・別トークン・別サービス・リソース上限 |
| `all` の過剰送信 | 最大 3 メッセージ＋リンク誘導 |

## 確定事項

- コマンド名は `/syllabus`（既存と衝突なし）
- `section` の既定は「概要」
- HTML パーサは `cheerio`
- `all` は最大 3 メッセージ
- `botctl` に `syllabus` を追加

## 参考リンク

- [高専 Web シラバス 富山高専 学科一覧](https://syllabus.kosen-k.go.jp/Pages/PublicDepartments?school_id=17)
- [電子情報工学科 科目一覧](https://syllabus.kosen-k.go.jp/Pages/PublicSubjects?school_id=17&department_id=15&year=2026&lang=ja)
- [科目詳細の例（電子情報基礎）](https://syllabus.kosen-k.go.jp/Pages/PublicSyllabus?school_id=17&department_id=15&subject_id=0003&year=2026&lang=ja)
- [シラバス検索の例](https://syllabus.kosen-k.go.jp/Pages/PublicSearchResult?keyword=%E9%9B%BB%E6%B0%97%E5%9B%9E%E8%B7%AF&school_id=17&year=2026&lang=ja&before_page=PublicDepartments)
