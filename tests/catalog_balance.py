#!/usr/bin/env python3
"""Catalogue-wide synergy incidence and independent enemy-pattern evaluator."""
import csv
from pathlib import Path
from collections import defaultdict

ROOT = Path(__file__).resolve().parents[1] / "data"
ZONES = "TL TM TR ML MM MR BL BM BR".split()


def load(name, root=ROOT):
    with (root / name).open(encoding="utf-8", newline="") as f:
        return {r["id"]: r for r in csv.DictReader(f)}


def mask(text):
    return set(text.split())


def grid(text):
    return [int(c) for c in text.replace("/", "")]


def evaluate_pattern(abilities, pattern, budget):
    attack, defense = [0]*9, [0]*9
    immediate, persistent, history = set(), set(), set()
    energy = budget
    upgrades = upgraded_attacks = 0
    for move in pattern.split(">"):
        token, sep, target = move.partition("@")
        upgraded = token.endswith("+")
        a = abilities[token.removesuffix("+")]
        assert a["category"] != "stance"
        cost, amount = int(a["cost"]), int(a["target_amount"] or 0)
        atk, df = grid(a["attack_grid"]), grid(a["defense_grid"])
        nxt, rnd = mask(a["next_synergy"]), mask(a["round_synergy"])
        if upgraded:
            upgrades += 1
            upgraded_attacks += bool(sum(atk) or amount)
            k = a["upgrade_kind"]
            if k == "attack":
                atk[ZONES.index(a["upgrade_cell"])] += int(a["upgrade_amount"])
            elif k == "defense":
                df[ZONES.index(a["upgrade_cell"])] += int(a["upgrade_amount"])
            elif k == "cost":
                cost += int(a["upgrade_amount"])
            elif k == "target_amount":
                amount += int(a["upgrade_amount"])
            elif k == "next":
                nxt |= mask(a["upgrade_mask"])
            elif k == "round":
                rnd |= mask(a["upgrade_mask"])
            else:
                raise AssertionError("unsupported enemy upgrade "+k)
        paid = max(0, cost-len(mask(a["affinity"]) & (immediate | persistent)))
        assert paid <= energy, (pattern, move, paid, energy)
        energy -= paid
        rule = a["target_rule"]
        if rule == "fixed":
            assert not sep
        else:
            assert rule in {"choose_mask", "synergy_history"}
            eligible = mask(a["target_mask"]) if rule == "choose_mask" else history
            assert eligible and (not sep or target in eligible), (pattern, move, eligible)
            target = target if sep else next(z for z in ZONES if z in eligible)
            atk[ZONES.index(target)] += amount
        attack = [x+y for x,y in zip(attack, atk)]
        defense = [x+y for x,y in zip(defense, df)]
        immediate = nxt
        persistent |= rnd
        history |= immediate | persistent
    return dict(attack=sum(attack), defense=sum(defense), spent=budget-energy,
                moves=len(pattern.split(">")), upgrades=upgrades, upgraded_attacks=upgraded_attacks)


def synergy_counts(abilities):
    rows = {z: dict(used=0, given=0, immediate=0, round=0, combat=0) for z in ZONES}
    for a in abilities.values():
        used = mask(a["affinity"])
        IM, R, S = (mask(a[k]) for k in ("next_synergy", "round_synergy", "stance_synergy"))
        for z in ZONES:
            rows[z]["used"] += z in used
            rows[z]["given"] += z in (IM | R | S)
            rows[z]["immediate"] += z in IM
            rows[z]["round"] += z in R
            rows[z]["combat"] += z in S
    return rows


def enemy_summary(abilities, encounters):
    groups = defaultdict(list)
    for e in encounters.values():
        if e["kind"] == "combat":
            for p in e["opponent_patterns"].split(";"):
                groups[e["chapter"]].append(evaluate_pattern(abilities,p,int(e["enemy_energy"] or 5)))
    return {ch: (len(rows), {k: sum(r[k] for r in rows)/len(rows) for k in rows[0]}) for ch,rows in groups.items()}


if __name__ == "__main__":
    a = load("ability.csv")
    print(f"Synergy incidence across {len(a)} unupgraded designs (one count per zone and design):")
    print("zone used given immediate all_round combat difference")
    for z,r in synergy_counts(a).items():
        print(z, *(r[k] for k in ("used","given","immediate","round","combat")))
    print("\nEnemy sequence means (raw grids, before opposing defense):")
    for ch,(n,stats) in enemy_summary(a,load("travel.csv")).items():
        print(ch, n, " ".join(f"{k}={v:.2f}" for k,v in stats.items()))
