"""Shared helpers for the platform adapters."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from ..apify import ApifyClient, ApifyError
from ..models import Comment, Post, Profile

PERIOD_DAYS = {"day": 1, "week": 7, "month": 30, "3months": 90, "6months": 180}


def within(posts: list[Post], period: str) -> list[Post]:
    """Drop posts older than the period. Applied locally so it behaves the
    same on every platform, whether or not the scraper has a date filter."""
    days = PERIOD_DAYS.get(period)
    if not days:
        return posts
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).isoformat()
    return [p for p in posts if not p.created_at or p.created_at >= cutoff]


def split_errors(items: list[dict], *error_keys: str) -> tuple[list[dict], list[str]]:
    """Scrapers report per-input failures as dataset items rather than failing the run."""
    good, errors = [], []
    for item in items:
        if any(item.get(k) for k in error_keys):
            msg = item.get("errorDescription") or item.get("error") or item.get("errorCode")
            errors.append(str(msg))
        else:
            good.append(item)
    return good, errors


def raise_if_only_errors(good: list, errors: list[str], what: str) -> None:
    if errors and not good:
        raise ApifyError(f"{what}: {'; '.join(sorted(set(errors))[:3])}")


def dedupe(posts: list[Post]) -> list[Post]:
    seen: dict[str, Post] = {}
    for p in posts:
        seen.setdefault(p.key, p)
    return list(seen.values())


class Provider:
    platform: str = ""
    default_media: str = "video"

    def __init__(self, apify: ApifyClient, actors: dict[str, str]):
        self.apify = apify
        self.actors = actors

    async def search(self, query: str, kind: str, limit: int, period: str, media: str, refresh: bool) -> list[Post]:
        raise NotImplementedError

    async def profile(self, handle: str, refresh: bool) -> Profile | None:
        raise NotImplementedError

    async def profile_posts(self, handle: str, limit: int, refresh: bool) -> list[Post]:
        raise NotImplementedError

    async def post(self, url: str, refresh: bool) -> Post | None:
        raise NotImplementedError

    async def comments(self, post: Post, limit: int, refresh: bool) -> list[Comment]:
        raise NotImplementedError

    async def transcript(self, post: Post) -> str | None:
        """Captions supplied by the platform/scraper, if any (no speech-to-text here)."""
        return None
