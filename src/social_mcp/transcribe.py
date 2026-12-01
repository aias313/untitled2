"""Speech-to-text for videos the platform gave us no captions for.

Two optional backends, tried in order:
  1. faster-whisper running locally (pip install 'social-mcp[whisper]')
  2. any OpenAI-compatible /audio/transcriptions endpoint (SOCIAL_MCP_STT_API_KEY)
"""

from __future__ import annotations

import asyncio
import importlib.util
from pathlib import Path

import httpx

from .config import Config


class TranscriptionUnavailable(RuntimeError):
    pass


def backends(cfg: Config) -> list[str]:
    out = []
    if importlib.util.find_spec("faster_whisper"):
        out.append("local-whisper")
    if cfg.stt_api_key:
        out.append("stt-api")
    return out


_model = None


def _local(audio: Path, model_name: str) -> str:
    global _model
    from faster_whisper import WhisperModel

    if _model is None:
        _model = WhisperModel(model_name, device="auto", compute_type="int8")
    segments, _ = _model.transcribe(str(audio), vad_filter=True)
    return " ".join(s.text.strip() for s in segments).strip()


async def _api(audio: Path, cfg: Config) -> str:
    async with httpx.AsyncClient(timeout=300) as client:
        with audio.open("rb") as f:
            r = await client.post(
                f"{cfg.stt_base_url.rstrip('/')}/audio/transcriptions",
                headers={"Authorization": f"Bearer {cfg.stt_api_key}"},
                data={"model": cfg.stt_model, "response_format": "json"},
                files={"file": (audio.name, f, "audio/mp4")},
            )
        r.raise_for_status()
        return (r.json().get("text") or "").strip()


async def transcribe(audio: Path, cfg: Config) -> tuple[str, str]:
    """Returns (text, backend_used)."""
    available = backends(cfg)
    if not available:
        raise TranscriptionUnavailable(
            "No speech-to-text backend is configured. Install local Whisper "
            "(pip install 'social-mcp[whisper]') or set SOCIAL_MCP_STT_API_KEY."
        )
    errors = []
    for name in available:
        try:
            if name == "local-whisper":
                return await asyncio.to_thread(_local, audio, cfg.whisper_model), name
            return await _api(audio, cfg), name
        except Exception as e:  # try the next backend before giving up
            errors.append(f"{name}: {e}")
    raise TranscriptionUnavailable("Transcription failed (" + "; ".join(errors) + ").")
