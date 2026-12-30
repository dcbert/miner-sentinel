import os

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand
from django.db import transaction

from api import accounts
from api.password_validators import PUBLIC_DEFAULT_PASSWORD


class Command(BaseCommand):
    help = 'Create the first admin from DJANGO_SUPERUSER_* when the database has no user at all.'

    @transaction.atomic
    def handle(self, *args, **options):
        if User.objects.exists():
            self.stdout.write('Users exist: the DEFAULT_* login settings are not used.')
            return
        username = os.environ.get('DJANGO_SUPERUSER_USERNAME')
        password = os.environ.get('DJANGO_SUPERUSER_PASSWORD')
        if not username or not password:
            self.stdout.write(self.style.WARNING(
                'No user yet, and no username and password are set. No user was created.'))
            return
        user = User.objects.create_superuser(
            username=username, email=os.environ.get('DJANGO_SUPERUSER_EMAIL', ''), password=password,
        )
        if password == PUBLIC_DEFAULT_PASSWORD:
            accounts.require_password_change(user)
        self.stdout.write(f'Created the first admin: {username}')
