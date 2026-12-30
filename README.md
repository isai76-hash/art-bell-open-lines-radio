# KNYE 640 AM — Art Bell Open Lines & Ghost to Ghost

Public Podcast Addict RSS feeds (plus optional self-hosted live Icecast stream server and web player) playing **strictly** Art Bell **Open Lines** and **Ghost to Ghost AM** broadcasts pulled directly from [archive.org](https://archive.org).

## Podcast Addict — Public HTTPS RSS Feeds (Works on Wi-Fi or Cellular)

Open **Podcast Addict** → tap **`+`** → **RSS feed** → paste any URL below:

| Feed | Shows | Public HTTPS URL |
| --- | --- | --- |
| **All Shows (Open Lines + Ghost to Ghost)** | 127 | `https://isai76-hash.github.io/art-bell-open-lines-radio/feed.xml` |
| **Open Lines ONLY** | 104 | `https://isai76-hash.github.io/art-bell-open-lines-radio/feed-open-lines.xml` |
| **Ghost to Ghost AM ONLY** | 23 | `https://isai76-hash.github.io/art-bell-open-lines-radio/feed-ghost-to-ghost.xml` |

*(Raw GitHub fallback URLs also work identically: `https://raw.githubusercontent.com/isai76-hash/art-bell-open-lines-radio/main/feed.xml`)*

- **127 verified full-length broadcasts (354.1 hours)** from 1993–2016 (*Coast to Coast AM*, *Dark Matter*, and *Midnight in the Desert*).
- **51 non-qualifying files automatically blocked** (guest-interview hybrids, partials, hour-1 excerpts, news specials, and duplicates).
- Every episode streams/downloads straight from `archive.org`.

## Web Player

Live browser player: `https://isai76-hash.github.io/art-bell-open-lines-radio/`

## Optional: 24/7 Live Radio Stream Server (Icecast-Compatible)

If you also want a continuous live `/stream` endpoint with ICY `StreamTitle` metadata:

```bash
python3 stream_server.py --host 0.0.0.0 --port 8000
```

Or with Docker + `ffmpeg` (constant-bitrate `64 kbps` MP3 transitions):

```bash
docker compose up -d
```

Then in **Podcast Addict**: **`+`** → **Radio** → **Custom URL** → `http://<YOUR-HOST>:8000/stream` (or `/stream/open-lines`, `/stream/ghost-to-ghost`).

## Rebuilding Catalog & Feeds

```bash
python3 build_catalog.py
python3 generate_feeds.py https://isai76-hash.github.io/art-bell-open-lines-radio
```
