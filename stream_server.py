#!/usr/bin/env python3
"""
KNYE 640 AM — Icecast/Shoutcast-compatible 24/7 HTTP MP3 streaming radio server.

Plays STRICTLY verified Art Bell Open Lines & Ghost to Ghost broadcasts pulled
live from archive.org (no local MP3 storage needed).

Endpoints:
  /stream                  All shows (Open Lines + Ghost to Ghost)
  /stream/open-lines       Open Lines ONLY
  /stream/ghost-to-ghost   Ghost to Ghost ONLY
  /stream/classic          1993–1999 Coast to Coast AM Open Lines & Ghost to Ghost
  /stream/mitd             2013–2016 Dark Matter / Midnight in the Desert
  /station.m3u             Dynamic M3U radio playlist (works in Podcast Addict / VLC)
  /station.pls             Dynamic PLS radio playlist
  /feed.xml                Podcast RSS 2.0 feed (All shows)
  /feed-open-lines.xml     Podcast RSS 2.0 feed (Open Lines only)
  /feed-ghost-to-ghost.xml Podcast RSS 2.0 feed (Ghost to Ghost only)
  /now-playing.json        Live JSON station schedule & current show metadata
  /health                  Health check

Usage:
  python3 stream_server.py --host 0.0.0.0 --port 8000
  python3 stream_server.py --host 0.0.0.0 --port 8000 --transcode   # requires ffmpeg
"""

import argparse
import hashlib
import json
import os
import random
import shutil
import subprocess
import sys
import time
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

APP_DIR = os.path.dirname(os.path.abspath(__file__))
ICY_METAINT = 16000
READ_CHUNK = 4096
PREBUFFER_SECONDS = 8.0

CHANNEL_DEFS = {
    "all": {
        "name": "KNYE 640 AM - Art Bell Open Lines & Ghost to Ghost",
        "genre": "Talk / Paranormal / Open Lines",
        "filter": lambda s: True,
    },
    "open-lines": {
        "name": "KNYE 720 AM - Art Bell Open Lines ONLY",
        "genre": "Talk / Open Lines",
        "filter": lambda s: s["category"] == "open-lines",
    },
    "ghost-to-ghost": {
        "name": "KNYE 1031 AM - Art Bell Ghost to Ghost ONLY",
        "genre": "Talk / Ghost Stories",
        "filter": lambda s: s["category"] == "ghost-to-ghost",
    },
    "classic": {
        "name": "KNYE 840 AM - Art Bell Classic 93-99",
        "genre": "Talk / Classic Radio",
        "filter": lambda s: s["year"] <= 1999,
    },
    "mitd": {
        "name": "KNYE 910 AM - Art Bell Midnight in the Desert",
        "genre": "Talk / Open Lines",
        "filter": lambda s: s["year"] >= 2013,
    },
}


def build_rotations(shows):
    rotations = {}
    for ch_id, cfg in CHANNEL_DEFS.items():
        subset = [s for s in shows if cfg["filter"](s)]
        seed = int.from_bytes(
            hashlib.sha256(f"KNYE-{ch_id}-1997".encode()).digest()[:8], "big"
        )
        rng = random.Random(seed)
        shuffled = list(subset)
        rng.shuffle(shuffled)
        cursor = 0
        entries = []
        for s in shuffled:
            dur = max(60, int(s.get("duration") or 9600))
            entries.append({"show": s, "start": cursor, "duration": dur})
            cursor += dur
        rotations[ch_id] = {"entries": entries, "total": cursor}
    return rotations


def get_live_slot(rotations, ch_id):
    rot = rotations[ch_id]
    entries = rot["entries"]
    if not entries or rot["total"] <= 0:
        return None
    pos = int(time.time()) % rot["total"]
    for idx, entry in enumerate(entries):
        if entry["start"] <= pos < entry["start"] + entry["duration"]:
            return {
                "index": idx,
                "show": entry["show"],
                "offset_sec": pos - entry["start"],
                "duration": entry["duration"],
                "next_show": entries[(idx + 1) % len(entries)]["show"],
            }
    return {
        "index": 0,
        "show": entries[0]["show"],
        "offset_sec": 0,
        "duration": entries[0]["duration"],
        "next_show": entries[1 % len(entries)]["show"],
    }


