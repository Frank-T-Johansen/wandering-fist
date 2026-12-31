#!/usr/bin/env python3
"""Independent structural validation of equipment, gifts, enemy sequences and artwork."""
import csv
from pathlib import Path
from catalog_balance import evaluate_pattern, synergy_counts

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

# Every catalogue row is classified; all thematic reward pools have sufficient
# distinct Face-eligible designs in each tier, without falling back off-theme.
from collections import Counter
known_tags = set("aerial arm balance body counter evasion feint fist flow footwork grapple guard hand-form kick palm power precision stance sweep".split())
tag_counts = Counter()
for row in abilities.values():
    tags = row["tags"].split()
    assert tags and len(set(tags)) == len(tags) and set(tags) <= known_tags, row["id"]
    assert ("stance" in tags) == (row["category"] == "stance"), row["id"]
    tag_counts.update(tags)
assert set(tag_counts) == known_tags
assert max(tag_counts.values()) < len(abilities) / 2
themed = 0
for row in encounters.values():
    for col in ("win_or_a_effects", "loss_effects", "option_b_effects"):
        for fx in row[col].split(";"):
            p = fx.split(":")
            if p[0] not in ("learn","replace") or len(p) == 3:
                continue
            assert len(p) == 4
            _, rarity, count, raw = p
            assert rarity in ("common","uncommon","rare") and int(count)>0
            tags = raw.split("|")
            assert set(tags) <= known_tags and len(set(tags)) == len(tags)
            n = int(count)
            tiers = (["rare"] if rarity=="rare" else []) + (["uncommon"] if rarity!="common" else [])
            tiers = (tiers + ["common"] * n)[:n]
            for tier, minimum in Counter(tiers).items():
                pool = [a for a in abilities.values() if a["rarity"] == tier and set(tags).intersection(a["tags"].split())]
                for face in range(11):
                    eligible = [a for a in pool if int(a["min_face"] or 0)<=face<=int(a["max_face"] or 10)]
                    assert len(eligible)>=minimum, (row["id"],tier,face)
            themed += 1
assert themed == 30
assert encounters["stone_steps"]["win_or_a_effects"] == "learn:common:3:footwork|kick|sweep"
assert encounters["stone_steps"]["option_b_effects"] == "heal:4"
assert "learn:rare:3:palm" in encounters["storm_palm_master"]["win_or_a_effects"]
assert "learn:uncommon:3:grapple|sweep" in encounters["the_river_wrestler"]["win_or_a_effects"]
print("Validated technique tags:", dict(sorted(tag_counts.items())), "and", themed, "themed reward pools.")

# Stance roads are the only stance-exclusive lessons, one per chapter.
stance_roads = {}
targeted_designs = set()
for row in encounters.values():
    for col in ("win_or_a_effects", "loss_effects", "option_b_effects"):
        for fx in row[col].split(";"):
            p = fx.split(":")
            if p[0] in ("learn", "replace") and len(p) == 4:
                _, rarity, n, raw = p
                tiers = (["rare"] if rarity == "rare" else []) + (["uncommon"] if rarity != "common" else [])
                tiers = (tiers + ["common"] * int(n))[:int(n)]
                tags = set(raw.split("|"))
                targeted_designs.update(a["id"] for a in abilities.values()
                                        if a["rarity"] in tiers and tags.intersection(a["tags"].split()))
                if raw == "stance":
                    assert row["chapter"] not in stance_roads and col == "win_or_a_effects"
                    stance_roads[row["chapter"]] = (row["id"], tiers)
            elif p[0] == "learn_named":
                targeted_designs.add(p[1])
            elif p[0] == "learn_special":
                targeted_designs.update(a["id"] for a in abilities.values()
                                        if a["category"] == p[1] and a["rarity"] in ("common", "uncommon"))
