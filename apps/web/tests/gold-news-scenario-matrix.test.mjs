import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {macroScenarioMatrix} from "../src/lib/gold-news-scenario-matrix.ts";

test("CPI sample matches user-supplied combinations but never claims live forecast",()=>{
  const x=macroScenarioMatrix("CPI");
  assert.deepEqual(x.headers,["Core CPI MoM","Core CPI YoY","CPI MoM"]);
  assert.equal(x.rows.length,6);
  assert.deepEqual(x.rows[0],{
    inputs:["0,1%","2,8%","−0,2%"],signal:"STRONG BUY",
  });
  assert.equal(x.rows[2].signal,"WAIT / SELL BIAS");
  assert.equal(x.rows[3].signal,"SELL");
  assert.equal(x.rows[5].signal,"STRONG SELL");
  assert.match(x.description,/bukan forecast|BUKAN forecast/);
});
test("each major news kind has its own components, not CPI numbers pasted onto PPI",()=>{
  const kinds=["CPI","PPI","NFP","FOMC","PCE","GDP","RETAIL_SALES"];
  for(const kind of kinds){
    const matrix=macroScenarioMatrix(kind);
    assert.equal(matrix.kind,kind);
    assert.equal(matrix.headers.length,3);
    assert.ok(matrix.rows.length>=5);
    assert.equal(matrix.rows[0].signal,"STRONG BUY");
    assert.equal(matrix.rows.at(-1).signal,"STRONG SELL");
    assert.ok(matrix.rows.some(x=>x.signal==="WAIT"||x.signal==="WAIT / SELL BIAS"));
    assert.ok(matrix.metricCaveat.length>20);
    for(const row of matrix.rows)assert.equal(row.inputs.length,3);
  }
  assert.match(macroScenarioMatrix("NFP").headers.join(" "),/Payroll/);
  assert.match(macroScenarioMatrix("FOMC").headers.join(" "),/Dot plot/);
  assert.match(macroScenarioMatrix("PPI").headers.join(" "),/PPI/);
  assert.doesNotMatch(macroScenarioMatrix("PPI").headers.join(" "),/CPI MoM/);
});
test("visible final bias uses guarded broker research direction, scenario matrix remains hypothetical",()=>{
  const panel=readFileSync(new URL("../src/components/gold-news-bias-panel.tsx",import.meta.url),"utf8");
  assert.match(panel,/const finalSignal=report.direction==="WAIT"\?"WAIT":report.direction\+" BIAS"/);
  assert.match(panel,/const matrix=event\?macroScenarioMatrix\(event.kind\):null/);
  assert.match(panel,/Bias teknikal \{report.stage==="POST_NEWS"\?"pasca-news":"pra-news"\}/);
  assert.match(panel,/Kombinasi data yang perlu diperhatikan/);
  assert.match(panel,/Jika data sesuai forecast/);
  assert.match(panel,/Waktu evaluasi/);
  assert.match(panel,/Entry sebelum news/);
  assert.match(panel,/blackout/i);
  assert.match(panel,/BUKAN konsensus pasar maupun hasil angka aktual/);
  assert.doesNotMatch(panel,/fetch\(|orderSend|placeOrder/);
});
