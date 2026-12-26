import json, pathlib, subprocess, itertools

out = pathlib.Path("test-results/transmission/exploratory")
out.mkdir(parents=True, exist_ok=True)
configs = [
    ("confluence", dict(screen=1, capacity=100, exposure=100, seed=1, trials=5)),
    ("practice", dict(agents=2, exposure=17)),
    ("interpreter", dict(practice=0)),
    ("rosetta", dict(practice=0)),
    ("ratchet", dict(generations=5)),
    ("repair", dict(cost=1)),
    ("falseDictionary", dict(exposure=160)),
    ("bargain", dict(practice=0)),
]
configs += [
    ("lastWord", dict(rare=x, symbols=n)) for x, n in itertools.product([0, 0.05, 0.25], [4, 5])
]
configs += [
    ("analog", {key: x})
    for key, vs in [
        ("width", [0.01, 0.5]),
        ("centers", [2, 20]),
        ("offset", [0, 1]),
        ("bins", [4, 40]),
    ]
    for x in vs
]
summary = []
for i, (study, d) in enumerate(configs):
    settings = out / f"{i}-config.json"
    settings.write_text(json.dumps(d))
    dest = out / f"{i}-{study}.json"
    with dest.open("w") as f:
        subprocess.run(
            ["node", "tests/studies/transmission.mjs", study, settings], stdout=f, check=True
        )
    for cmd in [
        ["node", "tests/engine/replay-transmission.mjs"],
        ["python3", "-B", "tests/audit/transmission.py"],
    ]:
        subprocess.run([*cmd, dest], check=True, stdout=subprocess.DEVNULL)
    result = json.loads(dest.read_text())
    if study == "lastWord" and d["rare"] == 0:
        assert all(v == 0 for v in result["contrasts"][0]["differences"])
    summary.append(
        dict(file=dest.name, study=study, settings=d, paired=result["contrasts"][0]["paired"])
    )
    if study == "confluence":
        for t in result["trials"]:
            print("Screen", t["screening"]["qualified"], len(t["screening"]["rejected"]))
assert summary[-1]["paired"] == summary[-2]["paired"]
(out / "summary.json").write_text(json.dumps(summary, indent=2))
print(len(summary), "checks")
