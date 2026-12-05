"""Free courses (Google Drive class playlists) from a published Google Sheet (CSV).

Set COURSES_SHEET_URL to the sheet's share link ("Anyone with the link can view") or its "Publish to web" CSV link.
Columns (row 1, any order, case-insensitive):
  Course Name, Language, Description, Date, Active (yes/no), Class 1, Class 2, Class 3, ...
A row with Active = no / closed / expired / false / 0 is hidden.
"""
import csv
import hashlib
import io
import logging
import re
import threading
import time
from urllib.request import Request, urlopen

from django.conf import settings

from .jobs_sheet import _CLOSED, _parse_date, _safe_url, csv_url

log = logging.getLogger(__name__)

_lock = threading.Lock()
_cache = {"at": 0.0, "courses": [], "ok": False}

_ALIASES = {
    "course name": "title",
    "course": "title",
    "title": "title",
    "name": "title",
    "language": "lang",
    "lang": "lang",
    "description": "blurb",
    "blurb": "blurb",
    "about": "blurb",
    "date": "date",
    "posted date": "date",
    "posted": "date",
    "active": "active",
    "active (yes/no)": "active",
    "active(yes/no)": "active",
    "status": "active",
}

_CLASS_COL = re.compile(r"^(?:class|lesson|video|drive\s*link)\s*[-_#:]?\s*(\d+)\b", re.IGNORECASE)


def _download(url: str, limit: int = 2_000_000) -> str:
    sep = "&" if "?" in url else "?"
    busted = f"{url}{sep}_t={int(time.time())}" if "docs.google.com" in url else url
    req = Request(busted, headers={"User-Agent": "cwc-courses-sync/1.0", "Accept": "text/csv,*/*", "Cache-Control": "no-cache"})
    with urlopen(req, timeout=8) as res:  # noqa: S310 - URL comes from settings
        return res.read(limit).decode("utf-8", errors="replace")


def parse_courses(csv_text: str) -> list[dict]:
    """Parse courses CSV into playlist dicts with Class 1..N + next 'Coming soon' slot."""
    reader = csv.reader(io.StringIO(csv_text.lstrip("\ufeff")))
    rows = list(reader)
    if not rows:
        return []

    headers = [(h or "").strip() for h in rows[0]]
    col_map: dict[int, str] = {}
    class_cols: list[tuple[int, int]] = []  # (class_number, column_index)

    for idx, h in enumerate(headers):
        low = h.lower()
        m = _CLASS_COL.match(low)
        if m:
            class_cols.append((int(m.group(1)), idx))
            continue
        norm = _ALIASES.get(low)
        if norm:
            col_map[idx] = norm

    class_cols.sort(key=lambda pair: pair[0])

    courses = []
    seen = set()
    for raw in rows[1:]:
        row = {dest: (raw[i].strip() if i < len(raw) else "") for i, dest in col_map.items()}
        title = row.get("title", "")
        if not title:
            continue
        if row.get("active", "").lower() in _CLOSED:
            continue

        cid = "sheet-" + hashlib.sha1(title.lower().encode("utf-8")).hexdigest()[:10]
        if cid in seen:
            continue
        seen.add(cid)

        # Collect class links by class number
        links_by_num: dict[int, str] = {}
        highest_with_link = 0
        for num, col_idx in class_cols:
            val = raw[col_idx].strip() if col_idx < len(raw) else ""
            url = _safe_url(val)
            if url:
                links_by_num[num] = url
                if num > highest_with_link:
                    highest_with_link = num

        # Show classes 1..highest_with_link, plus the very next class as "Coming soon"
        total_slots = highest_with_link + 1
        videos = []
        for n in range(1, total_slots + 1):
            url = links_by_num.get(n, "")
            videos.append({
                "id": f"{cid}-c{n}",
                "title": f"Class {n}",
                "drive_url": url,
                "coming_soon": not bool(url),
            })

        courses.append({
            "id": cid,
            "label": title[:100],
            "lang": row.get("lang", "")[:40],
            "blurb": row.get("blurb", "")[:400],
            "date": _parse_date(row.get("date", "")) or "",
            "drive_course": True,
            "videos": videos,
        })

    courses.sort(key=lambda c: c["date"] or "", reverse=True)
    return courses


def get_sheet_courses() -> list[dict]:
    """Courses from COURSES_SHEET_URL (empty when unset). Cached; never raises."""
    url = getattr(settings, "COURSES_SHEET_URL", "")
    if not url:
        return []
    ttl = getattr(settings, "COURSES_SHEET_TTL", 5)
    now = time.time()
    if _cache["ok"] and now - _cache["at"] < ttl:
        return _cache["courses"]
    with _lock:
        if _cache["ok"] and time.time() - _cache["at"] < ttl:
            return _cache["courses"]
        try:
            courses = parse_courses(_download(csv_url(url)))
            _cache.update(courses=courses, at=time.time(), ok=True)
            _notify_new_courses(courses)
        except Exception as exc:
            log.warning("courses sheet fetch failed: %s", exc)
            _cache["at"] = time.time() - ttl + 30
    return _cache["courses"]


def gate_course_links(courses: list[dict], authed: bool) -> list[dict]:
    """Visitors see course tabs/names; Drive links are only sent to logged-in users."""
    out = []
    for c in courses:
        item = dict(c)
        item["locked"] = not authed
        if not authed:
            item["videos"] = [
                {k: ("" if k == "drive_url" else v) for k, v in v_item.items()}
                for v_item in c.get("videos", [])
            ]
        out.append(item)
    return out


def _notify_new_courses(courses: list[dict]):
    from apps.accounts.push import notify_new_items

    by_id = {c["id"]: c for c in courses if c.get("id")}
    if not by_id:
        return

    def build(new_ids):
        first = by_id.get(new_ids[0])
        if not first:
            return None
        if len(new_ids) == 1:
            lang = f" ({first['lang']})" if first.get("lang") else ""
            return (
                f"New Free Course: {first['label']}{lang}",
                "Class videos are now available — Tap to start learning",
                "/courses",
            )
        return (
            f"{len(new_ids)} New Free Courses Added!",
            f"Including {first['label']} — Tap to watch now",
            "/courses",
        )

    notify_new_items("courses", list(by_id.keys()), build, async_send=True)


def reset_cache() -> None:
    _cache.update(at=0.0, courses=[], ok=False)

