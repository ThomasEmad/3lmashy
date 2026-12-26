"""A stored commission rate of 0 means "not recorded", not "free".

Tasks created before the rate was written down carry 0, and the completion path
fell back to the setting while the page read the 0. Both sides now ask one
function; this fills in the rate those rows were always charged at, so the
number on the page is the number that was taken.
"""

from django.conf import settings
from django.db import migrations


def forwards(apps, schema_editor):
    Task = apps.get_model("marketplace", "Task")
    rate = int(getattr(settings, "COMMISSION_RATE_BPS", 0) or 0)
    if not rate:
        return
    Task.objects.filter(commission_rate_bps=0).update(commission_rate_bps=rate)


def backwards(apps, schema_editor):
    """Nothing to undo: the rows now say what they were charged."""


class Migration(migrations.Migration):

    dependencies = [
        ("marketplace", "0022_withdrawal"),
    ]

    operations = [migrations.RunPython(forwards, backwards)]
