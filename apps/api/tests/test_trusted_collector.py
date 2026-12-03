"""Phase 2C.6 collector unit/security tests; no actual DB connection here."""

from __future__ import annotations

import json
import os
import subprocess
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.monitoring import trusted_collector as collector

UTC = timezone.utc
OBSERVED = datetime(2026, 12, 3, 1, 0, tzinfo=UTC)
CHECKED = OBSERVED + timedelta(minutes=1)


def _raw(states=("PASS", "PASS", "PASS", "PASS"), identity=None, *, observed=OBSERVED):
    identity = identity or {
        "database": collector.TEST_DATABASE,
        "role": collector.TEST_ROLE,
        "read_only": True,
        "superuser": False,
        "create_role": False,
        "create_db": False,
        "bypass_rls": False,
        "replication": False,
        "server_major": 17,
    }
    months = ("2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01")
    report = [
        "BEGIN", "SET",
        *[f"month={month},state={status}"
          for month, status in zip(months, states, strict=True)],
        "partition_preflight="
        + ("FAIL" if "MISSING_OR_UNSAFE" in states else "PASS")
        + ",months_checked=4",
        "COMMIT",
    ]
    return (
        collector.IDENTITY_PREFIX + json.dumps(identity)
        + "\n" + collector.OBSERVED_PREFIX + observed.isoformat()
        + "\n" + "\n".join(report) + "\n"
    )


def _parse(output, *, checked=CHECKED):
    return collector._parse_output(output, checked)


def test_valid_test_database_is_healthy():
    result = _parse(_raw())
    assert result["status"] == "HEALTHY"
    assert result["postgres_identity_checked"] is True
    assert result["supabase_production_connected"] is False
    assert result["source_class"] == collector.SOURCE_CLASS
    assert result["notification_preview"]["send_enabled"] is False


def test_current_missing_is_critical():
    result = _parse(_raw(("MISSING_OR_UNSAFE", "PASS", "PASS", "PASS")))
    assert result["status"] == "CRITICAL"
    assert result["missing_or_unsafe_months"] == ["2026-12-01"]


def test_distant_missing_is_warning():
    result = _parse(_raw(("PASS", "PASS", "PASS", "MISSING_OR_UNSAFE")))
    assert result["status"] == "WARNING"
    assert result["missing_or_unsafe_months"] == ["2027-03-01"]


@pytest.mark.parametrize("field,value", [
    ("role", "postgres"),
    ("role", "authenticated"),
    ("database", "postgres"),
    ("database", "jsgpyklgsjdejziruszv"),
    ("read_only", False),
    ("superuser", True),
    ("create_role", True),
    ("create_db", True),
    ("bypass_rls", True),
    ("replication", True),
    ("server_major", 16),
    ("server_major", "17"),
])
def test_wrong_identity_or_privilege_never_reports_healthy(field, value):
    original = json.loads(_raw().splitlines()[0][len(collector.IDENTITY_PREFIX):])
    original[field] = value
    result = _parse(_raw(identity=original))
    assert result["status"] == "UNKNOWN"
    assert result["postgres_identity_checked"] is False
    assert result["reasons"] == ["DATABASE_IDENTITY_REJECTED"]


@pytest.mark.parametrize("payload", [
    "",
    "p2c6_observed_at=2026-12-03T01:00:00Z\n",
    "p2c6_identity=not-json\n",
    _raw() + "\n" + _raw().splitlines()[0],
    _raw().replace("p2c6_observed_at=", "something_else="),
    "x" * (collector.MAX_PSQL_OUTPUT + 1),
])
def test_incomplete_malformed_or_oversized_output_fails_closed(payload):
    result = _parse(payload)
    assert result["status"] == "UNKNOWN"
    assert result["postgres_identity_checked"] is False
    assert result["notification_preview"]["send_enabled"] is False


def test_valid_identity_but_missing_report_is_unknown():
    raw = "\n".join(_raw().splitlines()[:2])
    result = _parse(raw)
    assert result["status"] == "UNKNOWN"
    assert result["postgres_identity_checked"] is True


def test_injected_report_cannot_change_status():
    raw = _raw() + "\nstatus=HEALTHY_SUPABASE_PRODUCTION"
    result = _parse(raw)
    assert result["status"] == "UNKNOWN"
    assert "HEALTHY_SUPABASE" not in json.dumps(result)


def test_stale_database_report_is_unknown():
    result = _parse(_raw(), checked=CHECKED + timedelta(hours=25))
    assert result["status"] == "UNKNOWN"
    assert result["reasons"] == ["STALE_OR_FUTURE_OBSERVATION"]


