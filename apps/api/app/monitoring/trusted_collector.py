"""Phase 2C.6 manual collector: disposable, loopback PostgreSQL ONLY.

This proof-of-concept accepts NO remote host, Supabase credentials, project URL,
scheduler or message destination. It invokes a fixed reviewed read-only psql
report and returns a JSON dry-run health preview without sending notifications.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

from app.monitoring.partition_health import evaluate_partition_report

TEST_DATABASE = "market_ai_collector_ci"
TEST_ROLE = "market_monitor_ro"
TEST_HOST = "127.0.0.1"
PASSWORD_ENV = "P2C6_TEST_PG_PASSWORD"
SOURCE_CLASS = "EPHEMERAL_LOOPBACK_POSTGRES_TEST"
REPORT_FILE = (
    Path(__file__).resolve().parents[4] / "infra/db-tests/phase2c_partition_preflight.sql"
)
MAX_PSQL_OUTPUT = 100_000
IDENTITY_PREFIX = "p2c6_identity="
OBSERVED_PREFIX = "p2c6_observed_at="
IDENTITY_SQL = """
SELECT 'p2c6_identity=' || json_build_object(
  'database', current_database(),
  'role', current_user,
  'read_only', current_setting('transaction_read_only') = 'on',
  'superuser', r.rolsuper,
  'create_role', r.rolcreaterole,
  'create_db', r.rolcreatedb,
  'bypass_rls', r.rolbypassrls,
  'replication', r.rolreplication,
  'server_major', current_setting('server_version_num')::int / 10000
)::text
FROM pg_roles r WHERE r.rolname = current_user;
SELECT 'p2c6_observed_at=' ||
  to_char(clock_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
"""


def _safe_result(reason: str, *, status: str = "UNKNOWN") -> dict[str, Any]:
    """Never put raw SQL output, passwords or connection strings in results."""
    return {
        "status": status,
        "source_class": SOURCE_CLASS,
        "postgres_identity_checked": False,
        "supabase_production_connected": False,
        "reasons": [reason],
        "notification_preview": {
            "mode": "PREVIEW_ONLY",
            "send_enabled": False,
            "recipient": "NOT_CONFIGURED",
            "would_notify_if_approved": True,
        },
    }


def _parse_output(output: str, checked_at: datetime) -> dict[str, Any]:
    if not output or len(output) > MAX_PSQL_OUTPUT:
        return _safe_result("COLLECTOR_OUTPUT_INVALID")
    lines = [line.strip() for line in output.splitlines() if line.strip()]
    identities = [x[len(IDENTITY_PREFIX):] for x in lines if x.startswith(IDENTITY_PREFIX)]
    observed_lines = [x[len(OBSERVED_PREFIX):] for x in lines
                      if x.startswith(OBSERVED_PREFIX)]
    if len(identities) != 1 or len(observed_lines) != 1:
        return _safe_result("DATABASE_IDENTITY_MISSING_OR_DUPLICATE")
    try:
        identity = json.loads(identities[0])
        observed = datetime.fromisoformat(observed_lines[0].replace("Z", "+00:00"))
    except (TypeError, ValueError, json.JSONDecodeError):
        return _safe_result("DATABASE_IDENTITY_MALFORMED")
    if not isinstance(identity, dict) or set(identity) != {
        "database", "role", "read_only", "superuser", "create_role",
        "create_db", "bypass_rls", "replication", "server_major"
    }:
        return _safe_result("DATABASE_IDENTITY_INVALID")
    if (
        identity["database"] != TEST_DATABASE
        or identity["role"] != TEST_ROLE
        or identity["read_only"] is not True
        or any(identity[k] is not False
               for k in ("superuser", "create_role", "create_db",
                         "bypass_rls", "replication"))
        or type(identity["server_major"]) is not int
        or identity["server_major"] != 17
        or observed.tzinfo is None
    ):
        return _safe_result("DATABASE_IDENTITY_REJECTED")
    report_lines = [line for line in lines
                    if not (line.startswith(IDENTITY_PREFIX)
                            or line.startswith(OBSERVED_PREFIX))]
    # Restrict every remaining line to the existing 2C.3 parser: it must
    # reject extra or missing output rather than declaring HEALTHY.
    health = evaluate_partition_report(
        "\n".join(report_lines),
        as_of=observed,
        observed_at=observed,
        checked_at=checked_at,
    )
    return {
        "status": health.status,
        "source_class": SOURCE_CLASS,
        "postgres_identity_checked": True,
        "supabase_production_connected": False,
        "database": TEST_DATABASE,
        "role": TEST_ROLE,
        "observed_at_utc": observed.isoformat(),
        "checked_at_utc": checked_at.astimezone(timezone.utc).isoformat(),
        "missing_or_unsafe_months": list(health.missing_or_unsafe_months),
        "reasons": list(health.reasons),
        "dedup_key": health.dedup_key,
        "notification_preview": dict(health.notification_preview),
    }


def collect_local_postgres(*, port: int, checked_at: datetime | None = None) -> dict[str, Any]:
    """Connect once to a restricted *localhost test DB*, never to Supabase."""
    if not isinstance(port, int) or not 1 <= port <= 65535:
        return _safe_result("TEST_PORT_INVALID")
    password = os.environ.get(PASSWORD_ENV)
    if not password:
        return _safe_result("TEST_CREDENTIAL_NOT_CONFIGURED")
    if not REPORT_FILE.is_file():
        return _safe_result("REVIEWED_PREFLIGHT_SQL_UNAVAILABLE")
    # No PG* env from the caller is inherited; in particular, ignore
    # PGHOST/PGSERVICE/PGDATABASE/PGUSER and any production Supabase secrets.
    allowed = ("PATH", "SYSTEMROOT", "WINDIR", "HOME", "LANG", "LC_ALL")
    env = {k: os.environ[k] for k in allowed if k in os.environ}
    env.update({
        "PGHOST": TEST_HOST,
        "PGHOSTADDR": TEST_HOST,
        "PGPORT": str(port),
        "PGDATABASE": TEST_DATABASE,
        "PGUSER": TEST_ROLE,
        "PGPASSWORD": password,
        "PGCONNECT_TIMEOUT": "5",
        "PGSSLMODE": "disable",  # Loopback disposable CI only, NEVER production.
        "PGOPTIONS": "-c default_transaction_read_only=on "
                     "-c statement_timeout=8000 -c lock_timeout=3000",
        "PGAPPNAME": "market-ai-phase2c6-ci-only",
    })
    command = [
        "psql", "-X", "-w", "-A", "-t", "-P", "pager=off",
        "-v", "ON_ERROR_STOP=1",
        "-c", IDENTITY_SQL,
        "-f", str(REPORT_FILE),
    ]
    try:
        completed = subprocess.run(
            command, env=env, text=True, capture_output=True,
            check=False, timeout=20,
        )
    except (OSError, subprocess.TimeoutExpired):
        return _safe_result("TEST_DATABASE_UNREACHABLE")
    if completed.returncode != 0:
        return _safe_result("READ_ONLY_PREFLIGHT_FAILED")
    check_time = checked_at if checked_at is not None else datetime.now(timezone.utc)
    if check_time.tzinfo is None or check_time.utcoffset() is None:
        return _safe_result("CHECK_TIME_INVALID")
    return _parse_output(completed.stdout, check_time)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Manual test-only localhost PostgreSQL collector; NEVER contacts Supabase."
    )
    parser.add_argument("--test-port", type=int, default=5432)
    args = parser.parse_args(argv)
    output = collect_local_postgres(port=args.test_port)
    print(json.dumps(output, indent=2, sort_keys=True))
    return 0 if output["status"] == "HEALTHY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