assert stance_roads == {
    "1": ("hermit_in_the_cave", ["common", "common"]),
    "2": ("the_still_water_master", ["uncommon", "common"]),
    "3": ("the_bamboo_dancer", ["rare", "uncommon"]),
}
assert encounters["hermit_in_the_cave"]["win_or_a_effects"] == "face:1;heal:1;learn:common:2:stance"
assert encounters["the_still_water_master"]["option_a_cost"] == "4"
assert encounters["the_still_water_master"]["option_b_cost"] == "0"
assert encounters["the_bamboo_dancer"]["fight_type"] == "duel"
assert "precision" in encounters["the_eight_trigrams_walker"]["win_or_a_effects"]
# No learnable design is restricted to generic pools or shops.
excluded = {a["id"] for a in abilities.values() if a["rarity"] != "starter"} - targeted_designs
assert not excluded, ("Missing targeted reward path", excluded)
print("Three exclusive stance lessons and targeted reward coverage for all non-starter designs verified.")


# Feint High supplies light protection across the high line at its
# unchanged energy cost and synergy, including when used by opponents.
assert grid(abilities["feint_high"]["defense_grid"]) == [1,1,1,0,0,0,0,0,0]
assert (abilities["feint_high"]["cost"], abilities["feint_high"]["affinity"],
        abilities["feint_high"]["next_synergy"]) == ("1","TM","BL BM BR")
for sequence in ("feint_high", "feint_high+"):
    result = evaluate_pattern(abilities, sequence, 1)
    assert result["defense"] == 3 and result["attack"] == 0 and result["spent"] == 1
# Light protection and a central opening make these setup tools useful
# even when the following technique cannot benefit from their synergy.
for key, attack_grid, defense_grid, cost, affinity, synergy in (
    ("feint_low", "000/000/000", "000/000/111", "1", "BM", "TL TM TR"),
    ("open_the_gate", "000/010/000", "000/101/000", "1", "MM", "ML MM MR"),
    ("hidden_blade_hand", "000/000/000", "010/010/000", "2", "TL TR", "BM"),
):
    a = abilities[key]
    assert (a["attack_grid"], a["defense_grid"], a["cost"],
            a["affinity"], a["next_synergy"]) == (
                attack_grid, defense_grid, cost, affinity, synergy)
    for upgraded in ("", "+"):
        if key == "hidden_blade_hand":
            # Preserve its existing flexible attack and damage refinement.
            assert a["target_rule"] == "choose_mask"
            assert mask(a["target_mask"]) == {"TL", "TM", "TR"}
            for target in ("TL", "TM", "TR"):
                result = evaluate_pattern(abilities, key+upgraded+"@"+target, 2)
                assert result["attack"] == 4+bool(upgraded)
                assert result["defense"] == 2 and result["spent"] == 2
        else:
            result = evaluate_pattern(abilities, key+upgraded, 1)
            assert result["attack"] == sum(grid(attack_grid))
            assert result["defense"] == sum(grid(defense_grid))
            assert result["spent"] == 1

# Twelve distinct starters, with all outgoing zones playable by distinct
# other starting cards; the directed discount graph must be strongly connected.
starters = {k:a for k,a in abilities.items() if int(a["starter_copies"])}
expected_starters = {
    "left_gate_guard", "right_gate_guard", "centerline_guard", "checking_palm",
    "left_cross_punch", "right_cross_punch", "low_block", "high_block",
    "high_chop", "wide_attack", "low_sweep", "jump",
}
assert set(starters) == expected_starters
assert all(a["starter_copies"]=="1" and a["rarity"]=="starter" for a in starters.values())
assert set().union(*(mask(a["affinity"]) for a in starters.values())) == set(ZONES)
assert set().union(*(mask(a["next_synergy"]) for a in starters.values())) == set(ZONES)
def match_distinct(options, used=frozenset()):
    return not options or any(match_distinct(options[1:], used|{card}) for card in options[0]-used)
for ident,a in starters.items():
    outgoing=mask(a["next_synergy"])
    assert outgoing, ident
    options=[{k for k,b in starters.items() if k!=ident and z in mask(b["affinity"])} for z in outgoing]
    assert match_distinct(options), (ident,outgoing,options)
    reached={ident}
    while True:
        extended=reached | {k for k,b in starters.items() if any(mask(starters[j]["next_synergy"]) & mask(b["affinity"]) for j in reached)}
        if extended==reached:break
        reached=extended
    assert reached==set(starters), (ident,reached)
