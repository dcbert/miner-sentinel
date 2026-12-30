# Install on Umbrel

1. Open the **App Store** on your Umbrel and search for **MinerSentinel**.
2. Click **Install**. Umbrel downloads the images and starts the app.
3. Open the app. Umbrel shows the login for this app on its page:
   - **Username:** `admin`
   - **Password:** the app password Umbrel generated for MinerSentinel (shown on the app page in Umbrel).

The web app runs on port **3082** of your Umbrel (Umbrel opens it for you).

Continue with [First login and first miner](./first-miner).

## Users and passwords

Open **Settings → Users** to change your username or password, or to add other people. When you change the password, Umbrel still shows the first one: Umbrel does not know about the change.

## Forgot your password?

Another admin can reset it in **Settings → Users**. Without an admin:

1. If you never changed the password: right-click the MinerSentinel icon. Umbrel shows the default username and password.
2. If you changed it: open **Settings → Advanced settings → Terminal → App → MinerSentinel**.
3. Type `python manage.py reset_password` and press Enter.
4. Open MinerSentinel, log in with the temporary password (it works for 24 hours), and choose a new one.

If the command is not found in step 3, your version of the app opens another container. Choose **umbrelOS** in the Terminal page and run:

```bash
sudo docker exec -it miner-sentinel_backend_1 python manage.py reset_password
```

These steps come from the umbrelOS source code. They have not been tried on a device yet.

## Updates

Umbrel installs new versions from the App Store. On every start the app applies any database changes itself; you do not need to run commands. After an update, the app shows [what changed](../reference/maintenance#version-and-release-notes).

## Alerts on Umbrel

ntfy is the easiest alert channel on Umbrel: install the ntfy app (or use ntfy.sh), then paste the topic URL in **Settings → Alerts**. See [Alerts](../guide/alerts).
