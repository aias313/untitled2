import subprocess

import pytest

from social_mcp import analysis, media
from social_mcp.models import Post, detect_platform, extract_hashtags, to_int, to_iso
from social_mcp.store import Store


def mk(i, views, author="a", platform="tiktok", **kw):
    return Post(platform=platform, id=str(i), url=f"https://www.tiktok.com/@{author}/video/{i}",
                author_handle=author, views=views, likes=views // 10, comments=1, **kw)


def test_coercion():
    assert to_int("1.2K") == 1200 and to_int("3,400") == 3400 and to_int(None) is None
    assert to_int(True) is None
    assert to_iso(1700000000).startswith("2023-11-14")
    assert to_iso(1700000000000).startswith("2023-11-14")
    assert to_iso("2024-05-01T10:00:00.000Z") == "2024-05-01T10:00:00+00:00"
    assert to_iso("garbage") is None
    assert extract_hashtags("hi #Foo and #bar_1") == ["foo", "bar_1"]
    assert detect_platform("https://www.instagram.com/reel/abc/") == "instagram"
    with pytest.raises(ValueError):
        detect_platform("https://example.com/x")


def test_outlier_uses_author_baseline_when_enough_posts():
    posts = [mk(1, 100), mk(2, 100), mk(3, 100), mk(4, 1000), mk(5, 5000, author="big")]
    scores = analysis.score_outliers(posts)
    assert scores["tiktok:4"] == 10.0            # 10x the author's own median
    assert scores["tiktok:5"] == 50.0            # single post: judged against the set median (100)
    assert analysis.rank(posts, "outlier")[0].id == "5"
    assert analysis.rank(posts, "views")[0].id == "5"
    with pytest.raises(ValueError):
        analysis.rank(posts, "nope")


def test_reach_falls_back_to_engagement_without_views():
    p = Post(platform="linkedin", id="1", url="u", likes=50, comments=5, shares=2)
    assert analysis.reach(p) == 57
    assert p.engagement_rate is None


def test_hook_prefers_transcript():
    p = mk(1, 10, caption="Caption line\nmore", transcript="Stop scrolling. Here is why.")
    assert analysis.hook(p) == "Stop scrolling."
    p.transcript = None
    assert analysis.hook(p) == "Caption line"


def test_analyze_report_shape():
    posts = [mk(i, 100 * (i + 1), author=f"u{i % 3}", duration_s=10 + i * 12,
                created_at=f"2026-03-{i + 1:02d}T15:00:00+00:00", hashtags=["fit", f"t{i % 2}"],
                caption="protein breakfast idea you need") for i in range(12)]
    r = analysis.analyze(posts, top_n=3)
    assert r["posts_analyzed"] == 12 and len(r["top_performers"]) == 3
    assert r["baseline"]["median_views"] == 650
    assert {b["bucket"] for b in r["by_duration"]} >= {"0-15s", "1-3min"}
    assert r["hashtags"][0] == {"bucket": "fit", "posts": 12, "median_reach": 650,
                               "median_engagement_rate": r["hashtags"][0]["median_engagement_rate"]}
    assert "caveat" in r
    assert any(t["term"] == "protein breakfast" for t in r["recurring_terms_in_top_posts"])
    assert analysis.analyze([])["posts_analyzed"] == 0


def test_store_roundtrip_and_merge():
    s = Store(":memory:")
    p = mk(1, 500, caption="hello world", transcript="spoken words", author_followers=1000)
    s.save_posts([p], source="keyword:hello", niche="N")
    # A later, thinner fetch must not erase the transcript or follower count.
    s.save_posts([mk(1, 900, caption="hello world")], source="hashtag:x")
    got = s.get_post("tiktok:1")
    assert got.views == 900 and got.transcript == "spoken words" and got.author_followers == 1000
    assert s.find_post_by_url("https://tiktok.com/@a/video/1?lang=en").key == "tiktok:1"
    assert len(s.query_posts(niche="N")) == 1 and s.query_posts(niche="other") == []
    assert len(s.query_posts(text="spoken")) == 1 and s.query_posts(min_views=1000) == []
    assert s.query_posts(keys=[]) == []
    k = Store.cache_key("actor", {"a": 1})
    assert s.cache_get(k, 60) is None
    s.cache_put(k, [{"x": 1}])
    assert s.cache_get(k, 60) == [{"x": 1}] and s.cache_get(k, 0) is None
    assert s.stats()["with_transcript"] == 1


def test_frame_times_front_loaded():
    t = media.frame_times(60, 8)
    assert t[:3] == [0.0, 1.0, 2.5] and len(t) == 8 and t[-1] < 60
    assert media.frame_times(1.5, 8)[0] == 0.0 and max(media.frame_times(1.5, 8)) < 1.5
    assert media.frame_times(0, 4) == [0.0]


async def test_frames_and_audio_from_real_video(tmp_path):
    video = tmp_path / "v.mp4"
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=duration=6:size=320x568:rate=15",
                    "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-shortest", "-pix_fmt", "yuv420p",
                    str(video)], check=True)
    frames = await media.extract_frames(video, tmp_path / "f", count=6, width=256)
    assert len(frames) == 6 and all(p.stat().st_size > 500 for _, p in frames)
    assert frames[0][0] == 0.0
    audio = await media.extract_audio(video)
    assert audio.stat().st_size > 1000
    assert abs(await media.probe_duration(video) - 6) < 0.5


def test_dotenv_is_loaded_without_overriding_env(tmp_path, monkeypatch):
    from social_mcp.config import Config

    (tmp_path / ".env").write_text("# c\nAPIFY_TOKEN='from-file'\nSOCIAL_MCP_MAX_RESULTS=7   # note\nSOCIAL_MCP_AUTH_TOKEN=\n")
    monkeypatch.chdir(tmp_path)
    for k in ("APIFY_TOKEN", "APIFY_API_TOKEN", "SOCIAL_MCP_AUTH_TOKEN"):
        monkeypatch.delenv(k, raising=False)
    monkeypatch.setenv("SOCIAL_MCP_MAX_RESULTS", "55")
    cfg = Config.from_env()
    assert cfg.apify_token == "from-file" and cfg.max_results == 55 and cfg.http_auth_token is None
    monkeypatch.delenv("APIFY_TOKEN")  # setdefault wrote it into os.environ; keep other tests clean
