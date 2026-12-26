"""Mutation checks on browser exports. Run after tests/e2e/transmission.py."""

from copy import deepcopy
from contextlib import redirect_stdout
from io import StringIO
import json
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from transmission import check

base = Path("test-results/transmission")
original = json.loads((base / "practice.json").read_text())
with TemporaryDirectory() as tmp:
    path = Path(tmp) / "mutant.json"
    for key in [
        "direction",
        "opportunities",
        "summary",
        "leak",
        "version",
        "units",
        "design",
        "malformed",
    ]:
        r = deepcopy(original)
        if key == "direction":
            phase = next(
                b[k]
                for t in r["trials"]
                for b in t["branches"]
                for k in ["post", "final"]
                if b[k]["founderIn"] != b[k]["founderOut"]
            )
            phase["founderIn"], phase["founderOut"] = phase["founderOut"], phase["founderIn"]
        if key == "opportunities":
            r["trials"][0]["branches"][1]["detail"]["exposure"]["byAgent"][1][0] += 1
        if key == "summary":
            r["contrasts"][0]["paired"]["estimate"] += 0.02
        if key == "leak":
            r = json.loads((base / "rosetta.json").read_text())
            b = next(b for b in r["trials"][0]["branches"] if b["label"] == "m")
            b["detail"]["visible"][0]["t"] = 0
        if key == "version":
            r["schema"] = 2
        if key == "units":
            r["units"] = "percent"
        if key == "design":
            r["design"]["rounds"] = -1
        if key not in ["units", "design", "malformed"]:
            try:
                with redirect_stdout(StringIO()):
                    check(r)
            except AssertionError:
                pass
            else:
                raise AssertionError("Audit accepted " + key)
        path.write_text(json.dumps(r) if key != "malformed" else "{")
        result = subprocess.run(
            ["node", "tests/engine/replay-transmission.mjs", path],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
        )
        assert result.returncode != 0, key
        print("Rejected", key)