def build_icy_metadata_block(title):
    clean = title.replace("'", "`").replace(";", ",").strip()
    payload = f"StreamTitle='{clean}';".encode("utf-8", errors="replace")
    # ICY spec caps payload length at 16 * 255 = 4080 bytes
    payload = payload[:4080]
    padded_len = ((len(payload) + 15) // 16) * 16
    if padded_len == 0:
        return b"\x00"
    length_byte = padded_len // 16
    return bytes([length_byte]) + payload.ljust(padded_len, b"\x00")


class IcyWriter:
    """Writes raw MP3 bytes and interleaves ICY metadata blocks if requested."""

    def __init__(self, wfile, want_icy=False):
        self.wfile = wfile
        self.want_icy = want_icy
        self.bytes_since_meta = 0
        self.current_title = "KNYE 640 AM"
        self.last_sent_title = None

    def set_title(self, title):
        self.current_title = title

    def write(self, data):
        if not data:
            return
        if not self.want_icy:
            self.wfile.write(data)
            self.wfile.flush()
            return

        mv = memoryview(data)
        pos = 0
        n = len(mv)
        while pos < n:
            remain = ICY_METAINT - self.bytes_since_meta
            take = min(remain, n - pos)
            self.wfile.write(mv[pos : pos + take])
            pos += take
            self.bytes_since_meta += take
            if self.bytes_since_meta >= ICY_METAINT:
                if self.current_title != self.last_sent_title:
                    self.wfile.write(build_icy_metadata_block(self.current_title))
                    self.last_sent_title = self.current_title
                else:
                    self.wfile.write(b"\x00")
                self.bytes_since_meta = 0
        self.wfile.flush()


class RadioHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.0"
    server_version = "KNYE-Radio/1.0"

    # Injected by main()
    catalog = None
    rotations = None
    use_transcode = False
    bitrate_kbps = 64

    def log_message(self, fmt, *args):
        ts = time.strftime("%H:%M:%S")
        sys.stderr.write(f"[{ts}] {self.client_address[0]} {fmt % args}\n")

    def _send_bytes(self, body, content_type, status=200):
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.end_headers()
        self.wfile.write(body)

    def _channel_from_path(self, path):
        p = path.split("?", 1)[0].rstrip("/")
        if p in ("/stream", "/stream.mp3", "/radio", "/radio.mp3"):
            return "all"
        if p.startswith("/stream/"):
            slug = p[len("/stream/") :].replace(".mp3", "")
            if slug in CHANNEL_DEFS:
                return slug
        return None

    def do_HEAD(self):
        ch_id = self._channel_from_path(self.path)
        if ch_id:
            cfg = CHANNEL_DEFS[ch_id]
            self.send_response(200)
            self.send_header("Content-Type", "audio/mpeg")
            self.send_header("icy-name", cfg["name"])
            self.send_header("icy-genre", cfg["genre"])
            self.send_header("icy-pub", "0")
            self.send_header("Cache-Control", "no-cache, no-store")
            self.send_header("Connection", "close")
            self.end_headers()
            return
        self.send_response(404)
        self.end_headers()

    def do_GET(self):
        path = self.path.split("?", 1)[0]

        if path == "/health":
            self._send_bytes(b'{"ok":true}\n', "application/json")
            return

        if path == "/now-playing.json":
            payload = {"generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()), "channels": {}}
            for ch_id in CHANNEL_DEFS:
                slot = get_live_slot(self.rotations, ch_id)
                if slot:
                    payload["channels"][ch_id] = {
                        "name": CHANNEL_DEFS[ch_id]["name"],
                        "show": slot["show"],
                        "offsetSeconds": slot["offset_sec"],
                        "nextShow": slot["next_show"],
                    }
            self._send_bytes(json.dumps(payload, indent=2).encode("utf-8"), "application/json")
            return

        if path in ("/station.m3u", "/knye-640.m3u"):
            host = self.headers.get("Host", "localhost:8000")
            scheme = self.headers.get("X-Forwarded-Proto", "http")
            base = f"{scheme}://{host}"
            body = (
                "#EXTM3U\n"
                f"#EXTINF:-1,KNYE 640 AM — Art Bell All Open Lines & Ghost to Ghost\n{base}/stream\n"
                f"#EXTINF:-1,KNYE 720 AM — Art Bell Open Lines ONLY\n{base}/stream/open-lines\n"
                f"#EXTINF:-1,KNYE 1031 AM — Art Bell Ghost to Ghost ONLY\n{base}/stream/ghost-to-ghost\n"
                f"#EXTINF:-1,KNYE 840 AM — Art Bell Classic 93-99\n{base}/stream/classic\n"
                f"#EXTINF:-1,KNYE 910 AM — Art Bell Midnight in the Desert\n{base}/stream/mitd\n"
            ).encode("utf-8")
            self._send_bytes(body, "audio/x-mpegurl; charset=utf-8")
            return

        if path in ("/station.pls", "/knye-640.pls"):
            host = self.headers.get("Host", "localhost:8000")
            scheme = self.headers.get("X-Forwarded-Proto", "http")
            base = f"{scheme}://{host}"
            body = (
                "[playlist]\nNumberOfEntries=3\n"
                f"File1={base}/stream\nTitle1=KNYE 640 AM - Open Lines & Ghost to Ghost\nLength1=-1\n"
                f"File2={base}/stream/open-lines\nTitle2=KNYE 720 AM - Open Lines ONLY\nLength2=-1\n"
                f"File3={base}/stream/ghost-to-ghost\nTitle3=KNYE 1031 AM - Ghost to Ghost ONLY\nLength3=-1\n"
                "Version=2\n"
            ).encode("utf-8")
            self._send_bytes(body, "audio/x-scpls; charset=utf-8")
            return

        if path in ("/feed.xml", "/feed-open-lines.xml", "/feed-ghost-to-ghost.xml"):
            fpath = os.path.join(APP_DIR, path.lstrip("/"))
            if os.path.exists(fpath):
                with open(fpath, "rb") as f:
                    self._send_bytes(f.read(), "application/rss+xml; charset=utf-8")
                return

        ch_id = self._channel_from_path(path)
        if ch_id:
            self._serve_live_stream(ch_id)
            return

        if path in ("/", "/index.html"):
            host = self.headers.get("Host", "localhost:8000")
            scheme = self.headers.get("X-Forwarded-Proto", "http")
            base = f"{scheme}://{host}"
            text = (
                "KNYE 640 AM — Art Bell Open Lines & Ghost to Ghost Streaming Radio Server\n"
                "=========================================================================\n\n"
                f"Live Radio Stream (Podcast Addict -> Add Radio -> Custom URL):\n"
                f"  All Shows:      {base}/stream\n"
                f"  Open Lines:     {base}/stream/open-lines\n"
                f"  Ghost to Ghost: {base}/stream/ghost-to-ghost\n"
                f"  Classic 93-99:  {base}/stream/classic\n"
                f"  MITD 2013-2016: {base}/stream/mitd\n\n"
                f"Podcast RSS Feeds (Podcast Addict -> Add Podcast -> RSS Feed):\n"
                f"  All Shows:      {base}/feed.xml\n"
                f"  Open Lines:     {base}/feed-open-lines.xml\n"
                f"  Ghost to Ghost: {base}/feed-ghost-to-ghost.xml\n\n"
                f"Playlist Files:   {base}/station.m3u | {base}/station.pls\n"
                f"Now Playing JSON: {base}/now-playing.json\n"
            )
            self._send_bytes(text.encode("utf-8"), "text/plain; charset=utf-8")
            return

        self._send_bytes(b"Not found\n", "text/plain", status=404)

    def _serve_live_stream(self, ch_id):
        cfg = CHANNEL_DEFS[ch_id]
        want_icy = self.headers.get("Icy-MetaData", "0").strip() == "1"
        host = self.headers.get("Host", "localhost:8000")
        scheme = self.headers.get("X-Forwarded-Proto", "http")

        self.send_response(200)
        self.send_header("Content-Type", "audio/mpeg")
        self.send_header("icy-name", cfg["name"])
        self.send_header("icy-genre", cfg["genre"])
        self.send_header("icy-url", f"{scheme}://{host}/")
        self.send_header("icy-pub", "0")
        self.send_header("icy-br", str(self.bitrate_kbps))
        if want_icy:
            self.send_header("icy-metaint", str(ICY_METAINT))
        self.send_header("Cache-Control", "no-cache, no-store, must-revalidate")
        self.send_header("Pragma", "no-cache")
        self.send_header("X-Accel-Buffering", "no")
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Connection", "close")
        self.end_headers()

        writer = IcyWriter(self.wfile, want_icy=want_icy)
        slot = get_live_slot(self.rotations, ch_id)
        if not slot:
            return
        idx = slot["index"]
        offset_sec = slot["offset_sec"]
        entries = self.rotations[ch_id]["entries"]

        while True:
            show = entries[idx]["show"]
            title = f"{show['title']} ({show['date']})"
            writer.set_title(title)
            sys.stderr.write(
                f"  -> [{ch_id}] Streaming '{title}' starting at {offset_sec}s\n"
            )
            try:
                if self.use_transcode and shutil.which("ffmpeg"):
                    self._pipe_ffmpeg(show, offset_sec, writer)
                else:
                    self._pipe_direct_range(show, offset_sec, writer)
            except (BrokenPipeError, ConnectionResetError, OSError):
                return
            except Exception as exc:
                sys.stderr.write(f"  ! [{ch_id}] Upstream error for {show['id']}: {exc}\n")
                time.sleep(1)

            idx = (idx + 1) % len(entries)
            offset_sec = 0

    def _pipe_ffmpeg(self, show, offset_sec, writer):
        cmd = [
            "ffmpeg",
            "-hide_banner",
            "-loglevel",
            "error",
            "-re",
        ]
        if offset_sec > 0:
            cmd += ["-ss", str(int(offset_sec))]
        cmd += [
            "-i",
            show["url"],
            "-vn",
            "-c:a",
            "libmp3lame",
            "-b:a",
            f"{self.bitrate_kbps}k",
            "-ar",
            "44100",
            "-ac",
            "1",
            "-f",
            "mp3",
            "pipe:1",
        ]
        proc = subprocess.Popen(cmd, stdout=subprocess.PIPE)
        try:
            while True:
                chunk = proc.stdout.read(READ_CHUNK)
                if not chunk:
                    break
                writer.write(chunk)
        finally:
            proc.kill()
            proc.wait(timeout=5)

    @staticmethod
    def _find_mp3_sync(buf):
        """Return index of first plausible MPEG audio frame sync header, or 0."""
        limit = len(buf) - 3
        for i in range(limit):
            if buf[i] == 0xFF and (buf[i + 1] & 0xE0) == 0xE0:
                version_bits = (buf[i + 1] >> 3) & 0x03
                layer_bits = (buf[i + 1] >> 1) & 0x03
                bitrate_idx = (buf[i + 2] >> 4) & 0x0F
                samplerate_idx = (buf[i + 2] >> 2) & 0x03
                # Valid MPEG version (!= 01), Layer III (01), bitrate (!= 0000, 1111), sample rate (!= 11)
                if version_bits != 1 and layer_bits == 1 and 0 < bitrate_idx < 15 and samplerate_idx != 3:
                    return i
        return 0

    def _pipe_direct_range(self, show, offset_sec, writer):
        size_bytes = int(show.get("sizeBytes") or 0)
        duration = max(1, int(show.get("duration") or 1))
        bytes_per_sec = max(4000.0, size_bytes / duration) if size_bytes > 0 else 8000.0

        # Estimate start byte for mid-show live drop-in (safe against ID3 headers)
        start_byte = 0
        if size_bytes > 0 and 0 < offset_sec < duration - 30:
            start_byte = int((offset_sec / duration) * size_bytes)
            start_byte = max(0, min(start_byte, size_bytes - 65536))

        headers = {"User-Agent": "KNYE-640-AM-Radio/1.0"}
        if start_byte > 0:
            headers["Range"] = f"bytes={start_byte}-"

        req = urllib.request.Request(show["url"], headers=headers)
        with urllib.request.urlopen(req, timeout=25) as resp:
            total_sent = 0
            start_wall = time.monotonic()
            synced = start_byte == 0
            while True:
                chunk = resp.read(READ_CHUNK)
                if not chunk:
                    break
                if not synced:
                    offset = self._find_mp3_sync(chunk)
                    chunk = chunk[offset:]
                    synced = True
                writer.write(chunk)
                total_sent += len(chunk)
                # Pace stream to real-time after initial instant prebuffer burst
                expected_elapsed = (total_sent / bytes_per_sec) - PREBUFFER_SECONDS
                if expected_elapsed > 0:
                    actual_elapsed = time.monotonic() - start_wall
                    sleep_for = expected_elapsed - actual_elapsed
                    if sleep_for > 0:
                        time.sleep(min(sleep_for, 1.5))


def main():
    default_port = int(os.environ.get("PORT", "8000"))
    default_transcode = os.environ.get("TRANSCODE", "0").lower() in ("1", "true", "yes")
    parser = argparse.ArgumentParser(description="KNYE 640 AM Icecast-compatible streaming radio server")
    parser.add_argument("--host", default="0.0.0.0", help="Bind host (default: 0.0.0.0)")
    parser.add_argument("--port", type=int, default=default_port, help="Bind port (default: $PORT or 8000)")
    parser.add_argument("--transcode", action="store_true", default=default_transcode, help="Re-encode via ffmpeg for seamless constant-bitrate transitions")
    parser.add_argument("--bitrate", type=int, default=int(os.environ.get("BITRATE", "64")), help="Bitrate in kbps when using --transcode (default: 64)")
    args = parser.parse_args()

    catalog_path = os.path.join(APP_DIR, "catalog.json")
    with open(catalog_path, "r", encoding="utf-8") as f:
        catalog = json.load(f)

    if args.transcode and not shutil.which("ffmpeg"):
        print("Warning: --transcode requested but ffmpeg not found; falling back to direct MP3 pass-through.", file=sys.stderr)
        args.transcode = False

    RadioHandler.catalog = catalog
    RadioHandler.rotations = build_rotations(catalog["shows"])
    RadioHandler.use_transcode = args.transcode
    RadioHandler.bitrate_kbps = args.bitrate

    server = ThreadingHTTPServer((args.host, args.port), RadioHandler)
    mode = f"ffmpeg {args.bitrate}k CBR transcode" if args.transcode else "direct archive.org MP3 pass-through (zero transcode)"
    print(f"KNYE 640 AM Radio Server listening on http://{args.host}:{args.port}")
    print(f"Mode: {mode} | Shows: {len(catalog['shows'])} (Open Lines & Ghost to Ghost ONLY)")
    print("Podcast Addict Live Stream URL: http://<YOUR-IP-OR-DOMAIN>:%d/stream" % args.port)
    print("Podcast Addict RSS Feed URL:    http://<YOUR-IP-OR-DOMAIN>:%d/feed.xml" % args.port)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down KNYE 640 AM.")


if __name__ == "__main__":
    main()
