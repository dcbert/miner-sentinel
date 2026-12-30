def keep_weekly_summary_state(rules: dict, stored) -> dict:
    """The data service owns last_sent_at; a settings save must not change it."""
    entry = stored.get('weekly_summary') if isinstance(stored, dict) else None
    if isinstance(entry, dict) and entry.get('last_sent_at'):
        rules['weekly_summary'] = {**rules['weekly_summary'], 'last_sent_at': entry['last_sent_at']}
    return rules
