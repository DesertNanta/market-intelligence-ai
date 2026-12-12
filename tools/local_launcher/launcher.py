"""Windows local launcher for Market Intelligence AI / HFM V2-A.

Local only. No MT5 account access, orders, config secrets or historical changes.
A single minimized supervisor owns only the children it starts; it never
force-kills unrelated manual processes or deletes HFM's research locks.
"""
from __future__ import annotations

import argparse
import csv
import io
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time
import urllib.error
import urllib.request
import uuid

VERSION = "MARKET_INTELLIGENCE_LOCAL_LAUNCHER_V1"
STATE_DIR = Path(os.environ.get("LOCALAPPDATA", str(Path.home() / ".local" / "share"))) / "MarketIntelligenceAI"
CONFIG_FILE = STATE_DIR / "launcher.config.json"
STATUS_FILE = STATE_DIR / "launcher.status.json"
STOP_FILE = STATE_DIR / "launcher.stop.json"
LOCK_FILE = STATE_DIR / "launcher.singleton.lock"
PROJECT_DIR = Path(__file__).resolve().parents[2]
WEB_DEFAULT = PROJECT_DIR / "apps" / "web"
REQUIRED = (
    "HFM_XAUUSDc_V2A_forward_manifest.json",
    "HFM_XAUUSDc_V2A_forward_bars.jsonl",
    "HFM_XAUUSDc_V2A_signal_manifest.json",
    "HFM_XAUUSDc_V2A_signal_decisions.jsonl",
    "HFM_XAUUSDc_V2A_paper_manifest.json",
    "HFM_XAUUSDc_V2A_paper_events.jsonl",
    ".venv/Scripts/python.exe",
    "auto_forward_v2_collector.py",
    "forward_v2_signal_monitor.py",
    "paper_v2_quote_simulator.py",
    "bridge.py",
)
WORKERS = (
    ("collector", "auto_forward_v2_collector.py", ("--interval-seconds", "30"),
     ".HFM_XAUUSDc_V2A_forward.lock"),
    ("signal", "forward_v2_signal_monitor.py", ("--watch", "--interval-seconds", "15"),
     ".HFM_XAUUSDc_V2A_signal.lock"),
    ("paper", "paper_v2_quote_simulator.py", ("--watch", "--interval-seconds", "5"),
     ".HFM_XAUUSDc_V2A_paper.lock"),
    ("bridge", "bridge.py", (), None),
)
ALLOWED_OFFSET = tuple(range(-12, 15))


def is_windows() -> bool:
    return os.name == "nt"


