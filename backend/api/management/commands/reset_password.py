import sys

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from api import accounts


class Command(BaseCommand):
    help = 'Print a new temporary password for a user. Ends the sessions of that user.'

    def add_arguments(self, parser):
        parser.add_argument('username', nargs='?')
        parser.add_argument('--admin', action='store_true', help='also give the admin role')

    def handle(self, *args, **options):
        user = self._user(options['username'])
        with transaction.atomic():
            if options['admin']:
                user.is_superuser = user.is_staff = True
                user.save(update_fields=['is_superuser', 'is_staff'])
            password = accounts.set_temporary_password(user)
            accounts.record('user_password_reset', 'host', user.username,
                            f'Password of {user.username} was reset on the host'
                            + (', with the admin role' if options['admin'] else ''))
        self.stdout.write(f'Username: {user.username}')
        self.stdout.write(f'Temporary password: {password}')
        self.stdout.write('It works for 24 hours. After you log in, choose a new password.')
        if not user.is_superuser:
            self.stdout.write('This user is not an admin. Add --admin to give the admin role.')

    def _find(self, name):
        user = User.objects.filter(username=name).first()
        if user:
            return user
        matches = list(User.objects.filter(username__iexact=name)[:2])
        if len(matches) == 1:
            return matches[0]
        raise CommandError(f'No user with the name "{name}". Users: {self._names()}')

    def _names(self):
        return ', '.join(
            f'{u.username}{" (admin)" if u.is_superuser else ""}' for u in User.objects.order_by('username')
        )

    def _user(self, name):
        if name:
            return self._find(name)
        if not User.objects.exists():
            raise CommandError('There is no user. Restart the backend to create the first one.')
        admins = list(User.objects.filter(is_superuser=True)[:2])
        if len(admins) == 1:
            return admins[0]
        hint = 'python manage.py reset_password <username>' + ('' if admins else ' --admin')
        if sys.stdin is None or not sys.stdin.isatty():
            raise CommandError(f'Give a username: {hint}\nUsers: {self._names()}')
        self.stdout.write(f'Users: {self._names()}')
        if not admins:
            self.stdout.write('No user is an admin. Run the command again with --admin to repair this.')
        try:
            return self._find(input('Username: ').strip())
        except (EOFError, KeyboardInterrupt):
            raise CommandError(f'No username given: {hint}') from None
