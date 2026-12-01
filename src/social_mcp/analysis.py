"""Deterministic analytics over a set of posts.

The connecting agent does the qualitative reading; this module gives it the
numbers it cannot eyeball: baselines, outliers and what correlates with reach.
"""

from __future__ import annotations

import re
from collections import Counter, defaultdict
from datetime import datetime
from statistics import median

from .models import Post

DURATION_BUCKETS = [(0, 15, "0-15s"), (15, 30, "15-30s"), (30, 60, "30-60s"),
                    (60, 180, "1-3min"), (180, float("inf"), "3min+")]
DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]

STOPWORDS = set(
    "a an the and or but if so of to in on at for with from by is are was were be been it its this "
    "that these those i you he she we they me my your our their them us as not no do does did have "
    "has had just about into out up down over then than too very can will would should could what "
    "when where who how why all any more most some such only own same here there im ive dont youre "
    "get got like one im thats really going go know".split()
)


def reach(post: Post) -> int:
    """Best available reach number: views where the platform has them, else
    engagements (LinkedIn and image posts expose no view count)."""
    return post.views if post.views else post.engagements


def hook(post: Post, max_chars: int = 160) -> str | None:
    """The opening line: first spoken sentence if transcribed, else first caption line."""
    text = (post.transcript or "").strip() or (post.caption or "").strip()
    if not text:
        return None
    first = re.split(r"(?<=[.!?])\s+|\n", text, maxsplit=1)[0].strip()
    first = re.sub(r"\s+", " ", first)
    return first[:max_chars] if first else None


def _median(values: list[float]) -> float | None:
    values = [v for v in values if v is not None]
    return round(median(values), 4) if values else None


def score_outliers(posts: list[Post]) -> dict[str, float]:
    """Reach of each post as a multiple of its baseline.

    The baseline is the author's own median when the set holds 3+ of their
    posts (a creator's breakout hit), otherwise the median of the whole set
    on that platform (what beats the niche norm)."""
    by_author: dict[tuple, list[Post]] = defaultdict(list)
    by_platform: dict[str, list[Post]] = defaultdict(list)
    for p in posts:
        by_author[(p.platform, p.author_handle)].append(p)
        by_platform[p.platform].append(p)
    platform_median = {k: median([reach(p) for p in v]) for k, v in by_platform.items()}
    scores = {}
    for p in posts:
        peers = by_author[(p.platform, p.author_handle)]
        base = median([reach(x) for x in peers]) if p.author_handle and len(peers) >= 3 else platform_median[p.platform]
        scores[p.key] = round(reach(p) / base, 2) if base else 0.0
    return scores


def rank(posts: list[Post], by: str = "outlier") -> list[Post]:
    if by == "outlier":
        scores = score_outliers(posts)
        return sorted(posts, key=lambda p: scores[p.key], reverse=True)
    if by == "recent":
        return sorted(posts, key=lambda p: p.created_at or "", reverse=True)
    if by == "engagement_rate":
        return sorted(posts, key=lambda p: p.engagement_rate or 0, reverse=True)
    if by in ("views", "likes", "comments", "shares", "saves"):
        return sorted(posts, key=lambda p: getattr(p, by) or 0, reverse=True)
    raise ValueError(f"Unknown sort '{by}'. Use outlier, views, likes, comments, shares, saves, engagement_rate or recent.")


def _bucket_stats(groups: dict[str, list[Post]], min_n: int = 1) -> list[dict]:
    rows = []
    for label, items in groups.items():
        if len(items) < min_n:
            continue
        rows.append({
            "bucket": label,
            "posts": len(items),
            "median_reach": _median([reach(p) for p in items]),
            "median_engagement_rate": _median([p.engagement_rate for p in items]),
        })
    return rows


def _top_terms(texts: list[str], n: int) -> list[dict]:
    words: Counter = Counter()
    pairs: Counter = Counter()
    for text in texts:
        toks = [t for t in re.findall(r"[a-z][a-z']{2,}", text.lower().replace("’", "'"))
                if t.replace("'", "") not in STOPWORDS]
        words.update(set(toks))  # document frequency: one vote per post
        pairs.update({f"{a} {b}" for a, b in zip(toks, toks[1:])})
    out = [{"term": t, "posts": c} for t, c in pairs.most_common(n) if c >= 2]
    out += [{"term": t, "posts": c} for t, c in words.most_common(n) if c >= 2]
    return sorted(out, key=lambda r: r["posts"], reverse=True)[:n]


