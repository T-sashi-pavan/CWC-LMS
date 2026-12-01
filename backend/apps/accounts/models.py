import uuid

from django.db import models


class Profile(models.Model):
    """App-side profile for a Supabase Auth user (keyed by the Supabase user UUID)."""

    class Plan(models.TextChoices):
        FREE = "free", "Free"
        PRO = "pro", "Pro (₹499)"

    user_id = models.UUIDField(unique=True, default=uuid.uuid4, editable=False)
    email = models.EmailField(blank=True)
    full_name = models.CharField(max_length=150, blank=True)
    plan = models.CharField(max_length=10, choices=Plan.choices, default=Plan.FREE)
    pro_until = models.DateTimeField(null=True, blank=True)
    progress = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.email or str(self.user_id)

    @property
    def is_pro(self):
        return self.plan == self.Plan.PRO


class PushSubscription(models.Model):
    """Web Push (VAPID) subscription for browser / PWA / TWA notifications."""

    user_id = models.UUIDField(null=True, blank=True, db_index=True)
    endpoint = models.URLField(max_length=500, unique=True)
    p256dh = models.CharField(max_length=255)
    auth = models.CharField(max_length=255)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f"PushSub({self.user_id or 'anon'})"


class NotificationState(models.Model):
    """Tracks previously seen IDs for Google Sheets so only newly added rows trigger push alerts."""

    key = models.CharField(max_length=40, unique=True)
    seen_ids = models.JSONField(default=list, blank=True)
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f"{self.key} ({len(self.seen_ids)} seen)"
