# Architecture Overview

## Initial topology
```text
Browser
  |
  v
Next.js web application
  | HTTPS / JSON API
  v
FastAPI modular monolith
  |-- instruments and watchlists (future)
  |-- market data domain (future)
  |-- technical analysis (future)
  |-- SMC/ICT analysis (future)
  |-- quantitative signals (future)
  |-- AI explanation and scenario review (future)
  |-- backtesting (future)
  +--> PostgreSQL / Supabase (schema pending approval)
  +--> Redis (cache and background jobs, future)
  +--> Licensed market data providers (not configured)
  +--> Configurable LLM provider (not configured)
```

## Trust boundaries
- Browser: public UI and publishable Supabase key only.
- API: trusted server-side boundary; secrets are server-only.
- Database: RLS and explicit ownership policies required before client access.
- Providers: adapter interface; provider data is untrusted until validated.

## Data and decision flow
1. Ingest provider data with source and timestamps.
2. Validate and normalize market data.
3. Persist raw/normalized snapshots according to retention policy.
4. Run deterministic technical/quantitative calculations.
5. Ask the LLM to explain supplied evidence and critique scenarios.
6. Persist analysis versions and signal lifecycle transitions.

No market ingestion or trade signal generation is active in this scaffold.
