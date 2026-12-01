"""Runtime configuration, read once from environment variables."""

from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path

# Apify actors used per platform. Each can be swapped with an env var
# (SOCIAL_MCP_ACTOR_<KEY>) if an actor is renamed or you prefer another one
# with a compatible input/output shape.
DEFAULT_ACTORS = {
    "TIKTOK": "clockworks/tiktok-scraper",
    "TIKTOK_COMMENTS": "clockworks/tiktok-comments-scraper",
    "INSTAGRAM": "apify/instagram-scraper",
    "INSTAGRAM_HASHTAG": "apify/instagram-hashtag-scraper",
    "INSTAGRAM_REEL": "apify/instagram-reel-scraper",
    "LINKEDIN_SEARCH": "harvestapi/linkedin-post-search",
    "LINKEDIN_PROFILE_POSTS": "harvestapi/linkedin-profile-posts",
    "LINKEDIN_COMMENTS": "harvestapi/linkedin-post-comments",
}


def _int(name: str, default: int) -> int:
    try:
        return int(os.environ.get(name, default))
    except ValueError:
        return default


def load_dotenv() -> None:
    """Read KEY=VALUE lines from ./.env or the repo's .env. Real environment variables win."""
    for path in (Path.cwd() / ".env", Path(__file__).resolve().parents[2] / ".env"):
        if not path.is_file():
            continue
        for line in path.read_text().splitlines():
            line = line.strip()
            if line and not line.startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                value = value.split(" #")[0].strip().strip("'\"")
                if value:
                    os.environ.setdefault(key.strip(), value)
        return


@dataclass
class Config:
    apify_token: str | None = None
    data_dir: Path = Path("~/.social-mcp").expanduser()
    actors: dict[str, str] = field(default_factory=lambda: dict(DEFAULT_ACTORS))
    # Hard ceiling on items requested from a scraper in one call (cost guard).
    max_results: int = 100
    # How long identical scraper calls are served from the local cache.
    cache_ttl_hours: int = 12
    actor_timeout_s: int = 300
    whisper_model: str = "base"
    # Optional OpenAI-compatible speech-to-text endpoint.
    stt_api_key: str | None = None
    stt_base_url: str = "https://api.openai.com/v1"
    stt_model: str = "whisper-1"
    # Bearer token required from clients when serving over HTTP.
    http_auth_token: str | None = None

    @classmethod
    def from_env(cls) -> "Config":
        load_dotenv()
        actors = dict(DEFAULT_ACTORS)
        for key in actors:
            override = os.environ.get(f"SOCIAL_MCP_ACTOR_{key}")
            if override:
                actors[key] = override
        return cls(
            apify_token=os.environ.get("APIFY_TOKEN") or os.environ.get("APIFY_API_TOKEN"),
            data_dir=Path(os.environ.get("SOCIAL_MCP_DATA_DIR", "~/.social-mcp")).expanduser(),
            actors=actors,
            max_results=_int("SOCIAL_MCP_MAX_RESULTS", 100),
            cache_ttl_hours=_int("SOCIAL_MCP_CACHE_TTL_HOURS", 12),
            actor_timeout_s=_int("SOCIAL_MCP_ACTOR_TIMEOUT", 300),
            whisper_model=os.environ.get("SOCIAL_MCP_WHISPER_MODEL", "base"),
            stt_api_key=os.environ.get("SOCIAL_MCP_STT_API_KEY") or os.environ.get("OPENAI_API_KEY"),
            stt_base_url=os.environ.get("SOCIAL_MCP_STT_BASE_URL", "https://api.openai.com/v1"),
            stt_model=os.environ.get("SOCIAL_MCP_STT_MODEL", "whisper-1"),
            http_auth_token=os.environ.get("SOCIAL_MCP_AUTH_TOKEN"),
        )

    @property
    def db_path(self) -> Path:
        return self.data_dir / "library.db"

    @property
    def media_dir(self) -> Path:
        return self.data_dir / "media"