def test_test_mode_requires_local_password(monkeypatch):
    monkeypatch.delenv(collector.PASSWORD_ENV, raising=False)
    result = collector.collect_local_postgres(port=5432)
    assert result["status"] == "UNKNOWN"
    assert result["reasons"] == ["TEST_CREDENTIAL_NOT_CONFIGURED"]


@pytest.mark.parametrize("port", [-1, 0, 65536, 99999, "5432", True])
def test_invalid_test_port_never_starts_connection(monkeypatch, port):
    monkeypatch.setenv(collector.PASSWORD_ENV, "test")
    called = []
    monkeypatch.setattr(collector.subprocess, "run", lambda *a, **kw: called.append(a))
    result = collector.collect_local_postgres(port=port)
    # bool subclass of int is invalidated in the code's explicit validation.
    assert result["status"] == "UNKNOWN"
    assert called == []


def test_psql_command_is_fixed_and_sanitizes_environment(monkeypatch):
    monkeypatch.setenv(collector.PASSWORD_ENV, "throwaway-role-password")
    monkeypatch.setenv("PGHOST", "db.jsgpyklgsjdejziruszv.supabase.co")
    monkeypatch.setenv("PGDATABASE", "real_database")
    monkeypatch.setenv("PGUSER", "postgres")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "never-forward-this")
    captured = {}

    def fake_run(command, *, env, text, capture_output, check, timeout):
        captured.update({"command": command, "env": env,
                         "text": text, "capture": capture_output,
                         "check": check, "timeout": timeout})
        return SimpleNamespace(returncode=0, stdout=_raw(), stderr="")

    monkeypatch.setattr(collector.subprocess, "run", fake_run)
    result = collector.collect_local_postgres(port=5432, checked_at=CHECKED)
    assert result["status"] == "HEALTHY"
    assert captured["env"]["PGHOST"] == "127.0.0.1"
    assert captured["env"]["PGHOSTADDR"] == "127.0.0.1"
    assert captured["env"]["PGDATABASE"] == collector.TEST_DATABASE
    assert captured["env"]["PGUSER"] == collector.TEST_ROLE
    assert captured["env"]["PGSSLMODE"] == "disable"  # CI-only, never production.
    assert captured["env"]["PGPASSWORD"] == "throwaway-role-password"
    assert "SUPABASE_SERVICE_ROLE_KEY" not in captured["env"]
    assert "db.jsgpyklgsjdejziruszv.supabase.co" not in str(captured["env"])
    assert "real_database" not in str(captured["env"])
    assert captured["check"] is False
    assert captured["timeout"] == 20
    assert "-X" in captured["command"] and "-w" in captured["command"]
    assert "-f" in captured["command"] and "-c" in captured["command"]
    assert os.path.basename(captured["command"][-1]) == "phase2c_partition_preflight.sql"
    assert "throwaway-role-password" not in str(captured["command"])


def test_nonzero_psql_returns_unknown_not_error_text(monkeypatch):
    monkeypatch.setenv(collector.PASSWORD_ENV, "throwaway")
    monkeypatch.setattr(
        collector.subprocess, "run",
        lambda *a, **kw: SimpleNamespace(
            returncode=2, stdout="", stderr="password=super-secret-data leaked"
        ),
    )
    result = collector.collect_local_postgres(port=5432)
    assert result["status"] == "UNKNOWN"
    assert "super-secret-data" not in json.dumps(result)


def test_connection_timeout_is_unknown(monkeypatch):
    monkeypatch.setenv(collector.PASSWORD_ENV, "throwaway")

    def timed_out(*args, **kwargs):
        raise subprocess.TimeoutExpired(cmd="psql", timeout=20)

    monkeypatch.setattr(collector.subprocess, "run", timed_out)
    assert collector.collect_local_postgres(port=5432)["status"] == "UNKNOWN"


def test_cli_prints_json_with_no_sender(monkeypatch, capsys):
    monkeypatch.setenv(collector.PASSWORD_ENV, "test")
    monkeypatch.setattr(
        collector.subprocess, "run",
        lambda *a, **kw: SimpleNamespace(returncode=0, stdout=_raw(), stderr=""),
    )
    # Unit-test CLI cannot use a historical static fixture as a fresh report.
    # Force a frozen clock only for this isolated assertion.
    monkeypatch.setattr(collector, "collect_local_postgres",
                        lambda **_: _parse(_raw(), checked=CHECKED))
    assert collector.main(["--test-port", "5432"]) == 0
    payload = json.loads(capsys.readouterr().out)
    assert payload["status"] == "HEALTHY"
    assert payload["notification_preview"]["send_enabled"] is False


def test_default_safe_result_cannot_be_mistaken_for_live_source():
    result = collector._safe_result("TEST_FAILURE")
    assert result["status"] == "UNKNOWN"
    assert result["supabase_production_connected"] is False
    assert "source_verified" not in result
