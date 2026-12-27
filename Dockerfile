FROM nginx:stable-alpine AS package
WORKDIR /src
COPY deploy/package.sh index.html app.js dashboard.js scorecard.js alerts.js unity.js communities.js records.js live.js style.css part*.js ./
RUN sh package.sh /site

FROM nginx:stable-alpine
COPY deploy/site.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 deploy/alerts.sh /docker-entrypoint.d/60-alerts.sh
COPY deploy/gzip.conf /etc/nginx/conf.d/gzip.conf
COPY --from=package /site/ /usr/share/nginx/html/
# Daily record updates. Set UPDATES=off to run the site from its snapshot alone.
RUN apk add --no-cache python3
COPY updates/update.py /updates/update.py
COPY deploy/updates.sh /docker-entrypoint.d/90-updates.sh
RUN chmod +x /docker-entrypoint.d/90-updates.sh
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
