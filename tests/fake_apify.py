"""A stand-in for the Apify API. Items follow the sample outputs published on
each actor's store page, so the adapters are tested against the documented shapes."""

import json
import subprocess

import httpx


def tiktok_item(i, plays, author="gretalynnhihi", fans=51200, **extra):
    item = {
        "id": f"75436937512904{i:05d}", "text": f"3 protein breakfasts that take 5 minutes #mealprep #fit{i % 2}",
        "textLanguage": "en", "createTime": 1756403075 + i * 86400, "createTimeISO": None, "isAd": False,
        "authorMeta": {"id": "6733", "name": author, "profileUrl": f"https://www.tiktok.com/@{author}",
                       "nickName": "Greta Lynn", "verified": False, "signature": "fashion | beauty",
                       "following": 269, "fans": fans, "heart": 3000000, "video": 259},
        "musicMeta": {"musicName": "original sound", "musicAuthor": "WYA ADRIAN", "musicOriginal": True},
        "webVideoUrl": f"https://www.tiktok.com/@{author}/video/75436937512904{i:05d}", "mediaUrls": [],
        "videoMeta": {"height": 1024, "width": 576, "duration": 15 + i * 9, "coverUrl": "https://cdn/x.jpg"},
        "diggCount": plays // 8, "shareCount": 145, "playCount": plays, "collectCount": 1637, "commentCount": 46,
        "hashtags": [{"id": "1", "name": "mealprep", "title": "", "cover": ""},
                     {"id": "2", "name": f"fit{i % 2}", "title": "", "cover": ""}],
        "isSlideshow": False, "isPinned": False,
    }
    item.update(extra)
    return item


def instagram_reel(code, plays, owner="nasawebb"):
    return {
        "id": "3913028191006298064", "type": "Video", "shortCode": code,
        "caption": "The universe is full of clues hidden in light #space", "hashtags": ["space"], "mentions": [],
        "url": f"https://www.instagram.com/p/{code}/", "commentsCount": 92, "videoUrl": "https://cdn/v.mp4",
        "likesCount": -1, "timestamp": "2026-06-05T19:58:30.000Z", "ownerFullName": "NASA Webb",
        "ownerUsername": owner, "ownerId": "549313808", "productType": "clips", "videoDuration": 31.166000366,
        "displayUrl": "https://cdn/d.jpg", "videoViewCount": 41365, "videoPlayCount": plays,
        "musicInfo": {"artist_name": "Retrospectre", "song_name": "The X-Files Theme", "uses_original_audio": False},
    }


def linkedin_post(i, likes, author="nickbennett05"):
    return {
        "type": "post", "id": f"73309887685789{i:05d}",
        "linkedinUrl": f"https://www.linkedin.com/posts/{author}_hiring-activity-73309887685789{i:05d}-Je01?utm=1",
        "content": "I'm #hiring. Are you passionate about UX?",
        "author": {"universalName": None, "publicIdentifier": author, "type": "profile", "name": "Nick Bennett",
                   "info": "UX Leadership at Amazon"},
        "postedAt": {"timestamp": 1747843925614, "date": "2025-05-21T16:12:05.614Z"},
        "postImages": [],
        "engagement": {"likes": likes, "comments": 1, "shares": 9, "reactions": [{"type": "LIKE", "count": likes}]},
    }


