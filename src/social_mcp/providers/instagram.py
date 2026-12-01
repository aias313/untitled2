"""Instagram via Apify's own instagram-scraper, hashtag-scraper and reel-scraper."""

from __future__ import annotations

from ..models import Comment, Post, Profile, extract_hashtags, to_int, to_iso
from .base import Provider, dedupe, raise_if_only_errors, split_errors, within

MEDIA_TYPES = {"image": "image", "video": "video", "sidecar": "carousel"}


def _count(value) -> int | None:
    n = to_int(value)
    return None if n is None or n < 0 else n  # -1 means the owner hid the count


def parse_post(item: dict) -> Post | None:
    code = item.get("shortCode")
    if not (item.get("id") or code):
        return None
    music = item.get("musicInfo") or {}
    sound = None
    if isinstance(music, dict) and music.get("song_name"):
        sound = music["song_name"] + (f" - {music['artist_name']}" if music.get("artist_name") else "")
    caption = item.get("caption") or ""
    media_type = MEDIA_TYPES.get(str(item.get("type") or "").lower(), "unknown")
    if media_type == "unknown" and item.get("videoUrl"):
        media_type = "video"
    return Post(
        platform="instagram",
        # The shortcode is what appears in URLs, so it is the id agents will recognise.
        id=str(code or item["id"]),
        url=item.get("url") or f"https://www.instagram.com/p/{code}/",
        author_handle=item.get("ownerUsername"),
        author_name=item.get("ownerFullName"),
        caption=caption,
        hashtags=[h.lower() for h in item.get("hashtags") or [] if isinstance(h, str)] or extract_hashtags(caption),
        created_at=to_iso(item.get("timestamp")),
        media_type=media_type,
        duration_s=round(float(item["videoDuration"]), 1) if item.get("videoDuration") else None,
        # videoViewCount is deprecated by Instagram and often stale; plays are the real reach.
        views=_count(item.get("videoPlayCount")) or _count(item.get("igPlayCount")) or _count(item.get("videoViewCount")),
        likes=_count(item.get("likesCount")),
        comments=_count(item.get("commentsCount")),
        shares=_count(item.get("sharesCount")),
        video_url=item.get("downloadedVideo") or item.get("videoUrl"),
        thumbnail_url=item.get("displayUrl"),
        music=sound,
        transcript=item.get("transcript") or None,
        raw=item,
    )


class InstagramProvider(Provider):
    platform = "instagram"

    def _parse(self, items: list[dict], what: str) -> list[Post]:
        good, errors = split_errors(items, "error")
        raise_if_only_errors(good, errors, what)
        return dedupe([p for p in map(parse_post, good) if p])

    async def search(self, query, kind, limit, period, media, refresh):
        payload = {"hashtags": [query], "resultsLimit": limit,
                   "resultsType": "reels" if media == "video" else "posts"}
        if kind == "keyword":
            payload["keywordSearch"] = True
        items = await self.apify.run(self.actors["INSTAGRAM_HASHTAG"], payload, refresh=refresh)
        return within(self._parse(items, f"Instagram {kind} '{query}'")[:limit], period)

    async def profile(self, handle, refresh):
        payload = {"directUrls": [f"https://www.instagram.com/{handle}/"], "resultsType": "details", "resultsLimit": 1}
        items = await self.apify.run(self.actors["INSTAGRAM"], payload, refresh=refresh)
        good, errors = split_errors(items, "error")
        raise_if_only_errors(good, errors, f"Instagram profile @{handle}")
        if not good:
            return None
        d = good[0]
        slim = {k: v for k, v in d.items() if k not in ("latestPosts", "latestIgtvVideos", "relatedProfiles")}
        return Profile(
            platform="instagram", handle=d.get("username") or handle,
            url=d.get("url") or f"https://www.instagram.com/{handle}/", name=d.get("fullName"),
            bio=d.get("biography"), followers=to_int(d.get("followersCount")),
            following=to_int(d.get("followsCount")), posts_count=to_int(d.get("postsCount")),
            verified=d.get("verified"), raw=slim,
        )

    async def profile_posts(self, handle, limit, refresh):
        payload = {"directUrls": [f"https://www.instagram.com/{handle}/"], "resultsType": "posts", "resultsLimit": limit}
        items = await self.apify.run(self.actors["INSTAGRAM"], payload, refresh=refresh)
        return self._parse(items, f"Instagram profile @{handle}")[:limit]

    async def post(self, url, refresh):
        kind = "reels" if "/reel" in url else "posts"
        payload = {"directUrls": [url.split("?")[0]], "resultsType": kind, "resultsLimit": 1}
        items = await self.apify.run(self.actors["INSTAGRAM"], payload, refresh=refresh)
        posts = self._parse(items, f"Instagram post {url}")
        return posts[0] if posts else None

    async def comments(self, post, limit, refresh):
        payload = {"directUrls": [post.url], "resultsType": "comments", "resultsLimit": limit}
        items = await self.apify.run(self.actors["INSTAGRAM"], payload, limit=limit, refresh=refresh)
        good, errors = split_errors(items, "error")
        raise_if_only_errors(good, errors, f"Instagram comments for {post.url}")
        return [
            Comment(platform="instagram", post_key=post.key, id=str(c["id"]), text=c.get("text") or "",
                    author_handle=c.get("ownerUsername"), likes=_count(c.get("likesCount")),
                    replies=_count(c.get("repliesCount")), created_at=to_iso(c.get("timestamp")))
            for c in good if c.get("id")
        ]

    async def transcript(self, post):
        if post.media_type != "video":
            return None
        # Paid add-on of the reel scraper, billed per minute of audio.
        payload = {"username": [post.url], "resultsLimit": 1, "includeTranscript": True}
        items = await self.apify.run(self.actors["INSTAGRAM_REEL"], payload)
        good, _ = split_errors(items, "error")
        for item in good:
            if item.get("transcript"):
                return str(item["transcript"]).strip()
        return None
