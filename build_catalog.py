#!/usr/bin/env python3
"""Fetch, strictly filter, deduplicate, and verify Art Bell Open Lines & Ghost to Ghost shows from archive.org."""

import json
import os
import re
import urllib.parse
import urllib.request
from datetime import datetime, timezone

COLLECTIONS = [
    ("coast-to-coast-am-with-art-bell-ghost-to-ghost", 1),
    ("coast-to-coast-am-w-art-bell-open-lines-collection", 2),
    ("Art-Bell_Midnight_In_the_Desert", 3),
    ("ultimate-ultimate-art-bell-collection", 4),
    ("GhosttoGhost2of3", 5),
    ("AllGhosttoGhost3of3", 6),
]

EXCLUDE_PATTERNS = [
    r"\bpartial\b",
    r"\bh1 only\b",
    r"hour\s*1\s*&\s*2",
    r"\(hour 1\)",
    r"september 11, 2001 show",
    r"farewell show",
    r"retirement announcement",
    r"show ends early",
    r"christmas eve",
    r"hoagland",
    r"shostak",
    r"roy spencer",
    r"rick strassman",
    r"michael lynch",
    r"brian o'?leary",
    r"alan keyes",
    r"tom kasmer",
    r"brian alexander",
    r"hector armstrong",
    r"peter davenport",
    r"jim dilettoso",
    r"stan deyo",
    r"martin caidin",
    r"sarah james",
    r"randy eaton",
    r"nick pope",
    r"linda howe",
    r"moulton howe",
    r"timothy o'?reilly",
    r"ed dames",
    r"ray crowe",
    r"david anderson",
    r"charles watson",
    r"ghost phenomenon",
    r"paris attacks",
    r"san bernardino",
    r"react to 911",
    r"to war or not",
    r"terrorism",
    r"coming gas crisis",
    r"news,\s*commentary",
]

# Known clean display titles for iconic episodes whose filenames have typos/mess
TITLE_OVERRIDES = {
    "1993-10-30-ghost-to-ghost": "Ghost to Ghost AM (1993)",
    "1994-05-24-open-lines": "Open Lines — Angels & Bizarre Stories",
    "1994-10-28-ghost-to-ghost": "Ghost to Ghost AM (1994)",
    "1995-06-16-open-lines": "Open Lines — Art Turns 50",
    "1995-10-30-ghost-to-ghost": "Ghost to Ghost AM (1995)",
    "1996-03-06-open-lines": "Open Lines — Sheep Cloning, Assisted Suicide & Truth or Trash",
    "1996-07-05-open-lines": "Open Lines — Art's UFO Parts",
    "1996-10-30-ghost-to-ghost": "Ghost to Ghost AM (1996)",
    "1997-10-30-ghost-to-ghost": "Ghost to Ghost AM (1997, Night 1)",
    "1997-10-31-ghost-to-ghost": "Ghost to Ghost AM (1997, Night 2)",
    "1998-10-31-ghost-to-ghost": "Ghost to Ghost AM (1998 Halloween)",
    "1998-11-27-ghost-to-ghost": "Ghost to Ghost — Open Lines",
    "1999-06-10-ghost-to-ghost": "Ghost to Ghost — Open Lines",
    "1999-10-31-ghost-to-ghost": "Ghost to Ghost AM (1999 Halloween)",
    "2000-02-23-ghost-to-ghost": "Ghost to Ghost AM (February Edition)",
    "2000-04-25-ghost-to-ghost": "Ghost to Ghost — Open Lines",
    "2001-02-28-ghost-to-ghost": "Ghost to Ghost Stories",
    "2001-04-13-ghost-to-ghost": "Ghost to Ghost — Friday the 13th Ghost Tales",
    "2001-10-31-ghost-to-ghost": "Ghost to Ghost AM (2001 Halloween)",
    "2002-02-24-open-lines": "Open Lines — Monsters & Demonic Attacks",
    "2003-10-31-ghost-to-ghost": "Ghost to Ghost AM (2003 Halloween)",
    "2004-10-31-ghost-to-ghost": "Ghost to Ghost AM (2004 Halloween)",
    "2005-10-31-ghost-to-ghost": "Ghost to Ghost AM (2005 Halloween)",
    "2006-10-31-ghost-to-ghost": "Ghost to Ghost AM (2006 Halloween)",
    "2007-10-31-ghost-to-ghost": "Ghost to Ghost AM (2007 Halloween)",
    "2010-10-31-ghost-to-ghost": "Ghost to Ghost AM (2010 Halloween)",
    "2013-10-31-ghost-to-ghost": "Spooky Matter — Ghost to Ghost Halloween Special",
    "2015-10-30-ghost-to-ghost": "Ghost to Ghost — Halloween Special: Dead Air",
    "1997-08-29-open-lines": "Best of Open Lines (Mel's Hole, Area 51 Pilot & More)",
    "1997-09-11-open-lines": "Open Lines — Area 51 Employees Call-In",
    "1998-06-02-open-lines": "Open Lines — Antichrist Hotline",
    "1998-07-29-open-lines": "Open Lines — Time Traveler Line",
    "1999-10-20-open-lines": "Open Lines — Secret Societies Hotline",
}


