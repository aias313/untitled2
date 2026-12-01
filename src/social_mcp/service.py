"""Use-case layer: what the MCP tools do, independent of the MCP transport."""

from __future__ import annotations

import asyncio
import importlib.util
import re
import shutil
from pathlib import Path

from . import analysis, media, transcribe
from .apify import ApifyClient, ApifyError
from .config import Config
from .models import PLATFORMS, Post, detect_platform
from .providers import build_providers
from .store import Store


class ToolError(Exception):
    """A problem the calling agent can understand and act on."""


def _platform(name: str) -> str:
    p = (name or "").strip().lower()
    aliases = {"ig": "instagram", "insta": "instagram", "tt": "tiktok", "li": "linkedin"}
    p = aliases.get(p, p)
    if p not in PLATFORMS:
        raise ToolError(f"Unknown platform '{name}'. Use one of: {', '.join(PLATFORMS)}.")
    return p


def _handle(value: str) -> str:
    """Accept '@name', 'name' or a profile URL."""
    v = value.strip()
    m = re.search(r"linkedin\.com/(company/[^/?#]+)", v) or re.search(
        r"(?:tiktok\.com/@|instagram\.com/|linkedin\.com/in/)([^/?#]+)", v)
    return (m.group(1) if m else v).lstrip("@").strip("/")