for key,atk,df,cost in (
    ("left_gate_guard","000/000/000","200/310/100",1),
    ("right_gate_guard","000/000/000","002/013/001",1),
    ("centerline_guard","000/000/000","020/141/020",2),
    ("checking_palm","000/010/000","000/010/010",1),
    ("left_cross_punch","000/230/000","000/000/000",2),
    ("right_cross_punch","000/032/000","000/000/000",2),
    ("high_chop","040/000/000","000/000/000",2),
):
    a=starters[key]
    assert (a["attack_grid"],a["defense_grid"],int(a["cost"]))==(atk,df,cost)
    result=evaluate_pattern(abilities,key+"+",cost)
    assert result["attack"]+result["defense"]==sum(grid(atk))+sum(grid(df))+1
for key in ("basic_guard","parry","straight_punch"):
    assert abilities[key]["rarity"]=="common" and abilities[key]["starter_copies"]=="0"
assert evaluate_pattern(abilities,"checking_palm>centerline_guard>high_chop",3)=={
    "attack":5,"defense":12,"spent":3,"moves":3,"upgrades":0,"upgraded_attacks":0}
print("Validated the twelve unique starters, all nine zones, distinct follow-ups and connected chains.")

counts = synergy_counts(abilities)
expected = (19,46,19,32,47,32,18,46,18)
assert tuple(counts[z]["used"] for z in ZONES) == expected
assert tuple(counts[z]["given"] for z in ZONES) == expected
# Four hybrid corner stances extend the catalogue without breaking reciprocity.
corners = {"swallow_wing_stance": ("TL", "BL", "common", 2),
           "mantis_hook_stance": ("TR", "TL", "uncommon", 2),
           "coiled_leopard_stance": ("BL", "BR", "uncommon", 2),
           "black_tortoise_stance": ("BR", "TR", "rare", 3)}
for id, (corner, affinity, rarity, cost) in corners.items():
    a = abilities[id]
    assert a["category"] == "stance" and a["rarity"] == rarity
    assert int(a["cost"]) == cost and int(a["starter_copies"]) == 0
    assert mask(a["stance_synergy"]) == {corner} and mask(a["affinity"]) == {affinity}
    assert mask(a["stance_attack"]) and mask(a["stance_defense"])
    assert grid(a["attack_grid"]) == grid(a["defense_grid"]) == [0] * 9
    assert a["target_rule"] == "fixed" and not (a["next_synergy"] or a["round_synergy"])
    key = a["upgrade_kind"]
    assert key in {"stance_attack", "stance_defense"}
    assert len(mask(a["upgrade_mask"]) - mask(a[key])) == 1
print("Validated four hybrid corner stances and one new affinity/output in each corner.")

# Uncommon pure stances exceed common pure stances by exactly one
# bonus zone; hybrids retain four combined zones at uncommon rarity.
for a in abilities.values():
    if a["category"] != "stance" or a["rarity"] not in ("common", "uncommon"):
        continue
    attack, defense = mask(a["stance_attack"]), mask(a["stance_defense"])
    uncommon = int(a["rarity"] == "uncommon")
    expected = (3 if defense else 2) + uncommon
    assert len(attack) + len(defense) == expected, a["id"]
    assert int(a["cost"]) == 2
    assert len(mask(a["upgrade_mask"]) - mask(a[a["upgrade_kind"]])) == 1
willow = abilities["willow_root_stance"]
bow = abilities["bow_and_arrow_stance"]
assert mask(willow["stance_defense"]) == {"ML", "MM", "MR", "BM"}
assert mask(bow["stance_attack"]) == {"MM", "MR", "BM"}
assert willow["stance_synergy"] == "BM" and bow["stance_synergy"] == "MM"
assert willow["upgrade_kind"] == "stance_defense" and bow["upgrade_kind"] == "stance_attack"
assert willow["upgrade_mask"] == bow["upgrade_mask"] == "TM"
print("Common-to-uncommon stance bonus progression and retained upgrades verified.")

# Independently execute the new cross-zone combos and a targeted refinement.
for seq, budget, spent, attack in (
    ("jump>left_ridge_hand>straight_punch",4,4,10),
    ("duck>foot_hook>reverse_punch",3,3,8),
    ("left_side_weave>straight_punch>elbow_strike",5,4,10),
    ("spear_hand_return+@MM",2,2,5),
):
    result = evaluate_pattern(abilities,seq,budget)
    assert result["spent"] == spent and result["attack"] == attack, (seq,result)

