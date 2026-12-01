"""TikTok via clockworks/tiktok-scraper and clockworks/tiktok-comments-scraper."""

from __future__ import annotations

import json
import re

import httpx

from ..models import Comment, Post, Profile, to_int, to_iso
from .base import Provider, dedupe, raise_if_only_errors, split_errors, within

DATE_FILTER = {"day": "PAST_24_HOURS", "week": "PAST_WEEK", "month": "PAST_MONTH",
               "3months": "LAST_3_MONTHS", "6months": "LAST_6_MONTHS"}


def parse_post(item: dict) -> Post | None:
    if not item.get("id") or not item.get("webVideoUrl"):
        return None
    author = item.get("authorMeta") or {}
    video = item.get("videoMeta") or {}
    music = item.get("musicMeta") or {}
    sound = None
    if music.get("musicName"):
        sound = music["musicName"] + (f" - {music['musicAuthor']}" if music.get("musicAuthor") else "")
    media_urls = item.get("mediaUrls") or []
    return Post(
        platform="tiktok",
        id=str(item["id"]),
        url=item["webVideoUrl"],
        author_handle=author.get("name"),
        author_name=author.get("nickName"),
        author_followers=to_int(author.get("fans")),
        caption=item.get("text") or "",
        hashtags=[h["name"].lower() for h in item.get("hashtags") or [] if isinstance(h, dict) and h.get("name")],
        created_at=to_iso(item.get("createTimeISO") or item.get("createTime")),
        media_type="carousel" if item.get("isSlideshow") else "video",
        duration_s=video.get("duration") or None,
        views=to_int(item.get("playCount")),
        likes=to_int(item.get("diggCount")),
        comments=to_int(item.get("commentCount")),
        shares=to_int(item.get("shareCount")),
        saves=to_int(item.get("collectCount")),
        video_url=(media_urls[0] if media_urls else None) or video.get("downloadAddr"),
        thumbnail_url=video.get("coverUrl"),
        music=sound,
        raw=item,
    )


def subtitle_text(body: str) -> str:
    """Plain text from a subtitle file. TikTok serves WebVTT; tolerate JSON too."""
    body = body.strip()
    if body.startswith(("{", "[")):
        try:
            data = json.loads(body)
        except json.JSONDecodeError:
            data = None
        if data is not None:
            found: list[str] = []

            def walk(node):
                if isinstance(node, dict):
                    for k, v in node.items():
                        if k in ("text", "utterance", "content") and isinstance(v, str):
                            found.append(v)
                        else:
                            walk(v)
                elif isinstance(node, list):
                    for v in node:
                        walk(v)

            walk(data)
            return " ".join(s.strip() for s in found if s.strip())
    lines = []
    for line in body.splitlines():
        line = line.strip()
        if (not line or line.upper().startswith(("WEBVTT", "NOTE", "STYLE", "KIND:", "LANGUAGE:"))
                or "-->" in line or line.isdigit()):
            continue
        line = re.sub(r"<[^>]+>", "", line)
        if not lines or lines[-1] != line:  # rolling captions repeat lines
            lines.append(line)
    return " ".join(lines)


def pick_subtitle(links: list[dict], language: str | None) -> list[str]:
    """Candidate URLs, best first: speech recognition in the video's own
    language beats a machine translation into another one."""
    def score(link: dict) -> tuple:
        lang = (link.get("language") or "").lower()
        return (
            link.get("source") != "MT",
            bool(language) and lang.startswith(language.lower()[:2]),
            lang.startswith("en"),
        )

    urls = []
    for link in sorted((l for l in links if isinstance(l, dict)), key=score, reverse=True):
        urls += [u for u in (link.get("downloadLink"), link.get("tiktokLink")) if u]
    return urls


class TikTokProvider(Provider):
    platform = "tiktok"

    async def _posts(self, payload: dict, limit: int, refresh: bool, what: str) -> list[Post]:
        items = await self.apify.run(self.actors["TIKTOK"], payload, refresh=refresh)
        good, errors = split_errors(items, "errorCode")
        raise_if_only_errors(good, errors, what)
        return dedupe([p for p in map(parse_post, good) if p])[:limit]

    async def search(self, query, kind, limit, period, media, refresh):
        if kind == "hashtag":
            payload = {"hashtags": [query], "resultsPerPage": limit}
        else:
            payload = {"searchQueries": [query], "searchSection": "/video", "resultsPerPage": limit}
            if period in DATE_FILTER:
                payload["videoSearchDateFilter"] = DATE_FILTER[period]
        return within(await self._posts(payload, limit, refresh, f"TikTok {kind} '{query}'"), period)

    async def profile_posts(self, handle, limit, refresh):
        payload = {"profiles": [handle], "resultsPerPage": limit, "profileSorting": "latest",
                   "excludePinnedPosts": False}
        return await self._posts(payload, limit, refresh, f"TikTok profile @{handle}")

    async def profile(self, handle, refresh):
        posts = await self.profile_posts(handle, 1, refresh)
        if not posts:
            return None
        a = posts[0].raw.get("authorMeta") or {}
        return Profile(
            platform="tiktok", handle=a.get("name") or handle,
            url=a.get("profileUrl") or f"https://www.tiktok.com/@{handle}",
            name=a.get("nickName"), bio=a.get("signature"), followers=to_int(a.get("fans")),
            following=to_int(a.get("following")), posts_count=to_int(a.get("video")),
            likes_total=to_int(a.get("heart")), verified=a.get("verified"), raw=a,
        )

    async def post(self, url, refresh):
        payload = {"postURLs": [url], "resultsPerPage": 1, "downloadSubtitlesOptions": "DOWNLOAD_SUBTITLES"}
        posts = await self._posts(payload, 1, refresh, f"TikTok video {url}")
        return posts[0] if posts else None

    async def comments(self, post, limit, refresh):
        payload = {"postURLs": [post.url], "commentsPerPost": limit, "maxRepliesPerComment": 0}
        items = await self.apify.run(self.actors["TIKTOK_COMMENTS"], payload, limit=limit, refresh=refresh)
        good, errors = split_errors(items, "errorCode")
        raise_if_only_errors(good, errors, f"TikTok comments for {post.url}")
        return [
            Comment(platform="tiktok", post_key=post.key, id=str(c["cid"]), text=c.get("text") or "",
                    author_handle=c.get("uniqueId"), likes=to_int(c.get("diggCount")),
                    replies=to_int(c.get("replyCommentTotal")),
                    created_at=to_iso(c.get("createTimeISO") or c.get("createTime")))
            for c in good if c.get("cid") and not c.get("repliesToId")
        ]

    async def transcript(self, post):
        video = post.raw.get("videoMeta") or {}
        if "subtitleLinks" not in video and not video.get("transcriptionLink"):
            # Search results come without subtitle links; ask for this one video's.
            fresh = await self.post(post.url, refresh=False)
            video = (fresh.raw.get("videoMeta") or {}) if fresh else {}
        urls = pick_subtitle(video.get("subtitleLinks") or [], post.raw.get("textLanguage"))
        if video.get("transcriptionLink"):
            urls.insert(0, video["transcriptionLink"])
        async with httpx.AsyncClient(timeout=30, follow_redirects=True) as client:
            for url in urls[:4]:
                try:
                    r = await client.get(url)
                    r.raise_for_status()
                except httpx.HTTPError:
                    continue
                text = subtitle_text(r.text)
                if text:
                    return text
        return None
