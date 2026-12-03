"""Phase 2C.7 dry-run TLS identity, secret-boundary and audit tests."""

from __future__ import annotations

import json
import subprocess
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

import pytest

from app.monitoring import tls_collector_rehearsal as probe

UTC = timezone.utc
OBSERVED = datetime(2026, 12, 3, 1, 0, tzinfo=UTC)
CHECKED = OBSERVED + timedelta(minutes=1)


def identity(role="market_monitor_ro"):
    return {
        "database": probe.TEST_DATABASE,
        "role": role,
        "read_only": True,
        "superuser": False,
        "create_role": False,
        "create_db": False,
        "bypass_rls": False,
        "replication": False,
        "server_major": 17,
    }


def report(*, ssl=True, version="TLSv1.3", cipher=True, role="market_monitor_ro"):
    tls = json.dumps({"encrypted": ssl, "protocol": version, "cipher_present": cipher})
    user = json.dumps(identity(role))
    return "\n".join([
        probe.TLS_PREFIX + tls,
        "p2c6_identity=" + user,
        "p2c6_observed_at=" + OBSERVED.isoformat(),
        "BEGIN", "SET",
        "month=2026-12-01,state=PASS",
        "month=2027-01-01,state=PASS",
        "month=2027-02-01,state=PASS",
        "month=2027-03-01,state=PASS",
        "partition_preflight=PASS,months_checked=4",
        "COMMIT",
    ])


@pytest.mark.parametrize("protocol", ["TLSv1.2", "TLSv1.3"])
def test_valid_tls_own_session_and_read_only_report(protocol):
    result = probe._parse_tls_and_health(report(version=protocol), CHECKED)
    assert result["status"] == "HEALTHY"
    assert result["tls_verified"] is True
    assert result["tls_protocol"] == protocol
    assert result["postgres_identity_checked"] is True
    assert result["supabase_production_connected"] is False
    assert result["notification_preview"]["send_enabled"] is False
    assert result["audit"]["outcome"] == "VERIFIED_LOCAL_TEST"


@pytest.mark.parametrize("raw,reason", [
    ("", "TLS_TEST_OUTPUT_INVALID"),
    ("x" * (probe.MAX_OUTPUT + 1), "TLS_TEST_OUTPUT_INVALID"),
    ("BEGIN\nCOMMIT", "TLS_STATUS_MISSING_OR_DUPLICATE"),
    (report() + "\n" + report().splitlines()[0], "TLS_STATUS_MISSING_OR_DUPLICATE"),
    (report().replace("p2c7_tls={", "p2c7_tls=oops{"), "TLS_STATUS_MALFORMED"),
    (report(ssl=False), "TLS_TRANSPORT_REJECTED"),
    (report(version="SSLv3"), "TLS_TRANSPORT_REJECTED"),
    (report().replace('"protocol": "TLSv1.3"', '"protocol": ["TLSv1.3"]'),
     "TLS_TRANSPORT_REJECTED"),
    (report(cipher=False), "TLS_TRANSPORT_REJECTED"),
    (report(role="postgres"), "DATABASE_IDENTITY_REJECTED"),
])
def test_bad_tls_or_identity_fails_closed(raw, reason):
    result = probe._parse_tls_and_health(raw, CHECKED)
    assert result["status"] == "UNKNOWN"
    assert result["reasons"] == [reason]
    assert result["audit"]["outcome"] == "FAIL_CLOSED"
    assert result["notification_preview"]["send_enabled"] is False


def test_corrupted_preflight_is_unknown_not_healthy():
    result = probe._parse_tls_and_health(report() + "\nDANGEROUS_UNKNOWN_TEXT", CHECKED)
    assert result["status"] == "UNKNOWN"
    assert result["tls_verified"] is True
    assert "DANGEROUS_UNKNOWN_TEXT" not in json.dumps(result)


def test_stale_tls_report_is_unknown():
    result = probe._parse_tls_and_health(report(), CHECKED + timedelta(hours=25))
    assert result["status"] == "UNKNOWN"
    assert result["tls_verified"] is True
    assert result["reasons"] == ["STALE_OR_FUTURE_OBSERVATION"]


@pytest.mark.parametrize("port", [-1, 0, 65536, True, "5432"])
def test_invalid_test_ports_rejected_without_connect(monkeypatch, port):
    called = []
    monkeypatch.setattr(probe.subprocess, "run", lambda *a, **kw: called.append(kw))
    assert probe.collect_tls_test_postgres(port=port)["status"] == "UNKNOWN"
    assert called == []


def test_requires_secret_and_ca_before_connect(monkeypatch, tmp_path):
    monkeypatch.delenv(probe.TEST_KEY_ENV, raising=False)
    monkeypatch.delenv(probe.TEST_CA_ENV, raising=False)
    assert probe.collect_tls_test_postgres()["reasons"] == ["TEST_SECRET_MISSING"]
    monkeypatch.setenv(probe.TEST_KEY_ENV, "fixture-password")
    assert probe.collect_tls_test_postgres()["reasons"] == ["TEST_CA_MISSING"]
    monkeypatch.setenv(probe.TEST_CA_ENV, str(tmp_path / "absent.crt"))
    assert probe.collect_tls_test_postgres()["status"] == "UNKNOWN"


