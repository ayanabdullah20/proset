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
# FORWARDED_ALLOW_IPS: the proxies whose X-Forwarded-* headers are believed. The
# request limits need the user's real IP address from there. By default only a
# proxy on this machine or a private network, so users can't fake an address.
ENV FORWARDED_ALLOW_IPS=127.0.0.1,::1,10.0.0.0/8,172.16.0.0/12,192.168.0.0/16
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers"]
