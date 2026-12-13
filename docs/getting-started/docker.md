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
| `ALLOWED_HOSTS` | the host names or IP you open the app with |
| `CORS_ALLOWED_ORIGINS` | the address of the web app in the browser |
| `CSRF_TRUSTED_ORIGINS` | the same address; without it, login fails from any address other than `http://localhost:3000` |

All variables are listed in [Configuration](../reference/configuration).

Start it:

```bash
docker compose up -d --build
```

| Address | What |
|---|---|
| http://localhost:3000 | the web app |
| http://localhost:8000/admin/ | Django admin |

::: warning Open it on the same computer
This compose file runs the development web server, and the web app then always calls the API at `http://localhost:8000`. Opened from another computer, the page loads but login fails. To use it from other computers on your network, use [Umbrel](./umbrel), or adapt the production template described in [Maintenance](../reference/maintenance#production-compose).
:::

## Default login

- **Username:** `satoshi`
- **Password:** `21millionBTC!`

Set your own with `DEFAULT_USERNAME`, `DEFAULT_PASSWORD` and `DEFAULT_EMAIL` in `.env` **before the first start**, or change the password after login in the Django admin.

::: warning
Do not expose the default login to the internet. Change the password first.
:::

## Production compose

`docker-compose.prod.yml` runs the same services with production settings. See [Configuration](../reference/configuration) and [Maintenance and upgrades](../reference/maintenance).

Continue with [First login and first miner](./first-miner).