# Independently audit the common-strike score floor and mean using the
# design-only half-defense rubric, counting a selectable attack once.
def strike_score(a):
    return (sum(grid(a["attack_grid"])) + int(a["target_amount"] or 0)
            + .5 * sum(grid(a["defense_grid"])) + len(mask(a["affinity"]))
            + len(mask(a["next_synergy"])) + 2 * len(mask(a["round_synergy"]))
            - 2 * int(a["cost"]))
strike_scores = {tier: [strike_score(a) for a in abilities.values()
                         if a["category"] == "strike" and a["rarity"] == tier]
                 for tier in ("starter", "common")}
for a in abilities.values():
    if a["rarity"] == "common" and a["category"] == "strike" and a["target_rule"] == "fixed":
        assert strike_score(a) >= 4, a["id"]
assert sum(strike_scores["common"]) / len(strike_scores["common"]) > sum(strike_scores["starter"]) / len(strike_scores["starter"])
print("Common fixed strikes meet the score floor and common strikes average above starters.")

cursed = {i["id"] for i in items.values() if i["cursed"] == "true"}
assert len(cursed) == 5 and {items[i]["slot"] for i in cursed} == set(SLOTS)
ordinary = [i for i in items.values() if i["id"] not in cursed]
for item in items.values():
    assert item["rarity"] in {"common","uncommon","rare"}
    assert int(item["price"]) > 0
    armor = grid(item["armor_grid"])
    assert all(0 <= v <= 2 and (not v or ZONES[i] in SLOTS[item["slot"]]) for i,v in enumerate(armor))
    assert item["armor_mode"] in {"wear","renew"}
    assert item["armor_mode"] != "renew" or item["rarity"] == "rare"
    assert len(mask(item["opening_synergy"])) <= 1
    assert 0 <= int(item["round_heal"]) <= 2
    assert int(item["travel_heal"]) in (0,1)
    if item["id"] in cursed:
        vulnerability = grid(item["vulnerability_grid"])
        assert all(0 <= v <= 2 for v in vulnerability)
        assert -6 <= int(item["max_vitality"]) <= 6
        assert -1 <= int(item["hand_size"]) <= 1
        assert all(-1 <= int(item[k]) <= 2 for k in ("max_energy","regen_energy"))
        assert any(int(item[k]) < 0 for k in ("max_energy","regen_energy","hand_size","max_vitality")) or any(vulnerability)
        assert any(armor)
    else:
        assert not item["vulnerability_grid"] and not item["cursed"]
        assert all(int(item[k]) in (0,1) for k in ("max_energy","regen_energy","hand_size"))
        assert int(item["max_vitality"]) in (0, {"common":2,"uncommon":4,"rare":6}[item["rarity"]])
        if int(item["hand_size"]):
            assert int(item["max_energy"]) == int(item["regen_energy"]) == 0

assert sum(int(i["hand_size"]) for i in ordinary) == 6
assert sum(int(i["max_vitality"]) > 0 for i in ordinary) == 6
# v0.4.84: five regular uncommon designs fill specific catalogue gaps.
new_items = {
    "traveller_satchel_boots": ("boots", 11, "000/000/010", "", "hand_size", 1),
    "reinforced_trousers": ("pants", 14, "000/000/202", "", "max_vitality", 4),
    "herbalist_gloves": ("gloves", 11, "000/101/000", "ML", "travel_heal", 1),
    "mountain_jacket": ("chest", 14, "202/010/000", "TL", None, 0),
    "serenity_circlet": ("helmet", 12, "010/000/000", "MM", "round_heal", 1),
}
for item_id, (slot, price, armor, synergy, bonus, amount) in new_items.items():
    item = items[item_id]
    assert item["slot"] == slot and item["rarity"] == "uncommon" and not item["cursed"]
    assert int(item["price"]) == price and item["armor_grid"] == armor and item["armor_mode"] == "wear"
    assert item["opening_synergy"] == synergy
    for field in ("hand_size", "max_vitality", "travel_heal", "round_heal", "max_energy", "regen_energy"):
        assert int(item[field]) == (amount if field == bonus else 0)
