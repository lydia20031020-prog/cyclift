#!/usr/bin/env bash
# 构建静态产物并同步到服务器，由 Caddy 托管。
# 用法：bash scripts/deploy.sh
set -euo pipefail

HOST="${CYCLIFT_HOST:-root@43.143.208.73}"
KEY="${CYCLIFT_KEY:-$HOME/.ssh/wbti_deploy_ed25519}"
ROOT="/var/www/cyclift"
DOMAIN="www.cyclift.lydiaowo.com"
SSH=(ssh -i "$KEY" -o StrictHostKeyChecking=accept-new "$HOST")

echo "==> 构建"
npm run build

echo "==> 准备目录"
"${SSH[@]}" "mkdir -p $ROOT"

echo "==> 上传（--delete，服务器上的旧文件会被清掉）"
rsync -az --delete -e "ssh -i $KEY -o StrictHostKeyChecking=accept-new" out/ "$HOST:$ROOT/"

echo "==> 写 Caddy 站点配置"
"${SSH[@]}" "cat > /etc/caddy/sites/cyclift.caddy 2>/dev/null || cat > /tmp/cyclift.caddy" <<CADDY
cyclift.lydiaowo.com {
	redir https://$DOMAIN{uri} permanent
}

$DOMAIN {
	root * $ROOT
	encode zstd gzip
	file_server

	# 静态导出是 /calendar/index.html 这种形式，直接交给 file_server；
	# 找不到的路径落到 404.html，而不是 Caddy 默认的纯文本 404。
	handle_errors {
		rewrite * /404.html
		file_server
	}

	# 带 hash 的构建产物可以长缓存，HTML 不能，否则发版后用户看到旧页面
	@immutable path /_next/static/*
	header @immutable Cache-Control "public, max-age=31536000, immutable"
	@html path *.html /
	header @html Cache-Control "no-cache"
}
CADDY

echo "==> 挂到主配置并重载"
"${SSH[@]}" '
  set -e
  if [ -f /tmp/cyclift.caddy ]; then
    mkdir -p /etc/caddy/sites && mv /tmp/cyclift.caddy /etc/caddy/sites/cyclift.caddy
  fi
  grep -q "import sites/\*" /etc/caddy/Caddyfile || echo "import sites/*.caddy" >> /etc/caddy/Caddyfile
  caddy validate --config /etc/caddy/Caddyfile
  systemctl reload caddy
'

echo "==> 冒烟"
sleep 3
curl -sSI "https://$DOMAIN/" | head -1
echo "完成：https://$DOMAIN/"
