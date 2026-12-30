from django.conf import settings
from django.db import models


class UserSecurity(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='security')
    must_change_password = models.BooleanField(default=False)
    temporary_password_expires_at = models.DateTimeField(blank=True, null=True)

    class Meta:
        db_table = 'user_security'


class LoginAttempt(models.Model):
    scope = models.CharField(max_length=8)
    # A digest: people sometimes type their password in the username field
    key = models.CharField(max_length=64)
    failures = models.PositiveIntegerField(default=0)
    last_failure_at = models.DateTimeField(db_index=True)
    blocked_until = models.DateTimeField(blank=True, null=True)

    class Meta:
        db_table = 'login_attempts'
        constraints = [models.UniqueConstraint(fields=['scope', 'key'], name='login_attempt_scope_key')]