assert Counter(item["rarity"] for item in ordinary) == {"common": 10, "uncommon": 11, "rare": 11}
assert set.union(*(mask(item["opening_synergy"]) for item in ordinary)) == set(ZONES)
assert all(max(grid(item["armor_grid"])[zone] for item in ordinary) == 2 for zone in range(9))
assert all(sum(item["slot"] == slot and item["rarity"] == "uncommon" for item in ordinary) >= 2 for slot in SLOTS)
print("Five new uncommon items, all nine ordinary opening synergies and 2 armor in every zone verified.")

curse_roads = [r for r in encounters.values() if not r["ambush_only"] and "cursed_item:1" in r["win_or_a_effects"].split(";")]
assert {r["chapter"] for r in curse_roads} == {"1","2","3"} and len(curse_roads) == 3
for r in curse_roads:
    cost = {"plundered_grave": 2, "forsaken_shrine": 3, "forgotten_battlefield": 3}[r["id"]]
    assert not r["option_a_min_face"] and not r["option_a_max_face"] and r["option_a_cost"] == "0"
    assert r["win_or_a_effects"].split(";") == [f"face:-{cost}", "cursed_item:1"]
    assert r["kind"] == "event" and r["option_b_effects"] == "face:1"
    assert r["option_b_label"] and r["option_a_points"] == "1" and r["option_b_points"] == "2"
    assert not any(r[k] for k in ("option_b_min_face","option_b_max_face","option_b_max_gold","forced_min_face","forced_max_face","forced_min_gold"))
assert all(not any(fx == "item:"+i for i in cursed) for r in encounters.values() for col in ("win_or_a_effects","loss_effects","option_b_effects") for fx in r[col].split(";"))
assert mask(items["hollow_cuirass"]["opening_synergy"]) == {"TL"}
assert {i["id"] for i in items.values() if "TL" in mask(i["opening_synergy"])} == {"hollow_cuirass", "mountain_jacket"}
ambushes = [r for r in encounters.values() if r["ambush_only"]]
assert len(ambushes) == 6
for ch, patrol in enumerate(("patrol_village","patrol_county","patrol_provincial"), 1):
    baseline = encounters[patrol]
    max_attack = max(evaluate_pattern(abilities,p,int(baseline["enemy_energy"]))["attack"] for p in baseline["opponent_patterns"].split(";"))
    for kind in ("ghost","officials"):
        r = encounters[f"curse_{kind}_{ch}"]
        assert r["ambush_only"] == "true" and r["chapter"] == str(ch)
        assert r["fight_type"] == "lethal" and r["win_or_a_effects"] == "cursed_item:1"
        assert int(r["vitality"]) <= int(baseline["vitality"])
        assert r["round_limit"] == baseline["round_limit"] and r["enemy_energy"] == baseline["enemy_energy"]
        for pattern in r["opponent_patterns"].split(";"):
            stats = evaluate_pattern(abilities,pattern,int(r["enemy_energy"]))
            assert stats["attack"] <= max_attack, (r["id"], pattern, stats)
            if kind == "ghost":
                assert stats["defense"] == 0
                assert all(abilities[move.removesuffix("+")]["category"] == "strike" for move in pattern.split(">"))
print("Validated five cursed items, three looting encounters and six chapter-scaled ambushes.")

