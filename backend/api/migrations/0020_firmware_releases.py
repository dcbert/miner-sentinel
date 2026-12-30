from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0019_push_channels_and_retention'),
    ]

    operations = [
        migrations.AddField(
            model_name='collectorsettings',
            name='firmware_check_enabled',
            field=models.BooleanField(
                default=True,
                help_text='Check GitHub for newer miner firmware (calls api.github.com every 12 hours)',
            ),
        ),
        migrations.CreateModel(
            name='FirmwareRelease',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('family', models.CharField(max_length=32, unique=True)),
                ('latest_version', models.CharField(blank=True, max_length=100, null=True)),
                ('release_url', models.CharField(blank=True, max_length=500, null=True)),
                ('published_at', models.DateTimeField(blank=True, null=True)),
                ('checked_at', models.DateTimeField(blank=True, null=True)),
                ('last_success_at', models.DateTimeField(blank=True, null=True)),
                ('error', models.TextField(blank=True, null=True)),
            ],
            options={'db_table': 'firmware_releases'},
        ),
    ]
