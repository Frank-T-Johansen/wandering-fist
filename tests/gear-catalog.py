#!/usr/bin/env python3
"""Independent structural validation of equipment, gifts and enemy sequences."""
import csv
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1] / "data"
ZONES = ("TL","TM","TR","ML","MM","MR","BL","BM","BR")
SLOTS = {"boots":{"BM"}, "pants":{"BL","BR"}, "gloves":{"ML","MR"},
         "chest":{"TL","MM","TR"}, "helmet":{"TM"}}

def load(name):
    with (ROOT / name).open(newline="", encoding="utf-8") as f:
        rows = list(csv.DictReader(f))
    assert all(None not in row and all(v is not None for v in row.values()) for row in rows)
    assert len({r["id"] for r in rows}) == len(rows)
    return {r["id"]: r for r in rows}

def mask(raw):
    result = set(raw.split())
    assert result <= set(ZONES)
    return result

def grid(raw):
    rows = raw.split("/")
    assert len(rows)==3 and all(len(r)==3 and r.isascii() and r.isdigit() for r in rows)
    return list(map(int, "".join(rows)))

items = load("item.csv")
abilities = load("ability.csv")
encounters = load("travel.csv")
for item in items.values():
    assert item["rarity"] in {"common","uncommon","rare"}
    assert int(item["price"]) > 0
    armor = grid(item["armor_grid"])
    assert all(0 <= v <= 2 and (not v or ZONES[i] in SLOTS[item["slot"]]) for i,v in enumerate(armor))
    assert item["armor_mode"] in {"wear","renew"}
    assert item["armor_mode"] != "renew" or item["rarity"] == "rare"
    assert len(mask(item["opening_synergy"])) <= 1
    assert all(int(item[k]) in (0,1) for k in ("max_energy","regen_energy","travel_heal"))
    assert 0 <= int(item["victory_heal"]) <= 2

gifts = fights = patterns = 0
for row in encounters.values():
    for col in ("win_or_a_effects","loss_effects","option_b_effects"):
        effects = row[col].split(";")
        for fx in effects:
            if fx.startswith("item:"):
                assert fx.split(":")[1] in items and col == "win_or_a_effects", row["id"]
                if row["kind"] != "combat":
                    face = sum(int(x.split(":")[1]) for x in effects if x.startswith("face:"))
                    assert int(row["option_a_cost"]) > 0 or (
                        face < 0 and int(row["option_a_min_face"] or 0) >= -face), row["id"]
                gifts += 1
    if row["kind"] != "combat":
        continue
    fights += 1
    for pattern in row["opponent_patterns"].split(";"):
        energy = int(row["enemy_energy"] or "5")
        immediate, persistent, history = set(), set(), set()
        for move in pattern.split(">"):
            name, sep, target = move.partition("@")
            a = abilities[name]
            assert a["category"] != "stance"
            cost = max(0, int(a["cost"]) - len(mask(a["affinity"]) & (immediate | persistent)))
            assert cost <= energy, (row["id"], pattern, name)
            energy -= cost
            rule = a["target_rule"]
            if rule == "fixed":
                assert not sep
            else:
                assert rule in {"choose_mask","synergy_history"}
                valid = mask(a["target_mask"]) if rule == "choose_mask" else history
                assert valid and (not sep or target in valid), (row["id"], pattern, name)
            immediate = mask(a["next_synergy"])
            persistent |= mask(a["round_synergy"])
            history |= immediate | persistent
        patterns += 1
print(f"Validated {len(abilities)} abilities, {len(items)} items, "
      f"{len(encounters)} encounters, {gifts} costly fixed gifts, "
      f"{fights} fights and {patterns} legal enemy patterns.")
