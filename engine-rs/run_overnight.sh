#!/usr/bin/env bash
# Overnight look-ahead runs (about 8 hours on 4 cores). Resumable: finished steps are skipped.
#   1. the controlled-position playouts of the guide (pin value, lone mother, standoffs,
#      bear-off stacking), played at 2-ply instead of 1-ply
#   2. the expensive rules of thumb with both sides at 3-ply, 1,000 games each
#   3. self-play statistics with the 3-ply bot, 1,500 games
cd "$(dirname "$0")"
BIN=${BIN:-./target/release/mahbusa-rs}
NET=nets/td-best.net
L=../analysis/lookahead
P=$L/positions_2ply
E=../analysis/experiments
mkdir -p $P
[ -s $P/pin_value.tsv ] || { $BIN pinvalue --net $NET --player ply2:$NET --games 1000 > $P/pin_value.tsv.part && mv $P/pin_value.tsv.part $P/pin_value.tsv; }
[ -s $P/bearoff_stack.tsv ] || { $BIN evalset --net $NET --player ply2:$NET --games 2000 < $E/bearoff_stack.in > $P/bearoff_stack.tsv.part && mv $P/bearoff_stack.tsv.part $P/bearoff_stack.tsv; }
[ -s $P/mother.tsv ] || { $BIN evalset --net $NET --player ply2:$NET --games 1000 < $E/mother.in > $P/mother.tsv.part && mv $P/mother.tsv.part $P/mother.tsv; }
[ -s $P/release_race.tsv ] || { $BIN evalset --net $NET --player ply2:$NET --games 500 < $E/release_race.in > $P/release_race.tsv.part && mv $P/release_race.tsv.part $P/release_race.tsv; }
TMP=$(mktemp -d)
for r in safe nocrash2 nobury2 blocks; do
  grep -q "rule3:$r:" $L/rules_3ply.txt 2>/dev/null && continue
  $BIN bench --a rule3:$r:$NET --b ply3:$NET --games 1000 --seed 71 2> $TMP/$r.err >> $L/rules_3ply.txt
  awk -v r=$r '/RULESTATS/{d+=$4; c+=$6} END{printf "  %s: the rule changed the 3-ply bot'"'"'s move in %d of %d decisions (%.1f%%)\n", r, c, d, 100*c/d}' $TMP/$r.err >> $L/rules_3ply.txt
done
rm -rf $TMP
[ -s $L/selfplay_stats_3ply.txt ] || { $BIN stats --net $NET --player ply3:$NET --games 1500 > $L/selfplay_stats_3ply.txt.part && mv $L/selfplay_stats_3ply.txt.part $L/selfplay_stats_3ply.txt; }
echo ALL DONE
