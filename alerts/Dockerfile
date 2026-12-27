FROM python:3.13-alpine
WORKDIR /app
RUN apk add --no-cache tzdata
COPY server.py digest.py ./
ENV PYTHONUNBUFFERED=1
VOLUME /data
EXPOSE 8092
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8092/health || exit 1
CMD ["python", "server.py"]
