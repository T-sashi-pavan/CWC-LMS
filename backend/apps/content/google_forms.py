"""Server-side form submission handler: posts to mentor's Google Apps Script webhooks (or Google Forms fallback)."""
import json
import logging
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from django.conf import settings

log = logging.getLogger(__name__)

FORM_ENDPOINTS = {
    "plan": "https://docs.google.com/forms/d/e/1FAIpQLScebFHozhuWO57itM9zJBSH3CC90OU6trprSLq_rZUXXa85WQ/formResponse",
    "simulator": "https://docs.google.com/forms/d/e/1FAIpQLSfW2JyV0uLCiCLqi0_zTtYGANYc8EQZyCaAJp02MLY9flSTtg/formResponse",
    "online_meet": "https://docs.google.com/forms/d/e/1FAIpQLSefBYQu0BgZg_FoonBTodtA35CvrXTcJo0NXaLXa9DcT_SzVw/formResponse",
    "offline_meet": "https://docs.google.com/forms/d/e/1FAIpQLSeW8TKisZ44A9qo-vI7c-Q2MuqgqzpFiVYtjO-4ruRirzaczQ/formResponse",
}


def _clean_fields(fields: dict) -> dict:
    cleaned = {}
    for k, v in fields.items():
        key = str(k).strip()
        if not key:
            continue
        if isinstance(v, list):
            joined = ", ".join(str(x).strip() for x in v if str(x).strip())
            if joined:
                cleaned[key] = joined
        else:
            val = str(v).strip()
            if val:
                cleaned[key] = val
    return cleaned


def _post_webhook(webhook_url: str, form_key: str, form_title: str, fields: dict) -> tuple[bool, str]:
    payload = json.dumps({
        "form_key": form_key,
        "form_title": form_title or form_key,
        "fields": fields,
    }).encode("utf-8")
    req = Request(
        webhook_url,
        data=payload,
        headers={
            "Content-Type": "application/json",
            "User-Agent": "cwc-forms-webhook/1.0",
        },
        method="POST",
    )
    try:
        with urlopen(req, timeout=15) as res:
            body = res.read().decode("utf-8", "replace")
            if 200 <= res.status < 400:
                try:
                    parsed = json.loads(body)
                except ValueError:
                    log.warning(
                        "Apps Script webhook %s returned non-JSON (ctype=%s). Ensure Web App is deployed as /exec with 'Who has access: Anyone'.",
                        form_key,
                        res.headers.get("Content-Type"),
                    )
                    return False, "Registration webhook is not publicly accessible. Please check Apps Script deployment ('Who has access: Anyone')."
                if isinstance(parsed, dict) and parsed.get("ok") is True:
                    return True, ""
                err = parsed.get("error") if isinstance(parsed, dict) else ""
                return False, err or "Form submission failed."
            return False, "Could not save your submission. Please try again."
    except HTTPError as exc:
        log.warning("Apps Script webhook %s returned HTTP %s", form_key, exc.code)
        return False, "Could not submit the form right now. Please try again."
    except Exception as exc:
        log.warning("Apps Script webhook %s failed: %s", form_key, exc)
        return False, "Could not reach the registration service right now. Please try again."


def submit_google_form(
    form_key: str,
    answers: dict,
    fields: dict | None = None,
    form_title: str = "",
) -> tuple[bool, str]:
    webhooks = getattr(settings, "FORMS_WEBHOOKS", {}) or {}
    webhook_url = (webhooks.get(form_key) or "").strip()

    if webhook_url:
        cleaned_fields = _clean_fields(fields if isinstance(fields, dict) and fields else (answers or {}))
        if not cleaned_fields:
            return False, "Please fill in the form fields."
        return _post_webhook(webhook_url, form_key, form_title, cleaned_fields)

    url = FORM_ENDPOINTS.get(form_key)
    if not url:
        return False, "Unknown form."
    if not isinstance(answers, dict) or not answers:
        return False, "Please fill in the form fields."

    pairs = []
    for k, v in answers.items():
        if not str(k).startswith("entry."):
            continue
        if isinstance(v, list):
            for item in v:
                s = str(item).strip()
                if s:
                    pairs.append((k, s))
        else:
            s = str(v).strip()
            if s:
                pairs.append((k, s))

    if not pairs:
        return False, "No valid form fields submitted."

    body = urlencode(pairs).encode("utf-8")
    req = Request(
        url,
        data=body,
        headers={
            "Content-Type": "application/x-www-form-urlencoded",
            "User-Agent": "Mozilla/5.0",
        },
        method="POST",
    )
    try:
        with urlopen(req, timeout=10) as res:
            return (200 <= res.status < 400), ""
    except HTTPError as exc:
        log.warning("Google Form %s returned HTTP %s", form_key, exc.code)
        return False, "Please check that all required fields are filled correctly."
    except Exception as exc:
        log.warning("Google Form %s failed: %s", form_key, exc)
        return False, "Could not reach Google Forms right now. Please try again."
