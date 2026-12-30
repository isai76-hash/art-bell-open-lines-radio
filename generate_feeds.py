#!/usr/bin/env python3
"""Generate Podcast Addict compatible RSS 2.0 feeds and M3U/PLS radio playlists
from the verified Open Lines & Ghost to Ghost catalog.json."""

import email.utils
import json
import os
import sys
from datetime import datetime, timezone
from xml.sax.saxutils import escape

OUT_DIR = os.path.dirname(os.path.abspath(__file__))


def format_rfc2822(date_str):
    try:
        dt = datetime.strptime(date_str, "%Y-%m-%d").replace(
            hour=6, minute=0, second=0, tzinfo=timezone.utc
        )
    except ValueError:
        dt = datetime.now(timezone.utc)
    return email.utils.format_datetime(dt)


def format_itunes_duration(seconds):
    s = max(0, int(seconds or 0))
    h, rem = divmod(s, 3600)
    m, sec = divmod(rem, 60)
    return f"{h:02d}:{m:02d}:{sec:02d}"


def build_rss(shows, title, description, filename, base_url=None):
    link = f"{base_url.rstrip('/')}/{filename}" if base_url else "https://archive.org"
    now_rfc = email.utils.format_datetime(datetime.now(timezone.utc))
    items_xml = []
    # Newest first is friendlier for podcast apps
    for s in sorted(shows, key=lambda x: (x["date"], x["id"]), reverse=True):
        item_title = escape(f"{s['date']} — {s['title']}")
        cat_label = "Ghost to Ghost" if s["category"] == "ghost-to-ghost" else "Open Lines"
        tags = ", ".join(s.get("tags", []))
        summary = escape(
            f"{cat_label} · {s['era']} · Verified full-length broadcast from archive.org"
            + (f" · Topics: {tags}" if tags else "")
        )
        enclosure_url = escape(s["url"], {'"': "&quot;"})
        details_url = escape(s.get("detailsUrl") or f"https://archive.org/details/{s['archiveId']}")
        length = int(s.get("sizeBytes") or 0)
        guid = escape(f"knye-{s['id']}")
        items_xml.append(
            f"""    <item>
      <title>{item_title}</title>
      <description>{summary}</description>
      <itunes:summary>{summary}</itunes:summary>
      <link>{details_url}</link>
      <guid isPermaLink="false">{guid}</guid>
      <pubDate>{format_rfc2822(s['date'])}</pubDate>
      <enclosure url="{enclosure_url}" length="{length}" type="audio/mpeg" />
      <itunes:duration>{format_itunes_duration(s.get('duration', 0))}</itunes:duration>
      <itunes:author>Art Bell</itunes:author>
      <itunes:episodeType>full</itunes:episodeType>
      <category>{escape(cat_label)}</category>
    </item>"""
        )

    self_tag = (
        f'\n    <atom:link href="{escape(link, {chr(34): "&quot;"})}" rel="self" type="application/rss+xml" />'
        if base_url
        else ""
    )
    image_tags = ""
    if base_url:
        cover_url = escape(f"{base_url.rstrip('/')}/assets/cover.jpg", {chr(34): "&quot;"})
        image_tags = (
            f'\n    <itunes:image href="{cover_url}" />'
            f"\n    <image>"
            f"\n      <url>{cover_url}</url>"
            f"\n      <title>{escape(title)}</title>"
            f"\n      <link>{escape(link)}</link>"
            f"\n    </image>"
        )
    rss = f"""<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
     xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>{escape(title)}</title>
    <link>{escape(link)}</link>
    <description>{escape(description)}</description>
    <language>en-us</language>
    <lastBuildDate>{now_rfc}</lastBuildDate>
    <itunes:author>Art Bell (Archived on archive.org)</itunes:author>
    <itunes:summary>{escape(description)}</itunes:summary>
    <itunes:explicit>no</itunes:explicit>
    <itunes:category text="Leisure" />{self_tag}{image_tags}
{chr(10).join(items_xml)}
  </channel>
</rss>
"""
    path = os.path.join(OUT_DIR, filename)
    with open(path, "w", encoding="utf-8") as f:
        f.write(rss)
    return path


