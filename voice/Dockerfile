FROM python:3.13-alpine
WORKDIR /app
COPY server.py admin.html ./
ENV PYTHONUNBUFFERED=1
VOLUME /data
EXPOSE 8091
HEALTHCHECK --interval=30s --timeout=4s --retries=3 CMD wget -q -O /dev/null http://127.0.0.1:8091/health || exit 1
CMD ["python", "server.py"]
