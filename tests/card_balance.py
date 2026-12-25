#!/usr/bin/env python3
"""Repeatable random one-round Wandering Fist tournament (stdlib only).

Use the Go test for the authoritative engine; this separately executable
reference runner is useful on machines without Go and cross-checks its output.
"""
from __future__ import annotations

import argparse
import csv
import json
from collections import defaultdict
from dataclasses import dataclass
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ZONES = ("TL", "TM", "TR", "ML", "MM", "MR", "BL", "BM", "BR")
ZONE_BITS = {z: 1 << i for i, z in enumerate(ZONES)}
TARGETS = tuple(tuple(i for i in range(9) if mask & (1 << i)) for mask in range(512))
MASK64 = (1 << 64) - 1
PROGRESSION = ((3, 2), (4, 2), (5, 2), (6, 1), (7, 1))
SUMMARY_TOTALS = ("matches", "left_wins", "right_wins", "ties", "total_damage",
                  "total_energy", "total_plays", "total_available_energy")
RAW_FIELDS = (
    "drawn_copies", "played_copies", "energy_paid",
    "drawn_wins", "drawn_ties", "drawn_losses",
    "drawn_damage_for", "drawn_damage_against",
    "played_wins", "played_ties", "played_losses",
    "played_damage_for", "played_damage_against",
)
CSV_FIELDS = (
    "id", "name", "rarity", "category", "base_cost",
    *RAW_FIELDS,
    "drawn_hands", "played_hands", "play_rate_pct", "drawn_win_pct",
    "drawn_score_pct", "played_win_pct", "played_score_pct",
    "drawn_avg_damage_margin", "played_avg_damage_margin", "avg_energy_paid",
)


class Random64:
    """SplitMix64 with unbiased bounded sampling; matches the Go test exactly."""
    __slots__ = ("state",)

    def __init__(self, seed: int):
        self.state = seed & MASK64

    def below(self, n: int) -> int:
        threshold = ((1 << 64) - n) % n
        while True:
            self.state = (self.state + 0x9E3779B97F4A7C15) & MASK64
            z = self.state
            z = ((z ^ (z >> 30)) * 0xBF58476D1CE4E5B9) & MASK64
            z = ((z ^ (z >> 27)) * 0x94D049BB133111EB) & MASK64
            z ^= z >> 31
            if z >= threshold:
                return z % n


def mask(s):
    out = 0
    for z in s.split():
        out |= ZONE_BITS[z]
    return out


def grid(s):
    result = tuple(int(x) for x in s.replace("/", ""))
    if len(result) != 9:
        raise ValueError("Invalid nine-zone grid: " + s)
    return result


@dataclass(frozen=True)
class Ability:
    id: str
    name: str
    rarity: str
    category: str
    cost: int
    affinity: int
    next: int
    persistent: int
    attack: tuple[int, ...]
    defense: tuple[int, ...]
    target_rule: str
    target_mask: int
    target_amount: int
    stance_synergy: int
    stance_attack: int
    stance_defense: int


def load(path):
    with path.open(encoding="utf-8", newline="") as f:
        cards = [
            Ability(r["id"], r["name"], r["rarity"], r["category"], int(r["cost"]),
                    mask(r["affinity"]), mask(r["next_synergy"]), mask(r["round_synergy"]),
                    grid(r["attack_grid"]), grid(r["defense_grid"]), r["target_rule"],
                    mask(r["target_mask"]), int(r["target_amount"] or 0),
                    mask(r["stance_synergy"]), mask(r["stance_attack"]), mask(r["stance_defense"]))
            for r in csv.DictReader(f)
        ]
    if len({a.id for a in cards}) != len(cards) or not cards:
        raise ValueError("Duplicate or empty ability IDs")
    if any(a.target_rule not in ("fixed", "choose_mask", "synergy_history") for a in cards):
        raise ValueError("Unknown targeting rule")
    return cards


