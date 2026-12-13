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
| http://localhost:8000/admin/ | Django admin |

To open it from another computer, use `http://<server-ip>:3000`. The server's IP must be in `ALLOWED_HOSTS`; otherwise every API call is refused and login fails. Use the IP address: the development web server refuses other host names (such as `myserver.lan`).

## Default login

- **Username:** `satoshi`
- **Password:** `21millionBTC!`

Set your own with `DEFAULT_USERNAME`, `DEFAULT_PASSWORD` and `DEFAULT_EMAIL` in `.env` **before the first start**, or change the password after login in the Django admin.

::: warning
Do not expose the default login to the internet. Change the password first.
:::

## Production compose

`docker-compose.prod.yml` runs the published images with production settings (gunicorn and nginx, web app on port 3000). See [Production compose](../reference/maintenance#production-compose).

Continue with [First login and first miner](./first-miner).
