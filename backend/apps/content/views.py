import json
from pathlib import Path

from django.shortcuts import get_object_or_404
from rest_framework.generics import ListAPIView
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.accounts.views import request_is_pro

from .jobs_sheet import sheet_jobs
from .models import Interview, Job, Roadmap, Testimonial
from .serializers import (
    InterviewSerializer,
    JobSerializer,
    RoadmapSerializer,
    TestimonialSerializer,
)
import hmac
import os
PLANS = [
    {
        "id": "free",
        "name": "Free",
        "tagline": "Free to start",
        "features": [
            "Free guidance and roadmaps",
            "Free mock interviews",
            "AI interview (basic)",
            "Job openings",
            "Student testimonials",
        ],
    },
    {
        "id": "pro",
        "name": "Pro",
        "tagline": "Pro membership",
        "features": [
            "Everything in Free",
            "Next-level AI interview",
            "Video simulation interviews",
            "Bigger job openings",
            "Mock interviews with more features",
            "Advanced roadmaps",
        ],
    },
]


class TieredListView(ListAPIView):
    """Lists items; Pro items are included but flagged `locked` for Free users."""

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["is_pro"] = request_is_pro(self.request)
        return ctx


class RoadmapList(TieredListView):
    queryset = Roadmap.objects.all()
    serializer_class = RoadmapSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx["authed"] = bool(getattr(self.request.user, "is_authenticated", False))
        return ctx


def _preview(content: dict) -> dict:
    """What a visitor may read without full access: the pitch and the phase titles, not the curriculum."""
    c = content or {}
    return {
        "title_lines": c.get("title_lines", []), "meta_line": c.get("meta_line", ""), "summary": c.get("summary", ""),
        "facts": c.get("facts", []), "overview": c.get("overview", []),
        "target_role": c.get("target_role", {}),
        "phases": [
            {"n": p["n"], "title": p["title"], "objective": p.get("objective", ""),
             "module_titles": [m["title"] for m in p.get("modules", [])]}
            for p in c.get("phases", [])
        ],
        "careers": c.get("careers", []),
        "phase_count": c.get("phase_count", 0), "lab_count": c.get("lab_count", 0), "module_count": c.get("module_count", 0),
    }


class RoadmapDetail(APIView):
    """GET /api/roadmaps/<slug>/ with a server-side access level:

    full     logged in (and Pro if the roadmap is Pro): the whole curriculum
    preview  featured roadmap for a visitor, or a Pro roadmap for a Free member: pitch + phase titles only
    none     any other roadmap for a visitor: card details only
    The text itself is only sent when the level allows it, so it can't be pulled out of the page.
    """

    throttle_classes = [ScopedRateThrottle]
    throttle_scope = "roadmap_detail"

    def get(self, request, slug):
        r = get_object_or_404(Roadmap, slug=slug)
        authed = bool(getattr(request.user, "is_authenticated", False))
        is_pro = request_is_pro(request)
        ctx = {"is_pro": is_pro, "authed": authed}
        data = dict(RoadmapSerializer(r, context=ctx).data)
        data.pop("steps", None)

        if authed and (not r.is_pro or is_pro):
            level, content = "full", r.content
        elif (not authed and r.featured) or (authed and r.is_pro and not is_pro):
            level, content = "preview", _preview(r.content)
        else:
            level, content = "none", None
        data["access"] = level
        data["content"] = content
        resp = Response(data)
        resp["Cache-Control"] = "private, no-store"   # personalised by login state: never share via a CDN
        return resp


class InterviewList(TieredListView):
    serializer_class = InterviewSerializer

    def get_queryset(self):
        qs = Interview.objects.all()
        kind = self.request.query_params.get("kind")
        return qs.filter(kind=kind) if kind else qs


class JobList(TieredListView):
    """Jobs added in the admin plus jobs from the published Google Sheet (see jobs_sheet.py)."""

    queryset = Job.objects.all()
    serializer_class = JobSerializer

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        if isinstance(response.data, list):
            response.data = gate_apply_links(sheet_jobs() + list(response.data), bool(getattr(request.user, "is_authenticated", False)))
        response["Cache-Control"] = "no-store"
        return response  # sheet jobs first: they are the freshest


def gate_apply_links(jobs, authed):
    """Everyone can see the openings; only logged-in users receive the apply link (visitors are sent to sign up).

    The link is removed here, on the server, so it cannot be read from the page source or the network tab.
    """
    out = []
    for job in jobs:
        job = dict(job)
        job["login_required"] = not authed
        if not authed:
            # every way of applying is removed for visitors: link, HR email and contact note
            for field in ("apply_url", "apply_email", "apply_note"):
                job[field] = ""
        out.append(job)
    return out


