"""Combine the chunked 3-ply rule tests (engine-rs/run_overnight.sh) into one line per rule.

    python scripts/summarize_rules_3ply.py > analysis/lookahead/rules_3ply_summary.txt

Each chunk is 250 games with its own seed; chunks have equal size, so the combined cost is the
mean of the chunk costs and its 95% interval is sqrt(sum of squared chunk intervals) / chunks.
"""
import math
import re
from pathlib import Path

R = Path(__file__).resolve().parent.parent / "analysis/lookahead/rules_3ply"
TWO_PLY = Path(__file__).resolve().parent.parent / "analysis/lookahead/rules_2ply_10k.txt"


def two_ply():
    out = {}
    if TWO_PLY.exists():
        for line in open(TWO_PLY):
            m = re.search(r"rule2:(\w+):.*ppg ([+-][\d.]+)", line)
            if m:
                out[m[1]] = float(m[2])
    return out


rules = {}
for f in sorted(R.glob("*_[0-9].txt")):
    rule = f.stem.rsplit("_", 1)[0]
    m = re.search(r"(\d+) games .*ppg ([+-][\d.]+) ±([\d.]+)", f.read_text())
    if m:
        rules.setdefault(rule, []).append((int(m[1]), float(m[2]), float(m[3])))
two = two_ply()
print("rule\tgames\tcost_3ply\t95%\tcost_2ply_10k")
for rule, ch in rules.items():
    n = sum(g for g, _, _ in ch)
    mean = sum(p for _, p, _ in ch) / len(ch)
    ci = math.sqrt(sum(c * c for _, _, c in ch)) / len(ch)
    print(f"{rule}\t{n}\t{mean:+.3f}\t±{ci:.3f}\t{two.get(rule, float('nan')):+.3f}")
