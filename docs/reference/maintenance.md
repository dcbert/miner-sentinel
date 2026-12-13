# Maintenance and upgrades

## Where your data is

Everything is in the PostgreSQL database: the `postgres_data` Docker volume, or `data/db` in the app folder on Umbrel.

## Retention

A daily job deletes metrics older than **Metrics retention** (default 90 days) and resolved Activity entries older than **Alert retention** (default: keep). Open alerts are never deleted. Set both in **Settings → Data Collector**.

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

**Settings → Devices → Export CSV** downloads the device list and up to 5000 Activity entries. It does not include metrics or settings.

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
- The login user (`DEFAULT_USERNAME`, default `satoshi`) is created on the first start.
- The data service starts after the backend is healthy. If it does not start, check `docker compose -f docker-compose.prod.yml logs backend` first.
- To upgrade: `docker compose -f docker-compose.prod.yml pull && docker compose -f docker-compose.prod.yml up -d`.

## Change your password

There is no password page in the app yet. Use the Django admin at `/admin/`, or:

```bash
docker compose exec backend python manage.py changepassword <username>
```

Changing `DEFAULT_PASSWORD` after the first start has no effect.
