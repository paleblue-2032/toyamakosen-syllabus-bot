#!/usr/bin/env bash
# シラバス bot を kanon-server に同居させる。既存サービスには触れない。
# 実行: sudo bash deploy/install-server.sh
set -euo pipefail

REPO_DIR=/srv/toyamakosen-syllabus-bot
ADMIN_USER=${ADMIN_USER:-paleblue_2032}
UNIT=toyamakosen-syllabus-bot.service

if [ "$(id -u)" -ne 0 ]; then
  echo "root で実行してください: sudo bash $0" >&2
  exit 1
fi

admin_home="$(getent passwd "$ADMIN_USER" | cut -d: -f6)"

echo "== 1. リポジトリを配置 =="
if [ ! -d "$REPO_DIR/.git" ]; then
  install -d -o "$ADMIN_USER" -g "$ADMIN_USER" -m 755 "$REPO_DIR"
  runuser -u "$ADMIN_USER" -- git clone \
    https://github.com/paleblue-2032/toyamakosen-syllabus-bot.git "$REPO_DIR"
else
  runuser -u "$ADMIN_USER" -- git -C "$REPO_DIR" pull --ff-only
fi

echo "== 2. ビルド =="
runuser -u "$ADMIN_USER" -- env HOME="$admin_home" \
  PATH=/nix/var/nix/profiles/default/bin:/usr/local/bin:/usr/bin:/bin \
  nix build "$REPO_DIR#default" -o "$REPO_DIR/result" --print-build-logs

echo "== 3. .env（既存は上書きしない） =="
if [ ! -f "$REPO_DIR/.env" ]; then
  umask 077
  cat >"$REPO_DIR/.env" <<'ENV'
DISCORD_TOKEN=
DISCORD_GUILD_ID=
SYLLABUS_DEFAULT_YEAR=
LOG_LEVEL=info
ENV
  chown root:root "$REPO_DIR/.env"
  chmod 600 "$REPO_DIR/.env"
  echo "作成しました。トークンを記入してください: sudo nano $REPO_DIR/.env"
else
  echo "既存の .env はそのまま使います"
fi
chmod 600 "$REPO_DIR/.env"

echo "== 4. systemd unit =="
install -o root -g root -m 644 "$REPO_DIR/deploy/$UNIT" "/etc/systemd/system/$UNIT"
systemctl daemon-reload

if grep -qE '^DISCORD_TOKEN=.+' "$REPO_DIR/.env"; then
  systemctl enable "$UNIT"
  systemctl restart "$UNIT"
  systemctl is-active "$UNIT"
else
  echo "DISCORD_TOKEN が未設定のため自動起動は有効化していません"
  echo "記入後に次を実行してください: sudo botctl restart syllabus"
fi

echo "== 5. botctl に syllabus を追加 =="
if [ -f /usr/local/sbin/botctl ] && ! grep -q 'syllabus)' /usr/local/sbin/botctl; then
  backup="/root/botctl.bak.$(date +%Y%m%d%H%M%S)"
  cp -p /usr/local/sbin/botctl "$backup"
  echo "既存 botctl を $backup に退避しました"
  python3 - <<'PY'
import re
from pathlib import Path

path = Path('/usr/local/sbin/botctl')
text = path.read_text()

case_block = '''  syllabus)
    unit="toyamakosen-syllabus-bot"
    dir="/srv/toyamakosen-syllabus-bot"
    ;;
'''

marker = '''  fileshare)
    unit="fileshare"
    dir="/srv/fileshare"
    ;;
'''

if 'syllabus)' not in text:
    if marker in text:
        text = text.replace(marker, marker + case_block, 1)
    else:
        anchor = '''  kosen)
    unit="toyamakosen-bus-bot"
    dir="/srv/toyamakosen-bus-bot"
    ;;
'''
        text = text.replace(anchor, anchor + case_block, 1)

    text = re.sub(
        r'(service: commandcode \| kosen)( \| fileshare)?',
        r'\1 | syllabus\2',
        text,
        count=1,
    )
    path.write_text(text)
PY
  bash -n /usr/local/sbin/botctl
  echo "botctl に syllabus を追加しました"
else
  echo "botctl は対応済みです"
fi

echo
echo "完了しました。"
echo "  sudo nano $REPO_DIR/.env"
echo "  sudo botctl restart syllabus"
echo "  sudo botctl logs syllabus"
