"""Phase 2C.5: verified offline report source + no-send channel previews."""

from __future__ import annotations

import base64
import json
from datetime import datetime, timedelta, timezone

import pytest

from app.monitoring.attested_preview import (
    KEY_ENV,
    KEY_ID,
    SOURCE_ID,
    decode_secret,
    evaluate_attested_report,
    main,
    read_attestation,
    sign_saved_report,
    verify_attestation,
)

UTC = timezone.utc
AS_OF = datetime(2026, 12, 3, 0, 0, tzinfo=UTC)
OBSERVED = datetime(2026, 12, 3, 1, 0, tzinfo=UTC)
CHECKED = datetime(2026, 12, 3, 1, 4, tzinfo=UTC)
TEST_KEY_ONLY = b"offline-fixture-not-a-production-key-32bytes"


def sample(states=("PASS", "PASS", "PASS", "PASS")):
    return "\n".join(
        [
            "Output format is unaligned.",
            "BEGIN",
            "SET",
            *[
                f"month={month},state={state}"
                for month, state in zip(
                    ("2026-12-01", "2027-01-01", "2027-02-01", "2027-03-01"),
                    states,
                    strict=True,
                )
            ],
            "partition_preflight="
            + ("FAIL" if "MISSING_OR_UNSAFE" in states else "PASS")
            + ",months_checked=4",
            "COMMIT",
        ]
    )


def signed(
    report=None, *,
    as_of="2026-12-03T00:00:00Z", observed="2026-12-03T01:00:00Z"
):
    return sign_saved_report(
        sample() if report is None else report,
        as_of_utc=as_of,
        observed_at_utc=observed,
        secret=TEST_KEY_ONLY,
    )


def checked(report=None, manifest=None, *, channel="email", secret=TEST_KEY_ONLY,
            checked_at=CHECKED):
    raw = sample() if report is None else report
    attestation = signed(raw) if manifest is None else manifest
    return evaluate_attested_report(
        raw,
        json.dumps(attestation),
        checked_at=checked_at,
        secret=secret,
        channel=channel,
    )


@pytest.mark.parametrize("channel", ["email", "telegram"])
def test_authenticated_healthy_report_is_preview_only(channel):
    result = checked(channel=channel)
    assert result["status"] == "HEALTHY"
    assert result["source_verified"] is True
    assert result["source_id"] == SOURCE_ID
    assert result["key_id"] == KEY_ID
    preview = result["notification_preview"]
    assert preview["channel"] == channel
    assert preview["mode"] == "PREVIEW_ONLY"
    assert preview["send_enabled"] is False
    assert preview["would_notify_if_approved"] is False
    assert preview["recipient"] == "NOT_CONFIGURED"
    if channel == "email":
        assert preview["email_to"] == "NOT_CONFIGURED"
        assert preview["email_subject"].startswith("[DRY RUN]")
        assert preview["email_body"] == preview["body"]
        assert "telegram_text" not in preview
    else:
        assert preview["telegram_chat_id"] == "NOT_CONFIGURED"
        assert preview["telegram_text"] == preview["body"]
        assert preview["telegram_parse_mode"] == "plain"
        assert "email_body" not in preview


@pytest.mark.parametrize("channel", ["email", "telegram"])
def test_verified_missing_future_partition_is_warning(channel):
    raw = sample(("PASS", "PASS", "MISSING_OR_UNSAFE", "PASS"))
    result = checked(raw, channel=channel)
    assert result["status"] == "WARNING"
    assert result["source_verified"] is True
    assert result["missing_or_unsafe_months"] == ["2027-02-01"]
    assert result["notification_preview"]["send_enabled"] is False
    assert result["notification_preview"]["would_notify_if_approved"] is True


def test_verified_current_month_failure_is_critical():
    raw = sample(("MISSING_OR_UNSAFE", "PASS", "PASS", "PASS"))
    result = checked(raw)
    assert result["status"] == "CRITICAL"
    assert result["source_verified"] is True


