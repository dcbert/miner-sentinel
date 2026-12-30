# Maintenance and upgrades

## Where your data is

Everything is in the PostgreSQL database: the `postgres_data` Docker volume, or `data/db` in the app folder on Umbrel.

## Retention

A daily job deletes metrics older than **Keep history for** (default 90 days) and resolved Activity entries older than **Keep resolved alerts for** (default: keep). Open alerts are never deleted. Set both in **Settings → Data & costs**.

Run it by hand, with a dry run first:

```bash
docker compose exec backend python manage.py prune_retention --dry-run
docker compose exec backend python manage.py prune_retention
```

## Backup

There is no built-in backup. Back up the database with `pg_dump`:

```bash
docker compose exec -T postgres pg_dump -U minersentinel minersentinel > minersentinel-backup.sql
```

**Settings → Miners → Export CSV** downloads the device list and up to 5000 Activity entries. It does not include metrics or settings.

## Version and release notes

The running version is at the bottom of the sidebar (on a phone, open the menu) and in **Settings → About**. Add it to every issue you report. A development server shows `-dev` after the number.

After an update, the app shows the release notes of the new version once in each browser. A new browser or a fresh install does not show them.

## Upgrades

Every start applies database changes first (`migrate`), on Umbrel, development and production compose. With Docker:

```bash
git pull
docker compose up -d --build
```

Upgrading from 1.0.x to 1.1 or later moves your data to a unified schema automatically. Check it with:

```bash
docker compose exec backend python manage.py verify_device_unification
```

## Production compose

`docker-compose.prod.yml` uses the published images `dcbert/minersentinel-*` (tag from `MINERSENTINEL_VERSION`, default `latest`). Set `DEFAULT_PASSWORD` in `.env` first: the compose file refuses to run without it, for every command including `down` and `logs`.

```bash
docker compose -f docker-compose.prod.yml up -d
```

- Web app on `http://<server>:3000`, API on port 8000.
- The first admin (`DEFAULT_USERNAME`, default `satoshi`) is created only while the database has no user.
- The data service starts after the backend is healthy. If it does not start, check `docker compose -f docker-compose.prod.yml logs backend` first.
- To upgrade: `docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d`.

## Users and passwords

**Settings → Users** has two parts:

- **Your account**: change your username or password. After a password change this browser stays logged in, and all other sessions of your user end.
- **Users** (admins only): add a user, reset a password, change a role, remove a user. Each action asks for your own password. A new or reset user gets a temporary password that is shown once, works for 24 hours and only allows choosing a new password.

| | Admin | User |
|---|---|---|
| See all miners, pool, analytics and activity, and close alerts | yes | yes |
| Control and tune miners | yes | no |
| Add, edit and remove miners, change settings | yes | no |
| Change their own username and password | yes | yes |
| Add, reset and remove users, change roles | yes | no |
| Django admin `/admin/` | yes | no |

The last admin cannot be removed or made a user. An admin who still has a temporary password does not count. Users and groups are not edited in the Django admin.

Changes to users and accounts appear in **Activity** for admins only.

A new username has only the letters a to z, digits and `@ . + - _`, so that no name can look like another one. Names that exist already keep working.

### Password rules

A new password has 12 to 128 characters. All characters and spaces are allowed, and there are no rules like "one capital and one digit". Common passwords, passwords close to the username and the public default password are refused. Passwords set before these rules keep working, except the public default, which must be changed.

After 5 wrong passwords for a username, the next try must wait: 30 seconds, then twice as long each time, up to 15 minutes. People who are already logged in keep working.

A browser where you logged in before has its own count, for 180 days or until your password changes. So wrong tries from other people do not make it wait. A new browser shares its count with everybody else: a stranger who keeps trying your username can keep new browsers waiting. In that case use a browser you used before, or run `reset_password` on the server. Deleting the cookies of a browser makes it new again.

### Reset a password on the server

```bash
docker exec -it minersentinel-backend python manage.py reset_password [username] [--admin]
```

- With one admin you need no username. With more, the command asks, or you give the name.
- It prints a temporary password once, ends all sessions of that user, ends the wait after wrong passwords and enables a disabled account.
- `--admin` also gives the admin role. Use it when no admin is left.

On Umbrel, see [Forgot your password?](../getting-started/umbrel#forgot-your-password).

The `DEFAULT_*` login variables have an effect only while the database has no user at all. A change later does nothing.
