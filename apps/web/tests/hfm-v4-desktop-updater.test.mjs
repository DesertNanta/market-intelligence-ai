import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {fileURLToPath} from "node:url";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"../../..");
const read=p=>readFileSync(path.join(root,p),"utf8");

test("one click Desktop entrypoint exists and calls updater before launcher",()=>{
  const entry=read("BUKA_MARKET_V4.cmd");
  assert.match(entry,/update-v4\.ps1/);
  assert.match(entry,/MULAI_MARKET_V4\.cmd/);
  assert.ok(entry.indexOf("update-v4.ps1")<entry.indexOf("MULAI_MARKET_V4.cmd"));
  assert.match(entry,/localhost:3000\/workspace\/gold/);
});

test("main CMD batch has a single ready label, no malformed loop, and detects busy ports",()=>{
  const cmd=read("MULAI_MARKET_V4.cmd");
  assert.equal((cmd.match(/^:ready\s*$/gm)||[]).length,1);
  assert.equal((cmd.match(/^:busy\s*$/gm)||[]).length,1);
  assert.match(cmd,/goto :busy/);
  assert.match(cmd,/goto :ready/);
  assert.match(cmd,/RUN_BRIDGE\.cmd/);
  assert.match(cmd,/RUN_WEB\.cmd/);
  assert.match(cmd,/apps\\web\\\.env\.local/);
});

test("one-time installer uses fixed own GitHub preview channel and copies local config",()=>{
  const install=read("tools/desktop/install-v4.ps1");
  assert.match(install,/market-v4-preview/);
  assert.match(install,/DesertNanta\/market-intelligence-ai/);
  assert.match(install,/envSource/);
  assert.match(install,/envTarget/);
  assert.match(install,/WScript\.Shell/);
  assert.match(install,/Market Intelligence AI V4\.lnk/);
  assert.match(install,/LocalAppData/i);
  assert.doesNotMatch(install,/order_send\(/i);
});

test("versioned updater protects secrets and application state",()=>{
  const updater=read("tools/desktop/update-v4.ps1");
  assert.match(updater,/market-v4-preview/);
  assert.match(updater,/\.market-v4-version/);
  assert.match(updater,/\.env/);
  assert.match(updater,/node_modules/);
  assert.match(updater,/\.venv/);
  assert.match(updater,/\.next/);
  assert.match(updater,/backupRoot/);
  assert.match(updater,/\.v4-update-new/);
  assert.doesNotMatch(updater,/order_send\(/i);
  assert.ok(existsSync(path.join(root,"docs/HFM_V4_DESKTOP_AUTO_UPDATE.md")));
});

test("dependency installation is only retriggered after requirements hash changes",()=>{
  const web=read("apps/web/RUN_WEB.cmd");
  const bridge=read("tools/mt5_bridge/RUN_BRIDGE.cmd");
  assert.match(web,/Get-FileHash/);
  assert.match(web,/\.market-deps-sha256/);
  assert.match(web,/npm\.cmd ci/);
  assert.match(bridge,/Get-FileHash/);
  assert.match(bridge,/\.market-bridge-deps-sha256/);
  assert.match(bridge,/pip install -r requirements\.txt/);
});