def atomic_json(path: Path, obj: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + "." + str(os.getpid()) + ".tmp")
    try:
        with tmp.open("x", encoding="utf-8") as stream:
            json.dump(obj, stream, ensure_ascii=False, indent=2, sort_keys=True)
            stream.write("\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(tmp, path)
    finally:
        tmp.unlink(missing_ok=True)


def read_json(path: Path) -> dict | None:
    if not path.is_file():
        return None
    if path.stat().st_size > 128 * 1024:
        raise ValueError("File status/config terlalu besar.")
    obj = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(obj, dict):
        raise ValueError("Status/config harus JSON object.")
    return obj


def get_config() -> dict:
    cfg = read_json(CONFIG_FILE)
    if cfg is None or cfg.get("version") != VERSION:
        raise ValueError("Belum dikonfigurasi. Jalankan SETUP_MARKET_INTELLIGENCE.bat.")
    return validate_config(cfg)


def validate_config(cfg: dict) -> dict:
    research = Path(cfg["researchDir"]).expanduser().resolve()
    web = Path(cfg["webDir"]).expanduser().resolve()
    if not research.is_dir():
        raise ValueError("Folder asli tools/mt5_bridge HFM tidak ditemukan.")
    for item in REQUIRED:
        if not (research / item).is_file():
            raise ValueError("Berkas asli HFM tidak ada: " + item +
                             ". Jangan membuat cohort atau jurnal baru.")
    if not (web / "package.json").is_file():
        raise ValueError("apps/web Next.js tidak ditemukan.")
    if not (web / "scripts" / "hfm-intraday-background.mjs").is_file():
        raise ValueError("Intraday background observer belum terpasang. Jalankan git pull pada folder web.")
    package = json.loads((web / "package.json").read_text(encoding="utf-8"))
    if package.get("name") != "market-intelligence-web":
        raise ValueError("Web folder tidak cocok dengan Market Intelligence AI.")
    offset = cfg.get("tickOffsetHours")
    if offset is not None and (type(offset) is not int or offset not in ALLOWED_OFFSET):
        raise ValueError("Offset tick harus -12..14 jam atau kosong.")
    mt5 = cfg.get("mt5Executable")
    if mt5 is not None:
        terminal = Path(mt5).expanduser().resolve()
        if not terminal.is_file() or terminal.name.lower() != "terminal64.exe":
            raise ValueError("MT5 executable harus menunjuk terminal64.exe yang ada.")
        mt5 = str(terminal)
    return {
        "version": VERSION, "researchDir": str(research), "webDir": str(web),
        "tickOffsetHours": offset, "mt5Executable": mt5,
    }


def configure(args: argparse.Namespace) -> None:
    if not is_windows():
        raise ValueError("Launcher ini hanya digunakan pada Windows.")
    print("\nMARKET INTELLIGENCE AI - SETUP SEKALI SAJA")
    research = args.research or input(
        "Tempel folder ASLI tools\\mt5_bridge tempat jurnal HFM tersimpan: ").strip().strip('"')
    web = args.web or str(WEB_DEFAULT)
    if args.tick_offset is None and not args.no_offset:
        raw = input("Offset tick HFM yang SUDAH diverifikasi dalam jam (contoh 2), Enter jika belum: ").strip()
        offset = int(raw) if raw else None
    else:
        offset = None if args.no_offset else args.tick_offset
    mt5 = args.mt5 or input(
        "Path terminal64.exe HFM untuk buka MT5 otomatis (Enter: buka MT5 sendiri): ").strip().strip('"') or None
    cfg = validate_config({
        "researchDir": research, "webDir": web, "tickOffsetHours": offset,
        "mt5Executable": mt5,
    })
    if STATUS_FILE.exists():
        status = read_json(STATUS_FILE)
        if supervisor_is_fresh(status):
            raise ValueError("Matikan supervisor launcher sebelum mengubah konfigurasi.")
    atomic_json(CONFIG_FILE, cfg)
    print("SETUP OK. Pengaturan lokal disimpan tanpa kata sandi/akun.")
    print("Penelitian:", cfg["researchDir"])
    print("Website:", cfg["webDir"])
    print("Offset:", cfg["tickOffsetHours"], "(tidak ditebak)")
    print("Gunakan START_MARKET_INTELLIGENCE.bat untuk menjalankan.")


def supervisor_is_fresh(state: dict | None, max_age: float = 18.0) -> bool:
    return (
        isinstance(state, dict) and state.get("version") == VERSION
        and state.get("phase") in ("STARTING", "RUNNING", "STOPPING")
        and isinstance(state.get("heartbeatEpoch"), (int, float))
        and -3 <= time.time() - state["heartbeatEpoch"] < max_age
    )


def is_local_port_open(port: int) -> bool:
    import socket
    try:
        with socket.create_connection(("127.0.0.1", port), timeout=0.5):
            return True
    except (OSError, TimeoutError):
        return False


def bridge_is_valid() -> bool:
    try:
        with urllib.request.urlopen("http://127.0.0.1:8765/v1/snapshot", timeout=3) as res:
            data = json.load(res)
        return (isinstance(data, dict)
                and data.get("version") == "HFM_MT5_BRIDGE_V1"
                and data.get("broker") == "HFM"
                and data.get("symbol") == "XAUUSDc"
                and data.get("mode") == "LOCAL_READ_ONLY")
    except (OSError, ValueError, urllib.error.URLError, TimeoutError):
        return False


def intraday_is_valid() -> bool:
    """Only adopt an existing observer if its localhost identity matches."""
    try:
        with urllib.request.urlopen("http://127.0.0.1:8766/v1/intraday", timeout=3) as res:
            data = json.load(res)
        return (isinstance(data, dict)
                and data.get("version") == "HFM_INTRADAY_OBSERVER_V1"
                and data.get("broker") == "HFM"
                and data.get("symbol") == "XAUUSDc"
                and data.get("mode") == "LOCAL_READ_ONLY"
                and data.get("tradeReady") is False)
    except (OSError, ValueError, urllib.error.URLError, TimeoutError):
        return False


def mt5_running() -> bool:
    if not is_windows():
        return False
    result = subprocess.run(
        ["tasklist.exe", "/FI", "IMAGENAME eq terminal64.exe", "/FO", "CSV", "/NH"],
        capture_output=True, text=True, timeout=7, check=True,
    )
    return any(row and row[0].lower() == "terminal64.exe"
               for row in csv.reader(io.StringIO(result.stdout)))


def running_research_scripts() -> set[str]:
    """Conservative Windows CIM scan. Never expose other process command lines."""
    if not is_windows():
        return set()
    code = (
        "Get-CimInstance Win32_Process -Filter "
        "\"Name='python.exe' OR Name='pythonw.exe'\" "
        "| Select-Object -ExpandProperty CommandLine | ConvertTo-Json -Compress"
    )
    completed = subprocess.run(
        ["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", code],
        capture_output=True, text=True, timeout=12, check=True,
    )
    stdout = completed.stdout.strip()
    if not stdout:
        return set()
    raw = json.loads(stdout)
    lines = [raw] if isinstance(raw, str) else raw
    if not isinstance(lines, list) or not all(isinstance(line, str) for line in lines):
        raise RuntimeError("Daftar proses Windows tidak dapat diaudit.")
    found = set()
    for line in lines:
        for _, script, _, _ in WORKERS:
            if re.search(r"(?i)(?<![a-z0-9_])" + re.escape(script) + r"(?![a-z0-9_])", line):
                found.add(script)
    return found


def ensure_mt5(cfg: dict) -> str:
    if mt5_running():
        return "MT5 terminal64.exe sudah terdeteksi (identitas HFM diverifikasi oleh bridge)."
    exe = cfg["mt5Executable"]
    if not exe:
        raise RuntimeError(
            "MT5 belum terbuka, dan path terminal64.exe belum dikonfigurasi. "
            "Buka terminal HFM sendiri atau ulangi setup dengan path exe."
        )
    subprocess.Popen(
        [exe], cwd=str(Path(exe).parent), close_fds=True,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    # Starting a terminal process does NOT establish an HFM session.
    # Give Windows time to create terminal64.exe before workers initialize.
    for _ in range(16):
        time.sleep(0.5)
        if mt5_running():
            time.sleep(2)
            return ("MT5 terminal terdeteksi; login/koneksi HFM belum dijamin. "
                    "Lihat status kuotasi di dashboard.")
    raise RuntimeError("MT5 belum berjalan setelah permintaan start; tidak menjalankan worker.")


def preflight_and_external(cfg: dict) -> tuple[set[str], list[str]]:
    """Check all conflicts BEFORE any service can be started."""
    notices = []
    existing = running_research_scripts()  # fail-closed if CIM access fails
    research = Path(cfg["researchDir"])
    for role, script, _, lock in WORKERS[:3]:
        if lock and (research / lock).exists():
            existing.add(script)
            notices.append(role + ": lock sudah ada. Tidak menghapus atau menduplikasi.")
    if is_local_port_open(8765):
        if not bridge_is_valid():
            raise RuntimeError("Port 8765 dipakai layanan tidak terverifikasi. Tidak akan mengganti.")
        existing.add("bridge.py")
        notices.append("bridge: endpoint HFM lain sudah merespons; tidak diambil alih.")
    elif "bridge.py" in existing:
        notices.append("bridge.py terdeteksi tetapi endpoint belum merespons; jangan duplikasi.")
    if is_local_port_open(8766):
        if not intraday_is_valid():
            raise RuntimeError("Port 8766 dipakai layanan bukan observer HFM yang tervalidasi. Tidak diganti.")
        existing.add("hfm-intraday-background.mjs")
        notices.append("intraday: observer lain sudah berjalan; tidak diduplikasi.")
    if is_local_port_open(3000):
        notices.append("Website di port 3000 sudah ada; tidak menjalankan Next.js kedua.")
    return existing, notices


def launch_worker(cmd: list[str], cwd: Path, key: str, env: dict, logdir: Path) -> subprocess.Popen:
    logdir.mkdir(parents=True, exist_ok=True)
    target = logdir / (key + ".log")
    with target.open("ab") as logfile:
        return subprocess.Popen(
            cmd, cwd=str(cwd), env=env, stdin=subprocess.DEVNULL,
            stdout=logfile, stderr=subprocess.STDOUT,
            close_fds=False,
        )


def process_state(children: dict, external: set[str]) -> dict:
    state = {}
    for key, process in children.items():
        code = process.poll()
        state[key] = {"pid": process.pid, "state": "RUNNING" if code is None else "EXITED",
                      "exitCode": code, "ownedByLauncher": True}
    for key in external:
        if key not in state:
            state[key] = {"pid": None, "state": "EXTERNAL_OR_LOCKED",
                          "exitCode": None, "ownedByLauncher": False}
    return state


def acquire_lock():
    import msvcrt
    STATE_DIR.mkdir(parents=True, exist_ok=True)
    handle = LOCK_FILE.open("a+b")
    handle.seek(0, 2)
    if handle.tell() == 0:
        handle.write(b"x")
        handle.flush()
    handle.seek(0)
    try:
        msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
    except OSError as exc:
        handle.close()
        raise RuntimeError("Supervisor sudah berjalan. Tidak membuat proses ganda.") from exc
    return handle


def request_console_ctrl_c() -> bool:
    """All children share ONLY the supervisor's private Windows console."""
    import ctypes
    # CTRL_C_EVENT (0), group 0 = ALL processes attached to THIS console.
    return bool(ctypes.windll.kernel32.GenerateConsoleCtrlEvent(0, 0))


def supervisor() -> None:
    if not is_windows():
        raise RuntimeError("Supervisor hanya untuk Windows.")
    lock_handle = acquire_lock()
    children = {}
    external = set()
    run_id = str(uuid.uuid4())
    phase = "STARTING"
    notes: list[str] = []
    env = os.environ.copy()
    try:
        cfg = get_config()
        research = Path(cfg["researchDir"])
        web = Path(cfg["webDir"])
        pyexe = str(research / ".venv" / "Scripts" / "python.exe")
        if cfg["tickOffsetHours"] is None:
            # Explicitly remove inherited offset to avoid a guessed correction.
            env.pop("HFM_MT5_TICK_CLOCK_OFFSET_HOURS", None)
        else:
            env["HFM_MT5_TICK_CLOCK_OFFSET_HOURS"] = str(cfg["tickOffsetHours"])
        # If the user explicitly configured a terminal, pin each read-only
        # bridge/collector to that terminal; never infer a different account.
        if cfg["mt5Executable"]:
            env["HFM_MT5_TERMINAL_PATH"] = cfg["mt5Executable"]
        else:
            env.pop("HFM_MT5_TERMINAL_PATH", None)

        external_scripts, warnings = preflight_and_external(cfg)
        notes.extend(warnings)
        notes.append(ensure_mt5(cfg))
        logs = STATE_DIR / "logs"
        for name, script, args, _ in WORKERS:
            if script in external_scripts:
                external.add(name)
                continue
            children[name] = launch_worker(
                [pyexe, "-u", str(research / script), *args],
                research, name, env, logs,
            )
            notes.append(name + ": proses penelitian dijalankan.")
            # Observe immediate failure; never loop duplicate retries.
            time.sleep(0.25)
        # The new M5 observer is separate from immutable V2-A research and
        # shares the SAME TypeScript scanner as browser fallback. Persisted
        # data is in LOCALAPPDATA, never in the original MT5 research cohort.
        if "hfm-intraday-background.mjs" in external_scripts:
            external.add("intraday")
        else:
            children["intraday"] = launch_worker(
                ["node.exe", "--experimental-strip-types",
                 str(web / "scripts" / "hfm-intraday-background.mjs")],
                web, "intraday", env, logs,
            )
            notes.append("intraday: pemindai M5 background lokal dimulai (read-only).")
            time.sleep(0.25)
        if is_local_port_open(3000):
            external.add("web")
        else:
            children["web"] = launch_worker(
                ["cmd.exe", "/d", "/c", "npm.cmd", "run", "dev"],
                web, "web", env, logs,
            )
            notes.append("web: Next.js dimulai pada port 3000.")
        phase = "RUNNING"
        print("Supervisor aktif; close hanya melalui STOP atau Ctrl+C.", flush=True)
        while True:
            status = {
                "version": VERSION, "phase": phase, "runId": run_id,
                "supervisorPid": os.getpid(), "heartbeatEpoch": time.time(),
                "services": process_state(children, external),
                "notes": notes, "logsDir": str(logs),
            }
            atomic_json(STATUS_FILE, status)
            request = read_json(STOP_FILE)
            if request is not None and request.get("runId") == run_id:
                STOP_FILE.unlink(missing_ok=True)
                phase = "STOPPING"
                atomic_json(STATUS_FILE, {**status, "phase": phase})
                notes.append("Permintaan stop; mengirim Ctrl+C ke konsol supervisor sendiri.")
                if not request_console_ctrl_c():
                    notes.append("Ctrl+C otomatis tidak dapat dikirim. Buka jendela supervisor dan tekan Ctrl+C.")
                    raise RuntimeError("Ctrl+C konsol supervisor gagal.")
                # Even if the Windows event does not interrupt this Python
                # process, leave the loop rather than remaining STOPPING.
                raise KeyboardInterrupt
            time.sleep(2)
    except KeyboardInterrupt:
        phase = "STOPPING"
        print("CTRL+C: layanan yang dimiliki launcher akan berhenti dengan cleanup normal.", flush=True)
    except Exception as exc:
        phase = "ERROR"
        notes.append(type(exc).__name__ + ": " + str(exc)[:240])
        print("SUPERVISOR:", notes[-1], flush=True)
        # If startup failed after creating children, attempt graceful Ctrl+C
        # across only this supervisor's own console; never force-kill
        # manual processes or remove their locks.
        if children:
            try:
                request_console_ctrl_c()
            except OSError:
                notes.append("Tidak dapat mengirim Ctrl+C otomatis; cek log dan status.")
    finally:
        remaining = []
        for name, proc in children.items():
            try:
                if proc.poll() is None:
                    proc.wait(timeout=6)
            except subprocess.TimeoutExpired:
                remaining.append(name)
        final = {
            "version": VERSION,
            "phase": "STOP_INCOMPLETE" if remaining else ("STOPPED" if phase == "STOPPING" else phase),
            "runId": run_id, "supervisorPid": os.getpid(),
            "heartbeatEpoch": time.time(),
            "services": process_state(children, external),
            "notes": notes + (["Masih berjalan (tidak dibunuh paksa): " + ", ".join(remaining)]
                              if remaining else []),
            "logsDir": str(STATE_DIR / "logs"),
        }
        atomic_json(STATUS_FILE, final)
        lock_handle.close()
        if remaining:
            print("Tidak semua child berhenti. Periksa log, proses dan HFM locks. JANGAN hapus locks.", flush=True)


def start() -> None:
    if not is_windows():
        raise RuntimeError("Launcher hanya untuk Windows.")
    cfg = get_config()  # preflight before creating a console
    old = read_json(STATUS_FILE)
    if supervisor_is_fresh(old):
        print("Supervisor sudah aktif; tidak membuat instance ganda.")
        if "intraday" not in (old.get("services") or {}):
            print("Observer M5 baru perlu STOP/START aman nanti; tidak dapat ditambahkan otomatis ke sesi lama.")
        display_status()
        return
    # Initial preflight avoids starting a separate console if prerequisites fail.
    preflight_and_external(cfg)
    if not mt5_running() and not cfg["mt5Executable"]:
        raise RuntimeError("Buka MT5 HFM lebih dulu, atau konfigurasikan terminal64.exe.")
    startup = subprocess.STARTUPINFO()
    startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
    startup.wShowWindow = 7  # SW_SHOWMINNOACTIVE: one minimized, controllable console
    flags = subprocess.CREATE_NEW_CONSOLE
    subprocess.Popen(
        [sys.executable, "-u", str(Path(__file__).resolve()), "run"],
        cwd=str(PROJECT_DIR), creationflags=flags, startupinfo=startup,
        stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL, close_fds=True,
    )
    for _ in range(20):
        time.sleep(0.4)
        status = read_json(STATUS_FILE)
        if supervisor_is_fresh(status) and status.get("phase") == "RUNNING":
            print("Launcher berjalan. Status layanan bisa dicek lewat STATUS_MARKET_INTELLIGENCE.bat")
            print("Dashboard: http://localhost:3000/workspace/gold")
            # Check the port briefly before opening the browser. A RUNNING
            # supervisor is not proof the Next.js child has bound port 3000.
            for _ in range(12):
                if is_local_port_open(3000):
                    break
                time.sleep(0.4)
            if not is_local_port_open(3000):
                print("Website belum merespons di port 3000. Periksa STATUS / logs/web.log.")
                return
            import webbrowser
            webbrowser.open("http://localhost:3000/workspace/gold")
            return
        if (status and status.get("phase") in ("ERROR", "STOP_INCOMPLETE") and
                time.time() - status.get("heartbeatEpoch", 0) < 12):
            print("Supervisor belum berhasil. Lihat STATUS dan log.")
            return
    print("Supervisor mulai, tetapi heartbeat belum terverifikasi. Periksa STATUS dan log.")


def display_status() -> None:
    status = read_json(STATUS_FILE)
    if not status:
        print("Belum ada sesi launcher. Jalankan SETUP lalu START.")
        return
    fresh = supervisor_is_fresh(status)
    print("=== MARKET INTELLIGENCE AI ===")
    print("Supervisor:", status.get("phase"), "(heartbeat " + ("segar" if fresh else "tidak segar") + ")")
    for name, details in sorted(status.get("services", {}).items()):
        if isinstance(details, dict):
            print(" -", name, ":", details.get("state"),
                  "| dikelola launcher:" + str(details.get("ownedByLauncher")),
                  "| exit:" + str(details.get("exitCode")))
    for line in status.get("notes", [])[-8:]:
        print(" >", line)
    print("Log:", status.get("logsDir", str(STATE_DIR / "logs")))
    if fresh:
        print("Bridge HFM lokal valid:", bridge_is_valid())
        print("Observer M5 lokal valid:", intraday_is_valid())
        print("Port website 3000 merespons:", is_local_port_open(3000))
    print("Tidak ada perintah trading live dan proses manual tidak diambil alih.")


def stop() -> None:
    status = read_json(STATUS_FILE)
    if not supervisor_is_fresh(status):
        print("Tidak ada supervisor aktif yang terverifikasi; tidak menghentikan proses manual.")
        display_status()
        return
    if status.get("phase") == "STOPPING":
        print("Permintaan berhenti sudah berjalan.")
        return
    atomic_json(STOP_FILE, {"runId": status["runId"], "requestedEpoch": time.time()})
    print("Permintaan berhenti aman dikirim ke supervisor.")
    print("Launcher hanya menghentikan child yang dibuatnya; proses manual dan MT5 tidak dipaksa tutup.")
    print("Jika ada proses yang tidak berhenti, buka jendela supervisor lalu tekan Ctrl+C.")


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Market Intelligence AI / HFM research-only local launcher")
    sub = parser.add_subparsers(dest="action", required=True)
    cfg = sub.add_parser("configure", help="setup path penelitian asli satu kali")
    cfg.add_argument("--research")
    cfg.add_argument("--web")
    cfg.add_argument("--mt5")
    cfg.add_argument("--tick-offset", type=int)
    cfg.add_argument("--no-offset", action="store_true")
    sub.add_parser("start")
    sub.add_parser("status")
    sub.add_parser("stop")
    sub.add_parser("run", help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    try:
        if args.action == "configure":
            configure(args)
        elif args.action == "start":
            start()
        elif args.action == "run":
            supervisor()
        elif args.action == "status":
            display_status()
        elif args.action == "stop":
            stop()
    except (RuntimeError, ValueError, OSError, KeyError, json.JSONDecodeError,
            subprocess.SubprocessError) as exc:
        print("ERROR:", str(exc), file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
