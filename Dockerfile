FROM nginx:stable-alpine
COPY index.html app.js dashboard.js unity.js communities.js style.css part*.js /usr/share/nginx/html/
EXPOSE 80
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1/ || exit 1
