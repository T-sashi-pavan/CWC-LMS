from django.db import models


class Tiered(models.Model):
    """Base for anything that can be Free or Pro-only."""

    is_pro = models.BooleanField(default=False, help_text="Tick for subscription (₹499) content")
    order = models.PositiveIntegerField(default=0)

    class Meta:
        abstract = True
        ordering = ["order", "id"]


class Roadmap(Tiered):
    class Category(models.TextChoices):
        AI = "ai", "AI & Data Science"
        FULLSTACK = "fullstack", "Full Stack"
        DATA = "data", "Data & Analytics"
        CLOUD = "cloud", "Cloud, DevOps & Automation"

    slug = models.SlugField(unique=True)
    category = models.CharField(max_length=12, choices=Category.choices, default=Category.AI)
    tagline = models.CharField(max_length=200, blank=True)
    featured = models.BooleanField(default=False, help_text="Shown to visitors who are not logged in (keep to a few)")
    # Full structured roadmap (phases, modules, labs, tech stack ...). Built by `manage.py import_roadmaps`.
    content = models.JSONField(default=dict, blank=True)
    title = models.CharField(max_length=120)
    summary = models.CharField(max_length=300)
    duration = models.CharField(max_length=40, blank=True, help_text="e.g. 8 weeks")
    steps = models.JSONField(default=list, help_text='List of {"title": "...", "detail": "..."}')

    def __str__(self):
        return self.title


class Interview(Tiered):
    class Kind(models.TextChoices):
        MOCK = "mock", "Mock interview"
        AI = "ai", "AI interview"
        VIDEO = "video", "Video simulation"

    kind = models.CharField(max_length=10, choices=Kind.choices)
    title = models.CharField(max_length=120)
    description = models.CharField(max_length=300)
    level = models.CharField(max_length=40, blank=True)
    duration_min = models.PositiveIntegerField(default=30)

    def __str__(self):
        return f"[{self.kind}] {self.title}"


class Job(Tiered):
    title = models.CharField(max_length=140)
    company = models.CharField(max_length=120)
    location = models.CharField(max_length=120)
    job_type = models.CharField(max_length=40, default="Full-time")
    salary = models.CharField(max_length=60, blank=True)
    apply_url = models.URLField(blank=True)
    posted_at = models.DateField(auto_now_add=True)

    class Meta(Tiered.Meta):
        ordering = ["-posted_at", "order", "id"]

    def __str__(self):
        return f"{self.title} @ {self.company}"


class Testimonial(models.Model):
    name = models.CharField(max_length=100)
    role = models.CharField(max_length=140, help_text="e.g. Software Engineer at XYZ")
    quote = models.TextField()
    order = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ["order", "id"]

    def __str__(self):
        return self.name


class LMSLessonProgress(models.Model):
    """Per-user completion tracking for dynamic LMS lessons."""

    user_id = models.UUIDField(db_index=True)
    course_slug = models.SlugField(max_length=80, db_index=True)
    lesson_id = models.CharField(max_length=64, db_index=True)
    completed = models.BooleanField(default=True)
    completed_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("user_id", "lesson_id")

    def __str__(self):
        return f"{self.user_id} · {self.lesson_id} ({'done' if self.completed else 'open'})"


class LMSTaskSubmission(models.Model):
    """Student task / assignment submission (GitHub, Drive, or Docs link + notes)."""

    user_id = models.UUIDField(db_index=True)
    course_slug = models.SlugField(max_length=80, db_index=True)
    lesson_id = models.CharField(max_length=64, db_index=True)
    submission_url = models.URLField(max_length=500, blank=True)
    notes = models.TextField(blank=True)
    status = models.CharField(max_length=20, default="submitted")
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        unique_together = ("user_id", "lesson_id")

    def __str__(self):
        return f"{self.user_id} · {self.lesson_id} ({self.status})"