def play_hand(cards, hand, rng, policy="skip", budget=3):
    # Raw attack/defense grids and the three independent synergy masks.
    energy = budget
    attack = [0] * 9
    defense = [0] * 9
    immediate = persistent = history = stance_synergy = stance_attack = stance_defense = 0
    played = []
    for idx in hand:
        a = cards[idx]
        price = max(0, a.cost - (a.affinity & (immediate | persistent | stance_synergy)).bit_count())
        target_options = TARGETS[a.target_mask if a.target_rule == "choose_mask" else history]
        if price > energy or (a.target_rule != "fixed" and not target_options):
            if policy == "stop":
                break
            continue
        energy -= price
        attack = [x + y for x, y in zip(attack, a.attack)]
        defense = [x + y for x, y in zip(defense, a.defense)]
        if a.target_rule != "fixed":
            attack[target_options[rng.below(len(target_options))]] += a.target_amount
        immediate = a.next
        persistent |= a.persistent
        history |= a.next | a.persistent
        if a.category == "stance":
            stance_synergy = a.stance_synergy
            stance_attack = a.stance_attack
            stance_defense = a.stance_defense
            history |= a.stance_synergy
        played.append((idx, price))
    for i in TARGETS[stance_attack]:
        if attack[i] > 0:
            attack[i] += 1
    for i in TARGETS[stance_defense]:
        if defense[i] > 0:
            defense[i] += 1
    return attack, defense, played, energy


def damage(attack, defense):
    return sum(max(0, a - d) for a, d in zip(attack, defense))


def record(stats, hand, played, done, taken):
    # Distinct-hand statistics are not inflated by duplicate copies.
    outcome = 0 if done > taken else 1 if done == taken else 2
    for idx in hand:
        stats[idx][0] += 1
    for idx, cost in played:
        stats[idx][1] += 1
        stats[idx][2] += cost
    for idx in set(hand):
        row = stats[idx]
        row[3 + outcome] += 1
        row[6] += done
        row[7] += taken
    for idx in {idx for idx, _ in played}:
        row = stats[idx]
        row[8 + outcome] += 1
        row[11] += done
        row[12] += taken


def run(cards, matches, seed, policy, budget=3):
    rng = Random64(seed)
    stats = [[0] * len(RAW_FIELDS) for _ in cards]
    left_wins = right_wins = ties = total_damage = total_energy = total_plays = 0
    n = len(cards)
    for _ in range(matches):
        left = [rng.below(n) for _ in range(7)]
        right = [rng.below(n) for _ in range(7)]
        la, ld, lp, le = play_hand(cards, left, rng, policy, budget)
        ra, rd, rp, re = play_hand(cards, right, rng, policy, budget)
        a = damage(la, rd)
        b = damage(ra, ld)
        left_wins += a > b
        right_wins += b > a
        ties += a == b
        total_damage += a + b
        total_energy += 2*budget - le - re
        total_plays += len(lp) + len(rp)
        record(stats, left, lp, a, b)
        record(stats, right, rp, b, a)
    assert left_wins + right_wins + ties == matches
    assert sum(row[0] for row in stats) == matches * 14
    assert sum(row[1] for row in stats) == total_plays
    assert sum(row[2] for row in stats) == total_energy
    assert all(sum(r[8:11]) <= sum(r[3:6]) <= r[0] and r[1] <= r[0] and r[2] <= 5*r[1] for r in stats)
    return stats, {
        "matches": matches, "seed": seed, "policy": policy, "energy": budget, "designs": n,
        "left_wins": left_wins, "right_wins": right_wins, "ties": ties,
        "total_damage": total_damage, "total_energy": total_energy, "total_plays": total_plays,
        "total_available_energy": 2 * budget * matches,
    }


def progression_plan(matches):
    """Allocate exact whole matches by largest remainder, low-energy tie break."""
    denominator = sum(weight for _, weight in PROGRESSION)
    quotas = [divmod(matches * weight, denominator) for _, weight in PROGRESSION]
    counts = [count for count, _ in quotas]
    order = sorted(range(len(quotas)), key=lambda i: (-quotas[i][1], i))
    for i in order[:matches - sum(counts)]:
        counts[i] += 1
    return [(energy, count) for (energy, _), count in zip(PROGRESSION, counts)]


