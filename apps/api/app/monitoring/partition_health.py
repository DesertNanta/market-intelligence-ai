"""Phase 2C.4 partition-health preview.

Pure interpretation of an ALREADY COLLECTED Phase 2C.3 read-only psql report.
No database client, scheduler, notification transport, market quotes, or I/O
(other than explicit CLI input file and stdout) is present.
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
from dataclasses import asdict, dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Literal, Sequence

HealthStatus = Literal["HEALTHY", "WARNING", "CRITICAL", "UNKNOWN"]
MONTH_PATTERN = re.compile(r"month=(\d{4}-\d{2}-\d{2}),state=(PASS|MISSING_OR_UNSAFE)")
SUMMARY_PATTERN = re.compile(r"partition_preflight=(PASS|FAIL),months_checked=(\d+)")
PSQL_OUTPUT_LINES = frozenset(
    {"Output format is unaligned.", "Tuples only is on.", "BEGIN", "SET", "COMMIT"}
)
EXPECTED_MONTHS = 4
MAX_REPORT_CHARS = 100_000
MAX_REPORT_AGE = timedelta(hours=24)
CLOCK_SKEW = timedelta(minutes=5)


@dataclass(frozen=True)
class PartitionHealth:
    status: HealthStatus
    as_of_utc: str
    observed_at_utc: str
    checked_at_utc: str
    missing_or_unsafe_months: tuple[str, ...]
    reasons: tuple[str, ...]
    dedup_key: str
    notification_preview: dict[str, str | bool]


def _utc(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError("Timestamps must be timezone-aware.")
    return value.astimezone(timezone.utc)


def _parse_timestamp(value: str) -> datetime:
    return _utc(datetime.fromisoformat(value.replace("Z", "+00:00")))


def _add_month(month: date, offset: int) -> date:
    total = month.year * 12 + month.month - 1 + offset
    return date(total // 12, total % 12 + 1, 1)


def _unknown(
    as_of: datetime,
    observed_at: datetime,
    checked_at: datetime,
    reasons: tuple[str, ...],
) -> PartitionHealth:
    return _build("UNKNOWN", as_of, observed_at, checked_at, (), reasons)


def _build(
    status: HealthStatus,
    as_of: datetime,
    observed_at: datetime,
    checked_at: datetime,
    months: tuple[str, ...],
    reasons: tuple[str, ...],
) -> PartitionHealth:
    anchor = as_of.strftime("%Y-%m")
    identity = "|".join(("phase2c4", status, anchor, *months, *reasons))
    dedup_key = hashlib.sha256(identity.encode("utf-8")).hexdigest()[:20]
    subject = f"[DRY RUN][{status}] Market candle partition health"
    detail = ", ".join(months) if months else "none"
    body = (
        f"Status: {status}. Missing/unsafe months: {detail}. "
        f"Reason codes: {', '.join(reasons)}. "
        "Preview only; an authorized operator must review this report."
    )
    return PartitionHealth(
        status=status,
        as_of_utc=as_of.isoformat(),
        observed_at_utc=observed_at.isoformat(),
        checked_at_utc=checked_at.isoformat(),
        missing_or_unsafe_months=months,
        reasons=reasons,
        dedup_key=dedup_key,
        notification_preview={
            "mode": "PREVIEW_ONLY",
            "send_enabled": False,
            "would_notify_if_approved": status != "HEALTHY",
            "destination": "NOT_CONFIGURED",
            "subject": subject,
            "body": body,
        },
    )


def evaluate_partition_report(
    report: str,
    *,
    as_of: datetime,
    observed_at: datetime,
    checked_at: datetime,
) -> PartitionHealth:
    """Fail closed on bad/stale output. Does not execute any SQL or send messages."""
    as_of, observed_at, checked_at = map(_utc, (as_of, observed_at, checked_at))
    if not report or len(report) > MAX_REPORT_CHARS:
        return _unknown(as_of, observed_at, checked_at, ("EMPTY_OR_OVERSIZED_REPORT",))
    if observed_at > checked_at + CLOCK_SKEW or checked_at - observed_at > MAX_REPORT_AGE:
        return _unknown(as_of, observed_at, checked_at, ("STALE_OR_FUTURE_OBSERVATION",))
    if as_of > observed_at + CLOCK_SKEW:
        return _unknown(as_of, observed_at, checked_at, ("FUTURE_AS_OF",))
    if (as_of.year, as_of.month) != (observed_at.year, observed_at.month):
        return _unknown(as_of, observed_at, checked_at, ("AS_OF_MONTH_MISMATCH",))

    found: list[tuple[date, str]] = []
    summaries: list[tuple[str, int]] = []
    unexpected = False
    for line in report.splitlines():
        item = line.strip()
        if not item or item in PSQL_OUTPUT_LINES:
            continue
        match = MONTH_PATTERN.fullmatch(item)
        if match:
            try:
                found.append((date.fromisoformat(match.group(1)), match.group(2)))
            except ValueError:
                unexpected = True
            continue
        match = SUMMARY_PATTERN.fullmatch(item)
        if match:
            summaries.append((match.group(1), int(match.group(2))))
            continue
        unexpected = True

    expected = [_add_month(date(as_of.year, as_of.month, 1), i)
                for i in range(EXPECTED_MONTHS)]
    if (
        unexpected
        or len(found) != EXPECTED_MONTHS
        or [day for day, _ in found] != expected
        or len(summaries) != 1
        or summaries[0][1] != EXPECTED_MONTHS
    ):
        return _unknown(as_of, observed_at, checked_at, ("INVALID_OR_INCOMPLETE_REPORT",))

    missing = tuple(day.isoformat() for day, state in found if state == "MISSING_OR_UNSAFE")
    derived = "FAIL" if missing else "PASS"
    if summaries[0][0] != derived:
        return _unknown(as_of, observed_at, checked_at, ("CONTRADICTORY_SUMMARY",))
    if not missing:
        return _build("HEALTHY", as_of, observed_at, checked_at, (), ("ALL_MONTHS_VERIFIED",))
    # Current or next month without safe partition coverage blocks imminent usage.
    urgent = any(day in expected[:2] for day, state in found if state == "MISSING_OR_UNSAFE")
    status: HealthStatus = "CRITICAL" if urgent else "WARNING"
    return _build(status, as_of, observed_at, checked_at, missing, ("PARTITION_COVERAGE_GAP",))


def main(argv: Sequence[str] | None = None) -> int:
    """Manual-only CLI: reads saved psql output and emits JSON to stdout."""
    parser = argparse.ArgumentParser(description="Preview partition-health notifications, never send.")
    parser.add_argument("--report", type=Path, required=True, help="Existing psql output file.")
    parser.add_argument("--as-of", required=True, help="UTC time used for the SQL preflight.")
    parser.add_argument("--observed-at", required=True, help="When the SQL report was captured.")
    parser.add_argument(
        "--checked-at",
        help="Evaluation time (UTC). Defaults to this process' current UTC time.",
    )
    args = parser.parse_args(argv)
    try:
        contents = args.report.read_text(encoding="utf-8")
        as_of = _parse_timestamp(args.as_of)
        observed_at = _parse_timestamp(args.observed_at)
        checked_at = (
            _parse_timestamp(args.checked_at)
            if args.checked_at
            else datetime.now(timezone.utc)
        )
        result = evaluate_partition_report(
            contents, as_of=as_of, observed_at=observed_at, checked_at=checked_at
        )
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    print(json.dumps(asdict(result), indent=2, sort_keys=True))
    return 0 if result.status == "HEALTHY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
