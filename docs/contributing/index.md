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

## Pull requests

1. Branch from `main`, keep the change focused, match the existing style.
2. Add or update tests.
3. Run the checks above.
4. Open a pull request that says what changed and how you checked it.

Please follow the [Code of Conduct](https://github.com/dcbert/miner-sentinel/blob/main/CODE_OF_CONDUCT.md).
