import test from "node:test";
import assert from "node:assert/strict";
import {
  evaluateIdxFundamentals,fetchIdxFundamentals,unavailableIdxFundamentals,
} from "../src/lib/idx-fundamentals.ts";
import {MarketDataError} from "../src/lib/eodhd-provider.ts";

const now=new Date("2026-12-03T06:00:00Z");
const payload={
  General:{Code:"BBCA",CurrencyCode:"IDR"},
  Highlights:{ReturnOnEquityTTM:.16,ProfitMargin:.32,EarningsShare:210},
  Valuation:{TrailingPE:18},
  Financials:{Income_Statement:{yearly:{
    "2024-12-31":{netIncome:"120000000"},
    "2025-12-31":{netIncome:"135000000"},
  }}},
};
test("fundamental screen validates TWO annual net profits, ROE, EPS, net margin, PE and report recency",()=>{
  const x=evaluateIdxFundamentals(payload,now);
  assert.equal(x.status,"PASS");
  assert.equal(x.financialYear,"2025");
  assert.equal(x.roePercent,16);
  assert.equal(x.netMarginPercent,32);
  assert.equal(x.peTrailing,18);
  assert.equal(x.epsIDR,210);
  assert.equal(x.annualNetIncomeGrowthPercent,12.5);
  assert.ok(!("fairValue" in x));
});
test("missing reports or declining profits or negative earnings never become a good fundamental score",()=>{
  const bad=[
    {},
    {...payload,Highlights:{...payload.Highlights,ReturnOnEquityTTM:0}},
    {...payload,Highlights:{...payload.Highlights,EarningsShare:-1}},
    {...payload,Highlights:{...payload.Highlights,ProfitMargin:0}},
    {...payload,Valuation:{TrailingPE:140}},
    {...payload,Financials:{Income_Statement:{yearly:{
      "2024-12-31":{netIncome:120},
      "2025-12-31":{netIncome:40},
    }}}},
    {...payload,Financials:{Income_Statement:{yearly:{
      "2022-12-31":{netIncome:120},
      "2023-12-31":{netIncome:150},
    }}}},
  ];
  for(const item of bad){
    const result=evaluateIdxFundamentals(item,now);
    assert.equal(result.status,"FAIL");
    assert.ok(result.reasons.length>0);
  }
});
test("unlicensed API must be explicitly UNAVAILABLE not a fabricated company quality PASS",()=>{
  const result=unavailableIdxFundamentals("Access denied");
  assert.equal(result.status,"UNAVAILABLE");
  assert.equal(result.roePercent,null);
  assert.equal(result.peTrailing,null);
});
test("fundamental fetch only hits a fixed EODHD host and legitimate IDX symbol",async()=>{
  let requested="";
  const mock=async (url,options)=>{
    requested=url;
    assert.equal(options.method,"GET");
    assert.equal(options.redirect,"error");
    return new Response(JSON.stringify(payload),{
      status:200,headers:{"Content-Type":"application/json"},
    });
  };
  const result=await fetchIdxFundamentals("BBCA","TEST_SECRET",mock);
  assert.equal(evaluateIdxFundamentals(result,now).status,"PASS");
  const url=new URL(requested);
  assert.equal(url.host,"eodhd.com");
  assert.equal(url.pathname,"/api/fundamentals/BBCA.JK");
  assert.equal(url.searchParams.get("api_token"),"TEST_SECRET");
  assert.ok(!JSON.stringify(result).includes("TEST_SECRET"));
  for(const ticker of ["bbca","BBCA.JK","../x","XAU/USD"]){
    await assert.rejects(()=>fetchIdxFundamentals(ticker,"key",mock),
      e=>e instanceof MarketDataError&&e.code==="INVALID_QUERY");
  }
});
test("quota/entitlement errors block final BUY eligibility",async()=>{
  const forbidden=async()=>new Response("Forbidden",{status:403});
  await assert.rejects(()=>fetchIdxFundamentals("BBCA","key",forbidden),
    e=>e instanceof MarketDataError&&e.code==="PROVIDER_UNAVAILABLE");
  const quota=async()=>new Response("Too many",{status:429});
  await assert.rejects(()=>fetchIdxFundamentals("BBCA","key",quota),
    e=>e instanceof MarketDataError&&e.code==="PROVIDER_QUOTA");
});

test("fundamental identity gate rejects foreign issuer and currency mismatches despite healthy ratios",()=>{
  assert.equal(evaluateIdxFundamentals(payload,now,"BBCA").status,"PASS");
  const mismatched={...payload,General:{...payload.General,Code:"BBRI"}};
  const wrongCurrency={...payload,General:{...payload.General,CurrencyCode:"USD"}};
  const missingIdentity={...payload,General:{}};
  for(const data of [mismatched,wrongCurrency,missingIdentity]){
    const evaluation=evaluateIdxFundamentals(data,now,"BBCA");
    assert.equal(evaluation.status,"FAIL");
    assert.ok(evaluation.reasons.some(x=>x.includes("Identitas kode")));
  }
  assert.equal(evaluateIdxFundamentals({
    ...payload,General:{...payload.General,Code:"BBCA.JK"},
  },now,"BBCA").status,"PASS");
});
test("future fiscal reports and nonconsecutive years must not qualify a BUY shortlist",()=>{
  const future={...payload,Financials:{Income_Statement:{yearly:{
    "2026-12-31":{netIncome:"180000000"},
    "2025-12-31":{netIncome:"135000000"},
  }}}};
  assert.equal(evaluateIdxFundamentals(future,now,"BBCA").status,"FAIL");
  const gap={...payload,Financials:{Income_Statement:{yearly:{
    "2025-12-31":{netIncome:"135000000"},
    "2023-12-31":{netIncome:"120000000"},
  }}}};
  const outcome=evaluateIdxFundamentals(gap,now,"BBCA");
  assert.equal(outcome.status,"FAIL");
  assert.ok(outcome.reasons.some(x=>x.includes("berurutan")));
});
