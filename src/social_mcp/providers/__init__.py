from ..apify import ApifyClient
from .base import Provider
from .instagram import InstagramProvider
from .linkedin import LinkedInProvider
from .tiktok import TikTokProvider


def build_providers(apify: ApifyClient, actors: dict[str, str]) -> dict[str, Provider]:
    return {p.platform: p for p in (
        TikTokProvider(apify, actors), InstagramProvider(apify, actors), LinkedInProvider(apify, actors)
    )}
