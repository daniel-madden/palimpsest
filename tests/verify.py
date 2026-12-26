"""Node 24, Python 3.10+. Run npm ci first. No persistent server or package installs."""

import argparse
import os
from pathlib import Path
import shutil
import signal
import subprocess
import sys
import time
from urllib.request import urlopen

os.chdir(Path(__file__).resolve().parents[1])
parser = argparse.ArgumentParser()
parser.add_argument("--full", action="store_true")
parser.add_argument("--sweeps", action="store_true")
args = parser.parse_args()
out = Path("test-results")
out.mkdir(exist_ok=True)


def run(command, **kwargs):
    print("+", command, flush=True)
    subprocess.run(command.split(), check=True, **kwargs)


def browser_checks():
    host = "http://127.0.0.1:4173/"
    os.environ["PALIMPSEST_URL"] = host
    os.environ.setdefault(
        "CHROME_PATH", shutil.which("chromium") or shutil.which("google-chrome") or ""
    )
    if not Path(os.environ["CHROME_PATH"]).is_file():
        sys.exit("SKIP browser checks: set CHROME_PATH to Chromium")
    run("python3 -m playwright --version")
    if os.name != "posix":
        sys.exit("SKIP managed preview: requires POSIX process groups")
    with subprocess.Popen(
        "npm run preview -- --port 4173 --strictPort --host 127.0.0.1".split(),
        start_new_session=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.STDOUT,
        text=True,
    ) as server:
        try:
            for line in server.stdout:
                print(line, end="", flush=True)
                if "4173/" in line:
                    break
            else:
                raise RuntimeError("Preview startup failed. Check port 4173.")
            with urlopen(host, timeout=8) as res:
                assert res.status == 200
            run("npm run test:e2e")
            for name in [
                "e2e/custom_scenarios",
                "audit/browser",
                "e2e/culture",
                "e2e/interventions",
                "e2e/culture_fallback",
                "e2e/dictionary",
                "e2e/transmission",
                "audit/reject_transmission",
                "e2e/resilience",
            ]:
                run("python3 -B tests/" + name + ".py")
        finally:
            if server.poll() is None:
                os.killpg(server.pid, signal.SIGTERM)
                try:
                    server.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    os.killpg(server.pid, signal.SIGKILL)


if not Path("node_modules/.bin/vitest").exists():
    sys.exit("SKIP missing dependencies. Run npm ci.")
start = time.monotonic()
if args.sweeps:
    run("node tests/studies/culture-sweep.mjs")
    run("node tests/studies/interventions-sweep.mjs --audit")
    run("python3 -B tests/studies/transmission-sweep.py")
    with (out / "stress.jsonl").open("w") as stream:
        run("node tests/studies/transmission-stress.mjs", stdout=stream)
    with (out / "gap.jsonl").open("w") as stream:
        run("node tests/studies/gap.mjs", stdout=stream)
    run("python3 -B tests/audit/practice_gap.py")
else:
    for cmd in [
        "npm run lint",
        "npm run typecheck",
        "npm test",
        "node tests/engine/history.mjs",
        "npx vitest run --config tests/audit/vitest.config.ts",
        "npm run build",
    ]:
        run(cmd)
    if args.full:
        run("npm run test:coverage")
        browser_checks()
    else:
        print("SKIP browser and coverage (pass --full)")
    print("SKIP large studies (run separately with --sweeps)")
print("Verification passed in %.1fs" % (time.monotonic() - start))
