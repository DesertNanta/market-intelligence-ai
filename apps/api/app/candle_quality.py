"""Provider-neutral candle contract and fail-closed quality gate.

This module is pure Python: no database connections, provider APIs, background
jobs, price fetching, trading signals, or public FastAPI routes.
All numeric and timestamp assumptions must be verified against provider terms
before a later ingestion implementation is authorized.
"""

from __future__ import annotations

import re
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from typing import Literal, Mapping, Self

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    StrictBool,
    ValidationError,
    field_validator,
    model_validator,
)

MAX_BIGINT = 9_223_372_036_854_775_807
Timeframe = Literal["M1", "M5", "M15", "M30", "H1", "H4", "D1", "W1", "MN1"]
QualityState = Literal["READY", "REJECTED", "UNAVAILABLE"]

# Match the actual PostgreSQL schema (not a simulated pricing feed).
class CandleCandidate(BaseModel):
    """Normalized candidate for market_data.market_candles.

    The candle_time is the provider's interval START, as a timezone-aware
    instant. D1/W1/MN1 depend on provider/exchange calendars; this model
    deliberately does not assume universal clock alignment.
    """

    model_config = ConfigDict(extra="forbid", frozen=True, str_strip_whitespace=True)

    instrument_id: int = Field(gt=0, le=MAX_BIGINT)
    provider_id: int = Field(gt=0, le=MAX_BIGINT)
    timeframe: Timeframe
    candle_time: AwareDatetime
    open: Decimal = Field(gt=0, max_digits=24, decimal_places=10, allow_inf_nan=False)
    high: Decimal = Field(gt=0, max_digits=24, decimal_places=10, allow_inf_nan=False)
    low: Decimal = Field(gt=0, max_digits=24, decimal_places=10, allow_inf_nan=False)
    close: Decimal = Field(gt=0, max_digits=24, decimal_places=10, allow_inf_nan=False)
    volume: Decimal | None = Field(
        default=None, ge=0, max_digits=28, decimal_places=8, allow_inf_nan=False
    )
    tick_volume: int | None = Field(default=None, ge=0, le=MAX_BIGINT)
    spread: Decimal | None = Field(
        default=None, ge=0, max_digits=20, decimal_places=10, allow_inf_nan=False
    )
    is_closed: StrictBool = True
    source_updated_at: AwareDatetime | None = None
    received_at: AwareDatetime
    source_reference: str | None = Field(default=None, max_length=512)

    @field_validator("candle_time", "received_at", "source_updated_at", mode="before")
    @classmethod
    def require_explicit_timezone(cls, value: object) -> object:
        if value is None:
            return None
        if isinstance(value, datetime):
            if value.tzinfo is None or value.utcoffset() is None:
                raise ValueError("timestamp must include a timezone")
            return value
        if isinstance(value, str):
            # An ISO date-only string or offset-free timestamp is ambiguous.
            if not re.search(r"(?:Z|[+-][0-9]{2}:[0-9]{2})$", value.strip(), flags=re.I):
                raise ValueError("ISO timestamp must include an explicit UTC offset")
            return value
        # Pydantic would otherwise silently treat Unix integers as UTC.
        raise ValueError("timestamp must be aware datetime or ISO timestamp with offset")

    @field_validator("candle_time", "received_at", "source_updated_at")
    @classmethod
    def normalize_timestamp(cls, value: datetime | None) -> datetime | None:
        return value.astimezone(timezone.utc) if value is not None else None

    @model_validator(mode="after")
    def check_ohlc_bounds(self) -> Self:
        if self.high < max(self.open, self.close, self.low):
            raise ValueError("high must cover open, close and low")
        if self.low > min(self.open, self.close):
            raise ValueError("low must not exceed open or close")
        return self

    @property
    def candle_key(self) -> tuple[int, int, str, datetime]:
        return (self.instrument_id, self.provider_id, self.timeframe, self.candle_time)

    @property
    def price_signature(self) -> tuple[object, ...]:
        """Economic candle content, ignoring arrival time of a replay."""
        return (
            self.open,
            self.high,
            self.low,
            self.close,
            self.volume,
            self.tick_volume,
            self.spread,
            self.is_closed,
        )


