# Development setup

## With Docker

```bash
cp .env.example .env
docker compose up -d --build
```

The development compose mounts the source folders, so code changes reload. Web app on http://localhost:3000, API on http://localhost:8000.

## Tests

CI runs the same commands (`.github/workflows/ci.yml`).

**Frontend**

```bash
cd frontend
npm ci
npm run test:run
npm run lint
npm run build
```

**Backend**

```bash
pip install -r backend/requirements.txt -r backend/requirements-test.txt -r backend/requirements-dev.txt
PYTHONPATH=backend DJANGO_SETTINGS_MODULE=minersentinel.settings_test \
  python -m pytest backend/api/tests -c pyproject.toml
```

**Data service** (tests marked `integration` need real miners and are skipped in CI)

```bash
pip install -r data-service/requirements.txt -r data-service/requirements-dev.txt
PYTHONPATH=data-service python -m pytest data-service/tests -c pyproject.toml -m "not integration"
```

## This documentation

```bash
cd docs
npm install
npm run dev      # http://localhost:5173/miner-sentinel/
npm run build    # fails on a dead link
```

Change a page in the same pull request as the code it describes.

## Releases

The version number comes from the newest `## [x.y.z]` heading in `CHANGELOG.md`. The app shows that number and that section as release notes.

1. In `CHANGELOG.md`, rename `[Unreleased]` to `[x.y.z] - date`.
2. Run `npm run release-notes` in `frontend/` and commit `src/lib/release.json`. The Docker build of the frontend cannot read `CHANGELOG.md`, so this file is committed.
3. Set the same version in the `README.md` badge and in `umbrel/umbrel-app.yml` (with new `releaseNotes`). The frontend tests fail if one of these is different.
4. Run the **Build & Push for Umbrel** workflow with `vx.y.z`, or `build_and_push_for_umbrel.sh`. The workflow stops if the version does not match.
5. Update the app in the Umbrel app store repository.

## Pull requests

1. Branch from `main`, keep the change focused, match the existing style.
2. Add or update tests.
3. Run the checks above.
4. Open a pull request that says what changed and how you checked it.

Please follow the [Code of Conduct](https://github.com/dcbert/miner-sentinel/blob/main/CODE_OF_CONDUCT.md).
