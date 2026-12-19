import test from "node:test";
import assert from "node:assert/strict";
import {
  fetchIdxDailyCandles,
  normalizeEodhdDailyPayload,
  normalizeIdxSearchPayload,
  parseIdxQuery,
  searchIdxStocks,
  MarketDataError,
} from "../src/lib/eodhd-provider.ts";

const day = (date, price=100) => ({
  date, open: price, high: price + 5, low: price - 5,
  close: price + 2, adjusted_close: price, volume: 10000,
});
const json = (data, status=200) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
const rows = [day("2026-11-30"), day("2026-12-01", 110)];

test("normalizes direct IDX codes but names remain searchable", () => {
  assert.deepEqual(parseIdxQuery(" BBCA "), { kind: "TICKER", term: "BBCA" });
  assert.deepEqual(parseIdxQuery("bbca.jk"), { kind: "TICKER", term: "BBCA" });
  assert.deepEqual(parseIdxQuery(" Bank Central Asia "), { kind: "NAME", term: "Bank Central Asia" });
  assert.deepEqual(parseIdxQuery("Analisa saham BBCA"), { kind: "TICKER", term: "BBCA" });
  assert.deepEqual(parseIdxQuery("Bagaimana saham BBCA hari ini?"), { kind: "TICKER", term: "BBCA" });
  assert.deepEqual(parseIdxQuery("Tolong cek saham Bank Central Asia"), { kind: "NAME", term: "Bank Central Asia" });
  assert.deepEqual(parseIdxQuery("ANTAM"), { kind: "NAME", term: "ANTAM" });
  assert.throws(() => parseIdxQuery(""), /Masukkan kode/);
  assert.throws(() => parseIdxQuery("BBCA/../../OTHER"), MarketDataError);
  assert.throws(() => parseIdxQuery("x".repeat(71)), MarketDataError);
});

test("accepts only equities from Jakarta exchange in search results", () => {
  const result = normalizeIdxSearchPayload([
    { Code: "BBCA", Exchange: "JK", Name: "Bank Central Asia Tbk", Currency: "IDR", Type: "Common Stock" },
    { Code: "BBCA", Exchange: "US", Name: "Wrong", Currency: "USD", Type: "Common Stock" },
    { Code: "FUND", Exchange: "JK", Name: "Not equity", Currency: "IDR", Type: "ETF" },
    { Code: "BBCA", Exchange: "JK", Name: "Duplicate", Currency: "IDR", Type: "Common Stock" },
    { Code: "TLKM", Exchange: "JK", Name: "Telkom", Currency: "IDR", Type: "Common Stock" },
  ]);
  assert.deepEqual(result.map((v) => v.symbol), ["BBCA", "TLKM"]);
  assert.equal(result[0].exchange, "JK");
  assert.equal(result[0].currency, "IDR");
  assert.equal(result[0].name, "Bank Central Asia Tbk");
});

test("fails closed when search response is not an array", () => {
  assert.throws(() => normalizeIdxSearchPayload({ Code: "BBCA" }), MarketDataError);
});

test("normalizes unordered valid EOD candles and preserves UTC market date", () => {
  const result = normalizeEodhdDailyPayload([...rows].reverse());
  assert.equal(result.length, 2);
  assert.equal(result[0].time, "2026-11-30T00:00:00.000Z");
  assert.equal(result[1].close, 112);
  assert.equal(result[1].volume, 10000);
  assert.equal(result[1].epoch > result[0].epoch, true);
});

test("rejects empty, malformed and non-array vendor history", () => {
  for (const payload of [[], {}, null, "error", [null]]) {
    assert.throws(() => normalizeEodhdDailyPayload(payload), MarketDataError);
  }
});

test("rejects invalid dates, negative/zero prices, inconsistent OHLC, duplicates", () => {
  const bad = [
    [day("2026-02-30")],
    [{ ...day("2026-12-01"), close: -2 }],
    [{ ...day("2026-12-01"), high: 99 }],
    [{ ...day("2026-12-01"), low: 999 }],
    [day("2026-12-01"), day("2026-12-01")],
  ];
  for (const payload of bad) assert.throws(() => normalizeEodhdDailyPayload(payload), MarketDataError);
});

test("rejects invalid provider volumes without substituting fake data", () => {
  for (const volume of [-1, 12.5, "bad", Number.MAX_SAFE_INTEGER+5]) {
    assert.throws(() => normalizeEodhdDailyPayload([{ ...day("2026-12-01"), volume }]), MarketDataError);
  }
  const normalized = normalizeEodhdDailyPayload([{ ...day("2026-12-01"), volume: null }]);
  assert.equal(normalized[0].volume, null);
});

