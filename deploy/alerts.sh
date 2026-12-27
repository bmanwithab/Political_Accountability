#!/bin/sh
# Runs before nginx starts. Sends /alerts/ to the email service named in ALERTS_URL, such as
# http://alerts:8092. Without ALERTS_URL the site says email alerts aren't open and works as before.
set -eu
out=${ALERTS_CONF:-/etc/nginx/alerts.conf}
url=${ALERTS_URL:-}
url=${url%/}
echo 'location /alerts/ { return 204; }' >"$out"
[ -n "$url" ] || exit 0
if ! printf '%s' "$url" | grep -Eqx 'https?://[A-Za-z0-9._-]+(:[0-9]+)?'; then
    echo "ALERTS_URL must look like http://name:8092. Email alerts stay closed." >&2
    exit 0
fi
# Look the name up while running, so the site still starts when the service is down.
dns=$(awk '$1 == "nameserver" { print ($2 ~ /:/ ? "[" $2 "]" : $2); exit }' /etc/resolv.conf)
cat >"$out" <<CONF
location /alerts/ {
    resolver ${dns:-127.0.0.11} valid=30s;
    set \$alerts "$url";
    proxy_pass \$alerts;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$http_x_forwarded_for;
    proxy_connect_timeout 5s;
    client_max_body_size 8k;
    access_log off;
}
CONF
