from django.core.exceptions import ValidationError

PUBLIC_DEFAULT_PASSWORD = '21millionBTC!'
MAX_LENGTH = 128


class MaximumLengthValidator:
    def validate(self, password, user=None):
        if len(password) > MAX_LENGTH:
            raise ValidationError(f'This password is too long. It can have at most {MAX_LENGTH} characters.')

    def get_help_text(self):
        return f'At most {MAX_LENGTH} characters.'


class PublicDefaultPasswordValidator:
    def validate(self, password, user=None):
        if password.lower() == PUBLIC_DEFAULT_PASSWORD.lower():
            raise ValidationError('This is the public default password. Choose another one.')

    def get_help_text(self):
        return 'Not the public default password.'
