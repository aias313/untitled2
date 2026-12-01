"""Video download and frame extraction, so an agent can actually look at a video."""

from __future__ import annotations

import asyncio
import importlib.util
import json
import re
import shutil
import sys
from pathlib import Path

import httpx

from .models import Post

USER_AGENT = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36"


class MediaError(RuntimeError):
    pass


def _safe(key: str) -> str:
    return re.sub(r"[^A-Za-z0-9_.-]", "_", key)


async def _run(*cmd: str, timeout: float = 300) -> tuple[int, str, str]:
    proc = await asyncio.create_subprocess_exec(
        *cmd, stdout=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE
    )
    try:
        out, err = await asyncio.wait_for(proc.communicate(), timeout)
    except asyncio.TimeoutError:
        proc.kill()
        raise MediaError(f"{cmd[0]} timed out after {timeout:.0f}s")
    return proc.returncode or 0, out.decode(errors="replace"), err.decode(errors="replace")


def require_ffmpeg() -> None:
    if not (shutil.which("ffmpeg") and shutil.which("ffprobe")):
        raise MediaError("ffmpeg/ffprobe not found on PATH. Install ffmpeg to use video tools.")


async def _download_direct(url: str, dest: Path) -> None:
    async with httpx.AsyncClient(follow_redirects=True, timeout=120, headers={"User-Agent": USER_AGENT}) as c:
        async with c.stream("GET", url) as r:
            r.raise_for_status()
            ctype = r.headers.get("content-type", "")
            if "video" not in ctype and "octet-stream" not in ctype:
                raise MediaError(f"direct link returned {ctype or 'no content-type'}, not a video")
            with dest.open("wb") as f:
                async for chunk in r.aiter_bytes():
                    f.write(chunk)


async def _download_ytdlp(page_url: str, dest: Path) -> None:
    code, _, err = await _run(
        sys.executable, "-m", "yt_dlp", "--no-playlist", "--no-warnings", "-q", "-f", "mp4/best",
        "--max-filesize", "300M", "-o", str(dest), page_url,
    )
    if code != 0 or not dest.exists():
        raise MediaError(f"yt-dlp failed: {err.strip()[-300:] or 'no output file'}")


async def download_video(post: Post, media_dir: Path) -> Path:
    """Fetch the post's video file, cached on disk.

    Tries the scraper's direct CDN link and yt-dlp on the post page, in the
    order most likely to work for the platform."""
    media_dir.mkdir(parents=True, exist_ok=True)
    dest = media_dir / f"{_safe(post.key)}.mp4"
    if dest.exists() and dest.stat().st_size > 0:
        return dest

    attempts = []
    if post.video_url:
        attempts.append(("direct link", lambda: _download_direct(post.video_url, dest)))
    if importlib.util.find_spec("yt_dlp"):
        attempts.append(("yt-dlp", lambda: _download_ytdlp(post.url, dest)))
    if post.platform == "tiktok":
        attempts.reverse()  # TikTok CDN links are cookie-bound; yt-dlp handles that

    errors = []
    for name, attempt in attempts:
        try:
            await attempt()
            if dest.exists() and dest.stat().st_size > 0:
                return dest
        except (MediaError, httpx.HTTPError) as e:
            errors.append(f"{name}: {e}")
            dest.unlink(missing_ok=True)
    raise MediaError(
        "Could not download the video (" + ("; ".join(errors) or "no video link and yt-dlp not installed") + ")."
    )


async def probe_duration(video: Path) -> float:
    code, out, err = await _run(
        "ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "json", str(video)
    )
    try:
        return float(json.loads(out)["format"]["duration"])
    except (KeyError, ValueError, json.JSONDecodeError):
        raise MediaError(f"ffprobe could not read the video: {err.strip()[-200:]}")


def frame_times(duration: float, count: int, hook_frames: int = 3) -> list[float]:
    """Timestamps to sample. The first seconds decide whether a viewer stays,
    so the opening gets dense coverage and the rest is spread evenly."""
    count = max(1, count)
    if duration <= 0:
        return [0.0]
    hook = [t for t in (0.0, 1.0, 2.5)[: min(hook_frames, count)] if t < duration]
    rest = count - len(hook)
    start = hook[-1] if hook else 0.0
    spread = [start + (duration - start) * (i + 1) / (rest + 1) for i in range(rest)]
    return sorted({round(min(t, max(duration - 0.1, 0)), 2) for t in hook + spread})


async def extract_frames(video: Path, out_dir: Path, count: int = 8, width: int = 512) -> list[tuple[float, Path]]:
    """Save JPEG frames; returns (timestamp_seconds, path) pairs."""
    require_ffmpeg()
    out_dir.mkdir(parents=True, exist_ok=True)
    duration = await probe_duration(video)
    frames = []
    for t in frame_times(duration, count):
        path = out_dir / f"{video.stem}_{t:07.2f}.jpg"
        if not path.exists():
            code, _, err = await _run(
                "ffmpeg", "-y", "-loglevel", "error", "-ss", f"{t}", "-i", str(video),
                "-frames:v", "1", "-vf", f"scale={width}:-2", "-q:v", "5", str(path),
            )
            if code != 0 or not path.exists():
                continue  # a single unreadable frame should not sink the whole call
        frames.append((t, path))
    if not frames:
        raise MediaError("ffmpeg extracted no frames from the video.")
    return frames


async def extract_audio(video: Path) -> Path:
    """16 kHz mono audio, the format speech-to-text models expect."""
    require_ffmpeg()
    dest = video.with_suffix(".m4a")
    if dest.exists() and dest.stat().st_size > 0:
        return dest
    code, _, err = await _run(
        "ffmpeg", "-y", "-loglevel", "error", "-i", str(video), "-vn", "-ac", "1", "-ar", "16000",
        "-c:a", "aac", "-b:a", "48k", str(dest),
    )
    if code != 0 or not dest.exists():
        raise MediaError(f"No audio track could be extracted: {err.strip()[-200:]}")
    return dest
