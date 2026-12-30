# Install with Docker

You need Docker Engine with the Compose plugin, on a machine on the same network as your miners.

```bash
git clone https://github.com/dcbert/miner-sentinel.git
cd miner-sentinel
cp .env.example .env
```

Edit `.env` before the first start. At least change:

| Variable | Why |
|---|---|
| `POSTGRES_PASSWORD` | the database password |
| `SECRET_KEY` | a long random string; keeps logins secure |
| `ALLOWED_HOSTS` | the host names or IP you open the app with. Add the server's LAN IP (for example `192.168.1.50`) to open it from other computers |
| `CORS_ALLOWED_ORIGINS` | the address of the web app in the browser |

All variables are listed in [Configuration](../reference/configuration).

Start it:

```bash
docker compose up -d --build
```

| Address | What |
|---|---|
| http://localhost:3000 | the web app |
| http://localhost:8000/admin/ | Django admin (admins only) |

To open it from another computer, use `http://<server-ip>:3000`. The server's IP must be in `ALLOWED_HOSTS`; otherwise every API call is refused and login fails. Use the IP address: the development web server refuses other host names (such as `myserver.lan`).

## Default login

- **Username:** `satoshi`
- **Password:** `21millionBTC!`

This password is public, so the app asks you to choose your own one after the first login. Until you do that, nothing else works.

You can set your own login with `DEFAULT_USERNAME`, `DEFAULT_PASSWORD` and `DEFAULT_EMAIL` in `.env` **before the first start**. These values are used only while the database has no user at all.

::: warning
Do not expose the app to the internet before you changed the default password. See [Access through a tunnel or proxy](#access-through-a-tunnel-or-proxy).
:::

## Users and passwords

Open **Settings → Users** (or click your name in the sidebar) to change your username or password. An admin can also add users, reset their passwords, change their role and remove them. See [Users and passwords](../reference/maintenance#users-and-passwords).

## Forgot your password?

Another admin can reset it in **Settings → Users**. Without an admin, run this on the server:

```bash
docker exec -it minersentinel-backend python manage.py reset_password
```

Log in with the temporary password (it works for 24 hours) and choose a new one. No data is lost.

## Access through a tunnel or proxy

Use the [production compose](../reference/maintenance#production-compose) for this.

1. Serve the app over HTTPS and set `COOKIE_SECURE=True` in `.env`. With this setting, login works only over HTTPS.
2. Add the public host name (for example `miners.example.com`) to `ALLOWED_HOSTS`.
3. Let the proxy pass the original `Host` header, with the port. Most tunnels and proxies do this by default. In nginx it is `proxy_set_header Host $http_host;`.

The tunnel may end HTTPS and talk plain HTTP to MinerSentinel: that is fine. If your proxy changes the `Host` header, also add the public address to `CSRF_TRUSTED_ORIGINS`, for example `https://miners.example.com`.

## Database access

`docker-compose.yml` publishes PostgreSQL only on the machine itself (`127.0.0.1:5432`). To reach it from another computer, change the line under `postgres` → `ports` to `"5432:5432"`. Do this only on a network you trust, and set a strong `POSTGRES_PASSWORD` first.

## Production compose

`docker-compose.prod.yml` runs the published images with production settings (gunicorn and nginx, web app on port 3000). See [Production compose](../reference/maintenance#production-compose).

Continue with [First login and first miner](./first-miner).
