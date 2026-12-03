"""Offline Phase 2C.5 report attestation and channel previews.

Only signs/verifies already-saved text. Has NO database/network/SMTP/Telegram
clients, API endpoint, scheduler or live alert sender.
"""

from __future__ import annotations

import argparse
import base64
import binascii
import hashlib
import hmac
import json
import os
import re
from datetime import datetime, timezone
from pathlib import Path
from typing import Literal, Sequence

from app.monitoring.partition_health import (
    MAX_REPORT_CHARS,
    PartitionHealth,
    _parse_timestamp,
    evaluate_partition_report,
)

SOURCE_ID = "supabase:jsgpyklgsjdejziruszv:phase2c3-partition-preflight"
KEY_ID = "phase2c5-manual-v1"
KEY_ENV = "P2C5_REPORT_HMAC_KEY_B64"
MAX_ATTESTATION_CHARS = 4096
SHA256_HEX = re.compile(r"[0-9a-f]{64}\Z")
MANIFEST_KEYS = frozenset(
    {
        "version",
        "source_id",
        "key_id",
        "as_of_utc",
        "observed_at_utc",
        "report_sha256",
        "hmac_sha256",
    }
)
PAYLOAD_KEYS = MANIFEST_KEYS - {"hmac_sha256"}
Channel = Literal["email", "telegram"]


def _utc(value: str) -> datetime:
    return _parse_timestamp(value)


