def is_clean(value):
    """A string that the database and the password hashers can take: no NUL and no lone surrogate."""
    if not isinstance(value, str) or '\x00' in value:
        return False
    try:
        value.encode('utf-8')
    except UnicodeEncodeError:
        return False
    return True
