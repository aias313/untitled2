"""Drives the real MCP server through an in-memory client, with only the
Apify HTTP API and the video download replaced."""

import json

import httpx
import pytest
from mcp.shared.memory import create_connected_server_and_client_session as connect

from fake_apify import FakeApify, make_video
from social_mcp import media, server
from social_mcp.apify import ApifyClient
from social_mcp.config import Config
from social_mcp.providers import tiktok
from social_mcp.service import Service
from social_mcp.store import Store


@pytest.fixture
def fake(tmp_path, monkeypatch):
    fake = FakeApify()
    cfg = Config(apify_token="test-token", data_dir=tmp_path)
    store = Store(cfg.db_path)
    apify = ApifyClient("test-token", store, transport=httpx.MockTransport(fake.handler))
    monkeypatch.setattr(server, "_service", Service(cfg, store, apify))
    return fake


async def call(client, tool_name, /, **args):
    res = await client.call_tool(tool_name, args)
    text = res.content[0].text
    if res.isError:
        return {"error": text, "_content": res.content}
    try:
        data = json.loads(text)
    except json.JSONDecodeError:
        data = text
    if len(res.content) > 1 and all(c.type == "text" for c in res.content):
        data = [json.loads(c.text) for c in res.content]   # list results arrive as one block per element
    return data if not isinstance(data, dict) else {**data, "_content": res.content}


async def test_tools_are_listed_with_schemas(fake):
    async with connect(server.mcp._mcp_server) as client:
        tools = {t.name: t for t in (await client.list_tools()).tools}
    assert set(tools) == {"search_content", "get_profile", "get_profile_posts", "get_post", "get_comments",
                          "get_transcript", "watch_video", "save_niche", "list_niches", "delete_niche",
                          "find_niche_content", "search_library", "analyze_posts", "server_status"}
    props = tools["search_content"].inputSchema["properties"]
    assert props["platform"]["enum"] == ["tiktok", "instagram", "linkedin"]
    assert tools["search_content"].inputSchema["required"] == ["platform", "query"]
    assert all(t.description for t in tools.values())


async def test_search_normalises_and_caches(fake):
    async with connect(server.mcp._mcp_server) as client:
        r = await call(client, "search_content", platform="tiktok", query="protein breakfast", limit=8)
        assert r["count"] == 8
        top = r["posts"][0]
        assert top["key"].startswith("tiktok:") and top["views"] == 64000 and top["outlier_score"] > 3
        assert top["hashtags"] == ["mealprep", "fit1"] and top["author_followers"] == 51200
        assert top["created_at"].startswith("2025-09-04") and top["music"] == "original sound - WYA ADRIAN"
        assert fake.runs[0] == ("clockworks~tiktok-scraper",
                                {"searchQueries": ["protein breakfast"], "searchSection": "/video", "resultsPerPage": 8})
        await call(client, "search_content", platform="tiktok", query="protein breakfast", limit=8)
        assert len(fake.runs) == 1, "identical search must be served from cache"
        await call(client, "search_content", platform="tiktok", query="protein breakfast", limit=8, refresh=True)
        assert len(fake.runs) == 2

        r = await call(client, "search_content", platform="tiktok", query="#mealprep", kind="hashtag", limit=3)
        assert fake.runs[-1][1] == {"hashtags": ["mealprep"], "resultsPerPage": 3}


async def test_instagram_and_linkedin_shapes(fake):
    async with connect(server.mcp._mcp_server) as client:
        prof = await call(client, "get_profile", platform="instagram", handle="https://www.instagram.com/nasawebb/")
        assert prof["followers"] == 12613771 and prof["handle"] == "nasawebb"

        r = await call(client, "search_content", platform="instagram", query="space", kind="hashtag")
        assert fake.runs[-1][1] == {"hashtags": ["space"], "resultsLimit": 20, "resultsType": "reels"}
        by_key = {p["key"]: p for p in r["posts"]}
        p = by_key["instagram:DQt1HbPDFtN"]
        assert p["views"] == 2133 and "likes" not in p, "hidden like count (-1) must not be reported"
        assert p["duration_s"] == 31.2 and p["media_type"] == "video"
        assert p["author_followers"] == 12613771, "follower count comes from the profile fetched earlier"
        await call(client, "search_content", platform="instagram", query="space travel", media="any")
        assert fake.runs[-1][1] == {"hashtags": ["space travel"], "resultsLimit": 20, "resultsType": "posts",
                                    "keywordSearch": True}

        r = await call(client, "search_content", platform="linkedin", query="hiring ux", period="week", limit=5)
        assert fake.runs[-1][1] == {"searchQueries": ["hiring ux"], "maxPosts": 5, "sortBy": "relevance",
                                    "postedLimit": "week"}
        assert r["count"] == 0, "sample posts are from 2025, outside the one-week window"
        r = await call(client, "get_profile_posts", platform="linkedin", handle="nickbennett05", sort="likes")
        assert fake.runs[-1][1]["targetUrls"] == ["https://www.linkedin.com/in/nickbennett05"]
        p = r["posts"][0]
        assert p["likes"] == 39 and p["media_type"] == "text" and p["hashtags"] == ["hiring"]
        assert "?" not in p["url"] and "views" not in p

        c = await call(client, "get_comments", post=p["key"])
        assert c["comments"][0] == {"id": "7331", "text": "Congrats!", "author_handle": "leek-gai-3a94a6367",
                                    "likes": 3, "replies": 0, "created_at": "2025-05-22T05:31:58.534000+00:00"}
        # LinkedIn post by URL is resolved from the library without another run.
        n = len(fake.runs)
        g = await call(client, "get_post", post=p["url"] + "?utm_source=share")
        assert g["key"] == p["key"] and len(fake.runs) == n


