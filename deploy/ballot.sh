#!/bin/sh
# Started by the nginx image before nginx itself. Without BALLOT_PASSWORD the ballot desk stays off
# and the ballot guide shows its built-in list.
[ -n "${BALLOT_PASSWORD:-}" ] || exit 0
if [ ${#BALLOT_PASSWORD} -lt 12 ]; then
    echo "The ballot desk stays off. BALLOT_PASSWORD needs at least 12 characters." >&2
    exit 0
fi
live=/usr/share/nginx/html/live
mkdir -p "$live" /data && chown -R nginx "$live" /data || exit 0
su -s /bin/sh nginx -c "while :; do python3 -u /ballot/server.py; sleep 5; done" &
