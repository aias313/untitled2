"""SQLite library: everything fetched is kept so agents can re-query for free."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import time
from dataclasses import asdict
from pathlib import Path
from typing import Iterable

from .models import Comment, Post, Profile

SCHEMA = """
CREATE TABLE IF NOT EXISTS posts (
    key TEXT PRIMARY KEY,
    platform TEXT NOT NULL,
    author_handle TEXT,
    created_at TEXT,
    views INTEGER,
    likes INTEGER,
    caption TEXT,
    data TEXT NOT NULL,          -- full Post as JSON
    fetched_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS posts_platform ON posts(platform);
CREATE INDEX IF NOT EXISTS posts_author ON posts(platform, author_handle);

-- Why a post is in the library: which search / profile / niche surfaced it.
CREATE TABLE IF NOT EXISTS post_sources (
    key TEXT NOT NULL,
    source TEXT NOT NULL,        -- e.g. "keyword:meal prep", "hashtag:fitness", "profile:nike"
    niche TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (key, source, niche)
);

CREATE TABLE IF NOT EXISTS profiles (
    key TEXT PRIMARY KEY,        -- platform:handle
    data TEXT NOT NULL,
    fetched_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS comments (
    post_key TEXT NOT NULL,
    id TEXT NOT NULL,
    data TEXT NOT NULL,
    PRIMARY KEY (post_key, id)
);

CREATE TABLE IF NOT EXISTS niches (
    name TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at REAL NOT NULL
);

CREATE TABLE IF NOT EXISTS api_cache (
    hash TEXT PRIMARY KEY,
    items TEXT NOT NULL,
    created_at REAL NOT NULL
);
"""


class Store:
    def __init__(self, path: Path | str):
        if str(path) != ":memory:":
            Path(path).parent.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(str(path), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.executescript(SCHEMA)

    # ---- posts -----------------------------------------------------------

    def save_posts(self, posts: Iterable[Post], source: str | None = None, niche: str = "") -> None:
        now = time.time()
        with self.db:
            for p in posts:
                existing = self.get_post(p.key)
                if existing:
                    # A re-fetch must not wipe fields only an earlier, richer
                    # fetch had (transcript, follower count, video link).
                    for f in ("transcript", "author_followers", "video_url", "duration_s", "author_name"):
                        if getattr(p, f) in (None, "") and getattr(existing, f) not in (None, ""):
                            setattr(p, f, getattr(existing, f))
                self.db.execute(
                    "INSERT OR REPLACE INTO posts VALUES (?,?,?,?,?,?,?,?,?)",
                    (p.key, p.platform, (p.author_handle or "").lower() or None, p.created_at,
                     p.views, p.likes, p.caption, json.dumps(asdict(p)), now),
                )
                if source:
                    self.db.execute(
                        "INSERT OR IGNORE INTO post_sources VALUES (?,?,?)", (p.key, source, niche)
                    )

    def get_post(self, key: str) -> Post | None:
        row = self.db.execute("SELECT data FROM posts WHERE key=?", (key,)).fetchone()
        return Post(**json.loads(row["data"])) if row else None

    def find_post_by_url(self, url: str) -> Post | None:
        """Match on the URL path so tracking params and trailing slashes don't matter."""
        needle = url.split("?")[0].rstrip("/").lower()
        needle = needle.replace("https://", "").replace("http://", "").replace("www.", "")
        row = self.db.execute(
            "SELECT data FROM posts WHERE instr(lower(json_extract(data,'$.url')), ?) > 0 LIMIT 1",
            (needle,),
        ).fetchone()
        return Post(**json.loads(row["data"])) if row else None

    def set_transcript(self, key: str, transcript: str) -> None:
        post = self.get_post(key)
        if post:
            post.transcript = transcript
            self.save_posts([post])

    def query_posts(
        self,
        platform: str | None = None,
        niche: str | None = None,
        author: str | None = None,
        text: str | None = None,
        source: str | None = None,
        since: str | None = None,
        min_views: int | None = None,
        keys: list[str] | None = None,
    ) -> list[Post]:
        sql = "SELECT DISTINCT p.data FROM posts p"
        where, args = [], []
        if niche is not None or source is not None:
            sql += " JOIN post_sources s ON s.key = p.key"
            if niche is not None:
                where.append("s.niche = ?")
                args.append(niche)
            if source is not None:
                where.append("s.source = ?")
                args.append(source)
        if platform:
            where.append("p.platform = ?")
            args.append(platform)
        if author:
            where.append("p.author_handle = ?")
            args.append(author.lstrip("@").lower())
        if text:
            where.append("(p.caption LIKE ? OR json_extract(p.data,'$.transcript') LIKE ?)")
            args += [f"%{text}%", f"%{text}%"]
        if since:
            where.append("p.created_at >= ?")
            args.append(since)
        if min_views is not None:
            where.append("p.views >= ?")
            args.append(min_views)
        if keys is not None:
            where.append(f"p.key IN ({','.join('?' * len(keys))})")
            args += keys
        if where:
            sql += " WHERE " + " AND ".join(where)
        return [Post(**json.loads(r["data"])) for r in self.db.execute(sql, args)]

    # ---- profiles / comments ----------------------------------------------

    def save_profile(self, profile: Profile) -> None:
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO profiles VALUES (?,?,?)",
                (f"{profile.platform}:{profile.handle.lower()}", json.dumps(asdict(profile)), time.time()),
            )

    def get_profile(self, platform: str, handle: str) -> Profile | None:
        row = self.db.execute(
            "SELECT data FROM profiles WHERE key=?", (f"{platform}:{handle.lower()}",)
        ).fetchone()
        return Profile(**json.loads(row["data"])) if row else None

    def save_comments(self, comments: Iterable[Comment]) -> None:
        with self.db:
            for c in comments:
                self.db.execute(
                    "INSERT OR REPLACE INTO comments VALUES (?,?,?)",
                    (c.post_key, c.id, json.dumps(asdict(c))),
                )

    def get_comments(self, post_key: str) -> list[Comment]:
        rows = self.db.execute("SELECT data FROM comments WHERE post_key=?", (post_key,))
        return [Comment(**json.loads(r["data"])) for r in rows]

    # ---- niches ------------------------------------------------------------

    def save_niche(self, name: str, data: dict) -> None:
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO niches VALUES (?,?,?)", (name, json.dumps(data), time.time())
            )

    def get_niche(self, name: str) -> dict | None:
        row = self.db.execute("SELECT data FROM niches WHERE name=? COLLATE NOCASE", (name,)).fetchone()
        return json.loads(row["data"]) if row else None

    def list_niches(self) -> list[dict]:
        out = []
        for row in self.db.execute("SELECT name, data FROM niches ORDER BY name"):
            n = json.loads(row["data"])
            n["posts_in_library"] = self.db.execute(
                "SELECT COUNT(DISTINCT key) FROM post_sources WHERE niche=?", (row["name"],)
            ).fetchone()[0]
            out.append(n)
        return out

    def delete_niche(self, name: str) -> bool:
        with self.db:
            cur = self.db.execute("DELETE FROM niches WHERE name=? COLLATE NOCASE", (name,))
        return cur.rowcount > 0

    # ---- scraper response cache ---------------------------------------------

    @staticmethod
    def cache_key(actor: str, payload: dict) -> str:
        blob = json.dumps([actor, payload], sort_keys=True)
        return hashlib.sha256(blob.encode()).hexdigest()

    def cache_get(self, key: str, ttl_s: float) -> list[dict] | None:
        row = self.db.execute("SELECT items, created_at FROM api_cache WHERE hash=?", (key,)).fetchone()
        if row and time.time() - row["created_at"] < ttl_s:
            return json.loads(row["items"])
        return None

    def cache_put(self, key: str, items: list[dict]) -> None:
        with self.db:
            self.db.execute(
                "INSERT OR REPLACE INTO api_cache VALUES (?,?,?)", (key, json.dumps(items), time.time())
            )

    def stats(self) -> dict:
        q = lambda sql: self.db.execute(sql).fetchone()[0]  # noqa: E731
        by_platform = {
            r[0]: r[1] for r in self.db.execute("SELECT platform, COUNT(*) FROM posts GROUP BY platform")
        }
        return {
            "posts": by_platform,
            "with_transcript": q("SELECT COUNT(*) FROM posts WHERE json_extract(data,'$.transcript') IS NOT NULL"),
            "profiles": q("SELECT COUNT(*) FROM profiles"),
            "comments": q("SELECT COUNT(*) FROM comments"),
            "niches": q("SELECT COUNT(*) FROM niches"),
        }
