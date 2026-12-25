# SkillBridge

SkillBridge connects students, academic staff, employers and institutions. This branch uses a static HTML, CSS and JavaScript interface and a FastAPI backend. The homepage contains illustrative profiles. Records from the seeded catalogue are marked as demos.

## Local development

Use Python 3.12 in a virtual environment. From the project root, run the following commands.

```sh
python -m pip install -r backend/requirements.txt
python -m uvicorn main:app --app-dir backend --reload
```

In another terminal run `python -m http.server 5500 --bind 127.0.0.1` in the repository root. Open [the portal](http://127.0.0.1:5500) and [API documentation](http://127.0.0.1:8000/docs). The local portal uses the loopback API by default. The launch scripts also start the backend.

With no local database URL, the API creates a SQLite file in its working directory and seeds a sample catalogue. Set DATABASE_URL in the process environment to use PostgreSQL. Bare postgres and postgresql URLs and the explicit postgresql+psycopg form use the installed psycopg 3 driver. The example environment file documents settings and is not loaded automatically. Use `docker compose up --build` for the local pgvector stack.

## Tests

Run these on a development machine. The default commands create temporary SQLite databases and disable external providers.

```sh
python -m pip install -r backend/requirements-dev.txt
python tests/smoke_test.py
python -m playwright install chromium
python tests/browser_test.py
```

Set CHROME_BIN if Chromium is already installed. The API suite compares successful checks to the full OpenAPI operation list. The browser test starts an isolated server, creates four role accounts, checks navigation at five viewport widths and follows a student application through an employer decision. For a disposable PostgreSQL cluster only, the smoke test accepts `--postgres-test` and creates a new schema in the loopback database sbtest on port 5619.

## Hosting and data

Vercel publishes only the eight public assets. Its /api rewrite connects the portal to the existing Render service so browsers can use the HttpOnly session cookie on the site origin. Separate-origin development hosts can use a tab-scoped token when the server returns one. The API supports a comma-separated list of exact frontend origins in FRONTEND_ORIGIN.

For a Render deployment, confirm that DATABASE_URL targets the intended persistent database and verify a recoverable backup before replacing an existing service. A local SQLite file on a temporary filesystem can be lost on restart. The health endpoint reports the revision, database engine and vector capability without exposing credentials.

Adzuna data requires ADZUNA_APP_ID and ADZUNA_APP_KEY. Configure MARKET_SYNC_SECRET for explicit synchronization. Semantic search uses lexical ranking without OPENAI_API_KEY and pgvector. Tests use a fixture for external jobs and do not contact paid providers.

The separate Phase 3 career preview and the portal redesign are independent branches.
