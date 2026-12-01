# Supabase Phase 1 Audit

## Project
- Project ref: `jsgpyklgsjdejziruszv`
- Region: `ap-southeast-1` (Singapore)
- PostgreSQL: 17.12
- Project status checked: `ACTIVE_HEALTHY`

## Database state
- The `public` schema currently contains no application tables.
- No application migration has been applied.
- Supabase extension inventory includes PostgreSQL extensions such as pg_cron, pg_partman, PostGIS, and vector.
- TimescaleDB was not present in the available extension inventory at the time of inspection.

## Impact
The Phase 0 SQL blueprint defines four Timescale hypertables. Do not run it unchanged against this Supabase project. Before data schema implementation, choose and document one of:
1. Replace hypertables with native PostgreSQL declarative time partitioning and scheduled maintenance compatible with Supabase; or
2. Host time-series workloads on a separately managed TimescaleDB-compatible service and retain Supabase for application/authentication data.

## Security and migration gates
- Design RLS for every exposed table before applying migrations.
- Use Supabase Auth for identity; do not duplicate password storage in application tables.
- Browser clients use the publishable key only.
- Keep secret/service-role credentials server-side.
- Apply DDL through reviewed, versioned migrations and verify the resulting schema after each migration.

This is a point-in-time inspection. Re-check project capabilities and extension availability before implementation.