def run_progression(cards, matches, seed, policy, progress=None):
    """Both sides use the same budget in each match; sum raw counts first."""
    combined = [[0] * len(RAW_FIELDS) for _ in cards]
    summary = {"mode": "progression", "seed": seed, "policy": policy,
               "designs": len(cards), **dict.fromkeys(SUMMARY_TOTALS, 0)}
    bands = []
    for budget, count in progression_plan(matches):
        if progress is not None:
            progress(budget, count)
        band_seed = (seed + budget) & MASK64
        stats, band = run(cards, count, band_seed, policy, budget)
        for total, row in zip(combined, stats):
            for i, value in enumerate(row):
                total[i] += value
        for key in SUMMARY_TOTALS:
            summary[key] += band[key]
        bands.append((stats, band))
    summary["energy_bands"] = [band for _, band in bands]
    assert summary["matches"] == matches
    assert summary["left_wins"] + summary["right_wins"] + summary["ties"] == matches
    assert sum(row[0] for row in combined) == 14 * matches
    assert sum(row[1] for row in combined) == summary["total_plays"]
    assert sum(row[2] for row in combined) == summary["total_energy"] <= summary["total_available_energy"]
    return combined, summary, bands


def ratio(n, d):
    return n/d if d else 0.0


def derived(s):
    dc, pc, ep, dw, dt, dl, ddf, dda, pw, pt, pl, pdf, pda = s
    dh, ph = dw+dt+dl, pw+pt+pl
    return (dh, ph, 100*ratio(pc,dc), 100*ratio(dw,dh), 100*ratio(dw+0.5*dt,dh),
            100*ratio(pw,ph), 100*ratio(pw+0.5*pt,ph),
            ratio(ddf-dda,dh), ratio(pdf-pda,ph), ratio(ep,pc))


def fmt(v):
    return format(v, ".6f") if isinstance(v, float) else v


