# 帰宅後の手順

サーバーに接続できる状態から、Discord で `/syllabus` が動くまでのチェックリスト。上から順に実行する。

## 0. 前提

- ローカルの作業ディレクトリ: `~/Projects/toyamakosen-syllabus-bot`
- まだ git リポジトリになっていない（`git init` から始める）
- サーバー: kanon-server（`ssh kanon` など、普段の接続方法で）
- 実装・テスト・ビルドはローカルで完了済み

## 1. リポジトリを作る

GitHub に空のリポジトリ `paleblue-2032/toyamakosen-syllabus-bot` を作ってから:

```bash
cd ~/Projects/toyamakosen-syllabus-bot
git init
git add .
git commit -m "Add Toyama Kosen syllabus Discord bot"
git remote add origin git@github.com:paleblue-2032/toyamakosen-syllabus-bot.git
git push -u origin main
```

`test/fixtures/*.html` はコミットしてよい（テストに必要）。`.env` は `.gitignore` 済み。

## 2. Discord Application を作る

1. https://discord.com/developers/applications → **New Application**
   - 名前の例: `富山高専シラバス`
   - **既存 bot のトークンは使わない**（interaction が分散して既存コマンドが壊れる）
2. **Bot** タブ → **Reset Token** → トークンを控える
3. **Bot** タブ → Privileged Gateway Intents は **不要**（Guilds のみで動作）
4. **OAuth2 → URL Generator**
   - Scopes: `bot`, `applications.commands`
   - Bot Permissions: 「チャンネルを見る」「メッセージを送信」「埋め込みリンク」
   - 生成された URL でサーバーに招待
5. **General Information** → Application ID を控える（招待 URL の確認用）

招待 URL は次の形。`<APPLICATION_ID>` を置き換える。

```
https://discord.com/oauth2/authorize?client_id=<APPLICATION_ID>&permissions=19456&scope=bot%20applications.commands
```

## 3. サーバーへ配置

```bash
ssh kanon
cd ~/Projects/toyamakosen-syllabus-bot   # サーバー側にまだ無ければ clone
```

サーバーにリポジトリが無い場合は、ローカルから push した後に:

```bash
sudo bash deploy/install-server.sh
```

このスクリプトが行うこと:

1. `/srv/toyamakosen-syllabus-bot` に clone（既にあれば pull）
2. `nix build` で `result` を作成
3. `.env` を作成（既存は上書きしない、root 600）
4. `toyamakosen-syllabus-bot.service` を設置して `daemon-reload`
5. `botctl` に `syllabus` の case を追加（既存 botctl は `/root/` にバックアップ）
6. トークンが入っていれば有効化して起動

## 4. トークンを設定して起動

```bash
sudo nano /srv/toyamakosen-syllabus-bot/.env
```

```env
DISCORD_TOKEN=（手順 2 のトークン）
DISCORD_GUILD_ID=（テスト用ギルド ID。空ならグローバル登録）
SYLLABUS_DEFAULT_YEAR=
LOG_LEVEL=info
```

`DISCORD_GUILD_ID` を入れるとそのギルドに即時登録される。空だとグローバル登録で、反映まで数分〜最大 1 時間かかる。最初はギルド ID を入れた方が速い。

```bash
sudo botctl restart syllabus
sudo botctl status syllabus
sudo botctl logs syllabus
```

ログに次が出ていれば成功:

```
（bot名）#xxxx としてログインしました
ギルド xxxxx に /syllabus を登録しました
科目インデックスを構築しました: 900 件前後
```

## 5. Discord で動作確認

1. `/syllabus` を実行し、学科 → 学年 → 科目名の順に候補が出ることを確認
2. 学科で `電子` と入力 → 電子情報工学科が出る
3. 学年を選ぶ → 科目名の候補がその学年だけに絞られる
4. 科目を選んで送信 → 科目名・区分・単位数・教員名・成績の割合が出る
5. `詳細:オン` で概要が増えることを確認
6. **別アカウント**（または別の人）から同じ結果が見えることを確認（ephemeral になっていない）
7. 専攻科（例: エコデザイン工学専攻 専1年 言語と文化）も表示できることを確認

期待される表示:

```
電子情報基礎（電子情報工学科）
科目名              電子情報基礎
区分                専門（必修）
単位の種類・単位数  履修単位 1
教員名              山口 晃史
成績の割合          試験 100%
```

## 6. 既存サービスに影響が無いことを確認

```bash
free -m
systemctl status commandcode-discordbot --no-pager | head -5
systemctl status toyamakosen-bus-bot --no-pager | head -5
systemctl status toyamakosen-syllabus-bot --no-pager | head -5
```

- 既存 3 サービスが `active (running)` のまま
- `used` メモリが大きく増えていない（bot は数十 MB 程度）
- 既存の `/kosen` などが引き続き動く

## 7. コミット・push

サーバー上で直した場合（`.env` は除く）は、ローカルへ戻してから:

```bash
cd ~/Projects/toyamakosen-syllabus-bot
git add -A
git commit -m "Fix ..."
git push
```

以降の更新は:

```bash
sudo botctl deploy syllabus
```

## 困ったとき

| 症状 | 確認 |
| --- | --- |
| コマンドが出ない | `DISCORD_GUILD_ID` の有無、招待時に `applications.commands` を付けたか |
| bot が反応しない | `sudo botctl logs syllabus`、招待権限（チャンネルを見る・送信・埋め込みリンク） |
| 科目が見つからない | 学科と学年を確認。候補の科目名をそのまま選ぶ |
| 取得に失敗する | `nix develop --command npx tsx scripts/live.ts` でサイト側か bot 側かを切り分け |
| インデックスが 0 件 | サイト構造変更の可能性。`scripts/live.ts` でパース結果を確認 |
| ロールバック | `sudo systemctl disable --now toyamakosen-syllabus-bot`、unit 削除、botctl はバックアップから戻す |

## 補足

- 既存の `install-server.sh`（bus bot 側）を再実行すると `botctl` が上書きされ、`syllabus` の case が消える。その場合はこのリポジトリの `install-server.sh` を再実行するか、`botctl` に case を手で足す。
- トークンは絶対にコミットしない。`.env` は root 600 のまま。
- `SYLLABUS_DEFAULT_YEAR` は通常空でよい（4〜12 月は今年度、1〜3 月は前年度を自動で使う）。