class FakeApify:
    """Routes by actor name and input, records every run that was started."""

    def __init__(self):
        self.runs: list[tuple[str, dict]] = []
        self.datasets: dict[str, list] = {}
        self.fail_actor: str | None = None

    def items_for(self, actor: str, payload: dict) -> list[dict]:
        if actor == "clockworks~tiktok-scraper":
            if payload.get("postURLs"):
                item = tiktok_item(0, 145900)
                item["webVideoUrl"] = payload["postURLs"][0].split("?")[0]
                item["videoMeta"]["subtitleLinks"] = [
                    {"language": "kor-KR", "downloadLink": "https://subs.example/ko.vtt", "source": "MT"},
                    {"language": "eng-US", "downloadLink": "https://subs.example/en.vtt", "source": "ASR"},
                ]
                return [item]
            if payload.get("profiles") == ["privateuser"]:
                return [{"url": "https://www.tiktok.com/@privateuser", "input": "privateuser",
                         "error": "Profile is private", "errorCode": "PROFILE_PRIVATE"}]
            if payload.get("profiles"):
                return [tiktok_item(i, p, author=payload["profiles"][0]) for i, p in enumerate([1000, 1200, 900, 30000])]
            return [tiktok_item(i, 1000 * (i + 1) ** 2, author=f"creator{i % 4}") for i in range(payload["resultsPerPage"])]
        if actor == "clockworks~tiktok-comments-scraper":
            return [{"text": "where is the recipe??", "diggCount": 246, "replyCommentTotal": 3,
                     "createTimeISO": "2024-08-06T11:21:16.000Z", "uniqueId": "rizqirxq", "cid": "c1"},
                    {"text": "a reply", "diggCount": 900, "cid": "c2", "repliesToId": "c1"},
                    {"text": "saved", "diggCount": 2, "uniqueId": "bob", "cid": "c3"}]
        if actor == "apify~instagram-hashtag-scraper":
            return [instagram_reel("DQt1HbPDFtN", 2133), instagram_reel("DZN3mhZBQ_Q", 241820, owner="other")]
        if actor == "apify~instagram-scraper":
            if payload["resultsType"] == "details":
                return [{"username": "nasawebb", "url": "https://www.instagram.com/nasawebb",
                         "fullName": "NASA Webb", "biography": "Unfolding the universe", "followersCount": 12613771,
                         "followsCount": 738, "postsCount": 5863, "verified": True, "latestPosts": [{"id": "x"}]}]
            if payload["resultsType"] == "comments":
                return [{"id": "18093", "text": "We love you NASA", "ownerUsername": "mavi",
                         "timestamp": "2026-06-22T17:24:20.000Z", "repliesCount": None, "likesCount": 4}]
            if "missing" in payload["directUrls"][0]:
                return [{"error": "not_found", "errorDescription": "Post does not exist"}]
            return [instagram_reel("DQt1HbPDFtN", 2133), instagram_reel("DZN3mhZBQ_Q", 241820)]
        if actor == "apify~instagram-reel-scraper":
            assert payload["includeTranscript"] is True
            return [dict(instagram_reel("DQt1HbPDFtN", 2133), transcript="Borb invasion has begun.")]
        if actor in ("harvestapi~linkedin-post-search", "harvestapi~linkedin-profile-posts"):
            return [linkedin_post(i, 13 * (i + 1)) for i in range(3)]
        if actor == "harvestapi~linkedin-post-comments":
            return [{"type": "comment", "id": "7331", "commentary": "Congrats!", "createdAt": "2025-05-22T05:31:58.534Z",
                     "numComments": 0, "reactionTypeCounts": [{"type": "LIKE", "count": 1}, {"type": "PRAISE", "count": 2}],
                     "actor": {"name": "Leek Gai", "linkedinUrl": "https://www.linkedin.com/in/leek-gai-3a94a6367"}}]
        raise AssertionError(f"unexpected actor {actor}")

    def handler(self, request: httpx.Request) -> httpx.Response:
        assert request.headers["authorization"] == "Bearer test-token"
        parts = request.url.path.split("/")
        if request.method == "POST" and parts[2] == "acts":
            actor, payload = parts[3], json.loads(request.content)
            self.runs.append((actor, payload))
            run_id = f"run{len(self.runs)}"
            if actor == self.fail_actor:
                self.datasets[run_id] = []
                return httpx.Response(201, json={"data": {"id": run_id, "status": "FAILED",
                                                          "statusMessage": "boom", "defaultDatasetId": run_id}})
            self.datasets[run_id] = self.items_for(actor, payload)
            # First answer is RUNNING so the polling path is exercised too.
            return httpx.Response(201, json={"data": {"id": run_id, "status": "RUNNING", "defaultDatasetId": run_id}})
        if parts[2] == "actor-runs":
            return httpx.Response(200, json={"data": {"id": parts[3], "status": "SUCCEEDED", "defaultDatasetId": parts[3]}})
        if parts[2] == "datasets":
            return httpx.Response(200, json=self.datasets[parts[3]])
        return httpx.Response(404, json={"error": {"type": "not-found", "message": "nope"}})


def make_video(path):
    subprocess.run(["ffmpeg", "-loglevel", "error", "-f", "lavfi", "-i", "testsrc=duration=6:size=320x568:rate=15",
                    "-f", "lavfi", "-i", "sine=frequency=440:duration=6", "-shortest", "-pix_fmt", "yuv420p",
                    str(path)], check=True)
