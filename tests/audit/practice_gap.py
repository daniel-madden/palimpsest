"""Check all practice-grid transitions against raw frozen policies and recorded estimates."""

import json
import math
from pathlib import Path
from statistics import mean, stdev
from transmission import close, score

if not __debug__:
    raise SystemExit("Assertions required")
grid = [json.loads(line) for line in Path("test-results/gap.jsonl").read_text().splitlines()]
reference = json.loads(Path("docs/verification/practice-gap.json").read_text())
assert len(grid) == len(reference) == 15
schedule = [h["seed"] for h in grid[0]["histories"]]
assert len(set(schedule)) == len(schedule) == 20
prior = [0.25] * 4
for cell, saved in zip(grid, reference):
    assert {k: cell[k] for k in saved} == saved
    rows = cell["histories"]
    assert [h["seed"] for h in rows] == schedule
    config = cell["config"]
    close(cell["expectedRoundsPerAgent"], config["trainingStepsPerGen"] / config["numSenders"])
    for h in rows:
        policies = h["policies"]
        assert len(policies) == 3 and len(h["transitions"]) == 2
        for i, x in enumerate(h["transitions"], 1):
            earlier, current = policies[i - 1 : i + 1]
            close(x["internal"], score(current, current, prior))
            close(x["parentIn"], score(earlier, current, prior))
            close(x["parentOut"], score(current, earlier, prior))
            close(x["founderIn"], score(policies[0], current, prior))
            close(x["founderOut"], score(current, policies[0], prior))
        close(h["internal"], h["transitions"][-1]["internal"])
        close(h["incoming"], mean(x["parentIn"] for x in h["transitions"]))
        close(h["outgoing"], mean(x["parentOut"] for x in h["transitions"]))
    for key in ["internal", "incoming", "outgoing", "sampledFinal", "sampledCompatibility"]:
        values = [h[key] for h in rows]
        assert cell[key]["n"] == len(values)
        close(cell[key]["estimate"], mean(values))
        close(cell[key]["se"], stdev(values) / math.sqrt(len(values)))
print("Verified 600 transitions across 15 cells using 20 paired seeds")
