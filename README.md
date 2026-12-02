# Market Intelligence AI

Personal market-intelligence platform for Indonesian equities (BEI) and XAUUSD. The initial release is an analysis and decision-support system; it does not place broker orders.

## Phase 1 scope
- Modular-monolith repository foundation.
- Next.js + TypeScript frontend and Python + FastAPI backend.
- Local PostgreSQL and Redis development services.
- Environment templates, health checks, and basic tests.
- Legacy 47-table SQL remains under review and is not applied unchanged.

## Repository layout
```text
apps/api/       FastAPI application
apps/web/       Next.js application
infra/          Local development services
docs/           Phase status and technical notes
```

## Requirements
- Node.js 22+
- Python 3.12+
- Docker Engine/Desktop with Compose

## Local development
1. Copy the root `.env.example` to `.env` for local services, and copy `apps/web/.env.example` to `apps/web/.env.local` for the web app. Fill the Supabase publishable key locally; never commit it.
2. Start infrastructure: `docker compose -f infra/docker-compose.yml up -d`.
3. API: `cd apps/api && python -m venv .venv`; activate it, then `pip install -e ".[dev]" && uvicorn app.main:app --reload --port 8000`.
4. Web: `cd apps/web && npm install && npm run dev`.

Web: http://localhost:3000 · Login: http://localhost:3000/login · API: http://localhost:8000 · Health: http://localhost:8000/health

For Supabase email authentication, follow [AUTH_SETUP.md](docs/AUTH_SETUP.md).

## Security and data integrity
- Never commit `.env`, API keys, Supabase secret/service-role keys, broker credentials, or private certificates.
- Browser code may use only a Supabase publishable key with correctly configured RLS.
- Numeric entry, stop-loss, and take-profit levels must come from the quantitative engine, not an LLM.
- Stock SELL means exit/reduce/close a long position; stock short-selling is out of scope.
- Preserve source, observed time, ingestion time, and algorithm/model/prompt versions.
- Missing market-data providers must be represented as unavailable, never fabricated.

## Status
Phase 1 foundation is in progress. Live market ingestion, trading signals, and public deployment are not enabled yet. See `docs/PHASE1_STATUS.md`.