def test_signed_but_malformed_preflight_stays_unknown():
    raw = sample() + "\nEXTRA UNSAFE"
    result = checked(raw)
    assert result["status"] == "UNKNOWN"
    assert result["source_verified"] is True
    assert "EXTRA UNSAFE" not in json.dumps(result)
    assert result["notification_preview"]["send_enabled"] is False


def test_signatures_are_repeatable_for_same_authenticated_payload():
    assert signed() == signed()


def test_manifest_has_no_secret_or_raw_report_contents():
    payload = json.dumps(signed())
    assert "offline-fixture-not-a-production-key" not in payload
    assert "month=2026-12" not in payload
    assert SOURCE_ID in payload


def test_signature_binds_report_bytes():
    original = sample()
    changed = original.replace("month=2027-02-01,state=PASS",
                               "month=2027-02-01,state=MISSING_OR_UNSAFE")
    result = checked(changed, manifest=signed(original))
    assert result["status"] == "UNKNOWN"
    assert result["source_verified"] is False
    assert "ATTESTATION_REJECTED" in result["reasons"]


def test_signature_binds_source_id():
    doc = signed()
    doc["source_id"] = "supabase:wrong-project:phase2c3-partition-preflight"
    assert checked(manifest=doc)["source_verified"] is False


def test_signature_binds_key_id():
    doc = signed()
    doc["key_id"] = "rotated-or-injected-key"
    assert checked(manifest=doc)["status"] == "UNKNOWN"


def test_wrong_shared_key_rejected():
    assert checked(secret=b"different-test-key-with-32-byte-minimum")["status"] == "UNKNOWN"


def test_signature_bitflip_rejected():
    doc = signed()
    doc["hmac_sha256"] = "0" * 64
    assert checked(manifest=doc)["status"] == "UNKNOWN"


def test_hash_bitflip_rejected():
    doc = signed()
    doc["report_sha256"] = "f" * 64
    assert checked(manifest=doc)["status"] == "UNKNOWN"


def test_unsigned_manifest_rejected():
    doc = signed()
    del doc["hmac_sha256"]
    assert checked(manifest=doc)["status"] == "UNKNOWN"


@pytest.mark.parametrize("version", [2, 0, True, "1"])
def test_incorrect_manifest_version_rejected(version):
    doc = signed()
    doc["version"] = version
    assert checked(manifest=doc)["status"] == "UNKNOWN"


def test_manifest_with_extra_untrusted_field_rejected():
    doc = signed()
    doc["email_to"] = "attacker@invalid.example"
    assert checked(manifest=doc)["status"] == "UNKNOWN"


def test_manifest_with_invalid_timestamp_rejected():
    doc = signed()
    doc["observed_at_utc"] = "yesterday"
    assert checked(manifest=doc)["status"] == "UNKNOWN"


def test_duplicate_json_keys_rejected():
    raw = json.dumps(signed())
    unsafe = raw[:-1] + ', "source_id":"second-value"}'
    with pytest.raises(ValueError, match="ATTESTATION_MALFORMED"):
        read_attestation(unsafe)


@pytest.mark.parametrize("payload", ["", "[]", '{"version":1}', "x" * 4097, "null"])
def test_invalid_json_manifest_rejected(payload):
    result = evaluate_attested_report(
        sample(),
        payload,
        checked_at=CHECKED,
        secret=TEST_KEY_ONLY,
        channel="telegram",
    )
    assert result["status"] == "UNKNOWN"
    assert result["source_verified"] is False
    assert result["notification_preview"]["send_enabled"] is False


def test_missing_secret_fails_closed_and_returns_no_private_report():
    result = checked(secret=None)
    assert result["status"] == "UNKNOWN"
    assert result["source_id"] == "UNVERIFIED"
    assert "month=" not in json.dumps(result)


def test_stale_authenticated_report_fails_health_freshness():
    result = checked(checked_at=OBSERVED + timedelta(hours=25))
    assert result["source_verified"] is True
    assert result["status"] == "UNKNOWN"
    assert result["reasons"] == ["STALE_OR_FUTURE_OBSERVATION"]