class TestimonialList(ListAPIView):
    queryset = Testimonial.objects.all()
    serializer_class = TestimonialSerializer


class PlanList(APIView):
    def get(self, request):
        return Response(PLANS)


CLOUDINARY_HOST = "https://res.cloudinary.com/"
DEFAULT_CLOUD = "blllbi59"
_MEMBER_COURSES = json.loads((Path(__file__).parent / "member_courses.json").read_text(encoding="utf-8"))["courses"]


class MemberCourses(APIView):
    """GET /api/courses/members/: video courses for logged-in users only (401 for visitors).

    The lesson list and video addresses are never part of the public JavaScript bundle; they are only sent here,
    after the login token is checked. A lesson whose `public_id` is still empty is listed as "coming soon"
    (set the id with scripts/upload_langgraph.py after uploading the video).
    """

    permission_classes = [IsAuthenticated]

    def get(self, request):
        out = []
        for c in _MEMBER_COURSES:
            lessons = []
            for i, x in enumerate(c["lessons"]):
                vid = x.get("public_id")
                base = f"{CLOUDINARY_HOST}{x.get('cloud', DEFAULT_CLOUD)}/video/upload/"
                lessons.append({
                    "id": f"{c['id']}-{i + 1}",
                    "title": x["title"],
                    "src": f"{base}f_auto,q_auto,w_1280/{vid}" if vid else None,
                    "poster": f"{base}so_3,w_480,q_auto,f_webp/{vid.rsplit('.', 1)[0]}.webp" if vid else None,
                })
            out.append({k: c[k] for k in ("id", "label", "lang", "blurb")} | {"members": True, "videos": lessons})
        resp = Response(out)
        resp["Cache-Control"] = "private, no-store"
        return resp


class SheetCourseList(APIView):
    """GET /api/courses/sheet/: free Drive-linked courses from COURSES_SHEET_URL."""

    permission_classes = [AllowAny]

    def get(self, request):
        from .courses_sheet import gate_course_links, get_sheet_courses

        authed = bool(getattr(request.user, "is_authenticated", False))
        courses = gate_course_links(get_sheet_courses(), authed)
        resp = Response(courses)
        resp["Cache-Control"] = "no-store"
        return resp


class OfflineMeetList(APIView):
    """GET /api/offline-meets/: active offline meets from OFFLINE_MEETS_SHEET_URL."""

    permission_classes = [AllowAny]

    def get(self, request):
        from .offline_meets_sheet import get_offline_meets

        meets = get_offline_meets()
        resp = Response({"meets": meets, "active_count": len(meets)})
        resp["Cache-Control"] = "no-store"
        return resp


class CronCheckSheetsView(APIView):
    """GET /api/cron/check-sheets/: refreshes Jobs & Offline Meets sheets and sends push alerts for new rows."""

    permission_classes = [AllowAny]

    def get(self, request):
        import os
        from .courses_sheet import get_sheet_courses
        from .lms_sheet import get_lms_courses
        from .offline_meets_sheet import get_offline_meets

        secret = os.environ.get("CRON_SECRET", "").strip()
        if secret:
            auth = request.headers.get("Authorization", "")
            token = auth.replace("Bearer ", "").strip() or request.query_params.get("secret", "").strip()
            if token != secret:
                return Response({"detail": "Unauthorized"}, status=401)

        jobs = sheet_jobs()
        meets = get_offline_meets()
        courses = get_sheet_courses()
        lms_courses = get_lms_courses()
        return Response({
            "ok": True,
            "jobs_count": len(jobs),
            "offline_meets_count": len(meets),
            "courses_count": len(courses),
            "lms_courses_count": len(lms_courses),
        })


class GoogleFormSubmitView(APIView):
    """POST /api/forms/submit/: submit native CWC modal answers to mentor's Apps Script webhook or Google Forms."""

    permission_classes = [AllowAny]

    def post(self, request):
        from .google_forms import submit_google_form

        form_key = (request.data.get("form_key") or "").strip()
        form_title = (request.data.get("form_title") or "").strip()
        answers = request.data.get("answers") or {}
        fields = request.data.get("fields") or {}
        ok, err = submit_google_form(form_key, answers, fields=fields, form_title=form_title)
        if not ok:
            return Response({"detail": err}, status=400)
        return Response({"ok": True})