def parse_duration(val):
    if val is None:
        return 0
    s = str(val).strip()
    if ":" in s:
        parts = [float(p) for p in s.split(":")]
        if len(parts) == 3:
            return round(parts[0] * 3600 + parts[1] * 60 + parts[2])
        if len(parts) == 2:
            return round(parts[0] * 60 + parts[1])
    try:
        return round(float(s))
    except ValueError:
        return 0


def extract_date(filename):
    m = re.search(r"(19\d\d|20\d\d)[-_.](\d{1,2})[-_.](\d{1,2})", filename)
    if not m:
        return None
    y, mo, da = int(m.group(1)), int(m.group(2)), int(m.group(3))
    # Fix archive typo: 1999-9-31 and 2010-9-31 are Halloween (Oct 31)
    if mo == 9 and da == 31:
        mo = 10
    mo = min(12, max(1, mo))
    da = min(31, max(1, da))
    return f"{y:04d}-{mo:02d}-{da:02d}"


def clean_title(filename):
    name = re.sub(r"\.mp3$", "", filename, flags=re.I)
    name = re.sub(r"^(19\d\d|20\d\d)[-_.\s]*(\d{1,2})[-_.\s]*(\d{1,2})\s*[-–—]?\s*", "", name)
    name = re.sub(r"Coast to Coast AM with Art Bell\s*[-–—]?\s*", "", name, flags=re.I)
    name = re.sub(r"Dark Matter with Art Bell\s*[-–—]?\s*", "", name, flags=re.I)
    name = re.sub(r"Art Bell MITD\s*[-–—]?\s*", "", name, flags=re.I)
    name = re.sub(r"Art Bell\s*[-–—]?\s*", "", name, flags=re.I)
    name = name.replace("_", " ")
    if name.count("-") > 3 and name.count(" ") < 3:
        name = name.replace("-", " ")
    name = re.sub(r"^[\s\-–—]+|[\s\-–—]+$", "", name)
    name = re.sub(r"\s*-\s*-\s*", " — ", name)
    name = re.sub(r"\s+-\s+", " — ", name)
    name = re.sub(r"\s{2,}", " ", name)
    name = re.sub(r"Arts\s+Final", "Art's Final", name)
    name = re.sub(r"Arts\s+UFO", "Art's UFO", name)
    return name.strip() or "Open Lines"


def detect_era(filename, date_str):
    nl = filename.lower()
    if "mitd" in nl or date_str >= "2015-01-01":
        return "Midnight in the Desert"
    if "dark matter" in nl or "spookymatter" in nl or date_str.startswith("2013"):
        return "Dark Matter"
    return "Coast to Coast AM"


def is_ghost(nl):
    return any(
        k in nl
        for k in (
            "ghost to ghost",
            "ghost-to-ghost",
            "ghost_to_ghost",
            "ghosttoghost",
            "spookymatter",
            "dead air",
        )
    )


def is_open_lines(nl):
    return any(
        k in nl
        for k in (
            "open lines",
            "open-lines",
            "openline",
            "open prepper",
            "area 51 employees call-in",
            "time traveler line",
        )
    )


def classify_tags(title, category):
    tl = title.lower()
    tags = []
    if category == "ghost-to-ghost":
        tags.append("Ghost Stories")
        if "halloween" in tl or "spooky" in tl or "dead air" in tl:
            tags.append("Halloween")
    else:
        tags.append("Open Lines")
    for kw, tag in [
        ("time travel", "Time Travel"),
        ("area 51", "Area 51"),
        ("alien", "Aliens"),
        ("abduct", "Aliens"),
        ("ufo", "UFOs"),
        ("crop circle", "UFOs"),
        ("phoenix", "UFOs"),
        ("roswell", "UFOs"),
        ("monster", "Cryptids"),
        ("bigfoot", "Cryptids"),
        ("buggs", "Cryptids"),
        ("vampire", "Paranormal"),
        ("devil", "Paranormal"),
        ("antichrist", "Paranormal"),
        ("entity", "Paranormal"),
        ("shadow people", "Paranormal"),
        ("paranormal", "Paranormal"),
        ("demon", "Paranormal"),
        ("witch", "Paranormal"),
        ("past lives", "Metaphysical"),
        ("immortal", "Metaphysical"),
        ("clinically dead", "Metaphysical"),
        ("nde", "Metaphysical"),
        ("angels", "Metaphysical"),
        ("remote viewing", "Metaphysical"),
        ("prophet", "Predictions"),
        ("prediction", "Predictions"),
        ("y2k", "Predictions"),
        ("truth or trash", "Truth or Trash"),
        ("hotline", "Special Hotline"),
        ("full moon", "Full Moon"),
        ("unabomber", "90s Current Events"),
        ("windows 95", "90s Tech"),
        ("oj", "90s Current Events"),
        ("freemen", "90s Current Events"),
    ]:
        if kw in tl and tag not in tags:
            tags.append(tag)
    return tags[:4]


