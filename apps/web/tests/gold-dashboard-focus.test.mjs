import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

function read(relative) {
  return readFileSync(new URL(relative, import.meta.url), "utf8");
}

test("Gold workspace exposes independently sourced cloud spot and conditional H1 first, with local HFM optional", () => {
  const page = read("../src/app/workspace/gold/page.tsx");
  assert.match(page, /<CloudGoldSpotStrip\s*\/>/);
  assert.match(page, /<GoldIntradayRetestPanel\s*\/>/);
  assert.match(page, /<HfmV2ForwardResearchPanel\s*\/>/);
  assert.match(page, /<HfmMt5ReadOnlyPanel\s*\/>/);
  const spot=page.indexOf("<CloudGoldSpotStrip/>");
  const h1=page.indexOf("<GoldIntradayRetestPanel/>");
  const hfm=page.indexOf("<HfmMt5ReadOnlyPanel/>");
  assert.ok(spot>=0&&h1>spot&&hfm>h1);
  const retired=["MarketCsvWorkbench","AutomaticGoldLookup","GoldTradingViewSignalPanel"];
  for(const name of retired)assert.doesNotMatch(page,new RegExp("<"+name+"\\b"));
  assert.doesNotMatch(page, /<.*Phase [345]/);
});

test("Daily research view is concise with advanced audit hidden by native details", () => {
  const research = read("../src/components/hfm-v2-forward-research-panel.tsx");
  const details = research.indexOf("<details ");
  const summary = research.indexOf("<summary ");
  const ops = research.indexOf("<HfmV2OperationsPanel health=");
  const lifecycle = research.indexOf("<HfmSignalPaperLifecyclePanel lifecycle=");
  const reliability = research.indexOf("<HfmPaperReliabilityPanel reliability=");
  const endDetails = research.indexOf("</details>", details);
  assert.ok(details > 0 && summary > details && endDetails > summary);
  assert.ok(ops > summary && ops < endDetails);
  assert.ok(lifecycle > summary && lifecycle < endDetails);
  const exits = research.indexOf("<HfmPaperExitAuditPanel exitAudit=");
  assert.ok(exits > summary && exits < endDetails);
  assert.ok(reliability > summary && reliability < endDetails);
  assert.match(research, /<HfmPaperLivePositionPanel paper=/);
  assert.match(research, /Kandidat belum diproses/);
  assert.match(research, /NOT READY FOR LIVE/);
  assert.doesNotMatch(research, /<details[^>]*\sopen(?:=|\s|>)/);
});

test("Daily visible paper panel does not show internal phase numbers", () => {
  for (const file of [
    "../src/components/hfm-paper-live-position-panel.tsx",
    "../src/components/hfm-paper-reliability-panel.tsx",
    "../src/components/hfm-v2-operations-panel.tsx",
    "../src/components/hfm-signal-paper-lifecycle-panel.tsx",
  ]) {
    const src = read(file);
    assert.doesNotMatch(src, /Phase\s+[345](?:\.[0-9]+)?\s*[·:]/);
  }
});