@dataclass(frozen=True)
class QualityIssue:
    """Stable, non-sensitive error code; never logs the provider payload."""

    position: int
    code: str


@dataclass(frozen=True)
class CandleBatchReview:
    """No rows may be persisted unless state is READY."""

    state: QualityState
    candles: tuple[CandleCandidate, ...]
    issues: tuple[QualityIssue, ...]
    ignored_duplicates: int = 0

    @property
    def safe_to_persist(self) -> bool:
        return self.state == "READY" and bool(self.candles)


def review_candles(
    payloads: list[Mapping[str, object] | CandleCandidate],
    *,
    assessed_at: datetime,
    max_clock_skew: timedelta = timedelta(minutes=2),
    max_delivery_age: timedelta | None = None,
    allow_provisional: bool = False,
) -> CandleBatchReview:
    """Validate a closed-candle batch without connecting to a market feed.

    - Empty batch is UNAVAILABLE (not a fabricated zero price).
    - Invalid, suspicious, stale-delivery (when configured), and conflicting
      rows reject the WHOLE batch via state=REJECTED.
    - Identical retries are deduplicated by the four-column database PK.
    - Candle age is NOT used for freshness, because historical backfill is valid.
      Optional max_delivery_age checks ingestion-delivery freshness, not the
      age of a historical candle.
    - This is a quality gate, NOT authorization to write to the database.
    """
    if assessed_at.tzinfo is None or assessed_at.utcoffset() is None:
        raise ValueError("assessed_at must be timezone-aware")
    if max_clock_skew < timedelta(0):
        raise ValueError("max_clock_skew cannot be negative")
    if max_delivery_age is not None and max_delivery_age < timedelta(0):
        raise ValueError("max_delivery_age cannot be negative")

    evaluated = assessed_at.astimezone(timezone.utc)
    if not payloads:
        return CandleBatchReview("UNAVAILABLE", (), ())

    accepted: dict[tuple[int, int, str, datetime], CandleCandidate] = {}
    issues: list[QualityIssue] = []
    duplicate_count = 0

    for position, raw in enumerate(payloads):
        try:
            candle = raw if isinstance(raw, CandleCandidate) else CandleCandidate.model_validate(raw)
        except (ValidationError, TypeError, ValueError):
            issues.append(QualityIssue(position, "INVALID_CANDLE"))
            continue

        reason: str | None = None
        if candle.candle_time > evaluated + max_clock_skew:
            reason = "FUTURE_CANDLE"
        elif candle.received_at > evaluated + max_clock_skew:
            reason = "FUTURE_RECEIPT"
        elif candle.received_at < candle.candle_time - max_clock_skew:
            reason = "RECEIVED_BEFORE_CANDLE"
        elif (
            candle.source_updated_at is not None
            and candle.source_updated_at > candle.received_at + max_clock_skew
        ):
            reason = "SOURCE_CLOCK_AHEAD"
        elif max_delivery_age is not None and candle.received_at < evaluated - max_delivery_age:
            reason = "STALE_DELIVERY"
        elif not candle.is_closed and not allow_provisional:
            reason = "PROVISIONAL_CANDLE"

        if reason is not None:
            issues.append(QualityIssue(position, reason))
            continue

        key = candle.candle_key
        if key in accepted:
            if accepted[key].price_signature == candle.price_signature:
                duplicate_count += 1
                continue
            issues.append(QualityIssue(position, "DUPLICATE_CONFLICT"))
            continue

        accepted[key] = candle

    return CandleBatchReview(
        state="REJECTED" if issues else "READY",
        candles=tuple(accepted.values()),
        issues=tuple(issues),
        ignored_duplicates=duplicate_count,
    )
