FROM nginx:stable-alpine AS package
WORKDIR /src
COPY deploy/package.sh index.html app.js dashboard.js scorecard.js voice.js unity.js communities.js records.js style.css part*.js ./
RUN sh package.sh /site

FROM nginx:stable-alpine
COPY deploy/site.conf /etc/nginx/conf.d/default.conf
COPY --chmod=755 deploy/voice.sh /docker-entrypoint.d/50-voice.sh
COPY --from=package /site/ /usr/share/nginx/html/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
