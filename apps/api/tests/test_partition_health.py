"""Pure, deterministic Phase 2C.4 partition monitoring tests."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone

import pytest

from app.monitoring.partition_health import evaluate_partition_report, main

UTC = timezone.utc
AS_OF = datetime(2026, 12, 3, 0, 0, tzinfo=UTC)
OBSERVED = datetime(2026, 12, 3, 1, 0, tzinfo=UTC)
CHECKED = datetime(2026, 12, 3, 1, 5, tzinfo=UTC)


def report(
    states: tuple[str, ...] = ("PASS", "PASS", "PASS", "PASS"),
    *,
    year: int = 2026,
    month: int = 12,
    summary: str | None = None,
) -> str:
    yearmonth = year * 12 + month - 1
    lines = ["Output format is unaligned.", "BEGIN", "SET"]
    for i, state in enumerate(states):
        number = yearmonth + i
        day = date(number // 12, number % 12 + 1, 1)
        lines.append(f"month={day.isoformat()},state={state}")
    if summary is None:
        summary = "FAIL" if "MISSING_OR_UNSAFE" in states else "PASS"
    lines.append(f"partition_preflight={summary},months_checked=4")
    lines.append("COMMIT")
    return "\n".join(lines)


def evaluation(raw: str, **kwargs: datetime):
    return evaluate_partition_report(
        raw,
        as_of=kwargs.get("as_of", AS_OF),
        observed_at=kwargs.get("observed_at", OBSERVED),
        checked_at=kwargs.get("checked_at", CHECKED),
    )


def test_healthy_four_months_never_prepares_to_send():
    result = evaluation(report())
    assert result.status == "HEALTHY"
    assert result.missing_or_unsafe_months == ()
    assert result.notification_preview["send_enabled"] is False
    assert result.notification_preview["would_notify_if_approved"] is False
    assert result.notification_preview["destination"] == "NOT_CONFIGURED"


def test_current_month_missing_is_critical():
    result = evaluation(report(("MISSING_OR_UNSAFE", "PASS", "PASS", "PASS")))
    assert result.status == "CRITICAL"
    assert result.missing_or_unsafe_months == ("2026-12-01",)
    assert result.notification_preview["would_notify_if_approved"] is True


def test_next_month_missing_is_critical():
    result = evaluation(report(("PASS", "MISSING_OR_UNSAFE", "PASS", "PASS")))
    assert result.status == "CRITICAL"
    assert result.missing_or_unsafe_months == ("2027-01-01",)


def test_later_months_missing_are_warning():
    raw = report(("PASS", "PASS", "MISSING_OR_UNSAFE", "MISSING_OR_UNSAFE"))
    result = evaluation(raw)
    assert result.status == "WARNING"
    assert result.missing_or_unsafe_months == ("2027-02-01", "2027-03-01")


def test_actual_failing_future_scenario_march_2027():
    start = datetime(2027, 3, 10, 0, 0, tzinfo=UTC)
    result = evaluation(
        report(("PASS", "PASS", "MISSING_OR_UNSAFE", "MISSING_OR_UNSAFE"),
               year=2027, month=3),
        as_of=start,
        observed_at=start + timedelta(minutes=5),
        checked_at=start + timedelta(minutes=6),
    )
    assert result.status == "WARNING"
    assert result.missing_or_unsafe_months == ("2027-05-01", "2027-06-01")


@pytest.mark.parametrize(
    "raw",
    [
        "",
        report(("PASS", "PASS", "PASS")),
        report() + "\n" + "partition_preflight=PASS,months_checked=4",
        report().replace("month=2026-12-01", "month=2026-11-01"),
        report().replace("month=2026-12-01", "month=2027-01-01"),
        report() + "\n" + "unexpected data",
        report().replace("month=2026-12-01", "month=2026-12-32"),
        report().replace("months_checked=4", "months_checked=3"),
    ],
)
def test_unexpected_or_incomplete_output_is_unknown(raw):
    result = evaluation(raw)
    assert result.status == "UNKNOWN"
    assert result.notification_preview["would_notify_if_approved"] is True


def test_contradictory_summary_is_unknown():
    raw = report(("PASS", "PASS", "MISSING_OR_UNSAFE", "PASS"), summary="PASS")
    result = evaluation(raw)
    assert result.status == "UNKNOWN"
    assert result.reasons == ("CONTRADICTORY_SUMMARY",)


def test_stale_report_is_not_treated_as_healthy():
    result = evaluation(report(), checked_at=OBSERVED + timedelta(hours=25))
    assert result.status == "UNKNOWN"
    assert result.reasons == ("STALE_OR_FUTURE_OBSERVATION",)


def test_future_observation_is_not_treated_as_healthy():
    result = evaluation(report(), observed_at=CHECKED + timedelta(minutes=6))
    assert result.status == "UNKNOWN"


def test_as_of_month_mismatch_is_unknown():
    result = evaluation(report(), as_of=datetime(2026, 11, 30, tzinfo=UTC))
    assert result.status == "UNKNOWN"
    assert result.reasons == ("AS_OF_MONTH_MISMATCH",)


def test_future_as_of_is_unknown():
    result = evaluation(report(), as_of=datetime(2026, 12, 4, tzinfo=UTC))
    assert result.status == "UNKNOWN"
    assert result.reasons == ("FUTURE_AS_OF",)


def test_oversized_input_is_unknown():
    result = evaluation("x" * 100001)
    assert result.status == "UNKNOWN"


def test_repeated_error_has_same_dedup_key_and_no_transmission():
    text = report(("PASS", "PASS", "MISSING_OR_UNSAFE", "PASS"))
    first = evaluation(text)
    second = evaluation(text, checked_at=CHECKED + timedelta(minutes=1))
    assert first.dedup_key == second.dedup_key
    assert second.notification_preview["mode"] == "PREVIEW_ONLY"
    assert second.notification_preview["send_enabled"] is False


def test_input_never_echoed_in_notification_body():
    malicious = report() + "\nsecret-token-placeholder: do-not-copy"
    result = evaluation(malicious)
    assert result.status == "UNKNOWN"
    assert "secret-token-placeholder" not in result.notification_preview["body"]


def test_timezone_aware_inputs_required():
    with pytest.raises(ValueError, match="timezone-aware"):
        evaluation(report(), observed_at=datetime(2026, 12, 3, 1, 0))


def test_cli_prints_json_preview_and_success_exit_code(tmp_path, capsys):
    output = tmp_path / "preflight.txt"
    output.write_text(report(), encoding="utf-8")
    code = main(
        [
            "--report", str(output),
            "--as-of", "2026-12-03T00:00:00Z",
            "--observed-at", "2026-12-03T01:00:00Z",
            "--checked-at", "2026-12-03T01:05:00Z",
        ]
    )
    payload = json.loads(capsys.readouterr().out)
    assert code == 0
    assert payload["status"] == "HEALTHY"
    assert payload["notification_preview"]["send_enabled"] is False


def test_cli_returns_nonzero_for_unsafe_partition(tmp_path, capsys):
    output = tmp_path / "preflight_fail.txt"
    output.write_text(
        report(("PASS", "PASS", "MISSING_OR_UNSAFE", "PASS")), encoding="utf-8"
    )
    code = main(
        [
            "--report", str(output),
            "--as-of", "2026-12-03T00:00:00+00:00",
            "--observed-at", "2026-12-03T01:00:00+00:00",
            "--checked-at", "2026-12-03T01:05:00+00:00",
        ]
    )
    payload = json.loads(capsys.readouterr().out)
    assert code == 2
    assert payload["status"] == "WARNING"
    assert payload["notification_preview"]["send_enabled"] is False