# Reputation-triggered encounters include noncombat alternatives. These
# requirements are independent of the existing inclusive forced bounds.
fame = {r["id"] for r in encounters.values() if r["forced_min_face"] == "7"}
wealth = {r["id"] for r in encounters.values() if r["forced_min_gold"] == "8"}
assert fame == {"bandits_village"}
assert wealth == {"bandits_county", "bandits_provincial", "wayside_robbers"}
assert not fame & wealth
rain = encounters["rain_on_the_stone_road"]
assert rain["forced_min_gold"] == "11"
assert not rain["forced_min_face"] and not rain["forced_max_face"]
assert rain["kind"] == "combat" and rain["option_a_cost"] == "0" and not rain["option_b_label"]
bandits = fame | wealth
assert (encounters["the_disputed_challenge"]["option_a_points"], encounters["the_disputed_challenge"]["option_b_points"]) == ("3", "1")
assert (encounters["gift_jacket"]["option_b_points"], encounters["gift_jacket"]["option_b_effects"]) == ("1", "heal:1")
assert items["crane_gloves"]["round_heal"] == "1"
assert items["phoenix_robe"]["round_heal"] == "2"
assert (encounters["the_lost_scroll"]["option_a_points"], encounters["the_lost_scroll"]["option_b_points"]) == ("1", "2")
officials = {r["id"] for r in encounters.values() if r["forced_max_face"] == "3"}
assert bandits == {"bandits_village", "bandits_county", "bandits_provincial", "wayside_robbers"}
assert officials == {"patrol_village", "patrol_county", "patrol_provincial", "roadside_sparrer"}
for row in encounters.values():
    if row["option_b_max_gold"]:
        assert row["option_b_label"] and int(row["option_b_max_gold"]) >= int(row["option_b_cost"]) >= 0
    if row["id"] in bandits:
        assert (row["option_b_max_face"], row["option_b_max_gold"], row["option_b_cost"],
                row["option_b_effects"], row["option_b_points"]) == (("5", "5", "0", "heal:2", "1") if row["id"] == "bandits_county" else ("6", "2", "0", "heal:2", "1"))
        assert not row["option_b_min_face"]
    elif row["id"] in officials:
        assert (row["option_b_max_face"], row["option_b_max_gold"], row["option_b_cost"],
                row["option_b_effects"], row["option_b_points"]) == ("3", "", "3", "face:-1;heal:1", "2")
        assert not row["option_b_min_face"]
        assert row["option_b_description"] == "The guards look the other way while you pass by."
    if row["opponent_yields"]:
        assert row["opponent_yields"] == "true" and row["kind"] == "combat" and row["fight_type"] == "lethal" and row["knockout_only"] in ("", "false")
    if row["chapter"] == "final":
        assert not row["option_b_label"]
        assert (row["fight_type"], row["round_limit"], row["knockout_only"]) == ("duel", "8", "false")

assert {r["id"] for r in encounters.values() if r["opponent_yields"] == "true"} == {"roadside_cutpurse"}

# A global flawless bonus can exceed the regular three-point cap. Verify
# that the boss is still worth more than any 48 non-final encounters,
# even when every fight and optional objective is won perfectly.
def maximum_points(row):
    a = int(row["option_a_points"])
    if row["kind"] == "combat":
        a = min(3, a + bool(row["objective"])) + 1
        if row["mercy"]:
            a = max(a, 4)
    return max(a, int(row["option_b_points"] or 0))
maximum_regular = sum(sorted((maximum_points(r) for r in encounters.values() if r["chapter"] != "final"), reverse=True)[:48])
boss_points = {int(r["option_a_points"]) for r in encounters.values() if r["chapter"] == "final"}
assert boss_points == {200}
# At most 4 points per non-final encounter including a flawless bonus,
# even without assuming that selected encounters never repeat.
assert maximum_regular <= 48 * 4 < min(boss_points), maximum_regular

# Risk/reward policy audited for every selectable option. Deliberate exceptions
# reward giving up income, public sacrifice, costly training or patronage.
score_exceptions = {
    ("the_unclaimed_purse", "a"): 3, ("the_disputed_challenge", "a"): 3,
    ("village_service", "a"): 3, ("redemption_road", "a"): 3,
    ("the_forgotten_master", "a"): 3, ("the_scroll_of_nine_gates", "a"): 3,
    ("gift_thunderstep", "a"): 3, ("gift_phoenix", "a"): 3,
    ("gift_of_breath", "a"): 2, ("gift_circlet", "a"): 2,
    ("gift_river_dragon", "a"): 2,
}
for row in encounters.values():
    for option in ("a", "b"):
        if not row[f"option_{option}_label"]:
            continue
        actual = int(row[f"option_{option}_points"])
        if row["kind"] == "combat" and option == "a":
            expected = 1 if row["ambush_only"] else 200 if row["chapter"] == "final" else (
                2 if row["fight_type"] == "practice" or row["mercy"] == "true" else 3)
        else:
            effects = row["win_or_a_effects" if option == "a" else "option_b_effects"]
            face = sum(int(fx.split(":")[1]) for fx in effects.split(";") if fx.startswith("face:"))
            cost = int(row[f"option_{option}_cost"] or 0)
            expected = score_exceptions.get((row["id"], option), 2 if cost > 0 or face > 0 else 1)
        assert actual == expected, (row["id"], option, actual, expected)
