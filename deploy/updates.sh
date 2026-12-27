#!/bin/sh
# Started by the nginx image before nginx itself. The site runs even if updates cannot.
[ "${UPDATES:-on}" = "off" ] && exit 0
live=/usr/share/nginx/html/live
mkdir -p "$live" /data && chown -R nginx "$live" /data || exit 0
su -s /bin/sh nginx -c "python3 -u /updates/update.py" &
