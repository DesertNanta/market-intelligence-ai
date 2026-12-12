import test from "node:test";
import assert from "node:assert/strict";
import {idxWatchFundamentalExplanation} from "../src/lib/idx-fundamental-status-copy.ts";

test("WATCH-only fundamental messages separate provider denial from bad company fundamentals",()=>{
  const unavailable=idxWatchFundamentalExplanation("UNAVAILABLE");
  assert.match(unavailable,/Akses atau data fundamental/);
  assert.match(unavailable,/BUKAN berarti fundamental emiten buruk/);
  assert.match(unavailable,/WAIT/);
  assert.doesNotMatch(unavailable,/lolos filter fundamental/);
  const failed=idxWatchFundamentalExplanation("FAIL");
  assert.match(failed,/tidak terpenuhi/);
  assert.match(failed,/WAIT/);
  const pass=idxWatchFundamentalExplanation("PASS");
  assert.match(pass,/lolos filter fundamental/);
  assert.match(pass,/RVOL20 belum terkonfirmasi/);
  assert.match(pass,/bukan perintah BUY/);
});