def _canonical(obj: dict[str, str | int]) -> bytes:
    return json.dumps(obj, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode("utf-8")


def decode_secret(raw: str | None) -> bytes:
    """Use a dedicated 256-bit+ key from a private operator environment."""
    if not raw:
        raise ValueError("ATTESTATION_KEY_UNAVAILABLE")
    try:
        key = base64.b64decode(raw, validate=True)
    except (ValueError, binascii.Error) as exc:
        raise ValueError("ATTESTATION_KEY_INVALID") from exc
    if len(key) < 32:
        raise ValueError("ATTESTATION_KEY_TOO_SHORT")
    return key


def sign_saved_report(
    report: str,
    *,
    as_of_utc: str,
    observed_at_utc: str,
    secret: bytes,
) -> dict[str, str | int]:
    """Manual signer only; signing is NOT proof of original DB provenance."""
    if not report or len(report) > MAX_REPORT_CHARS:
        raise ValueError("INVALID_REPORT_LENGTH")
    if len(secret) < 32:
        raise ValueError("ATTESTATION_KEY_TOO_SHORT")
    as_of = _utc(as_of_utc)
    observed = _utc(observed_at_utc)
    if observed < as_of:
        raise ValueError("OBSERVATION_BEFORE_AS_OF")
    payload: dict[str, str | int] = {
        "version": 1,
        "source_id": SOURCE_ID,
        "key_id": KEY_ID,
        "as_of_utc": as_of.isoformat(),
        "observed_at_utc": observed.isoformat(),
        "report_sha256": hashlib.sha256(report.encode("utf-8")).hexdigest(),
    }
    mac = hmac.new(secret, _canonical(payload), hashlib.sha256).hexdigest()
    return {**payload, "hmac_sha256": mac}


def _no_duplicate_keys(pairs: list[tuple[str, object]]) -> dict[str, object]:
    result: dict[str, object] = {}
    for key, value in pairs:
        if key in result:
            raise ValueError("DUPLICATE_ATTESTATION_FIELD")
        result[key] = value
    return result


def read_attestation(text: str) -> dict[str, object]:
    """Bound length and reject ambiguous/double-key JSON."""
    if not text or len(text) > MAX_ATTESTATION_CHARS:
        raise ValueError("ATTESTATION_TOO_LARGE_OR_EMPTY")
    try:
        doc = json.loads(text, object_pairs_hook=_no_duplicate_keys)
    except (ValueError, TypeError) as exc:
        raise ValueError("ATTESTATION_MALFORMED") from exc
    if not isinstance(doc, dict) or set(doc) != MANIFEST_KEYS:
        raise ValueError("ATTESTATION_SCHEMA_MISMATCH")
    return doc


def verify_attestation(
    report: str,
    manifest: dict[str, object],
    *,
    secret: bytes,
) -> tuple[datetime, datetime] | None:
    """Require an exact trusted project/source + key ID, not manifest-directed trust."""
    if not report or len(report) > MAX_REPORT_CHARS or len(secret) < 32:
        return None
    if set(manifest) != MANIFEST_KEYS:
        return None
    if type(manifest.get("version")) is not int or manifest["version"] != 1:
        return None
    if manifest.get("source_id") != SOURCE_ID or manifest.get("key_id") != KEY_ID:
        return None
    for field in ("as_of_utc", "observed_at_utc", "report_sha256", "hmac_sha256"):
        if not isinstance(manifest.get(field), str):
            return None
    expected_hash = hashlib.sha256(report.encode("utf-8")).hexdigest()
    provided_hash = manifest["report_sha256"]
    signature = manifest["hmac_sha256"]
    if not SHA256_HEX.fullmatch(provided_hash) or not SHA256_HEX.fullmatch(signature):
        return None
    if not hmac.compare_digest(expected_hash, provided_hash):
        return None
    payload = {k: manifest[k] for k in PAYLOAD_KEYS}
    computed = hmac.new(secret, _canonical(payload), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(computed, signature):
        return None
    try:
        as_of = _utc(manifest["as_of_utc"])
        observed = _utc(manifest["observed_at_utc"])
    except (ValueError, TypeError):
        return None
    if observed < as_of:
        return None
    return as_of, observed


def _channel_format(
    channel: Channel, status: str, body: str, should_notify: bool
) -> dict[str, str | bool]:
    # These are format previews. No email address, chat ID, token, or send method.
    title = f"[DRY RUN][{status}] Market Intelligence AI partition health"
    base: dict[str, str | bool] = {
        "channel": channel,
        "mode": "PREVIEW_ONLY",
        "send_enabled": False,
        "recipient": "NOT_CONFIGURED",
        "would_notify_if_approved": should_notify,
        "subject": title,
        "body": body,
        "content_type": "text/plain",
    }
    if channel == "email":
        base.update({"email_to": "NOT_CONFIGURED", "email_subject": title,
                     "email_body": body})
    else:
        base.update({"telegram_chat_id": "NOT_CONFIGURED", "telegram_text": body,
                     "telegram_parse_mode": "plain"})
    return base


def evaluate_attested_report(
    report: str,
    attestation_text: str,
    *,
    checked_at: datetime,
    secret: bytes | None,
    channel: Channel,
) -> dict[str, object]:
    """Authentication failure always yields UNKNOWN; no outbound actions."""
    if channel not in ("email", "telegram"):
        raise ValueError("UNSUPPORTED_PREVIEW_CHANNEL")
    if checked_at.tzinfo is None or checked_at.utcoffset() is None:
        raise ValueError("CHECKED_AT_MUST_HAVE_TIMEZONE")

    if secret is None:
        verified = None
    else:
        try:
            manifest = read_attestation(attestation_text)
        except ValueError:
            verified = None
        else:
            verified = verify_attestation(report, manifest, secret=secret)

    if verified is None:
        return {
            "status": "UNKNOWN",
            "source_verified": False,
            "source_id": "UNVERIFIED",
            "reasons": ["ATTESTATION_REJECTED"],
            "notification_preview": _channel_format(
                channel,
                "UNKNOWN",
                "Source authentication or report integrity could not be verified. "
                "Review manually; do not trust this as a database health result.",
                True,
            ),
        }

    as_of, observed = verified
    health: PartitionHealth = evaluate_partition_report(
        report, as_of=as_of, observed_at=observed, checked_at=checked_at
    )
    return {
        "status": health.status,
        "source_verified": True,
        "source_id": SOURCE_ID,
        "key_id": KEY_ID,
        "reasons": list(health.reasons),
        "missing_or_unsafe_months": list(health.missing_or_unsafe_months),
        "dedup_key": health.dedup_key,
        "notification_preview": _channel_format(
            channel,
            health.status,
            str(health.notification_preview["body"]),
            health.status != "HEALTHY",
        ),
    }


def main(argv: Sequence[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Offline attested partition report preview: never send notifications."
    )
    sub = parser.add_subparsers(dest="command", required=True)
    signer = sub.add_parser("attest", help="Create signed sidecar for saved manual report.")
    signer.add_argument("--report", type=Path, required=True)
    signer.add_argument("--as-of", required=True)
    signer.add_argument("--observed-at", required=True)
    signer.add_argument("--output", type=Path, required=True)

    preview = sub.add_parser("preview", help="Verify sidecar and render local alert preview.")
    preview.add_argument("--report", type=Path, required=True)
    preview.add_argument("--attestation", type=Path, required=True)
    preview.add_argument("--channel", choices=("email", "telegram"), required=True)
    preview.add_argument("--checked-at", help="UTC timestamp, default process clock.")

    args = parser.parse_args(argv)
    try:
        key = decode_secret(os.environ.get(KEY_ENV))
        report = args.report.read_text(encoding="utf-8")
        if args.command == "attest":
            signed = sign_saved_report(
                report,
                as_of_utc=args.as_of,
                observed_at_utc=args.observed_at,
                secret=key,
            )
            args.output.write_text(
                json.dumps(signed, sort_keys=True, indent=2) + "\n", encoding="utf-8"
            )
            print("Offline attestation created; no database or external service contacted.")
            return 0
        manifest_text = args.attestation.read_text(encoding="utf-8")
        checked_at = (
            _utc(args.checked_at) if args.checked_at else datetime.now(timezone.utc)
        )
        result = evaluate_attested_report(
            report,
            manifest_text,
            checked_at=checked_at,
            secret=key,
            channel=args.channel,
        )
    except (OSError, ValueError) as exc:
        # Do not print secrets or raw report fragments in error messages.
        parser.error(str(exc) if isinstance(exc, ValueError) else "CANNOT_READ_OR_WRITE_FILE")
    print(json.dumps(result, indent=2, sort_keys=True))
    return 0 if result["status"] == "HEALTHY" else 2


if __name__ == "__main__":
    raise SystemExit(main())