class Service:
    def __init__(self, cfg: Config, store: Store | None = None, apify: ApifyClient | None = None):
        self.cfg = cfg
        self.store = store or Store(cfg.db_path)
        self.apify = apify or ApifyClient(
            cfg.apify_token, self.store, cfg.cache_ttl_hours * 3600, cfg.actor_timeout_s
        )
        self.providers = build_providers(self.apify, cfg.actors)

    def _limit(self, n: int) -> int:
        return max(1, min(int(n), self.cfg.max_results))

    # ---- discovery -----------------------------------------------------------

    async def search(self, platform: str, query: str, kind: str = "keyword", limit: int = 20,
                     period: str = "any", media: str | None = None, refresh: bool = False,
                     niche: str = "") -> list[Post]:
        platform = _platform(platform)
        if kind not in ("keyword", "hashtag"):
            raise ToolError("kind must be 'keyword' or 'hashtag'.")
        query = query.strip().lstrip("#") if kind == "hashtag" else query.strip()
        if not query:
            raise ToolError("query is empty.")
        provider = self.providers[platform]
        media = media or provider.default_media
        if media not in ("video", "any"):
            raise ToolError("media must be 'video' or 'any'.")
        try:
            posts = await provider.search(
                query, kind=kind, limit=self._limit(limit), period=period, media=media, refresh=refresh
            )
        except ApifyError as e:
            raise ToolError(str(e)) from e
        self._fill_followers(posts)
        self.store.save_posts(posts, source=f"{kind}:{query.lower()}", niche=niche)
        return posts

    def _fill_followers(self, posts: list[Post]) -> None:
        """Instagram and LinkedIn post payloads omit follower counts; reuse
        any profile already in the library so reach-per-follower can be shown."""
        for p in posts:
            if p.author_followers is None and p.author_handle:
                prof = self.store.get_profile(p.platform, p.author_handle)
                if prof and prof.followers:
                    p.author_followers = prof.followers

    async def profile(self, platform: str, handle: str, refresh: bool = False):
        platform, handle = _platform(platform), _handle(handle)
        try:
            prof = await self.providers[platform].profile(handle, refresh=refresh)
        except ApifyError as e:
            raise ToolError(str(e)) from e
        if prof is None:
            raise ToolError(f"No {platform} profile found for '{handle}'.")
        self.store.save_profile(prof)
        return prof

    async def profile_posts(self, platform: str, handle: str, limit: int = 20, refresh: bool = False,
                            niche: str = "") -> list[Post]:
        platform, handle = _platform(platform), _handle(handle)
        try:
            posts = await self.providers[platform].profile_posts(handle, limit=self._limit(limit), refresh=refresh)
        except ApifyError as e:
            raise ToolError(str(e)) from e
        self._fill_followers(posts)
        self.store.save_posts(posts, source=f"profile:{handle.lower()}", niche=niche)
        return posts

    async def resolve(self, ref: str, refresh: bool = False) -> Post:
        """Turn a library key ('tiktok:123') or a post URL into a Post,
        fetching it from the platform only if it is not in the library."""
        ref = ref.strip()
        if not ref.lower().startswith("http"):
            post = self.store.get_post(ref)
            if not post:
                raise ToolError(f"'{ref}' is not in the library. Pass the post URL instead.")
            if not refresh:
                return post
            ref = post.url
        try:
            platform = detect_platform(ref)
        except ValueError as e:
            raise ToolError(str(e)) from e
        if not refresh:
            post = self.store.find_post_by_url(ref)
            if post:
                return post
        try:
            post = await self.providers[platform].post(ref, refresh=refresh)
        except ApifyError as e:
            raise ToolError(str(e)) from e
        if post is None:
            raise ToolError(f"The scraper returned nothing for {ref} (deleted, private or region-locked?).")
        self.store.save_posts([post], source="url")
        return self.store.get_post(post.key) or post

    async def comments(self, ref: str, limit: int = 50, refresh: bool = False):
        post = await self.resolve(ref)
        if not refresh:
            cached = self.store.get_comments(post.key)
            if len(cached) >= min(limit, post.comments or limit):
                return post, sorted(cached, key=lambda c: c.likes or 0, reverse=True)[:limit]
        try:
            items = await self.providers[post.platform].comments(post, limit=self._limit(limit), refresh=refresh)
        except ApifyError as e:
            raise ToolError(str(e)) from e
        self.store.save_comments(items)
        return post, sorted(items, key=lambda c: c.likes or 0, reverse=True)[:limit]

    # ---- video understanding ----------------------------------------------------

    async def transcript(self, ref: str, refresh: bool = False) -> tuple[Post, str | None, str]:
        """Returns (post, transcript or None, where it came from / why it is missing)."""
        post = await self.resolve(ref)
        if post.transcript and not refresh:
            return post, post.transcript, "library"
        if post.media_type not in ("video", "unknown"):
            return post, None, f"This is a {post.media_type} post; there is no audio to transcribe."

        notes = []
        try:
            text = await self.providers[post.platform].transcript(post)
            if text:
                self.store.set_transcript(post.key, text)
                post.transcript = text
                return post, text, "platform captions"
            notes.append("the platform has no captions for it")
        except ApifyError as e:
            notes.append(f"caption lookup failed ({e})")

        if not transcribe.backends(self.cfg):
            notes.append("no speech-to-text backend is configured (install 'social-mcp[whisper]' "
                         "or set SOCIAL_MCP_STT_API_KEY)")
            return post, None, "; ".join(notes)
        try:
            video = await media.download_video(post, self.cfg.media_dir)
            audio = await media.extract_audio(video)
            text, backend = await transcribe.transcribe(audio, self.cfg)
        except (media.MediaError, transcribe.TranscriptionUnavailable) as e:
            notes.append(str(e))
            return post, None, "; ".join(notes)
        if not text:
            return post, None, "Speech-to-text found no speech (music-only or silent video)."
        self.store.set_transcript(post.key, text)
        post.transcript = text
        return post, text, backend

    async def frames(self, ref: str, count: int = 8) -> tuple[Post, list[tuple[float, Path]]]:
        post = await self.resolve(ref)
        try:
            video = await media.download_video(post, self.cfg.media_dir)
            frames = await media.extract_frames(video, self.cfg.media_dir / "frames", max(1, min(count, 16)))
        except media.MediaError as e:
            raise ToolError(str(e)) from e
        return post, frames

    # ---- niches ---------------------------------------------------------------

    def save_niche(self, name: str, description: str = "", platforms: list[str] | None = None,
                   keywords: list[str] | None = None, hashtags: list[str] | None = None,
                   accounts: list[str] | None = None) -> dict:
        name = name.strip()
        if not name:
            raise ToolError("Niche name is empty.")
        parsed_accounts = []
        for acc in accounts or []:
            if ":" not in acc or acc.lower().startswith("http"):
                try:
                    parsed_accounts.append(f"{detect_platform(acc)}:{_handle(acc)}")
                    continue
                except ValueError:
                    raise ToolError(
                        f"Account '{acc}' needs a platform: write it as 'tiktok:@handle', "
                        "'instagram:handle', 'linkedin:handle', or pass the profile URL."
                    )
            plat, handle = acc.split(":", 1)
            parsed_accounts.append(f"{_platform(plat)}:{_handle(handle)}")
        niche = {
            "name": name,
            "description": description,
            "platforms": [_platform(p) for p in (platforms or list(PLATFORMS))],
            "keywords": [k.strip() for k in keywords or [] if k.strip()],
            "hashtags": [h.strip().lstrip("#").lower() for h in hashtags or [] if h.strip()],
            "accounts": parsed_accounts,
        }
        if not (niche["keywords"] or niche["hashtags"] or niche["accounts"]):
            raise ToolError("A niche needs at least one keyword, hashtag or account to search for.")
        self.store.save_niche(name, niche)
        return niche

    async def find_niche_content(self, name: str, per_source: int = 10, period: str = "month",
                                 platforms: list[str] | None = None, refresh: bool = False,
                                 media: str | None = None) -> dict:
        niche = self.store.get_niche(name)
        if not niche:
            known = [n["name"] for n in self.store.list_niches()]
            raise ToolError(f"No niche named '{name}'. Saved niches: {known or 'none yet (use save_niche)'}.")
        name = niche["name"]
        wanted = [_platform(p) for p in platforms] if platforms else niche["platforms"]

        jobs: list[tuple[str, object]] = []
        for plat in wanted:
            for kw in niche["keywords"]:
                jobs.append((f"{plat} keyword '{kw}'",
                             self.search(plat, kw, "keyword", per_source, period, media, refresh, name)))
            for tag in niche["hashtags"]:
                jobs.append((f"{plat} #{tag}",
                             self.search(plat, tag, "hashtag", per_source, period, media, refresh, name)))
        for acc in niche["accounts"]:
            plat, handle = acc.split(":", 1)
            if plat in wanted:
                jobs.append((f"{plat} @{handle}", self.profile_posts(plat, handle, per_source, refresh, name)))

        sem = asyncio.Semaphore(4)

        async def guarded(coro):
            async with sem:
                return await coro

        results = await asyncio.gather(*(guarded(c) for _, c in jobs), return_exceptions=True)
        found: dict[str, Post] = {}
        sources, errors = [], []
        for (label, _), res in zip(jobs, results):
            if isinstance(res, Exception):
                errors.append(f"{label}: {res}")
            else:
                sources.append({"source": label, "posts": len(res)})
                for p in res:
                    found[p.key] = p
        if errors and not found:
            raise ToolError("Every source failed. " + " | ".join(errors[:3]))
        # Re-read from the library so merged fields (transcripts etc.) are present.
        posts = self.store.query_posts(keys=list(found)) if found else []
        return {"niche": name, "posts": posts, "sources": sources, "errors": errors}

    # ---- library + analysis ------------------------------------------------------

    def select(self, keys: list[str] | None = None, niche: str | None = None, platform: str | None = None,
               author: str | None = None, text: str | None = None, since: str | None = None,
               min_views: int | None = None) -> list[Post]:
        if niche:
            found = self.store.get_niche(niche)
            if not found:
                raise ToolError(f"No niche named '{niche}'.")
            niche = found["name"]
        return self.store.query_posts(
            platform=_platform(platform) if platform else None, niche=niche,
            author=_handle(author) if author else None, text=text, since=since,
            min_views=min_views, keys=keys,
        )

    def analyze(self, posts: list[Post], top_n: int = 10) -> dict:
        return analysis.analyze(posts, top_n=top_n)

    def status(self) -> dict:
        stt = transcribe.backends(self.cfg)
        return {
            "apify_token_set": bool(self.cfg.apify_token),
            "platforms": list(PLATFORMS),
            "actors": self.cfg.actors,
            "video_download": {"yt_dlp": bool(importlib.util.find_spec("yt_dlp")), "ffmpeg": bool(shutil.which("ffmpeg"))},
            "speech_to_text_backends": stt or "none (platform captions only)",
            "max_results_per_call": self.cfg.max_results,
            "cache_ttl_hours": self.cfg.cache_ttl_hours,
            "data_dir": str(self.cfg.data_dir),
            "library": self.store.stats(),
        }
