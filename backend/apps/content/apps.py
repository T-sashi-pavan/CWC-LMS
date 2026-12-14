import sys
from django.apps import AppConfig


class ContentConfig(AppConfig):
    name = "apps.content"
    label = "content"

    def ready(self):
        # Warm LMS cache in background on server boot (skip for management commands like migrate/check)
        if len(sys.argv) > 1 and sys.argv[1] in ("migrate", "makemigrations", "check", "test", "shell"):
            return
        from . import lms_sheet
        lms_sheet.trigger_background_refresh()
