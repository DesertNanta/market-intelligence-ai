# Technical Decisions

## TD-001 — Modular monolith
Use a modular monolith for the initial product to reduce operational complexity while preserving domain boundaries.

## TD-002 — Frontend and API
- Frontend: Next.js + TypeScript + Tailwind CSS.
- Backend: Python + FastAPI.
- Charts: TradingView Lightweight Charts to be evaluated when chart data contracts are defined.

## TD-003 — Local infrastructure
Use PostgreSQL 17 and Redis 7 through Docker Compose for local development. Production database hosting is separate and must be validated against selected Supabase capabilities.

## TD-004 — Supabase security
Use Supabase Auth for identity when implemented. Browser clients may use only publishable keys. Never expose secret/service-role keys. Every API-exposed table requires RLS and least-privilege policies.

## TD-005 — Legacy database blueprint
The existing 47-table SQL is an input for review, not an approved migration. Correct identified schema issues, define RLS, verify TimescaleDB availability/extension support, and test migrations before applying anything.

## TD-006 — Data provenance
Store provider/source identity, source timestamp, ingestion timestamp, and algorithm/model/prompt versions for reproducibility and auditability.

## TD-007 — Trading safety
The LLM must not calculate or invent entry, stop-loss, or take-profit numbers. The quantitative engine is the source of numeric trade levels. No automated broker execution in the initial scope. Stock short-selling is excluded.

## TD-008 — Time-series database compatibility
The Supabase project's available extension inventory did not include TimescaleDB during inspection. The legacy SQL's four hypertables therefore cannot be assumed to work on this project. Evaluate native PostgreSQL partitioning or a separate TimescaleDB-compatible service before designing and applying time-series migrations.

## TD-009 — Next.js and Supabase SSR authentication
Use a patched Next.js 16 release with its `proxy.ts` convention and Supabase `@supabase/ssr` cookie-based browser/server clients. Validate identity server-side with `auth.getClaims()`; do not authorize from unverified session objects. The browser receives only the publishable key. Authentication code is scaffolded but remains unverified against a real configured key and email redirect setup.
