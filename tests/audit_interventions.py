"""Rebuild the interventions-1 tables and marginalize the frozen channels independently."""
import json
import statistics
import sys
from copy import deepcopy
from pathlib import Path
from audit_culture import check, equal

LABELS = {
    'channel': ['Both intact', 'Random mark', 'Random symbol', 'Both random'],
    'ritual': ['Shared cue', 'Opposite cues', 'Independent cues', 'Both reversed',
               'Always first', 'Always second'],
    'resume': ['Rest', 'Keep working', 'Competing task', 'Separate memory'],
}


def blank(n):
    return ([[.5]*n for _ in range(4)], [[.5]*4 for _ in range(n)])


def learn(tables, events, offset=0):
    for c, t, m, g in events:
        check(all(type(x) is int for x in (c, t, m, g)) and c in range(len(tables))
              and t in range(4) and g in range(4) and m in range(len(tables[c][1])), 'event')
        send, receive = tables[c]
        reward = (t + offset) % 4 == g
        for row, action in ((send[t], m), (receive[m], g)):
            row[action] += .2*(reward-row[action])


def freeze(q, saved):
    def greedy(row):
        best = [max(row)-x <= 1e-12 for x in row]
        return [x/sum(best) for x in best]
    p = [[greedy(row) for row in table] for table in q]
    equal(saved['send'], p[0], 'sender')
    equal(saved['receive'], p[1], 'receiver')
    return p


def accuracy(a, b, mode=0):
    # Average the receiver matrix over indistinguishable messages first.
    group = [lambda i: i, lambda i: i//2, lambda i: i%2, lambda i: 0][mode]
    total = 0
    for i, row in enumerate(b[1]):
        peers = [r for j, r in enumerate(b[1]) if group(i) == group(j)]
        for t in range(4):
            total += a[0][t][i] * statistics.mean(r[t] for r in peers)
    return total/4


def audit(data):
    check(data['protocol'] == 'interventions-1', 'protocol')
    d = data['design']
    study = d['study']
    labels = LABELS[study]
    check(len(data['trials']) == d['trials'] == len({t['seed'] for t in data['trials']}), 'trials')
    check([r['label'] for r in data['summary']] == labels, 'summary order')
    values = [[] for _ in labels]
    bounds = [[] for _ in labels]
    for t in data['trials']:
        n = 2*d['symbols'] if study == 'channel' else 4
        q = [blank(n) for _ in range(2 if study == 'ritual' else 1)]
        check(len(t['training']) == d['rounds'] and len(t['policies']) == len(q), 'training size')
        learn(q, t['training'])
        p = [freeze(table, saved) for table, saved in zip(q, t['policies'])]
        base = statistics.mean(accuracy(x, x) for x in p)
        equal(t['baseline'], base, 'baseline')
        check([b['label'] for b in t['branches']] == labels, 'branches')
        if study == 'ritual':
            x, y = p
            opposite = (accuracy(x, y)+accuracy(y, x))/2
            scores = [base, opposite, (base+opposite)/2, base, accuracy(x, x), accuracy(y, y)]
        for i, b in enumerate(t['branches']):
            after = None
            if study == 'channel':
                score = accuracy(p[0], p[0], i)
                # Enumerate every delivered symbol and mark, including noise.
                best = 0
                for observed in range(n):
                    allowed = [m for m in range(n) if (i & 1 or observed%2 == m%2)
                               and (i & 2 or observed//2 == m//2)]
                    best += max(statistics.mean(row[m] for m in allowed) for row in p[0][0])/4
                check(score <= best+1e-10, 'decoder exceeds bound')
                equal(b['optimal'], best, 'decoder')
                bounds[i].append(best)
            elif study == 'ritual':
                score = scores[i]
            else:
                work = deepcopy(q)
                check(len(b['activity']) == (d['interval'] if i else 0), 'activity rounds')
                check(len(b['recovery']) == 40, 'recovery rounds')
                for phase, ref in [('activity', 1), ('recovery', 0)]:
                    if b[phase]:
                        check([e[1] for e in b[phase]] == [e[1] for e in t['branches'][ref][phase]], phase)
                learn([blank(4)] if i == 3 else work, b['activity'], int(i >= 2))
                now = freeze(work[0], b['returning'])
                score = accuracy(now, now)
                learn(work, b['recovery'])
                end = freeze(work[0], b['recovered'])
                after = accuracy(end, end)
                equal(b['after'], after, 'after')
            equal(b['score'], score, 'score')
            values[i].append((score, score-base, after))
    for row, results, maxima in zip(data['summary'], values, bounds):
        equal(row['optimal'], statistics.mean(maxima) if maxima else None, 'decoder mean')
        scores, changes, later = zip(*results)
        equal(row['score'], statistics.mean(scores), 'mean')
        equal(row['delta'], statistics.mean(changes), 'change')
        equal(row['sd'], statistics.stdev(changes) if len(scores)>1 else None, 'sample SD')
        equal(row['after'], statistics.mean(later) if study == 'resume' else None, 'recovery mean')


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit('Usage: python3 tests/audit_interventions.py FILE.json ...')
    for path in sys.argv[1:]:
        audit(json.load(sys.stdin) if path == '-' else json.loads(Path(path).read_text()))
        print('Verified', path)
