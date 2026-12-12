"""Offline-only tests for one-command Windows infrastructure diagnostic."""
from __future__ import annotations

from datetime import datetime, timezone
import unittest

from qc import examine, SERVICES
from launcher import VERSION


def now_iso():
    return datetime.now(timezone.utc).isoformat()


def fixture():
    services={
        name:{"state":"RUNNING","exitCode":None,"ownedByLauncher":True}
        for name in SERVICES
    }
    status={
        "version":VERSION,"phase":"RUNNING",
        "heartbeatEpoch":datetime.now(timezone.utc).timestamp(),
        "services":services,
    }
    quote={"bid":3779.44,"ask":3779.78,"tickAgeSeconds":.8}
    snapshot={
        "status":"LIVE","brokerVerified":True,"symbol":"XAUUSDc",
        "mode":"LOCAL_READ_ONLY","generatedAt":now_iso(),"quote":quote,
    }
    research={"health":{"collector":{
        "status":"PROCESS_MATCH","heartbeatFresh":True,"heartbeatStatus":"OK",
    }}}
    observer={
        "version":"HFM_INTRADAY_OBSERVER_V1",
        "mode":"LOCAL_READ_ONLY","symbol":"XAUUSDc",
        "tradeReady":False,
        "journalIntegrity":"SHA256_VERIFIED_ON_START_AND_APPEND",
        "checkedAtUTC":now_iso(),"dataReady":True,
    }
    cfg={"researchDir":"synthetic_original_cohort","webDir":"synthetic_web"}
    return cfg,status,snapshot,research,observer


class OperationalQcTests(unittest.TestCase):
    def statuses(self,*args,web=True):
        return {name:status for name,status,_ in examine(*args,web)}

    def test_healthy_local_runtimes_pass_only_infrastructure(self):
        findings=self.statuses(*fixture())
        self.assertTrue(all(findings[k]=="PASS" for k in (
            "Supervisor",*SERVICES,"Harga HFM LIVE",
            "Collector heartbeat","Intraday observer","Website localhost",
        )))
        self.assertEqual(findings["Kelayakan entry real"],"NOT_READY_FOR_LIVE")

    def test_source_staleness_causes_wait_not_synthetic_live(self):
        cfg,process,snapshot,research,observer=fixture()
        snapshot["quote"]["tickAgeSeconds"]=600
        observer["dataReady"]=False
        found=self.statuses(cfg,process,snapshot,research,observer)
        self.assertEqual(found["Harga HFM LIVE"],"WAIT")
        self.assertEqual(found["Intraday observer"],"WAIT")

    def test_external_process_is_not_marked_as_managed_running(self):
        cfg,process,snapshot,research,observer=fixture()
        process["services"]["paper"]={"state":"EXTERNAL_OR_LOCKED",
                                    "ownedByLauncher":False,"exitCode":None}
        found=self.statuses(cfg,process,snapshot,research,observer)
        self.assertEqual(found["paper"],"WAIT")

    def test_non_owning_invalid_observer_does_not_pass(self):
        cfg,process,snapshot,research,observer=fixture()
        observer["tradeReady"]=True
        found=self.statuses(cfg,process,snapshot,research,observer)
        self.assertEqual(found["Intraday observer"],"WAIT")

    def test_no_real_endpoints_needed_for_tests(self):
        cfg,process,snapshot,research,observer=fixture()
        found=self.statuses(cfg,None,None,None,None,web=False)
        self.assertEqual(found["Website localhost"],"WAIT")
        self.assertEqual(found["Supervisor"],"WAIT")
        self.assertEqual(found["Harga HFM LIVE"],"WAIT")


if __name__=="__main__":
    unittest.main()
