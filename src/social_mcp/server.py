"""MCP server: the tools agents see."""

from __future__ import annotations

import argparse
import functools
import hmac
import json
import sys
from typing import Literal

from mcp.server.fastmcp import FastMCP, Image
from mcp.server.fastmcp.exceptions import ToolError as McpToolError

from . import analysis
from .config import Config
from .service import Service, ToolError

INSTRUCTIONS = """\
Read and analyse Instagram, TikTok and LinkedIn content.

Typical flows:
- Discover: search_content / get_profile_posts, or save_niche once and then find_niche_content.
- Go deep on one post: watch_video (frames + transcript + stats in one call), get_comments.
- Compare many posts: analyze_posts (baselines, outliers, what the winners share).
- Everything fetched lands in a local library; search_library re-reads it at no cost.

Posts are referred to by `key` (e.g. "tiktok:7301234567890") or by URL.
Fetching from a platform costs scraper credits; identical calls are cached for hours. Prefer
small limits first, and the library tools when the data is already there.
outlier_score = a post's reach divided by its baseline (the author's median when 3+ of their posts
are in the set, else the set's median for that platform). 3.0 means three times the norm.
"""

Platform = Literal["tiktok", "instagram", "linkedin"]
Sort = Literal["outlier", "views", "likes", "comments", "shares", "saves", "engagement_rate", "recent"]

mcp = FastMCP("social-mcp", instructions=INSTRUCTIONS, log_level="WARNING")
_service: Service | None = None


def service() -> Service:
    global _service
    if _service is None:
        _service = Service(Config.from_env())
    return _service


def tool(fn):
    """Register an MCP tool whose expected failures reach the agent as readable errors."""

    @functools.wraps(fn)
    async def wrapper(*args, **kwargs):
        try:
            return await fn(*args, **kwargs)
        except ToolError as e:
            raise McpToolError(str(e)) from e

    return mcp.tool()(wrapper)


def _ranked(posts, sort: str, top: int) -> list[dict]:
    try:
        ordered = analysis.rank(posts, sort)
    except ValueError as e:
        raise ToolError(str(e)) from e
    scores = analysis.score_outliers(posts)
    out = []
    for p in ordered[:top]:
        row = p.summary()
        row["outlier_score"] = scores[p.key]
        out.append(row)
    return out


# ---- discovery -------------------------------------------------------------------


@tool
async def search_content(
    platform: Platform,
    query: str,
    kind: Literal["keyword", "hashtag"] = "keyword",
    limit: int = 20,
    period: Literal["any", "day", "week", "month", "3months", "6months"] = "any",
    media: Literal["video", "any"] | None = None,
    sort: Sort = "outlier",
    refresh: bool = False,
) -> dict:
    """Search a platform for posts/videos about a topic and add them to the library.

    kind="keyword" is a free-text search; kind="hashtag" pulls posts under one hashtag
    (pass it without '#'). `period` drops results older than that.
    media: "video" or "any" (images, carousels, text). Default: video on TikTok and Instagram,
    any on LinkedIn. Results come back ranked by `sort`. refresh=True bypasses the cache.
    """
    posts = await service().search(platform, query, kind, limit, period, media, refresh)
    return {"query": query, "kind": kind, "platform": platform, "count": len(posts),
            "posts": _ranked(posts, sort, len(posts))}


@tool
async def get_profile(platform: Platform, handle: str, refresh: bool = False) -> dict:
    """Account details: bio, follower count, post count. `handle` may be '@name', 'name' or a profile URL."""
    return (await service().profile(platform, handle, refresh)).summary()


@tool
async def get_profile_posts(
    platform: Platform, handle: str, limit: int = 20, sort: Sort = "recent", refresh: bool = False
) -> dict:
    """An account's most recent posts, added to the library. Use sort="outlier" to surface
    the ones that beat the account's own norm."""
    posts = await service().profile_posts(platform, handle, limit, refresh)
    return {"platform": platform, "handle": handle, "count": len(posts), "posts": _ranked(posts, sort, len(posts))}