print("Risk/reward VP policy validated for every encounter choice, including the final challenge.")

# A voluntary contest or bandit victory builds reputation. Official challenges
# award Face through mercy instead; existing final-master prestige is higher.
for row in encounters.values():
    if row["kind"] != "combat" or row["fight_type"] not in ("duel", "lethal"):
        continue
    effects = row["win_or_a_effects"].split(";")
    face = sum(int(fx.split(":")[1]) for fx in effects if fx.startswith("face:"))
    expected = 0 if row["mercy"] == "true" or row["ambush_only"] else 3 if row["chapter"] == "final" else 1
    assert face == expected, (row["id"], face, expected)
    if expected:
        # The win's reputation must be available when optional training opens.
        face_index = next(i for i, fx in enumerate(effects) if fx.startswith("face:"))
        assert all(not fx.startswith(("learn:", "learn_named:", "learn_special:", "upgrade:", "replace:", "remove:"))
                   for fx in effects[:face_index]), row["id"]
print("Duel/lethal victory Face policy validated across the full encounter catalogue.")


# A free shop with no alternative reward should open directly; meaningful
# noncombat alternatives (perform, proofread, exchange stories) remain.
for id in ("the_traveling_merchant", "the_covered_bazaar"):
    row=encounters[id]
    assert row["kind"]=="shop" and row["option_a_cost"]=="0"
    assert not row["option_a_min_face"] and not row["option_a_max_face"]
    assert not row["option_b_label"] and not row["option_b_effects"]
for id in ("market_day","the_careful_scribe","the_imperial_market","the_jade_pavilion"):
    assert encounters[id]["option_b_label"] and encounters[id]["option_b_effects"]

gifts = fights = patterns = 0
types = {"practice":0,"duel":0,"lethal":0}
mercy = 0
for row in encounters.values():
    assert (int(row["option_a_points"]) == 200 if row["chapter"] == "final" else 1 <= int(row["option_a_points"]) <= 3)
    if row["option_b_label"]:
        assert 1 <= int(row["option_b_points"]) <= 3
    if row["kind"] == "combat":
        assert row["fight_type"] in types and row["style"]
        types[row["fight_type"]] += 1
        if row["mercy"]:
            assert row["fight_type"] == ("lethal" if row["id"] in {"patrol_county","patrol_provincial"} else "duel") and row["forced_max_face"] == "3"
            mercy += 1
        assert row["objective"] in ("","swift","no_rare","three_rows","chain")
    else:
        assert not (row["fight_type"] or row["mercy"] or row["objective"])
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
        stats = evaluate_pattern(abilities, pattern, energy)
        if row["chapter"] in {"2","3"}:
            assert energy == (7 if row["chapter"] == "2" else 8)
            if not row["id"].startswith("curse_ghost_"):
                assert stats["spent"] >= (5 if row["chapter"] == "2" else 6), row["id"]
            assert stats["upgraded_attacks"] >= (1 if row["chapter"] == "2" else 2), row["id"]
        patterns += 1
print(f"Validated {len(abilities)} abilities, {len(items)} items, "
      f"{len(encounters)} encounters, {gifts} costly fixed gifts, "
      f"{fights} fights and {patterns} legal enemy patterns.")

assert types == {"practice":10,"duel":39,"lethal":13} and mercy==4
print("Fight categories:",types,"mercy encounters:",mercy)

