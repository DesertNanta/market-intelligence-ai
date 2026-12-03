"""Synthetic, deterministic quality-gate tests. NO market feeds or DB writes."""

from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from pydantic import ValidationError

from app.candle_quality import CandleCandidate, review_candles

UTC = timezone.utc
NOW = datetime(2026, 12, 3, 12, 0, tzinfo=UTC)


def sample(**changes: object) -> dict[str, object]:
    """All numbers are CI-only synthetic values, never real quotes."""
    data: dict[str, object] = {
        "instrument_id": 1,
        "provider_id": 2,
        "timeframe": "M15",
        "candle_time": datetime(2026, 12, 3, 10, 0, tzinfo=UTC),
        "open": "100.00",
        "high": "105.00",
        "low": "95.00",
        "close": "101.00",
        "volume": "0",
        "tick_volume": 0,
        "spread": "0.01",
        "is_closed": True,
        "received_at": datetime(2026, 12, 3, 10, 15, tzinfo=UTC),
        "source_updated_at": datetime(2026, 12, 3, 10, 15, tzinfo=UTC),
        "source_reference": "CI_FIXTURE_ONLY",
    }
    data.update(changes)
    return data


def test_closed_candle_valid_and_decimal_kept_exact() -> None:
    row = CandleCandidate.model_validate(sample())
    assert row.open == Decimal("100.00")
    assert row.volume == Decimal("0")
    result = review_candles([row], assessed_at=NOW)
    assert result.state == "READY"
    assert result.safe_to_persist is True
    assert len(result.candles) == 1
    assert result.issues == ()


def test_empty_batch_is_unavailable_and_never_creates_prices() -> None:
    result = review_candles([], assessed_at=NOW)
    assert result.state == "UNAVAILABLE"
    assert result.candles == ()
    assert result.safe_to_persist is False


@pytest.mark.parametrize(
    ("field", "invalid"),
    [
        ("open", "0"),
        ("high", "-1"),
        ("low", "0"),
        ("close", "NaN"),
        ("open", "Infinity"),
        ("volume", "-1"),
        ("tick_volume", -1),
        ("spread", "-0.1"),
        ("timeframe", "X1"),
        ("instrument_id", 0),
        ("provider_id", 0),
        ("instrument_id", 9_223_372_036_854_775_808),
        ("tick_volume", 9_223_372_036_854_775_808),
        ("open", "123456789012345.00"),
        ("spread", "1.12345678901"),
        ("is_closed", "true"),
    ],
)
def test_reject_schema_invalid_and_decimal_overflow(field: str, invalid: object) -> None:
    with pytest.raises(ValidationError):
        CandleCandidate.model_validate(sample(**{field: invalid}))


@pytest.mark.parametrize(
    "prices",
    [
        {"high": "99.00"},
        {"low": "102.00"},
        {"high": "94.00", "low": "95.00"},
    ],
)
def test_reject_inconsistent_ohlc(prices: dict[str, str]) -> None:
    with pytest.raises(ValidationError):
        CandleCandidate.model_validate(sample(**prices))


@pytest.mark.parametrize("field", ["candle_time", "received_at", "source_updated_at"])
def test_timestamp_must_have_explicit_timezone(field: str) -> None:
    with pytest.raises(ValidationError):
        CandleCandidate.model_validate(
            sample(**{field: datetime(2026, 12, 3, 10, 15)})
        )


def test_utc_normalization_preserves_instant_and_dedup_key() -> None:
    plus_eight = timezone(timedelta(hours=8))
    data = sample(candle_time=datetime(2026, 12, 3, 18, tzinfo=plus_eight))
    normalized = CandleCandidate.model_validate(data)
    assert normalized.candle_time == datetime(2026, 12, 3, 10, tzinfo=UTC)
    assert normalized.candle_time.tzinfo == UTC


def test_unknown_fields_fail_closed() -> None:
    with pytest.raises(ValidationError):
        CandleCandidate.model_validate(sample(secret_key="never-accept-unknown-fields"))


def test_exact_retry_is_idempotent_even_if_received_at_differs() -> None:
    first = sample()
    replay = sample(received_at=datetime(2026, 12, 3, 10, 16, tzinfo=UTC))
    result = review_candles([first, replay], assessed_at=NOW)
    assert result.state == "READY"
    assert len(result.candles) == 1
    assert result.ignored_duplicates == 1


def test_conflicting_retry_rejects_entire_batch() -> None:
    result = review_candles(
        [sample(), sample(close="102.00")],
        assessed_at=NOW,
    )
    assert result.state == "REJECTED"
    assert not result.safe_to_persist
    assert [issue.code for issue in result.issues] == ["DUPLICATE_CONFLICT"]


def test_same_instrument_candle_time_from_different_providers_distinct() -> None:
    result = review_candles(
        [sample(provider_id=2), sample(provider_id=3)],
        assessed_at=NOW,
    )
    assert result.state == "READY"
    assert len(result.candles) == 2
    assert result.ignored_duplicates == 0


def test_whole_batch_rejected_if_one_bad_row() -> None:
    result = review_candles([sample(), sample(close="-1")], assessed_at=NOW)
    assert result.state == "REJECTED"
    assert len(result.candles) == 1
    assert len(result.issues) == 1
    assert result.issues[0].position == 1
    assert result.issues[0].code == "INVALID_CANDLE"
    assert not result.safe_to_persist


