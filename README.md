# Pfadi Koch

Web application for planning scout-camp meals and shopping. The foundation and MVP requirements are in `docs/`, and the work board is `MVP Kanban.md`.

## Prerequisites

- Docker with Compose, or Python 3.12, PostgreSQL and Node.js with pnpm for local development.
- A Supabase project with email/password sign-in and email confirmation enabled. Configure the Supabase site URL and allowed redirect URLs for `http://localhost:5173`.

Set `POSTGRES_PASSWORD` before first startup (e.g. use `openssl rand -hex 32`). Existing volumes retain their original database name, user and password: keep those values when upgrading. Set `SUPABASE_URL` and `SUPABASE_ANON_KEY` to the project URL and **publishable/anon key**. Allow `http://localhost:5173/login` as a redirect. The browser inherits these public values. Never put a service-role key in `.env`.

## Start with Docker Compose

```sh
cp .env.example .env
# Edit .env as described above.
docker compose up -d --build --wait
```

Compose starts PostgreSQL, applies backend migrations, and starts the backend and frontend. Open <http://localhost:5173>; the API documentation is at <http://localhost:8000/docs>. The database port is exposed at `localhost:5432`. Stop the services with `docker compose down`; database data persists in the `postgres_data` volume.

## Run without containerizing the application

Start PostgreSQL, then install dependencies and apply migrations:

```sh
docker compose up -d db
cd backend
python3.12 -m venv .venv
. .venv/bin/activate
pip install -r requirements-dev.txt
alembic upgrade head
uvicorn app.main:app --reload
```

In another terminal:

```sh
cd frontend
pnpm install --frozen-lockfile
pnpm run dev
```

Both services use the root `.env`. To regenerate frontend API types, start the backend and run `pnpm run generate:types` in `frontend/`.

## Verification

With the development dependencies installed, activate `backend/.venv`, then run `pnpm --dir frontend exec playwright install chromium` and `bash scripts/e2e.sh` from the project root. The script needs Docker Compose and free loopback ports 5432, 8000, 5173, 54321 and 8025. It creates an isolated stack with PostgreSQL, Supabase Auth and Mailpit; no hosted project or external mail delivery is involved. Only the temporary project and its volumes are removed. Use `CHROME_BIN` for an existing Chromium executable.

For backend tests alone, set `TEST_DATABASE_URL` to a separate PostgreSQL server with `CREATEDB` and run `pytest` in `backend`. Tests create and remove uniquely named databases. Run `ruff check .` and `ruff format --check .` there. In `frontend`, run `pnpm lint`, `pnpm format:check`, `pnpm type-check`, `pnpm test` and `pnpm build`. Regenerate Python locks with `uv pip compile --python-version 3.12 requirements.in -o requirements.txt`, then repeat for `requirements-dev.in` and `requirements-dev.txt`.

The private catalogue is available at `GET /api/v1/ingredients`. Recipe rows use either `ingredient_id` or a new `name` and optional `category`, plus `amount` and `unit`. Existing names require explicit selection. Migration 0005 preserves legacy duplicate IDs and disambiguates their names; back up persistent databases before upgrading.

## Security

Before publishing, set `VITE_OPERATOR_NAME`, `VITE_OPERATOR_ADDRESS` and `VITE_OPERATOR_EMAIL` to the operator's public details and rebuild the frontend. Check `/impressum` and `/datenschutz` against the actual hosting providers, processing locations, retention periods and applicable law. Account removal must include both the Supabase identity and the corresponding local `users` record; they are separate systems.

Keep Supabase credentials and local `.env` files out of version control. The public anon key identifies the project; access control must still be enforced by the backend and database. Production requires its own secrets, HTTPS, and deployment configuration.
