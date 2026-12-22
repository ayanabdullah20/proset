"""Per-IP request limits, counted in memory (the server is one process)."""

import ipaddress
import math
import time

WINDOW_SECONDS = 60

# Requests allowed per IP address per minute, for each group of endpoints.
LIMITS = {"health": 120, "data": 60, "docs": 10, "refresh": 5}
GROUPS = {
    "/health": "health",
    "/docs": "docs",
    "/redoc": "docs",
    "/openapi.json": "docs",
    "/refresh": "refresh",
}

_counts: dict[tuple[str, str], int] = {}
_window_start = 0.0


def _client_key(host: str) -> str:
    """One key per client. An IPv6 user has a whole /64 network of addresses."""
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        return host
    if ip.version == 6:
        if ip.ipv4_mapped:
            return str(ip.ipv4_mapped)
        return str(ipaddress.ip_network((int(ip), 64), strict=False))
    return str(ip)


def check(host: str, path: str) -> int | None:
    """Count a request. None = allowed, otherwise the seconds to wait.

    Only call this from the event loop: it has no lock.
    """
    global _window_start
    now = time.monotonic()
    if now - _window_start >= WINDOW_SECONDS:
        _counts.clear()  # Also keeps old addresses from piling up.
        _window_start = now
    group = GROUPS.get(path.rstrip("/"), "data")
    key = (group, _client_key(host))
    count = _counts.get(key, 0)
    if count >= LIMITS[group]:
        return max(1, math.ceil(_window_start + WINDOW_SECONDS - now))
    _counts[key] = count + 1
    return None
