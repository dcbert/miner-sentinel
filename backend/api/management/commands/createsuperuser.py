"""Replaces Django's command because older compose files run `createsuperuser --no-input` at every start,
which brought a renamed or removed first user back as admin. `api` comes before django.contrib.auth in
INSTALLED_APPS for this."""
from django.contrib.auth.management.commands import createsuperuser
from django.core.management import call_command


class Command(createsuperuser.Command):
    def handle(self, *args, **options):
        if options['interactive']:
            return super().handle(*args, **options)
        call_command('create_first_admin', stdout=self.stdout, stderr=self.stderr)