@tool
async def get_post(post: str, refresh: bool = False) -> dict:
    """Full details for one post: complete caption, stats and transcript if already known.
    `post` is a library key or a post URL (TikTok, Instagram or LinkedIn)."""
    p = await service().resolve(post, refresh)
    out = p.summary(caption_chars=None)
    if p.transcript:
        out["transcript"] = p.transcript
    return out


@tool
async def get_comments(post: str, limit: int = 50, refresh: bool = False) -> dict:
    """Top comments on a post (by likes): useful for audience reaction, objections and questions.
    `post` is a library key or URL."""
    p, comments = await service().comments(post, limit, refresh)
    return {"post": p.key, "url": p.url, "total_comments_on_post": p.comments,
            "returned": len(comments), "comments": [c.summary() for c in comments]}


# ---- video understanding -----------------------------------------------------------


@tool
async def get_transcript(post: str, refresh: bool = False) -> dict:
    """What is said in a video. Uses the platform's own captions when they exist, otherwise
    downloads the video and runs speech-to-text (if a backend is configured). Saved to the library."""
    p, text, source = await service().transcript(post, refresh)
    out = {"post": p.key, "url": p.url, "duration_s": p.duration_s}
    if text:
        out.update(transcript=text, source=source, hook=analysis.hook(p))
    else:
        out.update(transcript=None, reason=source)
    return out


@tool
async def watch_video(post: str, frames: int = 8, include_transcript: bool = True) -> list:
    """Look at a video: returns its stats, transcript and still frames as images.

    Frames are denser in the first seconds (the hook) and then spread across the video, each
    labelled with its timestamp. Use this to judge visuals, on-screen text, editing pace and
    format, things the caption and transcript cannot tell you. `frames` is 1-16.
    """
    svc = service()
    p, shots = await svc.frames(post, frames)
    info = p.summary(caption_chars=None)
    if include_transcript:
        p, text, source = await svc.transcript(p.key)
        info["transcript"] = text
        info["transcript_source" if text else "transcript_missing_because"] = source
    info["frame_timestamps_s"] = [t for t, _ in shots]
    content: list = [json.dumps(info, ensure_ascii=False, indent=1)]
    for t, path in shots:
        content.append(f"Frame at {t:.1f}s")
        content.append(Image(path=str(path)))
    return content


# ---- niches -------------------------------------------------------------------------


@tool
async def save_niche(
    name: str,
    description: str = "",
    keywords: list[str] | None = None,
    hashtags: list[str] | None = None,
    accounts: list[str] | None = None,
    platforms: list[Platform] | None = None,
) -> dict:
    """Create or replace a saved niche: a named set of search terms to track.

    keywords: free-text searches, e.g. ["meal prep for beginners"].
    hashtags: without '#', e.g. ["mealprep"].
    accounts: creators to follow, as "tiktok:@handle" / "instagram:handle" / "linkedin:handle" or profile URLs.
    platforms: where keywords and hashtags are searched (default: all three).
    """
    return service().save_niche(name, description, platforms, keywords, hashtags, accounts)


@tool
async def list_niches() -> dict:
    """Saved niches with their search terms and how many posts each has in the library."""
    return {"niches": service().store.list_niches()}


@tool
async def delete_niche(name: str) -> dict:
    """Remove a saved niche. Posts already in the library are kept."""
    return {"deleted": service().store.delete_niche(name), "name": name}


@tool
async def find_niche_content(
    niche: str,
    per_source: int = 10,
    period: Literal["any", "day", "week", "month", "3months", "6months"] = "month",
    platforms: list[Platform] | None = None,
    media: Literal["video", "any"] | None = None,
    sort: Sort = "outlier",
    top: int = 25,
    refresh: bool = False,
) -> dict:
    """Find current content in a saved niche: runs every keyword and hashtag on each platform plus
    every tracked account, de-duplicates, and returns the `top` posts ranked by `sort`.

    Cost: one scraper run per (platform x keyword/hashtag) and per account, each fetching up to
    `per_source` posts. Narrow with `platforms` or a smaller `per_source` to spend less.
    """
    res = await service().find_niche_content(niche, per_source, period, platforms, refresh, media)
    out = {"niche": res["niche"], "found": len(res["posts"]), "sources": res["sources"],
           "posts": _ranked(res["posts"], sort, top)}
    if res["errors"]:
        out["failed_sources"] = res["errors"]
    return out


