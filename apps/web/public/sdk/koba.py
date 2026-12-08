"""KOBA API client for Python 3.8+. Standard library only.

Docs: https://developer.koba.games  ·  MIT licence  ·  © 2026 KOBA
Keep your key on your server, in an environment variable.
"""
import hashlib
import hmac
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

__all__ = ["Koba", "KobaError", "verify_webhook"]


class KobaError(Exception):
    def __init__(self, status, code, message, retry_after=0):
        super().__init__(message)
        self.status, self.code, self.retry_after = status, code, retry_after


class Koba:
    def __init__(self, key, base_url="https://developer.koba.games", retries=2, timeout=20):
        if not key:
            raise ValueError("Pass your KOBA API key")
        self.key, self.base_url, self.retries, self.timeout = key, base_url.rstrip("/"), retries, timeout

    def request(self, method, path, query=None, body=None, raw=False):
        qs = urllib.parse.urlencode({k: v for k, v in (query or {}).items() if v is not None and v != ""})
        url = f"{self.base_url}{path}{'?' + qs if qs else ''}"
        data = json.dumps(body).encode() if body is not None else None
        headers = {"Authorization": f"Bearer {self.key}", "User-Agent": "koba-python/1"}
        if data is not None:
            headers["Content-Type"] = "application/json"
        attempt = 0
        while True:
            req = urllib.request.Request(url, data=data, method=method, headers=headers)
            try:
                with urllib.request.urlopen(req, timeout=self.timeout) as res:
                    payload = res.read()
                    return payload if raw else json.loads(payload)
            except urllib.error.HTTPError as e:
                retry_after = int(e.headers.get("retry-after") or 0)
                if (e.code == 429 or e.code >= 500) and attempt < self.retries:
                    time.sleep(retry_after or 2 ** attempt)
                    attempt += 1
                    continue
                try:
                    err = json.loads(e.read()).get("error", {})
                except Exception:
                    err = {}
                raise KobaError(e.code, err.get("code", f"http_{e.code}"), err.get("message", e.reason), retry_after) from None

    def map_image(self, seed, size=4000, px=512, style=None, preset=None, grid=True):
        """PNG bytes of a seed map."""
        return self.request("GET", "/v1/maps/render", {"seed": seed, "size": size, "px": px, "style": style, "preset": preset, "grid": None if grid else 0}, raw=True)

    def map_info(self, seed, size=4000):
        return self.request("GET", "/v1/maps/info", {"seed": seed, "size": size})

    def items(self, q=None, category=None, limit=None):
        return self.request("GET", "/v1/items", {"q": q, "category": category, "limit": limit})

    def skins(self, shortname=None, limit=None):
        return self.request("GET", "/v1/skins", {"shortname": shortname, "limit": limit})

    def killfeed_placeholders(self):
        return self.request("GET", "/v1/killfeed/placeholders")

    def rankings(self, limit=None):
        return self.request("GET", "/v1/rankings", {"limit": limit})

    def player(self, gamertag):
        return self.request("GET", f"/v1/rankings/{urllib.parse.quote(gamertag, safe='')}")

    def listings(self, q=None, hashtag=None, sort=None, limit=None):
        return self.request("GET", "/v1/market/listings", {"q": q, "hashtag": hashtag, "sort": sort, "limit": limit})

    def server(self, guild_id):
        return self.request("GET", f"/v1/servers/{urllib.parse.quote(str(guild_id), safe='')}")

    def announce(self, guild_id, message, every_minutes=60):
        return self.request("POST", f"/v1/servers/{urllib.parse.quote(str(guild_id), safe='')}/announcements", body={"message": message, "everyMinutes": every_minutes})

    def me(self):
        return self.request("GET", "/v1/me")


def verify_webhook(secret, raw_body, header, now=None):
    """Checks a webhook's KOBA-Signature header. raw_body is the request body as bytes."""
    t = re.search(r"t=(\d+)", header or "")
    v1 = re.search(r"v1=([0-9a-f]{64})", header or "")
    if not t or not v1 or abs((now or time.time()) - int(t[1])) > 300:
        return False
    want = hmac.new(secret.encode(), t[1].encode() + b"." + raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(want, v1[1])
