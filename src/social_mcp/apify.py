"""Minimal async Apify client: start an actor, wait for it, read its dataset."""

from __future__ import annotations

import asyncio
import time

import httpx

from .store import Store

API = "https://api.apify.com/v2"
TERMINAL = {"SUCCEEDED", "FAILED", "ABORTED", "TIMED-OUT"}


class ApifyError(RuntimeError):
    pass


class ApifyClient:
    def __init__(
        self,
        token: str | None,
        store: Store | None = None,
        cache_ttl_s: float = 12 * 3600,
        timeout_s: float = 300,
        transport: httpx.AsyncBaseTransport | None = None,
    ):
        self.token = token
        self.store = store
        self.cache_ttl_s = cache_ttl_s
        self.timeout_s = timeout_s
        self._http = httpx.AsyncClient(
            base_url=API,
            timeout=httpx.Timeout(90, connect=20),
            headers={"Authorization": f"Bearer {token}"} if token else {},
            transport=transport,
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    async def _request(self, method: str, path: str, **kw) -> httpx.Response:
        try:
            r = await self._http.request(method, path, **kw)
        except httpx.HTTPError as e:
            raise ApifyError(f"Could not reach Apify: {type(e).__name__}: {e}") from e
        if r.status_code >= 400:
            try:
                msg = r.json()["error"]["message"]
            except Exception:
                msg = r.text[:300]
            hint = ""
            if r.status_code == 401:
                hint = " Check APIFY_TOKEN."
            elif r.status_code == 402:
                hint = " The Apify account is out of credit or the actor needs a paid plan/rental."
            elif r.status_code == 404:
                hint = " The actor id may be wrong or renamed (override with SOCIAL_MCP_ACTOR_* env vars)."
            raise ApifyError(f"Apify returned {r.status_code}: {msg}{hint}")
        return r

    async def run(self, actor: str, payload: dict, limit: int | None = None, refresh: bool = False) -> list[dict]:
        """Run an actor to completion and return its dataset items.

        Identical calls within the cache TTL are answered from the local
        cache, because every actor run costs money."""
        if not self.token:
            raise ApifyError(
                "APIFY_TOKEN is not set. Create a token at https://console.apify.com/settings/integrations "
                "and set it in the server's environment. Tools that read the local library still work."
            )
        cache_key = Store.cache_key(actor, payload)
        if self.store and not refresh:
            cached = self.store.cache_get(cache_key, self.cache_ttl_s)
            if cached is not None:
                return cached[:limit] if limit else cached

        actor_path = actor.replace("/", "~")
        deadline = time.monotonic() + self.timeout_s
        r = await self._request("POST", f"/acts/{actor_path}/runs", params={"waitForFinish": 60}, json=payload)
        run = r.json()["data"]
        while run["status"] not in TERMINAL and time.monotonic() < deadline:
            wait = int(max(1, min(60, deadline - time.monotonic())))
            r = await self._request("GET", f"/actor-runs/{run['id']}", params={"waitForFinish": wait})
            run = r.json()["data"]
            if run["status"] not in TERMINAL:
                await asyncio.sleep(1)

        timed_out = run["status"] not in TERMINAL
        if timed_out:
            # Stop paying for a run nobody is waiting on; keep what it found so far.
            try:
                await self._request("POST", f"/actor-runs/{run['id']}/abort")
            except ApifyError:
                pass

        params = {"clean": "true", "format": "json"}
        if limit:
            params["limit"] = limit
        r = await self._request("GET", f"/datasets/{run['defaultDatasetId']}/items", params=params)
        items = [i for i in r.json() if isinstance(i, dict)]

        if not items and (timed_out or run["status"] != "SUCCEEDED"):
            state = f"did not finish within {self.timeout_s:.0f}s" if timed_out else f"ended as {run['status']}"
            detail = run.get("statusMessage") or ""
            raise ApifyError(
                f"Actor {actor} {state} and returned no items. {detail} "
                f"Run log: https://console.apify.com/actors/runs/{run['id']}".strip()
            )
        if self.store and run["status"] == "SUCCEEDED":
            self.store.cache_put(cache_key, items)
        return items
