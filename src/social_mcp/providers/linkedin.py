"""LinkedIn via harvestapi's no-cookie actors (post search, profile posts, post comments)."""

from __future__ import annotations

import re

from ..apify import ApifyError
from ..models import Comment, Post, Profile, extract_hashtags, to_int, to_iso
from .base import Provider, dedupe, within

POSTED_LIMIT = {"day": "24h", "week": "week", "month": "month", "3months": "3months", "6months": "6months"}


def _video_url(item: dict) -> str | None:
    """The actor's video field is not documented, so probe the plausible shapes."""
    video = item.get("postVideo") or item.get("video")
    if isinstance(video, str):
        return video
    if isinstance(video, dict):
        for k in ("videoUrl", "url", "downloadUrl"):
            if isinstance(video.get(k), str):
                return video[k]
    return None


def parse_post(item: dict) -> Post | None:
    if item.get("type") not in (None, "post") or not item.get("id") or not item.get("linkedinUrl"):
        return None
    author = item.get("author") or {}
    posted = item.get("postedAt") or {}
    eng = item.get("engagement") or {}
    content = item.get("content") or ""
    video = item.get("postVideo") or item.get("video")
    if video:
        media_type = "video"
    elif item.get("document"):
        media_type = "carousel"  # PDF/document posts are LinkedIn's swipeable carousels
    elif item.get("postImages"):
        media_type = "image"
    elif item.get("article"):
        media_type = "article"
    else:
        media_type = "text"
    handle = author.get("publicIdentifier") or author.get("universalName")
    if handle and author.get("type") == "company":
        handle = f"company/{handle}"
    duration = video.get("duration") if isinstance(video, dict) else None
    return Post(
        platform="linkedin",
        id=str(item["id"]),
        url=item["linkedinUrl"].split("?")[0],
        author_handle=handle,
        author_name=author.get("name"),
        author_followers=to_int(author.get("followers") or author.get("followerCount")),
        caption=content,
        hashtags=extract_hashtags(content),
        created_at=to_iso(posted.get("date") or posted.get("timestamp")),
        media_type=media_type,
        duration_s=float(duration) if isinstance(duration, (int, float)) else None,
        likes=to_int(eng.get("likes")),
        comments=to_int(eng.get("comments")),
        shares=to_int(eng.get("shares")),
        video_url=_video_url(item),
        raw=item,
    )


def profile_url(handle: str) -> str:
    return f"https://www.linkedin.com/{handle}" if handle.startswith("company/") else f"https://www.linkedin.com/in/{handle}"


class LinkedInProvider(Provider):
    platform = "linkedin"
    default_media = "any"

    async def search(self, query, kind, limit, period, media, refresh):
        payload = {"searchQueries": [f"#{query}" if kind == "hashtag" else query], "maxPosts": limit,
                   "sortBy": "relevance", "postedLimit": POSTED_LIMIT.get(period, "any")}
        if media == "video":
            payload["contentType"] = "videos"
        items = await self.apify.run(self.actors["LINKEDIN_SEARCH"], payload, refresh=refresh)
        return within(dedupe([p for p in map(parse_post, items) if p])[:limit], period)

    async def profile_posts(self, handle, limit, refresh):
        payload = {"targetUrls": [profile_url(handle)], "maxPosts": limit, "includeReposts": False}
        items = await self.apify.run(self.actors["LINKEDIN_PROFILE_POSTS"], payload, refresh=refresh)
        return dedupe([p for p in map(parse_post, items) if p])[:limit]

    async def profile(self, handle, refresh):
        """Only what the post scraper reveals about an author: name and headline."""
        posts = await self.profile_posts(handle, 1, refresh)
        if not posts:
            return None
        a = posts[0].raw.get("author") or {}
        return Profile(platform="linkedin", handle=handle, url=profile_url(handle), name=a.get("name"),
                       bio=a.get("info"), followers=posts[0].author_followers, raw=a)

    async def post(self, url, refresh):
        # No actor fetches a single post by URL, so read the author's recent
        # posts and pick the one whose activity id matches.
        m_author = re.search(r"linkedin\.com/posts/([^_/?]+)_", url)
        m_id = re.search(r"(?:activity|ugcPost|share)[-:](\d{10,})", url)
        if not (m_author and m_id):
            raise ApifyError(
                "LinkedIn posts can only be fetched by URL when the link has the form "
                "linkedin.com/posts/<author>_...-activity-<id>-.... Otherwise find the post with "
                "search_content or get_profile_posts first."
            )
        for handle in (m_author.group(1), f"company/{m_author.group(1)}"):
            posts = await self.profile_posts(handle, 50, refresh)
            for p in posts:
                if p.id == m_id.group(1):
                    return p
            if posts:
                break
        return None

    async def comments(self, post, limit, refresh):
        payload = {"posts": [post.url], "maxItems": limit}
        items = await self.apify.run(self.actors["LINKEDIN_COMMENTS"], payload, limit=limit, refresh=refresh)
        out = []
        for c in items:
            if c.get("type") not in (None, "comment") or not c.get("id"):
                continue
            actor = c.get("actor") or {}
            m = re.search(r"linkedin\.com/in/([^/?]+)", actor.get("linkedinUrl") or "")
            reactions = c.get("reactionTypeCounts") or []
            out.append(Comment(
                platform="linkedin", post_key=post.key, id=str(c["id"]), text=c.get("commentary") or "",
                author_handle=m.group(1) if m else actor.get("name"),
                likes=sum(to_int(r.get("count")) or 0 for r in reactions if isinstance(r, dict)),
                replies=to_int(c.get("numComments")),
                created_at=to_iso(c.get("createdAt") or c.get("createdAtTimestamp")),
            ))
        return out
