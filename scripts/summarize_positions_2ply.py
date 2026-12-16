"""Compare the controlled-position playouts at 1-ply (the guide's numbers) and 2-ply.

    python scripts/summarize_positions_2ply.py > analysis/lookahead/positions_2ply/summary.txt

1-ply results: analysis/net2m/pin_value.tsv and analysis/experiments/{mother,release_race,bearoff_stack}.tsv.
2-ply results: analysis/lookahead/positions_2ply/ (engine-rs/run_overnight.sh). Missing files are skipped.
"""
import csv
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
E = ROOT / "analysis/experiments"
P = ROOT / "analysis/lookahead/positions_2ply"


def tsv(path):
    return list(csv.DictReader(open(path), delimiter="\t"))


def pinvalue(path):
    rows = [l.rstrip("\n").split("\t") for l in open(path)]
    return {int(r[0]): -float(r[3]) for r in rows[2:] if len(r) > 3}


def section(title, f1, f2, fn):
    if not (f1.exists() and f2.exists()):
        print(f"== {title}: not available yet\n")
        return
    print(f"== {title}  (1-ply | 2-ply)")
    fn(f1, f2)
    print()


def pins(f1, f2):
    a, b = pinvalue(f1), pinvalue(f2)
    for p in sorted(set(a) & set(b)):
        print(f"pin on {p:2d}   {a[p]:+.2f} | {b[p]:+.2f}")


def mother(f1, f2):
    def load(f):
        d = {}
        for r in tsv(f):
            m = re.match(r"mother d=(\d+) k=(\d)", r["label"])
            d[(int(m[1]), int(m[2]))] = -float(r["equity_on_roll"])
        return d
    a, b = load(f1), load(f2)
    for d in sorted({k[0] for k in a}):
        if (d, 1) in b:
            print(f"runner {d:2d} away: cost of a lone mother {a[(d, 1)] - a[(d, 2)]:+.2f} | {b[(d, 1)] - b[(d, 2)]:+.2f}")


def race(f1, f2):
    def load(f):
        return {tuple(map(int, re.match(r"race my_pin=(\d) their_pin=(\d) k_me=(\d) k_op=(\d)", r["label"]).groups())): float(r["equity_on_roll"]) for r in tsv(f)}
    a, b = load(f1), load(f2)
    for label, k in [("equal depth (4,4), stacks 1 v 1", (4, 4, 1, 1)), ("equal depth, you 7 v 1", (4, 4, 7, 1)),
                     ("equal depth, you 1 v 7", (4, 4, 1, 7)), ("you deeper (3 v 4), stacks 3 v 3", (3, 4, 3, 3)),
                     ("they are deeper (4 v 3), stacks 3 v 3", (4, 3, 3, 3)), ("they are deeper, you 7 v 1", (4, 3, 7, 1))]:
        if k in b:
            print(f"{label:40s} {a[k]:+.2f} | {b[k]:+.2f}")
    ks = sorted(set(a) & set(b))
    print(f"all {len(ks)} standoff positions: mean |difference| {sum(abs(a[k] - b[k]) for k in ks) / len(ks):.3f}")


def bearoff(f1, f2):
    def load(f):
        return {tuple(re.match(r"bearoff pin=(\d) (\w+)", r["label"]).groups()): float(r["equity_on_roll"]) for r in tsv(f)}
    a, b = load(f1), load(f2)
    for p in ("3", "4"):
        print(f"pin on {p}: gain from stacking {a[(p, 'stacked')] - a[(p, 'spread')]:+.2f} | {b[(p, 'stacked')] - b[(p, 'spread')]:+.2f}")


section("Pin value by point (pinner's gain)", ROOT / "analysis/net2m/pin_value.tsv", P / "pin_value.tsv", pins)
section("Lone mother", E / "mother.tsv", P / "mother.tsv", mother)
section("Pin standoffs (equity on roll)", E / "release_race.tsv", P / "release_race.tsv", race)
section("Bear-off with a pin", E / "bearoff_stack.tsv", P / "bearoff_stack.tsv", bearoff)
