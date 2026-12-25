"""Independent arithmetic check for Culture Lab JSON. Python 3.10+, standard library."""
import json
import math
import statistics
import sys
from pathlib import Path

LABELS = {
    "daughter": ["Blank", "One sender", "Collective", "Curated", "Unrelated", "Copied pair"],
    "school": ["No lessons", "Random", "Balanced", "Learned", "Matched random"],
    "museum": ["Cleared", "Intact", "Moved", "Foreign", "Restored", "Edited"],
}


def check(ok, message):
    if not ok:
        raise ValueError(message)


def equal(actual, expected, field):
    if isinstance(expected, list):
        check(len(actual) == len(expected), field)
        for x, y in zip(actual, expected):
            equal(x, y, field)
    elif expected is None:
        check(actual is None, field)
    else:
        check(type(actual) in (float, int) and math.isclose(actual, expected, rel_tol=0, abs_tol=1e-10),
              f"{field} reported {actual}, recomputed {expected}")


def fresh(n):
    return [[[[0.5] * 4 for _ in range(4)] for _ in range(n)] for _ in range(2)]


def replay(q, events, pooled=False):
    for e in events:
        t, m, g = [e[k] for k in ("target", "symbol", "guess")]
        check(all(type(x) is int and x in range(4) for x in (t, m, g)), "invalid exchange")
        for role, key, obs, act in [(0, "sender", t, m), (1, "receiver", m, g)]:
            agent = 0 if pooled else e[key]
            check(agent in range(len(q[role])), "invalid partner")
            row = q[role][agent][obs]
            row[act] += ((t == g) - row[act]) * 0.2
    return q


def policy(q, saved):
    def greedy(row):
        winners = [v >= max(row) - 1e-12 for v in row]
        return [win / sum(winners) for win in winners]
    result = []
    for tables, role in zip(q, ("send", "receive")):
        matrices = [[greedy(row) for row in table] for table in tables]
        equal(saved[role], matrices, role)
        result.append(matrices)
    return result


def score(a, b):
    # Integrate over partners first. Then take the trace of the composite channel.
    def marginal(role, i, j):
        return statistics.mean(matrix[i][j] for matrix in role)
    return sum(marginal(a[0], t, m) * marginal(b[1], m, t)
               for t in range(4) for m in range(4)) / 4


def evaluate(parent, q, saved):
    child = policy(q, saved["student"])
    a, b = score(parent, child), score(child, parent)
    own = score(child, child)
    for k, value in dict(forward=a, reverse=b, compatibility=(a+b)/2, internal=own).items():
        equal(saved[k], value, k)
    return (a+b)/2, own


def marks(events):
    result = [None]*4
    for e in events:
        result[e["target"]] = e["symbol"]
    return result


def audit(data):
    check(data["protocol"] == "culture-1", "unknown protocol")
    d = data["design"]
    labels = LABELS[d["study"]]
    check(len(data["trials"]) == d["trials"] == len({t["seed"] for t in data["trials"]}), "trial count")
    check([row["label"] for row in data["summary"]] == labels, "summary branches")
    cost = d["cost"] if d["study"] == "school" else 0
    if d["study"] == "school":
        teacher = data["instructor"]
        check(len(teacher["history"]) == 72 and teacher["actions"] == labels[:3], "teacher schedule")
        payoffs = [[], [], []]
        for e in teacher["history"]:
            pupil = replay(fresh(1), e["examples"], True)
            parent = [e["founder"]["send"], e["founder"]["receive"]]
            def greedy(row):
                wins = [x >= max(row)-1e-12 for x in row]
                return [w/sum(wins) for w in wins]
            child = [[[greedy(row) for row in role[0]]] for role in pupil]
            equal(e["score"], (score(parent, child)+score(child, parent))/2, "teacher episode")
            value = e["score"] - (cost*d["budget"] if e["action"] else 0)
            equal(e["utility"], value, "training payoff")
            payoffs[e["action"]].append(e["utility"])
        equal(teacher["counts"], list(map(len, payoffs)), "teacher counts")
        means = list(map(statistics.mean, payoffs))
        equal(teacher["means"], means, "teacher estimates")
        equal(means[labels.index(teacher["choice"])], max(means), "teacher choice")
    observations = {label: [] for label in labels}
    for trial in data["trials"]:
        check(len(trial["records"]) == len(trial["foreign"]) == d["rounds"], "rounds")
        source = replay(fresh(2), trial["records"])
        parent = policy(source, trial["founder"])
        equal(trial["founderAccuracy"], score(parent, parent), "founders")
        check(trial["marks"] == marks(trial["records"]), "founder marks")
        check([b["label"] for b in trial["branches"]] == labels, "branches")
        targets = None
        for i, branch in enumerate(trial["branches"]):
            label, examples = branch["label"], branch["examples"]
            if d["study"] == "museum":
                sites = branch["artifacts"]
                if label == "Moved":
                    check(sorted(map(str, sites)) == sorted(map(str, trial["marks"])), "permutation")
                else:
                    expected = {"Cleared": [None]*4, "Foreign": marks(trial["foreign"])}
                    expected["Edited"] = [None if d["erasedSites"] & (1 << j) else m
                                          for j, m in enumerate(trial["marks"])]
                    check(sites == expected.get(label, trial["marks"]), "sites")
                check([(e["target"], e["symbol"], e["guess"]) for e in examples] ==
                      [(t, m, t) for t, m in enumerate(sites) if m is not None], "artifact replay")
            else:
                pool = trial["foreign" if label == "Unrelated" else "records"]
                if label == "One sender":
                    pool = [e for e in pool if e["sender"] == 0]
                count = min(len(pool), d["budget"])
                if i == 0 or label == "Copied pair" or (label in ("Learned", "Matched random")
                                                         and teacher["choice"] == "No lessons"):
                    count = 0
                check(len(examples) == count, "exposure count")
                remaining = pool.copy()
                for example in examples:
                    remaining.remove(example)
            q = [[role[0]] for role in source] if label == "Copied pair" else fresh(1)
            before, _ = evaluate(parent, replay(q, examples, True), branch["before"])
            sequence = [e["target"] for e in branch["practice"]]
            check(len(sequence) == 40 and (targets is None or targets == sequence), "paired practice")
            targets = sequence
            after, own = evaluate(parent, replay(q, branch["practice"]), branch["after"])
            descendant, _ = evaluate(parent, replay(fresh(1), branch["practice"][-8:]), branch["descendant"])
            net = before-cost*len(examples)
            equal(branch["utility"], net, "utility")
            if i == 0:
                baseline = before
            observations[label].append(dict(before=before, after=after, internal=own, utility=net,
                                            descendant=descendant, examples=len(examples), difference=before-baseline))
    for row in data["summary"]:
        values = observations[row["label"]]
        for key in values[0]:
            equal(row[key], statistics.mean(x[key] for x in values), key)
        equal(row["sd"], statistics.stdev(x["difference"] for x in values) if len(values)>1 else None, "sd")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("Usage: python3 tests/audit_culture.py FILE.json ...")
    for filename in sys.argv[1:]:
        audit(json.loads(Path(filename).read_text()))
        print("Arithmetic verified", filename)