def test_bad_report_timestamp_guard_rejects_signing():
    with pytest.raises(ValueError, match="OBSERVATION_BEFORE_AS_OF"):
        signed(as_of="2026-12-04T00:00:00Z")


def test_invalid_or_short_keys_are_rejected():
    for raw in ("", "not-base64!", base64.b64encode(b"short").decode()):
        with pytest.raises(ValueError, match="ATTESTATION_KEY"):
            decode_secret(raw)


def test_accepts_base64_key_with_32_bytes():
    assert decode_secret(base64.b64encode(b"Z" * 32).decode()) == b"Z" * 32


def test_unsupported_channel_is_rejected():
    with pytest.raises(ValueError, match="UNSUPPORTED_PREVIEW_CHANNEL"):
        checked(channel="webhook")


def test_checked_at_requires_timezone():
    with pytest.raises(ValueError, match="CHECKED_AT_MUST_HAVE_TIMEZONE"):
        checked(checked_at=datetime(2026, 12, 3, 1, 4))


def test_successful_cli_sign_and_email_preview(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv(KEY_ENV, base64.b64encode(TEST_KEY_ONLY).decode())
    source = tmp_path / "source.txt"
    attestation = tmp_path / "attestation.json"
    source.write_text(sample(), encoding="utf-8")
    exit_code = main(
        [
            "attest", "--report", str(source),
            "--as-of", "2026-12-03T00:00:00Z",
            "--observed-at", "2026-12-03T01:00:00Z",
            "--output", str(attestation),
        ]
    )
    assert exit_code == 0
    assert attestation.exists()
    capsys.readouterr()
    exit_code = main(
        [
            "preview", "--report", str(source),
            "--attestation", str(attestation),
            "--channel", "email",
            "--checked-at", "2026-12-03T01:04:00Z",
        ]
    )
    output = json.loads(capsys.readouterr().out)
    assert exit_code == 0
    assert output["status"] == "HEALTHY"
    assert output["source_verified"] is True
    assert output["notification_preview"]["send_enabled"] is False


def test_cli_unverified_input_returns_nonzero(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv(KEY_ENV, base64.b64encode(TEST_KEY_ONLY).decode())
    path = tmp_path / "input.txt"
    manifest = tmp_path / "untrusted.json"
    path.write_text(sample() + "modified", encoding="utf-8")
    manifest.write_text(json.dumps(signed()), encoding="utf-8")
    exit_code = main(
        [
            "preview", "--report", str(path),
            "--attestation", str(manifest),
            "--channel", "telegram",
            "--checked-at", "2026-12-03T01:04:00Z",
        ]
    )
    output = json.loads(capsys.readouterr().out)
    assert exit_code == 2
    assert output["status"] == "UNKNOWN"
    assert output["notification_preview"]["send_enabled"] is False


def test_nonexistent_signing_secret_exits_without_attestation(tmp_path, monkeypatch):
    monkeypatch.delenv(KEY_ENV, raising=False)
    filename = tmp_path / "attestation.json"
    with pytest.raises(SystemExit) as exc:
        main(
            [
                "attest", "--report", str(tmp_path / "missing.txt"),
                "--as-of", "2026-12-03T00:00:00Z",
                "--observed-at", "2026-12-03T01:00:00Z",
                "--output", str(filename),
            ]
        )
    assert exc.value.code == 2
    assert not filename.exists()


def test_hmac_verification_result_contains_utc_dates():
    result = verify_attestation(sample(), signed(), secret=TEST_KEY_ONLY)
    assert result == (AS_OF, OBSERVED)


def test_preview_contains_no_actual_notification_transport():
    source = sample(("PASS", "PASS", "MISSING_OR_UNSAFE", "PASS"))
    result = checked(source, channel="telegram")
    content = json.dumps(result)
    assert "api.telegram.org" not in content
    assert "smtp://" not in content
    assert "NOT_CONFIGURED" in content
    assert "send_enabled" in content
