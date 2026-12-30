from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('api', '0023_flag_default_passwords'),
    ]

    operations = [
        migrations.AddField(
            model_name='collectorsettings',
            name='energy_second_rate_enabled',
            field=models.BooleanField(default=False, help_text='Use a second price for a part of the day'),
        ),
        migrations.AddField(
            model_name='collectorsettings',
            name='energy_second_rate',
            field=models.DecimalField(
                decimal_places=4, default=0.12, max_digits=10,
                help_text='Energy cost per kWh during the second price period',
            ),
        ),
        migrations.AddField(
            model_name='collectorsettings',
            name='energy_second_rate_start',
            field=models.CharField(default='23:00', max_length=5, help_text='Second price starts (HH:MM, local time)'),
        ),
        migrations.AddField(
            model_name='collectorsettings',
            name='energy_second_rate_end',
            field=models.CharField(default='07:00', max_length=5, help_text='Second price ends (HH:MM, local time)'),
        ),
    ]