def analyze(posts: list[Post], top_n: int = 10) -> dict:
    """Aggregate report for a set of posts."""
    if not posts:
        return {"posts_analyzed": 0, "note": "No posts matched. Fetch some first (search_content, get_profile_posts, find_niche_content)."}

    scores = score_outliers(posts)
    ranked = sorted(posts, key=lambda p: scores[p.key], reverse=True)
    dates = sorted(p.created_at for p in posts if p.created_at)

    def card(p: Post) -> dict:
        return {k: v for k, v in {
            "key": p.key, "url": p.url, "author": p.author_handle, "outlier_score": scores[p.key],
            "views": p.views, "likes": p.likes, "comments": p.comments, "shares": p.shares,
            "saves": p.saves, "engagement_rate": p.engagement_rate, "duration_s": p.duration_s,
            "created_at": p.created_at, "hook": hook(p), "has_transcript": bool(p.transcript),
        }.items() if v is not None}

    # Duration
    dur: dict[str, list[Post]] = {label: [] for _, _, label in DURATION_BUCKETS}
    for p in posts:
        if p.duration_s:
            for lo, hi, label in DURATION_BUCKETS:
                if lo <= p.duration_s < hi:
                    dur[label].append(p)
    # Timing (UTC)
    by_day: dict[str, list[Post]] = {d: [] for d in DAYS}
    by_hour: dict[str, list[Post]] = defaultdict(list)
    for p in posts:
        if p.created_at:
            dt = datetime.fromisoformat(p.created_at)
            by_day[DAYS[dt.weekday()]].append(p)
            by_hour[f"{dt.hour:02d}:00"].append(p)
    # Hashtags
    by_tag: dict[str, list[Post]] = defaultdict(list)
    for p in posts:
        for tag in set(p.hashtags):
            by_tag[tag].append(p)
    tags = sorted(_bucket_stats(by_tag, min_n=2), key=lambda r: r["posts"], reverse=True)[:top_n]
    # Authors
    by_author: dict[str, list[Post]] = defaultdict(list)
    for p in posts:
        if p.author_handle:
            by_author[f"{p.platform}:{p.author_handle}"].append(p)
    authors = []
    for label, items in by_author.items():
        authors.append({
            "author": label, "posts": len(items),
            "followers": next((p.author_followers for p in items if p.author_followers), None),
            "median_reach": _median([reach(p) for p in items]),
            "total_reach": sum(reach(p) for p in items),
        })
    authors.sort(key=lambda r: r["total_reach"], reverse=True)
    # Formats
    by_type: dict[str, list[Post]] = defaultdict(list)
    for p in posts:
        by_type[f"{p.platform}/{p.media_type}"].append(p)
    # Sounds
    sounds = Counter(p.music for p in posts if p.music)

    cut = max(1, len(ranked) // 4)
    top_quartile, rest = ranked[:cut], ranked[cut:]

    report = {
        "posts_analyzed": len(posts),
        "platforms": dict(Counter(p.platform for p in posts)),
        "date_range": [dates[0], dates[-1]] if dates else None,
        "transcripts_available": sum(1 for p in posts if p.transcript),
        "baseline": {
            "median_views": _median([p.views for p in posts if p.views]),
            "median_likes": _median([p.likes for p in posts if p.likes is not None]),
            "median_comments": _median([p.comments for p in posts if p.comments is not None]),
            "median_engagement_rate": _median([p.engagement_rate for p in posts]),
            "median_duration_s": _median([p.duration_s for p in posts if p.duration_s]),
        },
        "top_performers": [card(p) for p in ranked[:top_n]],
        "top_vs_rest": {
            "definition": "top = best 25% by outlier_score",
            "median_duration_s": {"top": _median([p.duration_s for p in top_quartile if p.duration_s]),
                                  "rest": _median([p.duration_s for p in rest if p.duration_s])},
            "median_caption_chars": {"top": _median([len(p.caption) for p in top_quartile]),
                                     "rest": _median([len(p.caption) for p in rest])},
            "median_hashtag_count": {"top": _median([len(p.hashtags) for p in top_quartile]),
                                     "rest": _median([len(p.hashtags) for p in rest])},
        },
        "by_duration": _bucket_stats(dur, min_n=1),
        "by_format": _bucket_stats(by_type),
        "by_weekday_utc": _bucket_stats(by_day, min_n=1),
        "best_hours_utc": sorted(_bucket_stats(by_hour, min_n=2), key=lambda r: r["median_reach"] or 0, reverse=True)[:5],
        "hashtags": tags,
        "top_authors": authors[:top_n],
        "recurring_sounds": [{"sound": s, "posts": c} for s, c in sounds.most_common(5) if c >= 2],
        "recurring_terms_in_top_posts": _top_terms(
            [f"{p.caption} {p.transcript or ''}" for p in top_quartile], top_n),
        "hooks_of_top_posts": [h for h in (hook(p) for p in ranked[:top_n]) if h],
    }
    if len(posts) < 15:
        report["caveat"] = f"Only {len(posts)} posts: treat bucket comparisons as anecdotes, not patterns."
    return report
