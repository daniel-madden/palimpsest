"""Independent integration and paired arithmetic. No production imports."""

import json
import math
import statistics
import sys


def close(x, y):
    assert type(x) in (int, float) and math.isfinite(x) and abs(x - y) < 1e-9, (x, y)


def probability(row):
    assert all(0 <= x <= 1 for x in row)
    close(math.fsum(row), 1)


def score(sender, receiver, prior):
    probability(prior)
    assert len(sender["send"]) == len(prior)
    for row in sender["send"]:
        assert len(row) == len(receiver["read"])
        probability(row)
    for row in receiver["read"]:
        assert len(row) == len(prior)
        probability(row)
    return math.fsum(
        prior[i] * prob * receiver["read"][j][i]
        for i, row in enumerate(sender["send"])
        for j, prob in enumerate(row)
    )


def check(report):
    assert report["schema"] == 1 and report["protocol"] == "transmission-1"
    study = report["design"]["study"]
    assert len(set(t["seed"] for t in report["trials"])) == report["design"]["trials"]
    for t in report["trials"]:
        by_name = {b["label"]: b for b in t["branches"]}
        assert len(by_name) == len(t["branches"])
        for label, b in by_name.items():
            detail = b["detail"]
            for stage in ("before", "post", "final"):
                x = b[stage]
                p = x["policy"]
                for k, s, r in [
                    ("internal", p, p),
                    ("founderIn", detail.get("source", t["a"]["code"]), p),
                    ("founderOut", p, detail.get("receiverA", t["a"]["code"])),
                ]:
                    close(x[k], score(s, r, x["prior"]))
            if study == "rosetta":
                assert all(set(e) == set(label) for e in detail["visible"])
                for i, fields in enumerate(["tmr", "mgr"]):
                    if not set(fields) <= set(label):
                        assert detail["exposure"]["updates"][i] == 0
                        role = ["send", "read"][i]
                        assert b["before"]["policy"][role] == b["post"]["policy"][role]
            if study == "repair":
                x = detail["checkpoints"][-1]
                close(x["utility"], b["final"]["internal"] - report["design"]["cost"] * x["rate"])
                close(x["rate"], statistics.mean(x["byTarget"]))
            if study == "analog":
                for row in detail["final"]["density"]:
                    close(statistics.mean(row), 1)
            if study == "confluence" and "na" in detail:
                assert sum(i >= 0 for i in detail["recordOrder"]) == detail["na"]
                assert sum(i < 0 for i in detail["recordOrder"]) == detail["nb"]
        if study == "practice" and t["a"]["records"]:
            assert (
                by_name["Authentic"]["detail"]["exposure"]["byAgent"]
                == by_name["Extra live"]["detail"]["exposure"]["byAgent"]
            )
        if study == "falseDictionary":
            assert sorted(e["m"] for e in t["a"]["records"]) == sorted(
                e["m"] for e in by_name["Shuffle column"]["detail"]["records"]
            )
        if study == "lastWord":
            for k in ["one", "two"]:
                assert (
                    by_name["Remove " + k]["detail"]["retained"]
                    == by_name["Random " + k]["detail"]["retained"]
                )

    def stat(b, key):
        return {
            "A → current after exposure": b["post"]["founderIn"],
            "Current → A after exposure": b["post"]["founderOut"],
            "Internal after practice": b["final"]["internal"],
        }.get(key, b.get("metrics", {}).get(key))

    for c in report["contrasts"]:
        xs = []
        for i, t in enumerate(report["trials"]):
            values = {b["label"]: stat(b, c["metric"]) for b in t["branches"]}
            x, y = values[c["left"]], values[c["right"]]
            if x is None or y is None:
                assert c["differences"][i] is None
                continue
            close(c["differences"][i], x - y)
            xs.append(x - y)
        assert c["missing"] == len(report["trials"]) - len(xs)
        if not xs:
            assert c["paired"] is None
            continue
        assert c["paired"]["n"] == len(xs)
        close(c["paired"]["estimate"], statistics.mean(xs))
        if len(xs) > 1:
            close(c["paired"]["se"], statistics.stdev(xs) / math.sqrt(len(xs)))
        else:
            assert c["paired"]["se"] is None
    print("Directional audit", study)


if __name__ == "__main__":
    if not __debug__:
        sys.exit("Assertions required")
    with open(sys.argv[1]) as f:
        check(json.load(f))
