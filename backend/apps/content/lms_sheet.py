"""Dynamic LMS courses (recordings, notes, tasks, resources) from a published Google Sheet (or bundled seed).

Set LMS_SHEET_URL to the Google Sheet's share link ("Anyone with the link can view").
Each tab in the sheet becomes an LMS course (e.g. sql, Python, Aptitude, English, DSA, Resources, or any new tab).
Columns (row 1, any order, case-insensitive):
  Module, Class, Topic, Recording Link, Notes Link, Task, Extra Link, Active (yes/no)
Rows with Active = no / closed / inactive / 0 / false are hidden.
"""
import csv
import hashlib
import hmac
import io
import json
import logging
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import date, datetime
from pathlib import Path
from urllib.request import Request, urlopen

from django.conf import settings

from .jobs_sheet import _CLOSED, csv_url, sheet_tabs

log = logging.getLogger(__name__)

_lock = threading.Lock()
_cache = {"at": 0.0, "courses": [], "allowed_emails": set(), "students": {}, "batch_courses": {}, "ok": False, "refreshing": False}

_SEED_PATH = Path(__file__).resolve().parent / "lms_seed.json"
_URL_RE = re.compile(r"https?://[^\s<>\"']+")
_STUDENTS_TABS = {"paid students", "paid_students", "students", "enrolled"}
_BATCHES_TABS = {"batches", "batch", "batch access", "batch_access"}

_ALIASES = {
    "module": "module",
    "unit": "module",
    "section": "module",
    "class": "class",
    "lecture": "class",
    "session": "class",
    "lesson": "class",
    "subject": "module",
    "topic": "topic",
    "title": "topic",
    "recording link": "recording",
    "recording": "recording",
    "video": "recording",
    "video link": "recording",
    "notes link": "notes",
    "notes": "notes",
    "resource link": "notes",
    "resources": "notes",
    "task": "task",
    "assignment": "task",
    "extra link": "extra",
    "extra": "extra",
    "github": "extra",
    "active": "active",
    "status": "active",
}

_COURSE_META = {
    "sql": {
        "title": "SQL Mastery",
        "track": "Software & Data",
        "blurb": "Complete SQL from basics, DDL/DML, Joins, Subqueries, Window Functions & Views to Projects.",
        "order": 1,
    },
    "python": {
        "title": "Python Full Course",
        "track": "Software & Data",
        "blurb": "24 structured Python classes from basics, loops & strings to data structures and functions.",
        "order": 2,
    },
    "aptitude": {
        "title": "Aptitude & Reasoning",
        "track": "Placement Prep",
        "blurb": "9 placement-focused Aptitude modules with video recordings, study notes, and practice tasks.",
        "order": 3,
    },
    "dsa": {
        "title": "DSA Problem Solving",
        "track": "Software & Data",
        "blurb": "Hands-on coding & DSA problem-solving sessions in Python.",
        "order": 4,
    },
    "english": {
        "title": "English & Career Skills",
        "track": "Placement Prep",
        "blurb": "Self introduction, project explanation, and LinkedIn optimization sessions.",
        "order": 5,
    },
    "resources": {
        "title": "Placement Resources",
        "track": "Placement Prep",
        "blurb": "Curated placement preparation documents and study guides.",
        "order": 6,
    },
}