def write_reports(cards, stats, summary, out):
    out.mkdir(parents=True, exist_ok=True)
    with (out / "cards.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(CSV_FIELDS)
        for a, s in zip(cards, stats):
            w.writerow([a.id, a.name, a.rarity, a.category, a.cost, *s, *map(fmt, derived(s))])
    groups = defaultdict(list)
    for a, s in zip(cards, stats):
        groups[a.rarity].append(s)
    with (out / "rarities.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["rarity", "designs", *RAW_FIELDS, *CSV_FIELDS[-10:]])
        for rarity in ("starter", "common", "uncommon", "rare"):
            rows = groups.get(rarity, [])
            if rows:
                s = [sum(col) for col in zip(*rows)]
                w.writerow([rarity, len(rows), *s, *map(fmt, derived(s))])
    costs = defaultdict(list)
    for a, row in zip(cards, stats):
        costs[a.cost].append(row)
    with (out / "costs.csv").open("w", newline="", encoding="utf-8") as f:
        w = csv.writer(f, lineterminator="\n")
        w.writerow(["base_cost", "designs", *RAW_FIELDS, *CSV_FIELDS[-10:]])
        for cost, rows in sorted(costs.items()):
            totals = [sum(col) for col in zip(*rows)]
            w.writerow([cost, len(rows), *totals, *map(fmt, derived(totals))])
    with (out / "summary.json").open("w", encoding="utf-8") as f:
        json.dump(summary, f, indent=2)
        f.write("\n")


def write_progression_reports(cards, stats, summary, bands, out):
    write_reports(cards, stats, summary, out)
    for band_stats, band in bands:
        write_reports(cards, band_stats, band, out / f"energy-{band['energy']}")
    # Long-form files are convenient for pivot tables and comparisons.
    for name in ("cards", "rarities", "costs"):
        with (out / f"{name}_by_energy.csv").open("w", newline="", encoding="utf-8") as f:
            writer = csv.writer(f, lineterminator="\n")
            for i, (_, band) in enumerate(bands):
                with (out / f"energy-{band['energy']}" / f"{name}.csv").open(newline="", encoding="utf-8") as src:
                    rows = csv.reader(src)
                    header = next(rows)
                    if i == 0:
                        writer.writerow(["energy", *header])
                    writer.writerows([band["energy"], *row] for row in rows)


def self_test(cards):
    """Check key behaviors independently of random tournament results."""
    index = {a.id: i for i, a in enumerate(cards)}
    hand = lambda *ids: [index[x] for x in ids]
    rng = Random64(1)
    # Jump discounts High Chop; history makes the Somersault target eligible.
    a, d, played, e = play_hand(cards, hand("jump", "high_chop", "somersault_kick"), rng, budget=4)
    assert e == 0 and sum(a) == 5 and d == [1,1,1,1,1,1,4,4,4]
    assert [cost for _, cost in played] == [3, 1, 0]
    # The second stance replaces the first; only its defensive/synergy bonus remains.
    a, d, played, e = play_hand(cards, hand("tiger_prowl_stance", "rooted_horse_stance", "wide_attack"), rng, budget=5)
    assert [cost for _, cost in played] == [2, 2, 1]
    assert a == [0,0,0,2,0,2,0,0,0] and d == [0]*9
    # The defense bonus needs actual technique defense, and never stacks
    # when additional guards are played in the same zone.
    _, d, played, _ = play_hand(cards, hand("rooted_horse_stance", "low_block", "low_block"), rng, budget=5)
    assert len(played) == 3 and d == [0,0,0,0,0,0,3,5,3]
    # Dynamic-target card is blocked without earlier synergy; skip vs. stop.
    a, d, played, e = play_hand(cards, hand("somersault_kick", "straight_punch"), rng)
    assert len(played) == 1 and sum(a) == 5
    assert not play_hand(cards, hand("somersault_kick", "straight_punch"), rng, "stop")[2]
    assert damage([3,0,0,0,0,0,0,0,4], [5,0,0,0,0,0,0,0,1]) == 3
    x, summary = run(cards, 100, 1, "skip")
    y, summary2 = run(cards, 100, 1, "skip")
    assert (x, summary) == (y, summary2)
    assert progression_plan(1_000_000) == [(3,250000),(4,250000),(5,250000),(6,125000),(7,125000)]
    assert progression_plan(9) == [(3,3),(4,2),(5,2),(6,1),(7,1)]
    assert sum(n for _,n in progression_plan(1)) == 1
    combined, mixed, bands = run_progression(cards, 17, MASK64, "skip")
    assert (combined, mixed, bands) == run_progression(cards, 17, MASK64, "skip")
    assert mixed["matches"] == 17
    for (budget, count), (band_stats, band) in zip(progression_plan(17), bands):
        assert (band_stats, band) == run(cards, count, (MASK64+budget)&MASK64, "skip", budget)
    assert all(combined[i][j] == sum(s[i][j] for s,_ in bands)
               for i in range(len(cards)) for j in range(len(RAW_FIELDS)))
    print("Reference simulator self-tests passed (fixed and progression budgets).")


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--rounds", type=int, default=1_000_000, help="Number of two-player matches")
    p.add_argument("--energy", type=int, default=None, help="Fixed opening energy budget (1–12); omit for progression mix (3/4/5/6/7)")
    p.add_argument("--seed", type=int, default=20261217)
    p.add_argument("--policy", choices=("skip", "stop"), default="skip")
    p.add_argument("--abilities", type=Path, default=ROOT / "data" / "ability.csv")
    p.add_argument("--out", type=Path, default=Path("balance-results"))
    p.add_argument("--self-test-only", action="store_true")
    args = p.parse_args()
    if args.rounds < 1 or not 0 <= args.seed <= MASK64 or (args.energy is not None and not 1 <= args.energy <= 12):
        p.error("rounds must be positive; seed must be an unsigned 64-bit integer; energy must be 1–12")
    cards = load(args.abilities)
    if args.self_test_only:
        self_test(cards)
        return
    if args.energy is None:
        stats, summary, bands = run_progression(
            cards, args.rounds, args.seed, args.policy,
            progress=lambda energy, n: print(f"Energy {energy}: {n:,} matches", flush=True))
        write_progression_reports(cards, stats, summary, bands, args.out)
    else:
        stats, summary = run(cards, args.rounds, args.seed, args.policy, args.energy)
        write_reports(cards, stats, summary, args.out)
    print(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
