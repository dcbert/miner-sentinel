# Troubleshooting

## Common problems

| Problem | What to check |
|---|---|
| You forgot your password | An admin resets it in **Settings → Users**, or run `reset_password` on the server: see [Users and passwords](reference/maintenance#reset-a-password-on-the-server). |
| "Too many wrong passwords" | Wait for the time shown (at most 15 minutes). A browser where you logged in before has its own count, so try that one. `reset_password` on the server ends the wait at once. |
| "The server refused this request for safety" when you save or change a password | Reload the page. Behind a proxy or tunnel, let it pass the original `Host` header, or add the address in your browser to `CSRF_TRUSTED_ORIGINS`: see [Access through a tunnel or proxy](getting-started/docker#access-through-a-tunnel-or-proxy). |
| The temporary password does not work | It works for 24 hours. Ask for a new one. |
| After an update, the app only shows "Choose a new password" | Your account still had the public default password. Choose your own; after that everything works as before. |
| A miner is always offline | From the MinerSentinel machine, can you reach it? AxeOS: open `http://<miner-ip>` in a browser. Avalon: TCP port 4028 must be reachable. Check the IP and port in **Settings → Miners**. |
| "No answer from ..." or "... refused the connection" | The first: the miner is off, or the IP is wrong. The second: something answers at that IP, but not on that port; check the make and the IP. The full error is in the data-service log. |
| Hashrate shows, but temperature, power or fan show 0 | MinerSentinel did not find those values in the miner's reply. This usually means a model or firmware whose reply looks different. [Capture the raw output](#capture-the-raw-output-of-a-miner) and open an issue. |
| Overview is empty | Wait for a poll, or click **Settings → Data & costs → Read miners now**. Check the collector status there. |
| An alert came in chat but is not in the app | Open **Activity → All**. |
| Controls are greyed out | The miner must be online (seen recently). |
| No frequency or voltage controls on an Avalon | Expected: they are not reliable on home Avalon miners. Use work mode and fan, or the tuning profile with Mujina firmware. |
| Collector shows No device answering | The service runs, but no enabled miner replied to the last poll. Check that the miners are on and that their IP addresses are still correct. |
| Collector shows Unreachable | Docker: `docker compose ps` and `docker compose logs data-service`. |
| Pool numbers look wrong | Check the pool type and address in **Settings → Pool**, and **Mining → Pool** for the stratum comparison. |

## Capture the raw output of a miner

When a value is missing or wrong, the raw reply of the miner shows what it really sends. Attach it to your issue.

1. Open the miner's page (**Mining**, then the miner).
2. Open the **⋯** menu and click **Copy diagnostics**. MinerSentinel asks the miner again, which can take some seconds. It only reads data.
3. Paste the text into your issue.

If your browser does not allow copying (common when you open MinerSentinel over plain `http://`), the text opens in a box. Click **Select all** and copy it.

The text contains the app version, the miner's make, model and firmware, the collector errors and the raw reply of the miner. When the miner does not answer, you still get the rest.

::: warning Read the text before you post it
MinerSentinel removes wallet addresses, pool users, worker names, passwords, tokens, Wi-Fi names, MAC and serial numbers, IP addresses and host names on the server. Well-known public pools, such as CKPool or Public Pool, stay readable. A new firmware can add a field that MinerSentinel does not know, so check the text once.
:::

## Logs and checks (Docker)

```bash
docker compose logs -f data-service
docker compose exec backend python manage.py verify_device_unification
docker compose exec data-service wget -qO- http://localhost:5000/status
```

## Still stuck?

[Open an issue](https://github.com/dcbert/miner-sentinel/issues/new) with the text from **Copy diagnostics**. If you cannot add the miner, give its model and firmware version and the MinerSentinel version (shown in **Settings → About**).