test("API key is mandatory and fails before issuing any request", async () => {
  let called = false;
  const fetcher = async () => { called = true; throw new Error("Unexpected outbound"); };
  await assert.rejects(fetchIdxDailyCandles("BBCA", undefined, fetcher), /belum diaktifkan/);
  await assert.rejects(searchIdxStocks("Bank Central Asia", "demo", fetcher), /belum diaktifkan/);
  assert.equal(called, false);
});

test("EOD API calls a pinned HTTPS host and .JK code, not user-controlled hostname", async () => {
  let requested = "";
  const result = await fetchIdxDailyCandles("bbca.jk", "test-only-key", async (url, opts) => {
    requested = url;
    assert.equal(opts.redirect, "error");
    assert.equal(opts.next.revalidate, 900);
    assert.equal(opts.method, "GET");
    return json(rows);
  }, new Date("2026-12-03T00:00:00Z"));
  const url = new URL(requested);
  assert.equal(url.origin, "https://eodhd.com");
  assert.equal(url.pathname, "/api/eod/BBCA.JK");
  assert.equal(url.searchParams.get("fmt"), "json");
  assert.equal(url.searchParams.get("period"), "d");
  assert.equal(url.searchParams.get("to"), "2026-12-03");
  assert.equal(result.length, 2);
  assert.equal(JSON.stringify(result).includes("test-only-key"), false);
});

test("name search is constrained to the Jakarta exchange and stock type", async () => {
  let requested = "";
  const data = await searchIdxStocks("Bank Central Asia", "test-only-key", async (url) => {
    requested = url;
    return json([{ Code: "BBCA", Name: "Bank Central Asia Tbk", Exchange: "JK", Type: "Common Stock", Currency: "IDR" }]);
  });
  const url = new URL(requested);
  assert.equal(url.origin, "https://eodhd.com");
  assert.equal(url.pathname, "/api/search/Bank%20Central%20Asia");
  assert.equal(url.searchParams.get("exchange"), "JK");
  assert.equal(url.searchParams.get("type"), "stock");
  assert.equal(data[0].symbol, "BBCA");
});

test("fails safely on quota, rejected provider plan, or absent ticker", async () => {
  for (const [status, code] of [[429, "PROVIDER_QUOTA"], [403, "PROVIDER_UNAVAILABLE"], [404, "SYMBOL_NOT_FOUND"]]) {
    await assert.rejects(
      fetchIdxDailyCandles("BBCA", "test", async () => json([], status)),
      (error) => error instanceof MarketDataError && error.code === code,
    );
  }
});

test("does not leak URL or token into provider errors", async () => {
  const token = "test-secret-should-never-appear";
  await assert.rejects(
    fetchIdxDailyCandles("BBCA", token, async () => { throw new Error("token=" + token); }),
    (error) => error instanceof MarketDataError
      && error.code === "PROVIDER_UNAVAILABLE"
      && !error.message.includes(token),
  );
});

test("unexpected response format or vendor error object fails closed", async () => {
  await assert.rejects(
    fetchIdxDailyCandles("BBCA", "test", async () => new Response("some CSV")),
    (e) => e instanceof MarketDataError && e.code === "DATA_UNUSABLE",
  );
  await assert.rejects(
    fetchIdxDailyCandles("BBCA", "test", async () => json({ code: 429, message: "limit" })),
    (e) => e instanceof MarketDataError && e.code === "PROVIDER_QUOTA",
  );
});

test("provider future-dated candles are rejected", async () => {
  await assert.rejects(
    fetchIdxDailyCandles("BBCA", "test", async () => json([day("2027-01-01")]), new Date("2026-12-03T00:00:00Z")),
    (e) => e instanceof MarketDataError && e.code === "DATA_UNUSABLE",
  );
});

test("other IDX tickers route to distinct EODHD .JK symbols instead of BBCA fallback", async () => {
  for (const symbol of ["BBRI","TLKM","BMRI","ANTM","UNTR","GOTO"]) {
    assert.deepEqual(parseIdxQuery(symbol),{kind:"TICKER",term:symbol});
    let called="";
    const candles=await fetchIdxDailyCandles(symbol,"test-only-key",async (url)=>{
      called=url;
      return json(rows);
    },new Date("2026-12-03T00:00:00Z"));
    assert.equal(new URL(called).pathname,"/api/eod/"+symbol+".JK");
    assert.equal(candles.length,2);
  }
  assert.equal(parseIdxQuery("ANTAM").kind,"NAME");
  assert.deepEqual(parseIdxQuery("AB123.JK"),{kind:"TICKER",term:"AB123"});
});