# Also check artwork on development machines without a Go toolchain. Keep the
# Go integration checks as the authoritative check of embedded artwork.
art_root = ROOT.parent / "web" / "art"
for group, ids in (("abilities", abilities), ("items", items),
                   ("encounters", [i for i,r in encounters.items() if not r["ambush_only"]]), ("ui", ("face", "gold", "heart", "laurel", "journey"))):
    for id in ids:
        path = art_root / group / (id + ".webp")
        assert path.is_file(), f"Missing {group} artwork for {id}"
        with path.open("rb") as f:
            header = f.read(12)
        assert header[:4] == b"RIFF" and header[8:12] == b"WEBP", f"Invalid WebP artwork: {path}"
print(f"Validated {len(abilities) + len(items) + sum(not r["ambush_only"] for r in encounters.values()) + 5} artwork files.")


# Locale flags are small local images; no emoji font or external service.
flag_ids = ("en", "zh-cn", "ja", "ko", "es", "de", "it", "nb", "fr")
flag_assets = [(art_root / "ui" / f"language-{code}.webp").read_bytes() for code in flag_ids]
assert all(asset[:4] == b"RIFF" and asset[8:12] == b"WEBP" for asset in flag_assets)
assert len(set(flag_assets)) == len(flag_ids)
print("Validated nine distinct language flags.")

# The social card is JPEG for compatibility with link-preview clients.
# Its full dimensions and embedded route are also checked by TestSocialPreview.
from html.parser import HTMLParser
class PageMetadata(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = {}
        self.links = {}
    def handle_starttag(self, tag, attrs):
        if tag == "meta":
            attrs = dict(attrs)
            self.tags[attrs.get("property") or attrs.get("name")] = attrs.get("content")
        elif tag == "link":
            attrs = dict(attrs)
            self.links[attrs.get("rel")] = attrs

preview = art_root / "ui" / "social-preview.jpg"
assert preview.read_bytes().startswith(b"\xff\xd8\xff")
meta = PageMetadata()
meta.feed((ROOT.parent / "web" / "index.html").read_text(encoding="utf-8"))
assert meta.tags["og:image"] == meta.tags["twitter:image"] == "https://wander.ymera.com/art/ui/social-preview.jpg"
assert meta.tags["og:image:type"] == "image/jpeg"
assert (meta.tags["og:image:width"], meta.tags["og:image:height"]) == ("1200", "630")
assert meta.tags["og:title"] == "The Wandering Fist"
assert meta.tags["twitter:card"] == "summary_large_image"
assert meta.tags["og:description"]
print("Validated the JPEG social cover and static sharing metadata.")


# Validate favicon dimensions, embedded PNG entries and bookmark image
# without external Python imaging libraries.
import struct
web_root = ROOT.parent / "web"
ico = (web_root / "favicon.ico").read_bytes()
assert ico[:6] == b"\x00\x00\x01\x00\x04\x00"
sizes = set()
for i in range(4):
    width, height, _, _, _, _, length, offset = struct.unpack_from("<BBBBHHII", ico, 6 + i * 16)
    assert width == height
    sizes.add(width)
    png = ico[offset:offset + length]
    assert png.startswith(b"\x89PNG\r\n\x1a\n")
    assert len(png) == length
    assert struct.unpack_from(">II", png, 16) == (width, height)
assert sizes == {16, 32, 48, 64}
apple = (web_root / "apple-touch-icon.png").read_bytes()
assert apple.startswith(b"\x89PNG\r\n\x1a\n")
assert struct.unpack_from(">II", apple, 16) == (180, 180)
assert meta.links["icon"]["href"].startswith("/favicon.ico?v=")
assert meta.links["apple-touch-icon"]["href"].startswith("/apple-touch-icon.png?v=")
print("Validated browser-tab favicon and mobile bookmark icon.")

# Equipment challenge names are encounter-specific rather than borrowed
# from the enemy pattern templates.
expected_reward_opponents = {
    "gift_springstep": "Springstep disciple",
    "gift_silk": "River school student",
    "gift_crane_gloves": "Crane courtyard champion",
    "gift_iron_thread": "Iron thread contender",
    "gift_jade_cuirass": "Jade guardian",
    "gift_crown": "Crown guardian",
    "gift_lightning": "Lightning school adept",
    "gift_woven_cap": "Watchman challenger",
}
for encounter_id, opponent in expected_reward_opponents.items():
    assert encounters[encounter_id]["opponent"] == opponent, encounter_id
print("Verified distinct equipment challenge opponent names.")