def _slugify(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", (text or "").strip().lower()).strip("-") or "course"


def _extract_drive_file_id(url: str) -> str:
    m = re.match(r"^https://drive\.google\.com/file/d/([A-Za-z0-9_-]+)(?:/[^?]*)?(?:\?.*)?$", (url or "").strip())
    return m.group(1) if m else ""


def _sign_stream_url(raw_video_url: str, ttl_seconds: int = 14400) -> str:
    """Return a short-lived HMAC-signed Cloudflare Worker stream URL for Google Drive videos."""
    base = getattr(settings, "LMS_STREAM_URL", "")
    secret = getattr(settings, "LMS_STREAM_SECRET", "")
    if not base or not secret:
        return ""
    fid = _extract_drive_file_id(raw_video_url)
    if not fid:
        return ""
    exp = int(time.time()) + ttl_seconds
    sig = hmac.new(secret.encode("utf-8"), f"{fid}:{exp}".encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{base}/?fid={fid}&exp={exp}&sig={sig}"


def _embed_url(url: str) -> str:
    """Convert Google Drive / Docs / YouTube view/edit URLs into clean iframe-embeddable /preview URLs."""
    u = (url or "").strip()
    if not u:
        return ""
    # Google Drive file: /file/d/<ID>/view... -> /file/d/<ID>/preview
    m = re.match(r"^(https://drive\.google\.com/file/d/[A-Za-z0-9_-]+)(?:/[^?]*)?(\?.*)?$", u)
    if m:
        return f"{m.group(1)}/preview"
    # Google Docs / Sheets / Slides: /d/<ID>/edit... -> /d/<ID>/preview
    m = re.match(r"^(https://docs\.google\.com/(?:document|spreadsheets|presentation)/d/[A-Za-z0-9_-]+)(?:/[^?]*)?(\?.*)?$", u)
    if m:
        return f"{m.group(1)}/preview"
    # YouTube watch or youtu.be
    m = re.search(r"(?:v=|youtu\.be/)([A-Za-z0-9_-]{11})", u)
    if m:
        return f"https://www.youtube-nocookie.com/embed/{m.group(1)}?rel=0&enablejsapi=1"
    # Direct video file or Cloudinary video URL
    if re.search(r"\.(mp4|webm|ogg)(\?.*)?$", u, re.I) or ("res.cloudinary.com/" in u and "/video/" in u):
        return u
    return ""


def _build_lesson(course_slug: str, idx: int, row: dict) -> dict | None:
    if (row.get("active") or "").strip().lower() in _CLOSED:
        return None
    cls = (row.get("class") or "").strip()
    topic = (row.get("topic") or "").strip()
    mod = (row.get("module") or "").strip() or "Core Lessons"
    rec = (row.get("recording") or "").strip()
    notes = (row.get("notes") or "").strip()
    task_raw = (row.get("task") or "").strip()
    extra_raw = (row.get("extra") or "").strip()

    if not any((cls, topic, rec, notes, task_raw, extra_raw)):
        return None

    title = cls or topic or f"Lesson {idx}"
    lid_src = f"{course_slug}|{mod}|{title}|{topic}|{idx}"
    lid = "lms-" + hashlib.sha1(lid_src.encode("utf-8")).hexdigest()[:12]

    # Separate inline task text from URLs
    task_links = []
    for raw_field, default_label in ((task_raw, "Practice Task"), (extra_raw, "Extra Resource")):
        if not raw_field:
            continue
        for u in _URL_RE.findall(raw_field):
            if not any(x["url"] == u for x in task_links):
                label = "GitHub Repository" if "github.com" in u.lower() else (
                    "Task Document" if "docs.google.com" in u.lower() else default_label
                )
                task_links.append({"label": label, "url": u, "embed_url": _embed_url(u)})

    task_text = _URL_RE.sub("", task_raw)
    task_text = re.sub(r"task\s*\d*\s*:--\s*", "", task_text, flags=re.I).strip(" \n\r:-")

    return {
        "id": lid,
        "module": mod,
        "title": title,
        "topic": topic if topic and topic.lower() != title.lower() else "",
        "video_url": rec,
        "video_embed_url": _embed_url(rec),
        "notes_url": notes,
        "notes_embed_url": _embed_url(notes),
        "task_text": task_text,
        "task_links": task_links,
        "has_video": bool(rec),
        "has_notes": bool(notes),
        "has_task": bool(task_text or task_links),
    }


def _structure_course(slug: str, title: str, track: str, blurb: str, rows: list[dict], order: int = 99) -> dict | None:
    lessons = []
    modules_map: dict[str, list[dict]] = {}
    for i, r in enumerate(rows, 1):
        lesson = _build_lesson(slug, i, r)
        if not lesson:
            continue
        lesson["index"] = len(lessons)
        lessons.append(lesson)
        modules_map.setdefault(lesson["module"], []).append(lesson)

    if not lessons:
        return None

    modules = [{"title": m_title, "lessons": m_lessons} for m_title, m_lessons in modules_map.items()]
    return {
        "slug": slug,
        "title": title,
        "track": track,
        "blurb": blurb,
        "order": order,
        "lesson_count": len(lessons),
        "module_count": len(modules),
        "video_count": sum(1 for x in lessons if x["has_video"]),
        "notes_count": sum(1 for x in lessons if x["has_notes"]),
        "task_count": sum(1 for x in lessons if x["has_task"]),
        "modules": modules,
    }


def _download(url: str, limit: int = 2_000_000) -> str:
    sep = "&" if "?" in url else "?"
    busted = f"{url}{sep}_t={int(time.time())}" if "docs.google.com" in url else url
    req = Request(busted, headers={"User-Agent": "cwc-lms-sync/1.0", "Accept": "text/csv,*/*", "Cache-Control": "no-cache"})
    with urlopen(req, timeout=8) as res:  # noqa: S310 - configured setting
        return res.read(limit).decode("utf-8", errors="replace")


def _parse_tab_csv(csv_text: str) -> list[dict]:
    reader = csv.reader(io.StringIO(csv_text.lstrip("\ufeff")))
    rows = list(reader)
    if not rows:
        return []
    col_map = {}
    for idx, h in enumerate(rows[0]):
        norm = _ALIASES.get((h or "").strip().lower())
        if norm:
            col_map[idx] = norm
    out = []
    for raw in rows[1:]:
        item = {dest: (raw[i].strip() if i < len(raw) else "") for i, dest in col_map.items()}
        if any(item.values()):
            out.append(item)
    return out


def _load_seed() -> list[dict]:
    if not _SEED_PATH.exists():
        return []
    data = json.loads(_SEED_PATH.read_text(encoding="utf-8"))
    courses = []
    for idx, c in enumerate(data.get("courses", []), 1):
        structured = _structure_course(
            c["slug"],
            c["title"],
            c.get("track", "Free Courses"),
            c.get("blurb", ""),
            c.get("rows", []),
            order=idx,
        )
        if structured:
            courses.append(structured)
    return courses


def _parse_deadline(raw_val) -> date | None:
    s = str(raw_val or "").strip()
    if not s:
        return None
    # Handle ISO timestamps like 2026-12-31T00:00:00.000Z from Apps Script
    s_date = s[:10] if len(s) >= 10 and s[4:5] == "-" and s[7:8] == "-" else s
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y", "%Y/%m/%d", "%d %b %Y", "%d %B %Y"):
        try:
            return datetime.strptime(s_date, fmt).date()
        except ValueError:
            continue
    return None


def _parse_batches_rows(rows: list[dict]) -> dict[str, set[str]]:
    batch_courses: dict[str, set[str]] = {}
    for r in rows:
        if not isinstance(r, dict):
            continue
        lowered = {str(k).strip().lower(): str(v or "").strip() for k, v in r.items()}
        act = lowered.get("active", "yes").lower()
        if act in _CLOSED:
            continue
        bname = lowered.get("batch", "").strip()
        if not bname:
            continue
        bkey = bname.lower()
        slugs: set[str] = set()
        for k, val in lowered.items():
            if not val:
                continue
            if k in ("courses", "course") or re.match(r"^course\s*\d+$", k):
                for part in re.split(r"[,;/]+", val):
                    p = part.strip()
                    if not p:
                        continue
                    if p.lower() in ("all", "*"):
                        slugs.add("*")
                    else:
                        slugs.add(_slugify(p))
        if slugs:
            batch_courses.setdefault(bkey, set()).update(slugs)
    return batch_courses


def _parse_students_rows(rows: list[dict]) -> dict[str, dict]:
    students: dict[str, dict] = {}
    for r in rows:
        if not isinstance(r, dict):
            continue
        lowered = {str(k).strip().lower(): str(v or "").strip() for k, v in r.items()}
        em = lowered.get("email", "").lower()
        if not em:
            continue
        act = lowered.get("active", "yes").lower()
        if act in _CLOSED:
            continue
        batches = [b.strip() for b in re.split(r"[,;/]+", lowered.get("batch", "")) if b.strip()]
        dl = _parse_deadline(lowered.get("deadline", ""))
        students[em] = {
            "name": lowered.get("name", ""),
            "batches": batches or ["All"],
            "deadline": dl.isoformat() if dl else None,
        }
    return students


def _load_from_apps_script(url: str) -> tuple[list[dict], set[str], dict, dict]:
    """Fetch JSON tabs, batch_courses, students, and allowed_emails from Apps Script."""
    secret = getattr(settings, "LMS_SHEET_SECRET", "")
    sep = "&" if "?" in url else "?"
    target = f"{url}{sep}secret={secret}" if secret else url
    raw = _download(target, limit=5_000_000)
    payload = json.loads(raw)
    if not isinstance(payload, dict) or not payload.get("ok"):
        raise RuntimeError(payload.get("error") if isinstance(payload, dict) else "Invalid LMS Apps Script response")

    allowed = {str(e).strip().lower() for e in (payload.get("allowed_emails") or []) if str(e).strip()}
    students: dict[str, dict] = {}
    raw_students = payload.get("students")
    if isinstance(raw_students, list):
        parsed_s = _parse_students_rows(raw_students)
        students.update(parsed_s)
        allowed.update(parsed_s.keys())
    elif isinstance(raw_students, dict):
        for em, info in raw_students.items():
            if not em or not isinstance(info, dict):
                continue
            dl = _parse_deadline(info.get("deadline", ""))
            students[str(em).strip().lower()] = {
                "name": str(info.get("name") or "").strip(),
                "batches": [str(b).strip() for b in (info.get("batches") or ["All"]) if str(b).strip()],
                "deadline": dl.isoformat() if dl else None,
            }
            allowed.add(str(em).strip().lower())

    batch_courses: dict[str, set[str]] = {}
    raw_batches = payload.get("batch_courses")
    if isinstance(raw_batches, list):
        batch_courses.update(_parse_batches_rows(raw_batches))
    elif isinstance(raw_batches, dict):
        for bkey, slugs in raw_batches.items():
            if not bkey:
                continue
            batch_courses[str(bkey).strip().lower()] = {
                "*" if str(s).strip().lower() in ("all", "*") else _slugify(str(s))
                for s in (slugs or [])
                if str(s).strip()
            }

    courses = []
    for idx, tab in enumerate(payload.get("tabs", []), 1):
        tab_name = (tab.get("name") or "").strip()
        rows = tab.get("rows") or []
        if not tab_name or not rows:
            continue
        tlow = tab_name.lower()
        if tlow in _STUDENTS_TABS:
            parsed_s = _parse_students_rows(rows)
            students.update(parsed_s)
            allowed.update(parsed_s.keys())
            continue
        if tlow in _BATCHES_TABS:
            batch_courses.update(_parse_batches_rows(rows))
            continue
        norm_rows = []
        for r in rows:
            item = {}
            for k, v in (r or {}).items():
                dest = _ALIASES.get(str(k).strip().lower())
                if dest:
                    item[dest] = str(v or "").strip()
            if any(item.values()):
                norm_rows.append(item)
        if not norm_rows:
            continue
        slug = _slugify(tab_name)
        meta = _COURSE_META.get(slug, {})
        c = _structure_course(
            slug,
            meta.get("title", tab_name),
            meta.get("track", "Free Courses"),
            meta.get("blurb", f"{tab_name} video recordings, study notes, and practice tasks."),
            norm_rows,
            order=meta.get("order", 50 + idx),
        )
        if c:
            courses.append(c)

    courses.sort(key=lambda x: (x["order"], x["title"]))
    return courses, allowed, students, batch_courses


def _load_from_sheet(url: str) -> tuple[list[dict], set[str], dict, dict]:
    if "script.google.com" in url:
        return _load_from_apps_script(url)
    first = csv_url(url)
    tabs = sheet_tabs(url)
    if not tabs:
        rows = _parse_tab_csv(_download(first))
        c = _structure_course("lms-course", "CWC Course", "Free Courses", "Lessons, notes & tasks.", rows, order=1)
        return ([c] if c else []), set(), {}, {}

    base = first.split("&gid=")[0]

    def fetch_one(pair):
        gid, name = pair
        try:
            return name.strip(), _parse_tab_csv(_download(f"{base}&gid={gid}"))
        except Exception as exc:
            log.warning("LMS sheet tab %s (%s) failed: %s", name, gid, exc)
            return name.strip(), None

    with ThreadPoolExecutor(max_workers=12) as pool:
        parts = list(pool.map(fetch_one, tabs))

    courses = []
    for idx, (tab_name, rows) in enumerate(parts, 1):
        if not rows:
            continue
        tlow = tab_name.lower()
        if tlow in _STUDENTS_TABS or tlow in _BATCHES_TABS:
            continue
        slug = _slugify(tab_name)
        meta = _COURSE_META.get(slug, {})
        c = _structure_course(
            slug,
            meta.get("title", tab_name),
            meta.get("track", "Free Courses"),
            meta.get("blurb", f"{tab_name} video recordings, study notes, and practice tasks."),
            rows,
            order=meta.get("order", 50 + idx),
        )
        if c:
            courses.append(c)

    courses.sort(key=lambda x: (x["order"], x["title"]))
    return courses, set(), {}, {}


def _refresh_cache(url: str) -> bool:
    ttl = getattr(settings, "LMS_SHEET_TTL", 60)
    with _lock:
        try:
            courses, allowed, students, batch_courses = _load_from_sheet(url)
            _cache.update(
                courses=courses,
                allowed_emails=allowed,
                students=students,
                batch_courses=batch_courses,
                at=time.time(),
                ok=True,
            )
            _notify_new_lms(courses)
            return True
        except Exception as exc:
            log.warning("LMS sheet fetch failed: %s", exc)
            _cache["at"] = time.time() - ttl + 30
            return False
        finally:
            _cache["refreshing"] = False


def trigger_background_refresh() -> None:
    """Warm or refresh the LMS cache in a background daemon thread without blocking requests."""
    url = getattr(settings, "LMS_SHEET_URL", "")
    if not url or _cache["refreshing"]:
        return
    _cache["refreshing"] = True
    threading.Thread(target=_refresh_cache, args=(url,), daemon=True).start()


def get_lms_bundle(force: bool = False) -> tuple[list[dict], set[str], dict, dict]:
    """Return (courses, allowed_emails, students, batch_courses) using Stale-While-Revalidate."""
    url = getattr(settings, "LMS_SHEET_URL", "")
    if not url:
        return _load_seed(), set(), {}, {}

    ttl = getattr(settings, "LMS_SHEET_TTL", 60)
    now = time.time()

    # Fast path: serve cached data immediately and refresh in background if TTL elapsed
    if not force and _cache["ok"]:
        if now - _cache["at"] >= ttl:
            trigger_background_refresh()
        return _cache["courses"], _cache["allowed_emails"], _cache["students"], _cache["batch_courses"]

    # Synchronous path: only on cold start (before warmup completes) or explicit ?refresh=1
    _cache["refreshing"] = True
    _refresh_cache(url)
    if not _cache["ok"]:
        return _load_seed(), set(), {}, {}
    return _cache["courses"], _cache["allowed_emails"], _cache["students"], _cache["batch_courses"]


def get_lms_courses(force: bool = False) -> list[dict]:
    courses, _, _, _ = get_lms_bundle(force=force)
    return courses


def get_student_lms_access(request, course_slug: str | None = None, force: bool = False) -> dict:
    """Evaluate paid subscription, batch-wise course access, and hard deadline for the request user."""
    user = getattr(request, "user", None)
    _, allowed, students, batch_courses = get_lms_bundle(force=force)

    if not getattr(settings, "LMS_PAID_ONLY", True):
        return {
            "has_access": True, "reason": "ok", "expired": False,
            "deadline": None, "days_left": None, "batches": ["All"],
            "allowed_slugs": None, "student_name": getattr(user, "full_name", "") or "",
        }

    if not user or not getattr(user, "is_authenticated", False):
        return {
            "has_access": False, "reason": "not_subscribed", "expired": False,
            "deadline": None, "days_left": None, "batches": [],
            "allowed_slugs": set(), "student_name": "",
        }

    from apps.accounts.models import Profile

    if getattr(user, "is_staff", False) or Profile.objects.filter(user_id=user.id, plan=Profile.Plan.PRO).exists():
        return {
            "has_access": True, "reason": "ok", "expired": False,
            "deadline": None, "days_left": None, "batches": ["All"],
            "allowed_slugs": None, "student_name": getattr(user, "full_name", "") or user.email,
        }

    email = (getattr(user, "email", "") or "").strip().lower()
    student = students.get(email)

    if not student:
        if email and email in allowed:
            # Drive-shared viewer without a Paid Students row gets full access
            return {
                "has_access": True, "reason": "ok", "expired": False,
                "deadline": None, "days_left": None, "batches": ["All"],
                "allowed_slugs": None, "student_name": getattr(user, "full_name", "") or email,
            }
        return {
            "has_access": False, "reason": "not_subscribed", "expired": False,
            "deadline": None, "days_left": None, "batches": [],
            "allowed_slugs": set(), "student_name": getattr(user, "full_name", "") or "",
        }

    # Batch-wise course resolution
    batches = student.get("batches") or ["All"]
    if any(b.lower() in ("all", "*") for b in batches) or not batch_courses:
        allowed_slugs = None
    else:
        allowed_slugs = set()
        for b in batches:
            mapped = batch_courses.get(b.lower(), set())
            if "*" in mapped:
                allowed_slugs = None
                break
            allowed_slugs.update(mapped)

    # Hard deadline check (still keep batch-level allowed_slugs so /learn only shows their batch courses)
    dl_iso = student.get("deadline")
    days_left = None
    if dl_iso:
        dl_date = _parse_deadline(dl_iso)
        if dl_date:
            days_left = (dl_date - date.today()).days
            if days_left < 0:
                return {
                    "has_access": False,
                    "reason": "deadline_expired",
                    "expired": True,
                    "deadline": dl_iso,
                    "days_left": 0,
                    "batches": batches,
                    "allowed_slugs": allowed_slugs,
                    "student_name": student.get("name") or getattr(user, "full_name", "") or email,
                }

    if course_slug and allowed_slugs is not None and course_slug not in allowed_slugs:
        return {
            "has_access": False,
            "reason": "batch_restricted",
            "expired": False,
            "deadline": dl_iso,
            "days_left": days_left,
            "batches": batches,
            "allowed_slugs": allowed_slugs,
            "student_name": student.get("name") or getattr(user, "full_name", "") or email,
        }

    return {
        "has_access": True,
        "reason": "ok",
        "expired": False,
        "deadline": dl_iso,
        "days_left": days_left,
        "batches": batches,
        "allowed_slugs": allowed_slugs,
        "student_name": student.get("name") or getattr(user, "full_name", "") or email,
    }


def user_has_lms_access(request, course_slug: str | None = None) -> bool:
    return get_student_lms_access(request, course_slug=course_slug)["has_access"]


def gate_lms_course(course: dict, has_access: bool, completed_ids: set[str] | None = None, submissions: dict | None = None) -> dict:
    """Return full course only for paid/authorized users; withhold all lesson content otherwise."""
    if not has_access:
        return {
            "has_access": False,
            "slug": course["slug"],
            "title": course["title"],
            "track": course["track"],
            "blurb": course["blurb"],
            "lesson_count": course["lesson_count"],
            "module_count": course["module_count"],
            "video_count": course["video_count"],
            "notes_count": course["notes_count"],
            "task_count": course["task_count"],
            "completed_count": 0,
            "progress_pct": 0,
            "modules": [],
        }

    completed_ids = completed_ids or set()
    submissions = submissions or {}
    out_mods = []
    done_count = 0

    for mod in course.get("modules", []):
        out_lessons = []
        for l in mod.get("lessons", []):
            is_done = l["id"] in completed_ids
            if is_done:
                done_count += 1
            out_lessons.append({
                "id": l["id"],
                "index": l["index"],
                "module": l["module"],
                "title": l["title"],
                "topic": l["topic"],
                "has_video": l["has_video"],
                "has_notes": l["has_notes"],
                "has_task": l["has_task"],
                "locked": False,
                "completed": is_done,
                "submission": submissions.get(l["id"]),
                "video_stream_url": _sign_stream_url(l["video_embed_url"]),
                "video_embed_url": l["video_embed_url"],
                "notes_embed_url": l["notes_embed_url"],
                "task_text": l["task_text"],
                "task_links": l["task_links"],
            })
        out_mods.append({"title": mod["title"], "lessons": out_lessons})

    total = course["lesson_count"] or 1
    return {
        "has_access": True,
        "slug": course["slug"],
        "title": course["title"],
        "track": course["track"],
        "blurb": course["blurb"],
        "lesson_count": course["lesson_count"],
        "module_count": course["module_count"],
        "video_count": course["video_count"],
        "notes_count": course["notes_count"],
        "task_count": course["task_count"],
        "completed_count": done_count,
        "progress_pct": round((done_count / total) * 100),
        "modules": out_mods,
    }


def _notify_new_lms(courses: list[dict]):
    from apps.accounts.push import notify_new_items

    by_id = {}
    for c in courses:
        for mod in c.get("modules", []):
            for l in mod.get("lessons", []):
                by_id[l["id"]] = (c["title"], l["title"], c["slug"])
    if not by_id:
        return

    def build(new_ids):
        first = by_id.get(new_ids[0])
        if not first:
            return None
        course_title, lesson_title, slug = first
        if len(new_ids) == 1:
            return (f"New Class Added: {course_title}", f"{lesson_title} is live — Tap to study", f"/learn/{slug}")
        return (f"{len(new_ids)} New LMS Classes Added!", f"Including {lesson_title} in {course_title}", f"/learn/{slug}")

    notify_new_items("lms_lessons", list(by_id.keys()), build, async_send=True)


def reset_cache() -> None:
    _cache.update(at=0.0, courses=[], allowed_emails=set(), students={}, batch_courses={}, ok=False)