class LMSCourseList(APIView):
    """GET /api/lms/courses/: list batch-filtered LMS courses with deadline & per-user progress."""

    permission_classes = [AllowAny]

    def get(self, request):
        from .lms_sheet import get_lms_courses, get_student_lms_access
        from .models import LMSLessonProgress

        force = request.query_params.get("refresh") == "1"
        courses = get_lms_courses(force=force)
        access = get_student_lms_access(request, force=force)
        has_access = access["has_access"]
        allowed_slugs = access["allowed_slugs"]

        done_by_course: dict[str, set[str]] = {}
        if has_access and getattr(request.user, "is_authenticated", False):
            rows = LMSLessonProgress.objects.filter(user_id=request.user.id, completed=True).values_list("course_slug", "lesson_id")
            for c_slug, lid in rows:
                done_by_course.setdefault(c_slug, set()).add(lid)

        out = []
        for c in courses:
            # For subscribed or expired students, show ONLY courses assigned to their batch
            if (has_access or access["expired"]) and allowed_slugs is not None and c["slug"] not in allowed_slugs:
                continue
            done = len(done_by_course.get(c["slug"], set()))
            total = c["lesson_count"] or 1
            out.append({
                "slug": c["slug"],
                "title": c["title"],
                "track": c["track"],
                "blurb": c["blurb"],
                "lesson_count": c["lesson_count"],
                "module_count": c["module_count"],
                "video_count": c["video_count"],
                "notes_count": c["notes_count"],
                "task_count": c["task_count"],
                "completed_count": done if has_access else 0,
                "progress_pct": round((done / total) * 100) if has_access else 0,
            })
        resp = Response({
            "has_access": has_access,
            "reason": access["reason"],
            "expired": access["expired"],
            "deadline": access["deadline"],
            "days_left": access["days_left"],
            "batches": access["batches"],
            "student_name": access["student_name"],
            "courses": out,
        })
        resp["Cache-Control"] = "no-store"
        return resp


class LMSCourseDetail(APIView):
    """GET /api/lms/courses/<slug>/: full modules/lessons only for authorized batch & active deadline."""

    permission_classes = [AllowAny]

    def get(self, request, slug):
        from .lms_sheet import gate_lms_course, get_lms_courses, get_student_lms_access
        from .models import LMSLessonProgress, LMSTaskSubmission

        force = request.query_params.get("refresh") == "1"
        courses = get_lms_courses(force=force)
        course = next((c for c in courses if c["slug"] == slug), None)
        if not course:
            return Response({"detail": "Course not found."}, status=404)

        access = get_student_lms_access(request, course_slug=slug, force=force)
        has_access = access["has_access"]
        completed_ids = set()
        submissions = {}
        if has_access and getattr(request.user, "is_authenticated", False):
            completed_ids = set(
                LMSLessonProgress.objects.filter(
                    user_id=request.user.id, course_slug=slug, completed=True
                ).values_list("lesson_id", flat=True)
            )
            for s in LMSTaskSubmission.objects.filter(user_id=request.user.id, course_slug=slug):
                submissions[s.lesson_id] = {
                    "submission_url": s.submission_url,
                    "notes": s.notes,
                    "status": s.status,
                    "updated_at": s.updated_at.isoformat(),
                }

        data = gate_lms_course(course, has_access, completed_ids, submissions)
        data.update({
            "reason": access["reason"],
            "expired": access["expired"],
            "deadline": access["deadline"],
            "days_left": access["days_left"],
            "batches": access["batches"],
            "student_name": access["student_name"],
        })
        resp = Response(data)
        resp["Cache-Control"] = "no-store"
        return resp


class LMSLessonComplete(APIView):
    """POST /api/lms/lessons/<lesson_id>/complete/: mark or toggle lesson completion."""

    permission_classes = [IsAuthenticated]

    def post(self, request, lesson_id):
        from .lms_sheet import user_has_lms_access
        from .models import LMSLessonProgress

        course_slug = (request.data.get("course_slug") or "").strip()[:80]
        if not user_has_lms_access(request, course_slug=course_slug):
            return Response({"detail": "LMS access expired or not active for this batch."}, status=403)
        completed = bool(request.data.get("completed", True))
        obj, _ = LMSLessonProgress.objects.update_or_create(
            user_id=request.user.id,
            lesson_id=lesson_id,
            defaults={"course_slug": course_slug, "completed": completed},
        )
        return Response({"ok": True, "lesson_id": obj.lesson_id, "completed": obj.completed})


