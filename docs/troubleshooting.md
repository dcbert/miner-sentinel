# Troubleshooting

## Common problems

| Problem | What to check |
|---|---|
| A miner is always offline | From the MinerSentinel machine, can you reach it? AxeOS: open `http://<miner-ip>` in a browser. Avalon: TCP port 4028 must be reachable. Check the IP and port in **Settings → Devices**. |
| Hashrate shows, but temperature, power or fan show 0 | MinerSentinel did not find those values in the miner's reply. This usually means a model or firmware whose reply looks different. [Capture the raw output](#capture-the-raw-output-of-a-miner) and open an issue. |
| Overview is empty | Wait for a poll, or click **Settings → Data Collector → Trigger Manual Poll**. Check the collector status there. |
| An alert came in chat but is not in the app | Open **Activity → All**. |
| Controls are greyed out | The miner must be online (seen recently). |
| No frequency or voltage controls on an Avalon | Expected: they are not reliable on home Avalon miners. Use work mode and fan. |
| Collector shows Unreachable | Docker: `docker compose ps` and `docker compose logs data-service`. |
| Pool numbers look wrong | Check the pool type and address in **Settings → Data Collector**, and **Mining → Pool** for the stratum comparison. |

## Capture the raw output of a miner

When a value is missing or wrong, the raw reply of the miner shows what it really sends. Attach it to your issue.

These commands only read data; they change nothing on the miner. ::: warning Remove private data before you post
The output can contain your wallet address, Wi-Fi name, host name, MAC address and serial number. Replace these values with `x` before you post it. Look for `MAC`, `DNA`, `stratumUser`, `fallbackStratumUser`, `ssid`, `macAddr`, `hostname` and any `bc1…`, `1…` or `3…` address.
:::

### Avalon (cgminer API, port 4028)

Replace `<MINER-IP>`.

**Windows (PowerShell)**

```powershell
$c=New-Object Net.Sockets.TcpClient('<MINER-IP>',4028);$s=$c.GetStream();$b=[Text.Encoding]::ASCII.GetBytes('{"command":"estats"}');$s.Write($b,0,$b.Length);(New-Object IO.StreamReader($s)).ReadToEnd();$c.Close()
$c=New-Object Net.Sockets.TcpClient('<MINER-IP>',4028);$s=$c.GetStream();$b=[Text.Encoding]::ASCII.GetBytes('{"command":"version"}');$s.Write($b,0,$b.Length);(New-Object IO.StreamReader($s)).ReadToEnd();$c.Close()
```

**Linux / macOS**

```sh
echo -n '{"command":"estats"}' | nc <MINER-IP> 4028; echo
echo -n '{"command":"version"}' | nc <MINER-IP> 4028; echo
```

### AxeOS miners (Bitaxe, NerdQAxe, NMAxe)

Open `http://<MINER-IP>/api/system/info` in a browser and save the page.

### NerdNOS

Open `http://<MINER-IP>/api/status` in a browser and save the page.

## Logs and checks (Docker)

```bash
docker compose logs -f data-service
docker compose exec backend python manage.py verify_device_unification
docker compose exec data-service wget -qO- http://localhost:5000/status
```

## Still stuck?

[Open an issue](https://github.com/dcbert/miner-sentinel/issues/new) with your miner model, firmware version, the MinerSentinel version, and the raw output above.
