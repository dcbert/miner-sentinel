from django.conf import settings
from django.contrib.auth.hashers import check_password
from django.db import migrations

PUBLIC_DEFAULT_PASSWORD = '21millionBTC!'


def flag_default_passwords(apps, schema_editor):
    User = apps.get_model(*settings.AUTH_USER_MODEL.split('.'))
    UserSecurity = apps.get_model('api', 'UserSecurity')
    for user in User.objects.all().iterator():
        try:
            is_default = check_password(PUBLIC_DEFAULT_PASSWORD, user.password)
        except Exception:  # noqa: BLE001 — a damaged hash must not stop the start
            continue
        if is_default:
            UserSecurity.objects.update_or_create(user_id=user.pk, defaults={'must_change_password': True})


class Migration(migrations.Migration):

    dependencies = [('api', '0022_user_security')]

    operations = [migrations.RunPython(flag_default_passwords, migrations.RunPython.noop)]
