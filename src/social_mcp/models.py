"""Platform-neutral records. Every scraper result is normalised into these."""

from __future__ import annotations

import re
from dataclasses import asdict, dataclass, field
from datetime import datetime, timezone
from typing import Any

PLATFORMS = ("tiktok", "instagram", "linkedin")


def to_int(value: Any) -> int | None:
    """Coerce counts that arrive as ints, floats, numeric strings or '1.2K'."""
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value)
    if isinstance(value, str):
        s = value.strip().replace(",", "")
        m = re.fullmatch(r"(-?\d+(?:\.\d+)?)\s*([KMB]?)", s, re.I)
        if m:
            mult = {"": 1, "K": 1e3, "M": 1e6, "B": 1e9}[m.group(2).upper()]
            return int(float(m.group(1)) * mult)
    return None


def to_iso(value: Any) -> str | None:
    """Coerce epoch seconds/millis or ISO-ish strings to a UTC ISO-8601 string."""
    if value in (None, "", 0):
        return None
    try:
        if isinstance(value, (int, float)) or (isinstance(value, str) and value.strip().isdigit()):
            ts = float(value)
            if ts > 1e11:  # milliseconds
                ts /= 1000
            return datetime.fromtimestamp(ts, tz=timezone.utc).isoformat()
        dt = datetime.fromisoformat(str(value).strip().replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat()
    except (ValueError, OverflowError, OSError):
        return None


def extract_hashtags(text: str | None) -> list[str]:
    return [t.lower() for t in re.findall(r"#(\w+)", text or "")]


@dataclass
class Post:
    platform: str
    id: str
    url: str
    author_handle: str | None = None
    author_name: str | None = None
    author_followers: int | None = None
    caption: str = ""
    hashtags: list[str] = field(default_factory=list)
    created_at: str | None = None
    media_type: str = "unknown"  # video | image | carousel | text | article
    duration_s: float | None = None
    views: int | None = None
    likes: int | None = None
    comments: int | None = None
    shares: int | None = None
    saves: int | None = None
    video_url: str | None = None
    thumbnail_url: str | None = None
    music: str | None = None
    transcript: str | None = None
    raw: dict = field(default_factory=dict, repr=False)

    @property
    def key(self) -> str:
        return f"{self.platform}:{self.id}"

    @property
    def engagements(self) -> int:
        return sum(v or 0 for v in (self.likes, self.comments, self.shares, self.saves))

    @property
    def engagement_rate(self) -> float | None:
        """Engagements per view, falling back to per follower when the
        platform exposes no view count (image posts, LinkedIn)."""
        base = self.views or self.author_followers
        if not base:
            return None
        return round(self.engagements / base, 4)

    @property
    def views_per_follower(self) -> float | None:
        if not self.views or not self.author_followers:
            return None
        return round(self.views / self.author_followers, 2)

    def summary(self, caption_chars: int | None = 400) -> dict:
        """Compact dict for tool output: no raw payload, no empty fields."""
        d = asdict(self)
        d.pop("raw")
        d.pop("video_url")  # signed CDN links are long and expire; kept in the library
        d.pop("thumbnail_url")
        transcript = d.pop("transcript")
        if caption_chars and len(d["caption"]) > caption_chars:
            d["caption"] = d["caption"][:caption_chars] + "…"
        out = {"key": self.key}
        out.update({k: v for k, v in d.items() if v not in (None, "", [])})
        if self.engagement_rate is not None:
            out["engagement_rate"] = self.engagement_rate
        if self.views_per_follower is not None:
            out["views_per_follower"] = self.views_per_follower
        out["has_transcript"] = bool(transcript)
        return out


@dataclass
class Profile:
    platform: str
    handle: str
    url: str | None = None
    name: str | None = None
    bio: str | None = None
    followers: int | None = None
    following: int | None = None
    posts_count: int | None = None
    likes_total: int | None = None
    verified: bool | None = None
    raw: dict = field(default_factory=dict, repr=False)

    def summary(self) -> dict:
        d = asdict(self)
        d.pop("raw")
        return {k: v for k, v in d.items() if v not in (None, "")}


@dataclass
class Comment:
    platform: str
    post_key: str
    id: str
    text: str
    author_handle: str | None = None
    likes: int | None = None
    replies: int | None = None
    created_at: str | None = None

    def summary(self) -> dict:
        d = asdict(self)
        d.pop("platform")
        d.pop("post_key")
        return {k: v for k, v in d.items() if v not in (None, "")}


def detect_platform(url: str) -> str:
    u = url.lower()
    if "tiktok.com" in u:
        return "tiktok"
    if "instagram.com" in u:
        return "instagram"
    if "linkedin.com" in u:
        return "linkedin"
    raise ValueError(f"Cannot tell which platform this URL belongs to: {url}")