async def test_niche_flow_and_analysis(fake):
    async with connect(server.mcp._mcp_server) as client:
        n = await call(client, "save_niche", name="High protein", keywords=["protein breakfast"],
                       hashtags=["#MealPrep"], accounts=["tiktok:@gretalynnhihi", "https://www.instagram.com/nasawebb/"],
                       platforms=["tiktok"])
        assert n["hashtags"] == ["mealprep"] and n["accounts"] == ["tiktok:gretalynnhihi", "instagram:nasawebb"]
        bad = await call(client, "save_niche", name="x", accounts=["someone"])
        assert "needs a platform" in bad["error"]

        r = await call(client, "find_niche_content", niche="high protein", per_source=6, top=5, period="any")
        # 1 keyword + 1 hashtag on tiktok, plus the tiktok account; the instagram account is outside `platforms`.
        assert len(r["sources"]) == 3 and len(fake.runs) == 3 and len(r["posts"]) == 5
        assert "failed_sources" not in r
        assert (await call(client, "list_niches"))["niches"][0]["posts_in_library"] == r["found"]

        lib = await call(client, "search_library", niche="High protein", author="@gretalynnhihi", sort="outlier")
        assert lib["matched"] == 4 and lib["posts"][0]["views"] == 30000
        assert lib["posts"][0]["outlier_score"] > 20, "judged against the author's own median"

        a = await call(client, "analyze_posts", niche="High protein")
        assert a["posts_analyzed"] == r["found"] and a["top_performers"][0]["hook"].startswith("3 protein breakfasts")
        assert a["hashtags"][0]["bucket"] == "mealprep" and a["by_duration"]
        a = await call(client, "analyze_posts", keys=["tiktok:nope"])
        assert a["posts_analyzed"] == 0 and a["keys_not_in_library"] == ["tiktok:nope"]

        missing = await call(client, "find_niche_content", niche="nope")
        assert "No niche named" in missing["error"]


async def test_watch_video_returns_frames_and_transcript(fake, monkeypatch, tmp_path):
    async def fake_download(post, media_dir):
        media_dir.mkdir(parents=True, exist_ok=True)
        dest = media_dir / "v.mp4"
        if not dest.exists():
            make_video(dest)
        return dest

    monkeypatch.setattr(media, "download_video", fake_download)

    vtt = "WEBVTT\n\n00:00:00.000 --> 00:00:02.000\nStop scrolling.\n\n00:00:02.000 --> 00:00:04.000\n<c>Here are three</c> breakfasts.\n"

    class SubsClient(httpx.AsyncClient):
        def __init__(self, **kw):
            def h(req):
                assert str(req.url) == "https://subs.example/en.vtt", "ASR English track must be tried first"
                return httpx.Response(200, text=vtt)
            super().__init__(transport=httpx.MockTransport(h))

    monkeypatch.setattr(tiktok.httpx, "AsyncClient", SubsClient)

    url = "https://www.tiktok.com/@gretalynnhihi/video/7543693751290400000?is_from_webapp=1"
    async with connect(server.mcp._mcp_server) as client:
        res = await client.call_tool("watch_video", {"post": url, "frames": 5})
        assert not res.isError, res.content[0].text
        info = json.loads(res.content[0].text)
        images = [c for c in res.content if c.type == "image"]
        labels = [c.text for c in res.content[1:] if c.type == "text"]
        assert len(images) == 5 and images[0].mimeType == "image/jpeg" and len(images[0].data) > 1000
        assert labels[0] == "Frame at 0.0s" and len(labels) == 5
        assert info["transcript"] == "Stop scrolling. Here are three breakfasts."
        assert info["transcript_source"] == "platform captions" and info["views"] == 145900

        runs = len(fake.runs)
        t = await call(client, "get_transcript", post=info["key"])
        assert t["source"] == "library" and t["hook"] == "Stop scrolling." and len(fake.runs) == runs
        assert (await call(client, "search_library", text="three breakfasts"))["matched"] == 1

        ig = await call(client, "get_transcript", post="https://www.instagram.com/reel/DQt1HbPDFtN/")
        assert ig["transcript"] == "Borb invasion has begun." and ig["source"] == "platform captions"


async def test_failures_are_readable(fake, monkeypatch):
    async with connect(server.mcp._mcp_server) as client:
        r = await call(client, "get_profile_posts", platform="tiktok", handle="privateuser")
        assert "Profile is private" in r["error"]
        r = await call(client, "get_post", post="https://www.instagram.com/p/missing/")
        assert "Post does not exist" in r["error"]
        r = await call(client, "get_post", post="https://example.com/x")
        assert "Cannot tell which platform" in r["error"]
        r = await call(client, "search_content", platform="tiktok", query="x", sort="bogus")
        assert "error" in r
        fake.fail_actor = "harvestapi~linkedin-post-search"
        r = await call(client, "search_content", platform="linkedin", query="x")
        assert "ended as FAILED" in r["error"] and "boom" in r["error"]

        server._service.apify.token = None
        r = await call(client, "search_content", platform="tiktok", query="new query")
        assert "APIFY_TOKEN is not set" in r["error"]
        st = await call(client, "server_status")
        assert st["library"]["posts"] == {} and st["video_download"]["ffmpeg"] is True
