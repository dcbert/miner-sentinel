from django.db import migrations
from django.db.models import F


def close(apps, schema_editor):
    """Failed restarts were never listed as open problems, so the old ones must not all appear now."""
    apps.get_model('api', 'AlertEvent').objects.filter(
        event_type='user_reboot', severity='warn', resolved_at__isnull=True,
    ).update(resolved_at=F('created_at'))


class Migration(migrations.Migration):
    dependencies = [('api', '0024_second_energy_rate')]

    operations = [migrations.RunPython(close, migrations.RunPython.noop)]