def fetch_collection(ident):
    cache_path = f"/tmp/ab_scan/{ident}.json"
    if os.path.exists(cache_path):
        with open(cache_path, "r", encoding="utf-8") as f:
            return json.load(f)
    url = f"https://archive.org/metadata/{ident}"
    req = urllib.request.Request(url, headers={"User-Agent": "ArtBellOpenLinesRadio/1.0"})
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.loads(r.read())
    return [f for f in data.get("files", []) if f.get("name", "").lower().endswith(".mp3")]


def main():
    accepted = []
    rejected = []
    seen_keys = set()

    for ident, _priority in COLLECTIONS:
        files = fetch_collection(ident)
        for f in files:
            name = f["name"]
            nl = name.lower()
            ghost = is_ghost(nl)
            ol = is_open_lines(nl)
            if not (ghost or ol):
                continue

            dur = parse_duration(f.get("length"))
            sz = int(f["size"]) if str(f.get("size", "")).isdigit() else 0
            date_str = extract_date(name)

            reason = None
            if not date_str:
                reason = "missing air date"
            elif dur < 2400:
                reason = f"short clip ({dur}s)"
            elif sz < 10 * 1024 * 1024:
                reason = f"small file ({sz // (1024 * 1024)} MB)"
            else:
                for pat in EXCLUDE_PATTERNS:
                    if re.search(pat, nl):
                        reason = f"matched rule: {pat}"
                        break

            if reason:
                rejected.append({
                    "date": date_str or "unknown",
                    "archiveId": ident,
                    "filename": name,
                    "reason": reason,
                })
                continue

            category = "ghost-to-ghost" if ghost else "open-lines"
            dedup_key = (date_str, category)
            if dedup_key in seen_keys:
                continue
            seen_keys.add(dedup_key)

            show_id = f"{date_str}-{category}"
            title = TITLE_OVERRIDES.get(show_id) or clean_title(name)
            era = detect_era(name, date_str)
            tags = classify_tags(title, category)
            stream_url = f"https://archive.org/download/{ident}/{urllib.parse.quote(name)}"
            archive_page = f"https://archive.org/details/{ident}"

            accepted.append({
                "id": show_id,
                "date": date_str,
                "year": int(date_str[:4]),
                "title": title,
                "category": category,
                "era": era,
                "duration": dur,
                "sizeBytes": sz,
                "archiveId": ident,
                "filename": name,
                "url": stream_url,
                "detailsUrl": archive_page,
                "tags": tags,
                "verifiedReason": (
                    "Ghost to Ghost broadcast"
                    if category == "ghost-to-ghost"
                    else "Pure Open Lines broadcast"
                ),
            })

    accepted.sort(key=lambda e: (e["date"], e["category"]))
    # Deduplicate rejected log by filename
    seen_rej = set()
    unique_rejected = []
    for r in rejected:
        k = (r["date"], r["filename"])
        if k not in seen_rej:
            seen_rej.add(k)
            unique_rejected.append(r)

    g2g = sum(1 for e in accepted if e["category"] == "ghost-to-ghost")
    ols = sum(1 for e in accepted if e["category"] == "open-lines")
    total_seconds = sum(e["duration"] for e in accepted)

    payload = {
        "generatedAt": datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "source": "archive.org",
        "policy": "Strictly Art Bell Open Lines & Ghost to Ghost broadcasts only",
        "stats": {
            "totalShows": len(accepted),
            "ghostToGhost": g2g,
            "openLines": ols,
            "totalSeconds": total_seconds,
            "rejectedCount": len(unique_rejected),
        },
        "shows": accepted,
        "excludedSamples": unique_rejected[:30],
    }

    out_dir = os.path.dirname(os.path.abspath(__file__))
    with open(os.path.join(out_dir, "catalog.json"), "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    js = (
        "// Auto-generated from verified archive.org metadata by build_catalog.py\n"
        "// Strictly filtered to Art Bell Open Lines & Ghost to Ghost AM shows only.\n"
        "window.ART_BELL_CATALOG = "
        + json.dumps(payload, indent=2)
        + ";\n"
    )
    with open(os.path.join(out_dir, "catalog.js"), "w", encoding="utf-8") as f:
        f.write(js)

    print(
        f"Saved {len(accepted)} verified shows "
        f"({g2g} Ghost to Ghost, {ols} Open Lines, {total_seconds/3600:.1f} hrs) "
        f"| Excluded {len(unique_rejected)} non-qualifying/partial/guest-hybrid files."
    )


if __name__ == "__main__":
    main()