@pytest.mark.parametrize(
    ("changes", "code"),
    [
        (
            {"candle_time": datetime(2026, 12, 3, 12, 3, tzinfo=UTC)},
            "FUTURE_CANDLE",
        ),
        (
            {"received_at": datetime(2026, 12, 3, 12, 3, tzinfo=UTC)},
            "FUTURE_RECEIPT",
        ),
        (
            {
                "candle_time": datetime(2026, 12, 3, 11, 30, tzinfo=UTC),
                "received_at": datetime(2026, 12, 3, 11, 20, tzinfo=UTC),
            },
            "RECEIVED_BEFORE_CANDLE",
        ),
        (
            {"source_updated_at": datetime(2026, 12, 3, 10, 18, tzinfo=UTC)},
            "SOURCE_CLOCK_AHEAD",
        ),
    ],
)
def test_clock_anomalies_fail_closed(changes: dict[str, object], code: str) -> None:
    result = review_candles([sample(**changes)], assessed_at=NOW)
    assert result.state == "REJECTED"
    assert result.issues[0].code == code


def test_provisional_rows_rejected_by_default() -> None:
    result = review_candles([sample(is_closed=False)], assessed_at=NOW)
    assert result.state == "REJECTED"
    assert result.issues[0].code == "PROVISIONAL_CANDLE"


def test_explicit_provisional_policy_supports_review_only() -> None:
    result = review_candles(
        [sample(is_closed=False)],
        assessed_at=NOW,
        allow_provisional=True,
    )
    assert result.state == "READY"
    assert result.candles[0].is_closed is False


def test_stale_delivery_rejected_only_when_policy_explicitly_set() -> None:
    old_receipt = datetime(2026, 12, 3, 10, 15, tzinfo=UTC)
    configured = review_candles(
        [sample(received_at=old_receipt)],
        assessed_at=NOW,
        max_delivery_age=timedelta(minutes=15),
    )
    assert configured.state == "REJECTED"
    assert configured.issues[0].code == "STALE_DELIVERY"

    # Historical/archival reads do not become invalid simply due to old time.
    unconfigured = review_candles([sample(received_at=old_receipt)], assessed_at=NOW)
    assert unconfigured.state == "READY"


def test_old_historical_candle_allowed_when_received_recently() -> None:
    row = sample(
        candle_time=datetime(2020, 1, 2, 0, tzinfo=UTC),
        received_at=datetime(2026, 12, 3, 11, 55, tzinfo=UTC),
        source_updated_at=datetime(2020, 1, 2, 1, tzinfo=UTC),
    )
    report = review_candles(
        [row], assessed_at=NOW, max_delivery_age=timedelta(minutes=15)
    )
    assert report.state == "READY"


@pytest.mark.parametrize(
    "kwargs",
    [
        {"assessed_at": datetime(2026, 12, 3, 12, 0)},
        {"assessed_at": NOW, "max_clock_skew": timedelta(seconds=-1)},
        {"assessed_at": NOW, "max_delivery_age": timedelta(seconds=-1)},
    ],
)
def test_invalid_quality_policy_fails_closed(kwargs: dict[str, object]) -> None:
    with pytest.raises(ValueError):
        review_candles([sample()], **kwargs)


def test_optional_volume_unknown_not_forced_to_zero() -> None:
    result = review_candles(
        [sample(volume=None, tick_volume=None, spread=None)],
        assessed_at=NOW,
    )
    assert result.state == "READY"
    assert result.candles[0].volume is None


def test_rejection_messages_do_not_echo_provider_values() -> None:
    sensitive = sample(high="INVALID:EXTERNAL_PROVIDER_SECRET")
    result = review_candles([sensitive], assessed_at=NOW)
    assert result.state == "REJECTED"
    assert result.issues[0].code == "INVALID_CANDLE"
    assert "EXTERNAL_PROVIDER_SECRET" not in repr(result.issues)


def test_all_timezone_aware_formats_resolve_same_key() -> None:
    plus_eight = timezone(timedelta(hours=8))
    first = sample(candle_time=datetime(2026, 12, 3, 18, tzinfo=plus_eight))
    second = sample(candle_time=datetime(2026, 12, 3, 10, tzinfo=UTC))
    result = review_candles([first, second], assessed_at=NOW)
    assert result.state == "READY"
    assert len(result.candles) == 1
    assert result.ignored_duplicates == 1


@pytest.mark.parametrize(
    "invalid_timestamp",
    [1764756000, 1764756000000, "2026-12-03T10:00:00", "2026-12-03"],
)
def test_reject_implicitly_zoned_timestamp(invalid_timestamp: object) -> None:
    with pytest.raises(ValidationError):
        CandleCandidate.model_validate(sample(candle_time=invalid_timestamp))


def test_accept_explicit_iso_utc_offset_and_z_suffix() -> None:
    first = sample(candle_time="2026-12-03T10:00:00Z")
    second = sample(candle_time="2026-12-03T18:00:00+08:00")
    result = review_candles([first, second], assessed_at=NOW)
    assert result.state == "READY"
    assert len(result.candles) == 1
    assert result.ignored_duplicates == 1
