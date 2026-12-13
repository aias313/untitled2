> This repo also contains [`admin/`](admin/README.md): a private business admin (invoicing, books, CRM, email, social, events) replacing Bonsai, Wave, Metricool and Brevo.

# social-mcp

An MCP server that lets AI agents find, read and analyse **TikTok, Instagram and LinkedIn** content.

Ask an agent connected to it things like:

- "Find videos in my *high-protein cooking* niche from the last month and tell me which ones broke out."
- "Watch the top three and break down their hooks, pacing and on-screen text."
- "What do @creator's best posts have in common that their average ones don't?"
- "What are people asking in the comments on this reel?"

The server fetches and structures the data (posts, stats, transcripts, video frames, comments) and
computes the numbers (baselines, outliers, what correlates with reach). The agent does the reading
and the judgement.

## Setup

Requires Python 3.11+, [uv](https://docs.astral.sh/uv/) and `ffmpeg` (for video frames and audio).

```bash
uv sync                       # add `--extra whisper` for local speech-to-text
cp .env.example .env          # then set APIFY_TOKEN
```

Data comes from [Apify](https://apify.com) scrapers, so you need an Apify API token
(Console -> Settings -> API & Integrations). Apify bills per result; see *Cost* below.

### Connect an agent

**Claude Code / Claude Desktop / any stdio client**: add to `.mcp.json` (or the client's MCP config):

```json
{
  "mcpServers": {
    "social": {
      "command": "uv",
      "args": ["run", "--directory", "/absolute/path/to/this/repo", "social-mcp"],
      "env": { "APIFY_TOKEN": "apify_api_..." }
    }
  }
}
```

**Remote agents over HTTP**:

```bash
APIFY_TOKEN=... SOCIAL_MCP_AUTH_TOKEN=choose-a-secret \
  uv run social-mcp --http --host 0.0.0.0 --port 8000
```

Clients connect to `http://<host>:8000/mcp` with the header `Authorization: Bearer choose-a-secret`.
The server refuses to bind a non-local address without `SOCIAL_MCP_AUTH_TOKEN`. Put it behind TLS
(a reverse proxy or tunnel) if it leaves your machine.

## Tools

| Tool | What it does |
|---|---|
| `search_content` | Keyword or hashtag search on one platform; results ranked and saved to the library |
| `get_profile` | Bio, followers, post count for an account |
| `get_profile_posts` | An account's recent posts |
| `get_post` | One post in full, by URL or library key |
| `get_comments` | Top comments on a post |
| `get_transcript` | What is said in a video (platform captions first, then speech-to-text) |
| `watch_video` | Stats + transcript + timestamped still frames as images, so the agent can see the video |
| `save_niche` / `list_niches` / `delete_niche` | Named sets of keywords, hashtags and accounts to track |
| `find_niche_content` | Runs every source in a niche, de-duplicates, returns the top posts |
| `search_library` | Query everything already fetched: free and instant |
| `analyze_posts` | Baselines, top performers and hooks, top-25% vs rest, performance by duration / format / weekday / hour, hashtags, authors, recurring sounds and phrases |
| `server_status` | What is configured and what the library holds |

`outlier_score` is a post's reach divided by its baseline: the author's own median when three or
more of their posts are in the set, otherwise the set's median for that platform. Reach is views
where the platform exposes them, otherwise total engagements.

## How video understanding works

- **Transcript**: TikTok subtitle tracks and Instagram's reel transcript add-on are used when
  available. Otherwise the video is downloaded and transcribed by local
  [faster-whisper](https://github.com/SYSTRAN/faster-whisper) (`uv sync --extra whisper`) or an
  OpenAI-compatible endpoint (`SOCIAL_MCP_STT_API_KEY`). With neither configured, videos without
  platform captions return no transcript and say why.
- **Frames**: the video is downloaded (scraper CDN link or `yt-dlp`) and sampled with ffmpeg,
  densely in the first 2.5 seconds, then evenly. Frames go back to the agent as images.

## Cost

Every fetch is an Apify actor run, billed by Apify per result (roughly $1.50-$2 per 1,000 posts for
the TikTok and Instagram scrapers at the time of writing; check each actor's pricing page). To keep
spend down the server caches identical calls for 12 hours, caps each call at 100 results, and keeps
everything in a local SQLite library that `search_library` and `analyze_posts` read for free.
`find_niche_content` starts one run per platform x keyword/hashtag plus one per account.

Paid extras used only on demand: Instagram transcripts (`get_transcript` / `watch_video` on a reel)
are a per-audio-minute add-on of `apify/instagram-reel-scraper`.

## Platform notes

- **TikTok**: fullest data (views, likes, comments, shares, saves, follower counts, sound, subtitles).
- **Instagram**: follower counts are not in post results; call `get_profile` once for an account and
  its posts pick the number up. Hidden like counts are reported as absent, not zero.
- **LinkedIn**: no view counts and no follower counts are exposed, so reach is engagements.
  `get_profile` returns name and headline only. A post URL not yet in the library is resolved by
  scanning the author's 50 most recent posts, so it works for `linkedin.com/posts/<author>_...-activity-<id>` links.

Scrapers used (each replaceable with `SOCIAL_MCP_ACTOR_*` env vars, see `src/social_mcp/config.py`):
`clockworks/tiktok-scraper`, `clockworks/tiktok-comments-scraper`, `apify/instagram-scraper`,
`apify/instagram-hashtag-scraper`, `apify/instagram-reel-scraper`, `harvestapi/linkedin-post-search`,
`harvestapi/linkedin-profile-posts`, `harvestapi/linkedin-post-comments`.

This reads public content through third-party scrapers. Whether that fits each platform's terms and
your jurisdiction's rules for your use is yours to check.

## Development

```bash
uv run pytest
```

Tests drive the real MCP server through an in-memory client with the Apify HTTP API replaced by a
fake that returns the sample items published on each actor's page. Layout: `providers/` (one adapter
per platform) -> `service.py` (use cases) -> `server.py` (MCP tools); `store.py` is the SQLite
library, `analysis.py` the statistics, `media.py` / `transcribe.py` the video pipeline.
