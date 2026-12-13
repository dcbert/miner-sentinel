# Adding a miner make

A make touches all three services. Use an existing make as the model: `nerdnos` (read-only, HTTP) or `avalon` (TCP, with controls).

1. **Backend: register the make.** Add it to the make choices in `backend/api/models.py`, and its default protocol in `backend/api/serializers.py` (`DeviceWriteSerializer`). Add a migration if the choices change.
2. **Data service: the collector.** Add `data-service/collectors/<make>_collector.py`. It reads the miner and returns a `NormalizedDeviceSnapshot` (`collectors/normalized.py`) in canonical units: GH/s, °C, W, RPM, V, MHz. `DeviceDataWriter` stores it. Wire it into `data-service/app.py` next to the others (instance, device list per make, poll cycle).
3. **Controls (optional).** Add an adapter in `data-service/control/`, route it in `control/dispatcher.py`, and switch its actions on in `control/capabilities.py` **and** in the copy of the capability map in `backend/api/views.py`. Only switch on what you verified on a real miner.
4. **Discovery (optional).** Add a probe in `data-service/control/discovery.py`.
5. **Frontend.** Add the make to `frontend/src/lib/devices.js` (name and Add Device option) and `frontend/src/components/devices/MakeBadge.jsx`.
6. **Tests.** Put real replies from the miner in `data-service/tests/fixtures/<make>/` and test the collector against them.
   - **Scrub them first**: replace wallet addresses, MAC addresses, serial numbers and host names with placeholders (use `example` in placeholder addresses).
   - Add a test that the normalized values are what the miner reports.
7. **Docs.** Add a page under `docs/miners/` and a row in [Supported miners](../miners/).
