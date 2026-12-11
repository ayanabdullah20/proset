# The backend server. Data (app.db) lives in /data: mount a volume there.
#   docker build -t proset-backend .
#   docker run -d -p 8000:8000 -v cs2data:/data -e ADMIN_TOKEN=... proset-backend
# Put HTTPS in front of it (Caddy, nginx, or your host's proxy).
FROM python:3.13-slim

WORKDIR /app
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt
COPY *.py ./
COPY routers ./routers

ENV CS2_OVERLAY_DATA_DIR=/data
VOLUME /data
EXPOSE 8000

# One worker on purpose: the scraper thread and its locks live in one process.
# Hosts such as Render say which port to use in $PORT; elsewhere it's 8000.
# --forwarded-allow-ips '*': the host's proxy is the only way in, so trust its X-Forwarded-* headers.
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips '*'"]