def build_playlists(base_url="http://YOUR-HOST:8000"):
    base = base_url.rstrip("/")
    m3u = f"""#EXTM3U
#EXTINF:-1,KNYE 640 AM — Art Bell All Open Lines & Ghost to Ghost (24/7 Live)
{base}/stream
#EXTINF:-1,KNYE 720 AM — Art Bell Open Lines ONLY (24/7 Live)
{base}/stream/open-lines
#EXTINF:-1,KNYE 1031 AM — Art Bell Ghost to Ghost ONLY (24/7 Live)
{base}/stream/ghost-to-ghost
#EXTINF:-1,KNYE 840 AM — Art Bell Classic '93-'99 (24/7 Live)
{base}/stream/classic
#EXTINF:-1,KNYE 910 AM — Art Bell Midnight in the Desert (24/7 Live)
{base}/stream/mitd
"""
    pls = f"""[playlist]
NumberOfEntries=3
File1={base}/stream
Title1=KNYE 640 AM - Art Bell Open Lines & Ghost to Ghost (24/7 Live)
Length1=-1
File2={base}/stream/open-lines
Title2=KNYE 720 AM - Art Bell Open Lines ONLY (24/7 Live)
Length2=-1
File3={base}/stream/ghost-to-ghost
Title3=KNYE 1031 AM - Art Bell Ghost to Ghost ONLY (24/7 Live)
Length3=-1
Version=2
"""
    with open(os.path.join(OUT_DIR, "knye-640.m3u"), "w", encoding="utf-8") as f:
        f.write(m3u)
    with open(os.path.join(OUT_DIR, "knye-640.pls"), "w", encoding="utf-8") as f:
        f.write(pls)


def write_direct_m3u(shows, filename):
    lines = ["#EXTM3U"]
    for s in sorted(shows, key=lambda x: (x["date"], x["id"]), reverse=True):
        dur = int(s.get("duration") or -1)
        lines.append(f"#EXTINF:{dur},Art Bell - {s['date']} - {s['title']}")
        lines.append(s["url"])
    with open(os.path.join(OUT_DIR, filename), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")


def main():
    base_url = sys.argv[1] if len(sys.argv) > 1 else None
    with open(os.path.join(OUT_DIR, "catalog.json"), "r", encoding="utf-8") as f:
        catalog = json.load(f)

    shows = catalog["shows"]
    ol = [s for s in shows if s["category"] == "open-lines"]
    g2g = [s for s in shows if s["category"] == "ghost-to-ghost"]

    build_rss(
        shows,
        "KNYE 640 AM — Art Bell Open Lines & Ghost to Ghost",
        "Strictly Art Bell Open Lines and Ghost to Ghost AM broadcasts streamed directly from archive.org.",
        "feed.xml",
        base_url,
    )
    build_rss(
        ol,
        "KNYE 720 AM — Art Bell Open Lines Only",
        "Full-length Art Bell Open Lines broadcasts only, pulled from archive.org.",
        "feed-open-lines.xml",
        base_url,
    )
    build_rss(
        g2g,
        "KNYE 1031 AM — Art Bell Ghost to Ghost AM",
        "Art Bell Ghost to Ghost Halloween and ghost story specials only, pulled from archive.org.",
        "feed-ghost-to-ghost.xml",
        base_url,
    )
    build_playlists(base_url or "http://YOUR-HOST:8000")
    write_direct_m3u(shows, "playlist-all.m3u")
    write_direct_m3u(ol, "playlist-open-lines.m3u")
    write_direct_m3u(g2g, "playlist-ghost-to-ghost.m3u")

    print(
        f"Generated feed.xml ({len(shows)} episodes), "
        f"feed-open-lines.xml ({len(ol)}), "
        f"feed-ghost-to-ghost.xml ({len(g2g)}), "
        f"and direct archive.org M3U playlists."
    )


if __name__ == "__main__":
    main()
