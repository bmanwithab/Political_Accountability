#!/bin/sh
# Runs before nginx starts. Sends /voice/ to the voting service named in VOICE_URL, such as
# http://voice:8091. Without VOICE_URL the site says voting isn't open and works as before.
set -eu
out=${VOICE_CONF:-/etc/nginx/voice.conf}
url=${VOICE_URL:-}
url=${url%/}
echo 'location /voice/ { return 204; }' >"$out"
[ -n "$url" ] || exit 0
if ! printf '%s' "$url" | grep -Eqx 'https?://[A-Za-z0-9._-]+(:[0-9]+)?'; then
    echo "VOICE_URL must look like http://name:8091. Voting stays closed." >&2
    exit 0
fi
# Look the name up while running, so the site still starts when the service is down.
dns=$(awk '$1 == "nameserver" { print ($2 ~ /:/ ? "[" $2 "]" : $2); exit }' /etc/resolv.conf)
cat >"$out" <<CONF
location /voice/ {
    resolver ${dns:-127.0.0.11} valid=30s;
    set \$voice "$url";
    proxy_pass \$voice;
    proxy_set_header Host \$host;
    proxy_set_header X-Forwarded-For \$http_x_forwarded_for;
    proxy_connect_timeout 5s;
    client_max_body_size 8k;
    access_log off;
}
CONF
