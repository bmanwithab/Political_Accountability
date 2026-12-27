FROM nginx:stable-alpine AS package
WORKDIR /src
COPY deploy/package.sh index.html app.js dashboard.js scorecard.js voice.js alerts.js findings.js changes.js check.js unity.js communities.js records.js live.js now.js billpages.js moneyvotes.js ballot.js ballot-data.js style.css part*.js ./
RUN sh package.sh /site

FROM nginx:stable-alpine
# The nginx image fills in RESEARCH_URL and the resolver when the container starts.
ENV RESEARCH_URL="" NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY deploy/site.conf /etc/nginx/templates/default.conf.template
COPY --chmod=755 deploy/voice.sh /docker-entrypoint.d/50-voice.sh
COPY --chmod=755 deploy/alerts.sh /docker-entrypoint.d/60-alerts.sh
COPY deploy/gzip.conf /etc/nginx/conf.d/gzip.conf
COPY --from=package /site/ /usr/share/nginx/html/
# Daily record updates. Set UPDATES=off to run the site from its snapshot alone.
RUN apk add --no-cache python3 tzdata
COPY updates/update.py updates/industries.py /updates/
COPY deploy/updates.sh /docker-entrypoint.d/90-updates.sh
COPY ballot/server.py ballot/seed.json ballot/desk.html ballot/answer.html /ballot/
COPY deploy/ballot.sh /docker-entrypoint.d/91-ballot.sh
RUN chmod +x /docker-entrypoint.d/90-updates.sh /docker-entrypoint.d/91-ballot.sh
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
