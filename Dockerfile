FROM nginx:stable-alpine AS package
WORKDIR /src
COPY deploy/package.sh index.html app.js dashboard.js scorecard.js findings.js unity.js communities.js records.js style.css part*.js ./
RUN sh package.sh /site

FROM nginx:stable-alpine
# The nginx image fills in RESEARCH_URL and the resolver when the container starts.
ENV RESEARCH_URL="" NGINX_ENTRYPOINT_LOCAL_RESOLVERS=1
COPY deploy/site.conf /etc/nginx/templates/default.conf.template
COPY --from=package /site/ /usr/share/nginx/html/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
