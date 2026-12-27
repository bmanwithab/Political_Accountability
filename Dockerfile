FROM nginx:stable-alpine AS package
WORKDIR /src
COPY deploy/package.sh index.html app.js dashboard.js scorecard.js unity.js communities.js records.js live.js style.css part*.js ./
COPY i18n.js es.js report.js ./
RUN sh package.sh /site
# Tells the page that the /s/ addresses below exist.
RUN sed -i 's|<html lang="en">|<html lang="en" data-share="/s/">|' /site/index.html && grep -q data-share /site/index.html

# Link previews, one page and picture for each official.
FROM python:3.13-slim AS cards
RUN pip install --no-cache-dir --disable-pip-version-check pillow==12.0.0
WORKDIR /src
COPY index.html app.js part*.js ./
COPY deploy/cards.py deploy/fonts /cards/
RUN python /cards/cards.py . /s

FROM nginx:stable-alpine
COPY deploy/site.conf /etc/nginx/conf.d/default.conf
COPY deploy/gzip.conf /etc/nginx/conf.d/gzip.conf
COPY --from=package /site/ /usr/share/nginx/html/
COPY --from=cards /s/ /usr/share/nginx/html/s/
# Daily record updates. Set UPDATES=off to run the site from its snapshot alone.
RUN apk add --no-cache python3
COPY updates/update.py /updates/update.py
COPY deploy/updates.sh /docker-entrypoint.d/90-updates.sh
RUN chmod +x /docker-entrypoint.d/90-updates.sh
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
