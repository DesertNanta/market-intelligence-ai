# Historical HFM file import diagnostics — 14 Dec 2026

The user-supplied `HFM_XAUUSDc_history_5years.json.gz(1).partial` was inspected and **successfully parsed as complete plain JSON** (64,697,699 bytes; magic 7B 22, not gzip). It contains valid HFM XAUUSDc schema and 5 years of M5 (354079), M15 (118054), H1 (29565), H4 (7741) closed candles. All bars passed ascending timestamp and OHLC checks. The old UI refused it because the file is named .partial, not .json/.json.gz, is not actually gzip, and exceeded the 50MiB upload limit.

A corrected gzip artifact (9,993,836 bytes) was generated in the user's conversation and its checksum decompression + full JSON schema validated; it must be downloaded from the conversation, not committed to GitHub or copied to a database.

UI now gives specific diagnostic errors for .partial / invalid extension / >50 MB / false gzip signature / corrupt/truncated gzip / invalid JSON, and verifies gzip signature before calling DecompressionStream. The original `parseHfmHistory` source/contract validator is still enforced. Files stay local in user's browser; no upload, live broker order or HFM V2-A modifications.
