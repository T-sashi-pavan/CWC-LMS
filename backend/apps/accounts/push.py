import json
import logging
import threading

from django.conf import settings
from pywebpush import WebPushException, webpush

from .models import NotificationState, PushSubscription

log = logging.getLogger(__name__)


def send_push(sub: PushSubscription, title: str, body: str, url: str = "/") -> bool:
    """Send one Web Push notification. Returns False and deletes expired subscriptions."""
    if not settings.VAPID_PRIVATE_KEY:
        return False
    payload = json.dumps({
        "title": title,
        "body": body,
        "url": url,
        "icon": "/favicon-192.png",
        "badge": "/favicon-48.png",
    })
    try:
        webpush(
            subscription_info={
                "endpoint": sub.endpoint,
                "keys": {"p256dh": sub.p256dh, "auth": sub.auth},
            },
            data=payload,
            vapid_private_key=settings.VAPID_PRIVATE_KEY,
            vapid_claims={"sub": settings.VAPID_CLAIM_EMAIL},
        )
        return True
    except WebPushException as exc:
        status = getattr(getattr(exc, "response", None), "status_code", None)
        if status in (404, 410):
            sub.delete()
        else:
            log.warning("WebPush failed (%s): %s", status, exc)
        return False


def broadcast_push(title: str, body: str, url: str = "/") -> tuple[int, int]:
    """Send a notification to all subscribed users. Returns (sent_count, total_count)."""
    subs = list(PushSubscription.objects.all())
    sent = sum(1 for s in subs if send_push(s, title, body, url))
    return sent, len(subs)


def notify_new_items(key: str, current_ids: list[str], build_msg, async_send: bool = True) -> int:
    """Compare current_ids against DB NotificationState; broadcast push only for newly added IDs."""
    if not current_ids or not settings.VAPID_PRIVATE_KEY:
        return 0
    try:
        state, created = NotificationState.objects.get_or_create(
            key=key,
            defaults={"seen_ids": list(current_ids[-2000:])},
        )
        if created:
            return 0  # First run: seed baseline without spamming existing items

        seen = set(state.seen_ids or [])
        new_ids = [i for i in current_ids if i not in seen]
        if not new_ids:
            return 0

        # Persist merged seen_ids immediately so concurrent requests never double-notify
        merged = list(dict.fromkeys(list(state.seen_ids or []) + new_ids))[-2000:]
        state.seen_ids = merged
        state.save(update_fields=["seen_ids", "updated_at"])

        msg = build_msg(new_ids)
        if not msg:
            return 0
        title, body, url = msg
        if async_send:
            threading.Thread(target=broadcast_push, args=(title, body, url), daemon=True).start()
        else:
            broadcast_push(title, body, url)
        return len(new_ids)
    except Exception as exc:
        log.warning("notify_new_items(%s) failed: %s", key, exc)
        return 0