class LMSLessonSubmit(APIView):
    """POST /api/lms/lessons/<lesson_id>/submit/: save a student's task link / notes."""

    permission_classes = [IsAuthenticated]

    def post(self, request, lesson_id):
        from .lms_sheet import user_has_lms_access
        from .models import LMSTaskSubmission

        course_slug = (request.data.get("course_slug") or "").strip()[:80]
        if not user_has_lms_access(request, course_slug=course_slug):
            return Response({"detail": "LMS access expired or not active for this batch."}, status=403)
        submission_url = (request.data.get("submission_url") or "").strip()[:500]
        notes = (request.data.get("notes") or "").strip()[:2000]
        if not submission_url and not notes:
            return Response({"detail": "Please add a submission link or notes."}, status=400)
        if submission_url and not submission_url.lower().startswith(("https://", "http://")):
            return Response({"detail": "Submission link must start with https:// or http://"}, status=400)

        obj, _ = LMSTaskSubmission.objects.update_or_create(
            user_id=request.user.id,
            lesson_id=lesson_id,
            defaults={
                "course_slug": course_slug,
                "submission_url": submission_url,
                "notes": notes,
                "status": "submitted",
            },
        )
        return Response({
            "ok": True,
            "lesson_id": obj.lesson_id,
            "submission": {
                "submission_url": obj.submission_url,
                "notes": obj.notes,
                "status": obj.status,
                "updated_at": obj.updated_at.isoformat(),
            },
        })
class AgentCatalogView(APIView):
    permission_classes = [AllowAny]

    def get(self, request):
        expected_key = os.environ.get("AGENT_API_KEY", "")
        provided_key = request.headers.get("X-API-Key", "")

        if not expected_key or not hmac.compare_digest(provided_key, expected_key):
            return Response({"detail": "Unauthorized"}, status=401)

        roadmaps = list(
            Roadmap.objects.values("slug", "title", "category", "is_pro")[:20]
        )
        live_jobs = [
            {
                "title": j.get("title", ""),
                "company": j.get("company", ""),
                "location": j.get("location", ""),
                "job_type": j.get("job_type", ""),
                "apply_url": j.get("apply_url", ""),
            }
            for j in sheet_jobs()[:20]
        ]
        if len(live_jobs) < 20:
            live_jobs.extend(
                Job.objects.values("title", "company", "location", "job_type", "apply_url")[: 20 - len(live_jobs)]
            )
        return Response({"roadmaps": roadmaps, "jobs": live_jobs})


class AgentMCPView(APIView):
    """POST /api/mcp/: JSON-RPC 2.0 MCP endpoint for Copilot Studio (X-API-Key protected)."""

    permission_classes = [AllowAny]

    def post(self, request):
        expected_key = os.environ.get("AGENT_API_KEY", "")
        provided_key = request.headers.get("X-API-Key", "")
        if not expected_key or not hmac.compare_digest(provided_key, expected_key):
            return Response({"detail": "Unauthorized"}, status=401)

        body = request.data if isinstance(request.data, dict) else {}
        rpc_id = body.get("id")
        method = body.get("method", "")

        if method == "initialize":
            return Response({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {
                    "protocolVersion": "2024-11-05",
                    "capabilities": {"tools": {}},
                    "serverInfo": {"name": "cwc-catalog-mcp", "version": "1.0.0"},
                },
            })
        if method == "notifications/initialized":
            return Response(status=202)
        if method == "tools/list":
            return Response({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {
                    "tools": [
                        {
                            "name": "get_cwc_catalog",
                            "description": "Fetch live CWC roadmaps and open job listings from the database.",
                            "inputSchema": {
                                "type": "object",
                                "properties": {},
                            },
                        }
                    ]
                },
            })
        if method == "tools/call":
            tool_name = (body.get("params") or {}).get("name")
            if tool_name != "get_cwc_catalog":
                return Response({
                    "jsonrpc": "2.0",
                    "id": rpc_id,
                    "error": {"code": -32601, "message": f"Unknown tool: {tool_name}"},
                }, status=400)
            roadmaps = list(
                Roadmap.objects.values("slug", "title", "category", "is_pro")[:20]
            )
            live_jobs = [
                {
                    "title": j.get("title", ""),
                    "company": j.get("company", ""),
                    "location": j.get("location", ""),
                    "job_type": j.get("job_type", ""),
                    "apply_url": j.get("apply_url", ""),
                }
                for j in sheet_jobs()[:20]
            ]
            if len(live_jobs) < 20:
                live_jobs.extend(
                    Job.objects.values("title", "company", "location", "job_type", "apply_url")[: 20 - len(live_jobs)]
                )
            return Response({
                "jsonrpc": "2.0",
                "id": rpc_id,
                "result": {
                    "content": [
                        {
                            "type": "text",
                            "text": json.dumps({"roadmaps": roadmaps, "jobs": live_jobs}),
                        }
                    ]
                },
            })
        return Response({
            "jsonrpc": "2.0",
            "id": rpc_id,
            "error": {"code": -32601, "message": f"Method not found: {method}"},
        }, status=400)