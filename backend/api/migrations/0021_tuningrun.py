from django.db import migrations, models
import django.db.models.deletion
import django.utils.timezone


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0020_firmware_releases'),
    ]

    operations = [
        migrations.CreateModel(
            name='TuningRun',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('device_make', models.CharField(max_length=32)),
                ('device_key', models.CharField(max_length=64)),
                ('status', models.CharField(
                    choices=[
                        ('running', 'Running'), ('restoring', 'Restoring'), ('completed', 'Completed'),
                        ('cancelled', 'Cancelled'), ('aborted', 'Aborted'), ('failed', 'Failed'),
                        ('interrupted', 'Interrupted'), ('reverted', 'Reverted'),
                    ],
                    db_index=True, default='running', max_length=16,
                )),
                ('goal', models.CharField(max_length=16)),
                ('limits', models.JSONField(blank=True, default=dict)),
                ('timing', models.JSONField(blank=True, default=dict)),
                ('original', models.JSONField(blank=True, default=dict)),
                ('steps', models.JSONField(blank=True, default=list)),
                ('result', models.JSONField(blank=True, default=dict)),
                ('error', models.TextField(blank=True, default='')),
                ('restored', models.BooleanField(blank=True, null=True)),
                ('started_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('updated_at', models.DateTimeField(default=django.utils.timezone.now)),
                ('finished_at', models.DateTimeField(blank=True, null=True)),
                ('device', models.ForeignKey(
                    blank=True, null=True, on_delete=django.db.models.deletion.SET_NULL,
                    related_name='tuning_runs', to='api.device',
                )),
            ],
            options={'db_table': 'tuning_runs', 'ordering': ['-id']},
        ),
        migrations.AddIndex(
            model_name='tuningrun',
            index=models.Index(fields=['device_make', 'device_key', '-id'], name='tuning_run_device_idx'),
        ),
    ]
