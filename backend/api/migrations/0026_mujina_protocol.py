from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0025_close_old_failed_restarts'),
    ]

    operations = [
        migrations.AlterField(
            model_name='device',
            name='protocol',
            field=models.CharField(
                choices=[
                    ('http_axeos', 'HTTP AxeOS'),
                    ('cgminer_tcp', 'cgminer TCP'),
                    ('http_mujina', 'HTTP Mujina'),
                    ('http_nmaxe', 'HTTP NMAxe'),
                    ('http_nerdnos', 'HTTP NerdNOS'),
                    ('whatsminer_api', 'Whatsminer API'),
                    ('braiins', 'Braiins'),
                    ('custom', 'Custom'),
                ],
                max_length=32,
            ),
        ),
    ]