def test_verify_full_env_and_subprocess_never_inherits_supabase_secrets(monkeypatch, tmp_path):
    ca = tmp_path / "root.pem"
    ca.write_text("NOT_A_REAL_CERT_FOR_UNIT_TEST", encoding="utf-8")
    monkeypatch.setenv(probe.TEST_KEY_ENV, "throwaway-secret-for-this-test")
    monkeypatch.setenv(probe.TEST_CA_ENV, str(ca))
    monkeypatch.setenv("PGHOST", "db.jsgpyklgsjdejziruszv.supabase.co")
    monkeypatch.setenv("PGSSLMODE", "disable")
    monkeypatch.setenv("PGSERVICE", "hosted-production")
    monkeypatch.setenv("SUPABASE_SERVICE_ROLE_KEY", "should-never-leak")
    monkeypatch.setenv("PGDATABASE", "production")
    monkeypatch.setenv("PGUSER", "postgres")
    calls = []

    def fake_run(command, **kwargs):
        calls.append((command, kwargs))
        return SimpleNamespace(returncode=0, stdout=report(), stderr="")

    monkeypatch.setattr(probe.subprocess, "run", fake_run)
    result = probe.collect_tls_test_postgres(port=5432, checked_at=CHECKED)
    assert result["status"] == "HEALTHY"
    cmd, opts = calls[0]
    env = opts["env"]
    assert env["PGHOST"] == "localhost"
    assert env["PGHOSTADDR"] == "127.0.0.1"
    assert env["PGSSLMODE"] == "verify-full"
    assert env["PGSSLROOTCERT"] == str(ca)
    assert env["PGDATABASE"] == probe.TEST_DATABASE
    assert env["PGUSER"] == probe.TEST_ROLE
    assert env["PGPASSWORD"] == "throwaway-secret-for-this-test"
    assert "SUPABASE_SERVICE_ROLE_KEY" not in env
    assert "PGSERVICE" not in env
    assert "db.jsgpyklgsjdejziruszv.supabase.co" not in str(env)
    assert "-X" in cmd and "-w" in cmd
    assert "-f" in cmd and "-c" in cmd
    assert "throwaway-secret-for-this-test" not in str(cmd)
    assert "should-never-leak" not in json.dumps(result)
    assert "throwaway-secret-for-this-test" not in json.dumps(result)


def test_failed_tls_connection_does_not_echo_error_or_password(monkeypatch, tmp_path):
    ca = tmp_path / "root.pem"
    ca.write_text("TEMP", encoding="utf-8")
    monkeypatch.setenv(probe.TEST_KEY_ENV, "MY_HIDDEN_SECRET")
    monkeypatch.setenv(probe.TEST_CA_ENV, str(ca))
    monkeypatch.setattr(
        probe.subprocess, "run",
        lambda *a, **kw: SimpleNamespace(
            returncode=2, stdout="", stderr="host=production password=MY_HIDDEN_SECRET"
        )
    )
    result = probe.collect_tls_test_postgres(checked_at=CHECKED)
    assert result["status"] == "UNKNOWN"
    assert result["audit"]["outcome"] == "FAIL_CLOSED"
    assert "MY_HIDDEN_SECRET" not in json.dumps(result)
    assert "production password" not in json.dumps(result)


def test_timeout_returns_generic_safe_failure(monkeypatch, tmp_path):
    ca = tmp_path / "root.pem"
    ca.write_text("TEMP", encoding="utf-8")
    monkeypatch.setenv(probe.TEST_KEY_ENV, "throwaway")
    monkeypatch.setenv(probe.TEST_CA_ENV, str(ca))

    def fail(*a, **kw):
        raise subprocess.TimeoutExpired("psql", 20)

    monkeypatch.setattr(probe.subprocess, "run", fail)
    result = probe.collect_tls_test_postgres(checked_at=CHECKED)
    assert result["status"] == "UNKNOWN"
    assert result["audit"]["reason_code"] == "TEST_POSTGRES_CONNECTION_UNAVAILABLE"


def test_audit_event_is_small_and_safe():
    result = probe._parse_tls_and_health(report(), CHECKED)
    audit = result["audit"]
    assert set(audit) == {"event", "outcome", "reason_code", "database_class"}
    assert "password" not in json.dumps(audit).lower()
    assert "sql" not in json.dumps(audit).lower()
    assert "market_monitor_ro" not in json.dumps(audit)


def test_cli_preview_returns_json_not_messages(monkeypatch, capsys):
    monkeypatch.setattr(
        probe, "collect_tls_test_postgres",
        lambda **_: probe._parse_tls_and_health(report(), CHECKED),
    )
    code = probe.main(["--test-port", "5432"])
    output = json.loads(capsys.readouterr().out)
    assert code == 0
    assert output["status"] == "HEALTHY"
    assert output["notification_preview"]["send_enabled"] is False
    assert output["supabase_production_connected"] is False
