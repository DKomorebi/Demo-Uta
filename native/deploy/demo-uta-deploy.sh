#!/usr/bin/env bash
# Demo-Uta 网页版服务端部署脚本（安装到 /usr/local/bin/demo-uta-deploy，由 root 拥有）
# 用法：sudo demo-uta-deploy /tmp/demo-uta-web-<sha>.tgz
# 只替换 /opt/demo-uta/web，保留 /var/lib/demo-uta 中的数据库与会话密钥；健康检查失败时自动回滚。
set -euo pipefail

ARCHIVE="${1:?用法: demo-uta-deploy <web 包路径>}"
ROOT=/opt/demo-uta
WEB="$ROOT/web"
NEXT="$ROOT/web.next"
PREV="$ROOT/web.prev"
SERVICE=demo-uta
HEALTH_URL=http://127.0.0.1:34187/
HOST_HEADER=uta.anistart.cn

# 仅接受 /tmp 下由部署用户上传的普通文件，防止 sudo 被滥用读取任意文件
[ "$#" -eq 1 ] || { echo "只接受一个参数" >&2; exit 2; }
[[ "$ARCHIVE" =~ ^/tmp/demo-uta-web-([a-f0-9]{40})\.tgz$ ]] || { echo "拒绝：包路径必须形如 /tmp/demo-uta-web-<sha>.tgz" >&2; exit 2; }
TARGET_SHA="${BASH_REMATCH[1]}"
[ -f "$ARCHIVE" ] && [ ! -L "$ARCHIVE" ] || { echo "包不存在或为符号链接: $ARCHIVE" >&2; exit 2; }

health_check() {
  local deadline=$(( $(date +%s) + 30 ))
  while [ "$(date +%s)" -lt "$deadline" ]; do
    if curl -fsS --max-time 3 -o /dev/null -H "Host: $HOST_HEADER" "$HEALTH_URL"; then
      # 首次升级失败时，旧版本可能还没有 version.json。
      if [ ! -f "$WEB/version.json" ]; then return 0; fi
      if curl -fsS --max-time 3 -H "Host: $HOST_HEADER" "${HEALTH_URL}version.json" | cmp -s - "$WEB/version.json" &&
         curl -fsS --max-time 3 -H "Host: $HOST_HEADER" "${HEALTH_URL}about.json" | cmp -s - "$WEB/about.json"; then
        return 0
      fi
    fi
    sleep 1
  done
  return 1
}

rm -rf "$NEXT"
mkdir -p "$NEXT"
tar -xzf "$ARCHIVE" -C "$NEXT" --no-same-owner
[ -f "$NEXT/server.cjs" ] || { echo "包内缺少 server.cjs" >&2; rm -rf "$NEXT"; exit 3; }
for file in version.json about.json; do
  grep -Fq "\"commit\":\"${TARGET_SHA}\"" "$NEXT/$file" || {
    echo "$file 与目标提交不一致" >&2
    exit 3
  }
done
# 服务以 demo-uta 用户只读运行，代码目录归 root 所有
chown -R root:"$SERVICE" "$NEXT"
chmod -R u=rwX,g=rX,o= "$NEXT"

rm -rf "$PREV"
[ -d "$WEB" ] && mv "$WEB" "$PREV"
if mv "$NEXT" "$WEB" && systemctl restart "$SERVICE" && health_check; then
  echo "部署成功：$(date -Is)"
  rm -f "$ARCHIVE"
  exit 0
fi

echo "切换、重启或健康检查失败，回滚到上一版本" >&2
journalctl -u "$SERVICE" -n 30 --no-pager >&2 || true
if [ -d "$PREV" ]; then
  rm -rf "$WEB"
  mv "$PREV" "$WEB"
  systemctl restart "$SERVICE"
  health_check || { echo "回滚后健康检查失败" >&2; exit 4; }
  echo "已恢复上一版本" >&2
fi
exit 1