# ---- library + analysis ----------------------------------------------------------------


@tool
async def search_library(
    niche: str | None = None,
    platform: Platform | None = None,
    author: str | None = None,
    text: str | None = None,
    since: str | None = None,
    min_views: int | None = None,
    sort: Sort = "outlier",
    limit: int = 25,
) -> dict:
    """Query posts already fetched (free, instant, no scraping). All filters are optional and combine.
    `text` matches captions and transcripts; `since` is an ISO date such as "2026-01-01"."""
    posts = service().select(None, niche, platform, author, text, since, min_views)
    return {"matched": len(posts), "posts": _ranked(posts, sort, limit)}


@tool
async def analyze_posts(
    keys: list[str] | None = None,
    niche: str | None = None,
    platform: Platform | None = None,
    author: str | None = None,
    text: str | None = None,
    since: str | None = None,
    min_views: int | None = None,
    top_n: int = 10,
) -> dict:
    """Pattern analysis over a set of library posts: baselines, top performers with their hooks,
    how the top 25% differ from the rest (length, caption, hashtags), performance by duration,
    format, weekday and hour, hashtags, leading authors, recurring sounds and phrases.

    Select the set with explicit `keys` or with the same filters as search_library. For the
    qualitative layer, follow up with watch_video / get_transcript on the top performers.
    """
    svc = service()
    posts = svc.select(keys, niche, platform, author, text, since, min_views)
    report = svc.analyze(posts, top_n)
    if keys:
        missing = sorted(set(keys) - {p.key for p in posts})
        if missing:
            report["keys_not_in_library"] = missing
    return report


@tool
async def server_status() -> dict:
    """What this server can do right now: whether the scraper token is set, which video and
    speech-to-text backends are available, and what the library holds."""
    return service().status()


# ---- entry point ----------------------------------------------------------------------------


class _BearerAuth:
    """ASGI middleware: require 'Authorization: Bearer <token>' on every HTTP request."""

    def __init__(self, app, token: str):
        self.app, self.token = app, token

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            header = dict(scope["headers"]).get(b"authorization", b"").decode()
            if not hmac.compare_digest(header, f"Bearer {self.token}"):
                await send({"type": "http.response.start", "status": 401,
                            "headers": [(b"content-type", b"application/json"),
                                        (b"www-authenticate", b"Bearer")]})
                await send({"type": "http.response.body", "body": b'{"error":"unauthorized"}'})
                return
        await self.app(scope, receive, send)


def main() -> None:
    parser = argparse.ArgumentParser(prog="social-mcp", description=__doc__)
    parser.add_argument("--http", action="store_true", help="serve streamable HTTP instead of stdio")
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()

    if not args.http:
        mcp.run("stdio")
        return

    import uvicorn

    cfg = Config.from_env()
    local = args.host in ("127.0.0.1", "localhost", "::1")
    if not cfg.http_auth_token and not local:
        sys.exit("Refusing to serve on a non-local address without SOCIAL_MCP_AUTH_TOKEN: "
                 "anyone who can reach the port could spend your scraper credits.")
    mcp.settings.host, mcp.settings.port = args.host, args.port
    if not local:
        # The SDK's DNS-rebinding guard only knows localhost; the bearer token is the gate here.
        from mcp.server.transport_security import TransportSecuritySettings

        mcp.settings.transport_security = TransportSecuritySettings(enable_dns_rebinding_protection=False)
    app = mcp.streamable_http_app()
    if cfg.http_auth_token:
        app = _BearerAuth(app, cfg.http_auth_token)
    print(f"social-mcp listening on http://{args.host}:{args.port}/mcp", file=sys.stderr)
    uvicorn.run(app, host=args.host, port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
