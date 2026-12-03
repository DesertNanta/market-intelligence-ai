"""Phase 2C.7 TLS and audit rehearsal against disposable PostgreSQL 17 ONLY.

No remote DB host/DSN option, Supabase credentials, scheduler, notifier,
market ingestion, or production migration is present.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Sequence

from app.monitoring.trusted_collector import (
    IDENTITY_SQL,
    REPORT_FILE,
    TEST_DATABASE,
    TEST_ROLE,
    _parse_output,
)

TEST_HOST = "localhost"
TEST_HOSTADDR = "127.0.0.1"
TEST_KEY_ENV = "P2C7_TEST_PG_PASSWORD"
TEST_CA_ENV = "P2C7_TEST_ROOT_CA_PATH"
SOURCE_CLASS = "EPHEMERAL_TLS_POSTGRES_TEST_ONLY"
TLS_PREFIX = "p2c7_tls="
TLS_SQL = """
SELECT 'p2c7_tls=' || json_build_object(
    'encrypted', coalesce(s.ssl, false),
    'protocol', coalesce(s.version, ''),
    'cipher_present', s.cipher IS NOT NULL
)::text
FROM pg_stat_ssl s WHERE s.pid = pg_backend_pid();
"""
MAX_OUTPUT = 100_000
ALLOWED_PROTOCOLS = frozenset({"TLSv1.2", "TLSv1.3"})


def _audit(outcome: str, code: str) -> dict[str, str]:
    """A minimal audit event. Intentionally excludes SQL, DSN and secrets."""
    return {
        "event": "PARTITION_PREFLIGHT_TLS_REHEARSAL",
        "outcome": outcome,
        "reason_code": code,
        "database_class": SOURCE_CLASS,
    }


def _unknown(code: str) -> dict[str, Any]:
    return {
        "status": "UNKNOWN",
        "source_class": SOURCE_CLASS,
        "tls_verified": False,
        "supabase_production_connected": False,
        "postgres_identity_checked": False,
        "reasons": [code],
        "audit": _audit("FAIL_CLOSED", code),
        "notification_preview": {
            "mode": "PREVIEW_ONLY",
            "send_enabled": False,
            "recipient": "NOT_CONFIGURED",
        },
    }


def _parse_tls_and_health(output: str, checked_at: datetime) -> dict[str, Any]:
    if not output or len(output) > MAX_OUTPUT:
        return _unknown("TLS_TEST_OUTPUT_INVALID")
    lines = output.splitlines()
    tls_lines = [line[len(TLS_PREFIX):].strip() for line in lines
                 if line.strip().startswith(TLS_PREFIX)]
    if len(tls_lines) != 1:
        return _unknown("TLS_STATUS_MISSING_OR_DUPLICATE")
    try:
        tls = json.loads(tls_lines[0])
    except (ValueError, TypeError):
        return _unknown("TLS_STATUS_MALFORMED")
    if (
        not isinstance(tls, dict)
        or set(tls) != {"encrypted", "protocol", "cipher_present"}
        or tls["encrypted"] is not True
        or not isinstance(tls["protocol"], str)
        or tls["protocol"] not in ALLOWED_PROTOCOLS
        or tls["cipher_present"] is not True
    ):
        return _unknown("TLS_TRANSPORT_REJECTED")
    report = "\n".join(line for line in lines
                       if not line.strip().startswith(TLS_PREFIX))
    try:
        health = _parse_output(report, checked_at)
    except (TypeError, ValueError):
        return _unknown("HEALTH_REPORT_INVALID")
    if not health.get("postgres_identity_checked"):
        return _unknown("DATABASE_IDENTITY_REJECTED")
    code = "VERIFIED_TLS_AND_READ_ONLY_METADATA"
    return {
        **health,
        "source_class": SOURCE_CLASS,
        "tls_verified": True,
        "tls_protocol": tls["protocol"],
        "supabase_production_connected": False,
        "audit": _audit("VERIFIED_LOCAL_TEST", code),
    }


def collect_tls_test_postgres(
    *,
    port: int = 5432,
    checked_at: datetime | None = None,
) -> dict[str, Any]:
    """An intentionally non-reusable loopback-only, manually invoked TLS probe."""
    if type(port) is not int or not 1 <= port <= 65535:
        return _unknown("TEST_PORT_INVALID")
    password = os.environ.get(TEST_KEY_ENV)
    root_path = os.environ.get(TEST_CA_ENV)
    if not password:
        return _unknown("TEST_SECRET_MISSING")
    if not root_path:
        return _unknown("TEST_CA_MISSING")
    ca = Path(root_path)
    if (
        not ca.is_absolute()
        or not ca.is_file()
        or not ca.resolve().is_file()
        or not REPORT_FILE.is_file()
    ):
        return _unknown("TRUSTED_TEST_CA_OR_PREFLIGHT_UNAVAILABLE")

    checked = checked_at if checked_at is not None else datetime.now(timezone.utc)
    if checked.tzinfo is None or checked.utcoffset() is None:
        return _unknown("CHECK_TIME_INVALID")

    # NEVER allow inherited PGHOST, PGSERVICE, PGUSER, PGOPTIONS, .pgpass,
    # Supabase URL/keys, credentials or arbitrary remote connection strings.
    allowed = ("PATH", "SYSTEMROOT", "WINDIR", "LANG", "LC_ALL")
    env = {key: os.environ[key] for key in allowed if key in os.environ}
    env.update({
        "PGHOST": TEST_HOST,
        "PGHOSTADDR": TEST_HOSTADDR,
        "PGPORT": str(port),
        "PGDATABASE": TEST_DATABASE,
        "PGUSER": TEST_ROLE,
        "PGPASSWORD": password,
        "PGSSLMODE": "verify-full",
        "PGSSLROOTCERT": str(ca.resolve()),
        "PGCONNECT_TIMEOUT": "5",
        "PGOPTIONS": "-c default_transaction_read_only=on "
                     "-c statement_timeout=8000 -c lock_timeout=3000",
        "PGAPPNAME": "market-ai-phase2c7-tls-ci-only",
    })
    command = [
        "psql", "-X", "-w", "-A", "-t", "-P", "pager=off",
        "-v", "ON_ERROR_STOP=1",
        "-c", TLS_SQL,
        "-c", IDENTITY_SQL,
        "-f", str(REPORT_FILE),
    ]
    try:
        outcome = subprocess.run(
            command, env=env, capture_output=True,
            text=True, check=False, timeout=20,
        )
    except (OSError, subprocess.TimeoutExpired):
        return _unknown("TEST_POSTGRES_CONNECTION_UNAVAILABLE")
    if outcome.returncode != 0:
        # stderr may contain private connection details. Never emit or log it.
        return _unknown("TEST_POSTGRES_CONNECTION_REJECTED")
    return _parse_tls_and_health(outcome.stdout, checked)


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Manual TLS verify-full probe for disposable localhost PostgreSQL ONLY."
    )
    parser.add_argument("--test-port", type=int, default=5432)
    args = parser.parse_args(argv)
    result = collect_tls_test_postgres(port=args.test_port)
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0 if result["status"] == "HEALTHY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
