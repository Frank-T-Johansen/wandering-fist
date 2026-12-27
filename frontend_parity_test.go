package main

import (
	"encoding/json"
	"os"
	"os/exec"
	"path/filepath"
	"strconv"
	"strings"
	"testing"
)

// Test-only vectors use the real engine and current CSV catalogue. No
// expected game-rule values are maintained separately in JavaScript.
type parityCard struct {
	Card   Card
	Actual Ability
}

type parityFollowup struct {
	Card          Card
	Before, After int
	Gained, Lost  Mask
}

type parityPlay struct {
	Card      Card
	Cost      int
	Targets   Mask
	Legal     bool
	Followups []parityFollowup
}

type parityTurn struct {
	Name              string
	Player, Enemy     Turn
	Attack, Defense   Grid
	ToPlayer, ToEnemy  Grid
	Plays             []parityPlay
}

type parityRoad struct {
	Face, Gold int
	Roads      []string
	Allowed    [][2]bool
	Affordable bool
}

type parityGear struct {
	Inventory, RefinedItems []string
	Equipped                map[string]string
	Totals                  gearStats
}

type parityArmor struct {
	ItemID string
	Before, After Grid
}

type parityPrice struct {
	Face, Base, Actual int
}

type parityFixture struct {
	Catalog *Catalog
	Cards   []parityCard
	Turns   []parityTurn
	Roads   []parityRoad
	Gear    []parityGear
	Armor   []parityArmor
	Prices  []parityPrice
}

func frontendParityFixture(t *testing.T, c *Catalog) parityFixture {
	t.Helper()
	f := parityFixture{Catalog: c}
	for _, id := range c.AbilityOrder {
		for _, upgraded := range []bool{false, true} {
			card := Card{ID: len(f.Cards) + 1, Ability: id, Upgraded: upgraded}
			f.Cards = append(f.Cards, parityCard{Card: card, Actual: c.ability(card)})
		}
	}

	// Include empty/omitted masks, exhausted energy, history without a
	// discount, overlapping synergies, armor without technique defense, and
	// a stance that applies only wherever a technique has contributed.
	turns := []struct {
		name string
		turn Turn
	}{
		{"opening", Turn{Energy: 3}},
		{"exhausted", Turn{Energy: 0, Immediate: 1 << 4, History: 1 << 4}},
		{"history-only", Turn{Energy: 4, History: 511}},
		{"overlap", Turn{Energy: 4, Immediate: 0b010010010, Persistent: 0b010110000, History: 511, StanceSynergy: 0b010000010}},
		{"stance-and-armor", Turn{Energy: 4, Attack: Grid{0, 2, 0, 1, 0, 4}, Defense: Grid{0, 1, 0, 0, 0, 2}, Armor: Grid{2, 0, 0, 0, 3, 0, 1}, StanceAttack: 511, StanceDefense: 511, StanceSynergy: 1 << 0, History: 1 << 0}},
		{"all-active", Turn{Energy: 0, Immediate: 511, Persistent: 511, StanceSynergy: 511, History: 511}},
		{"mixed", Turn{Energy: 5, Attack: Grid{1, 4, 0, 2, 0, 0, 3}, Defense: Grid{2, 0, 1, 0, 3, 0, 0, 2}, Armor: Grid{0, 1, 0, 0, 2, 0, 0, 1}, Immediate: 0b100100001, Persistent: 0b011000010, History: 511, StanceSynergy: 0b000010100, StanceAttack: 0b100110001, StanceDefense: 0b001010110}},
	}
	enemy := Turn{Attack: Grid{4, 0, 3, 1, 5, 2, 0, 4, 1}, Defense: Grid{1, 2, 3, 0, 4, 1, 2, 0, 1}, Armor: Grid{0, 1, 0, 0, 1}, StanceAttack: 0b000010001, StanceDefense: 0b010010010}
	for index, scenario := range turns {
		p := scenario.turn
		v := parityTurn{Name: scenario.name, Player: p, Enemy: enemy, Attack: p.effectiveAttack(), Defense: p.effectiveDefense()}
		v.ToPlayer, _ = damage(enemy.effectiveAttack(), v.Defense)
		v.ToEnemy, _ = damage(v.Attack, enemy.effectiveDefense())
		for j, source := range f.Cards {
			a := source.Actual
			result := parityPlay{Card: source.Card, Cost: p.price(a), Targets: p.targets(a)}
			target := ""
			if z := result.Targets.first(); z >= 0 && a.TargetRule != "fixed" {
				target = zones[z]
			}
			after := p
			result.Legal = after.play(a, source.Card, target) == nil
			if result.Legal {
				// Sample several different followups after each legal source.
				// The actual Turn.play transition determines the next price
				// and masks, including replacement of an existing stance.
				for _, offset := range []int{1, 17, 73} {
					other := f.Cards[(j+offset+index*11)%len(f.Cards)]
					b := other.Actual
					beforeMask := b.Affinity & (p.Immediate | p.Persistent | p.StanceSynergy)
					afterMask := b.Affinity & (after.Immediate | after.Persistent | after.StanceSynergy)
					result.Followups = append(result.Followups, parityFollowup{
						Card: other.Card, Before: p.price(b), After: after.price(b),
						Gained: afterMask &^ beforeMask, Lost: beforeMask &^ afterMask,
					})
				}
			}
			v.Plays = append(v.Plays, result)
		}
		f.Turns = append(f.Turns, v)
	}

	// Test every face value and every gold value through the highest cost
	// or threshold (plus one). Test each road on its own and with two
	// different forced roads, including simultaneous forced encounters.
	maxGold := 0
	var forced []string
	for _, id := range c.EncounterOrder {
		e := c.Encounters[id]
		maxGold = max(maxGold, max(e.ACost, e.BCost))
		if e.BMaxGold != nil {
			maxGold = max(maxGold, *e.BMaxGold)
		}
		if e.ForcedMinGold != nil {
			maxGold = max(maxGold, *e.ForcedMinGold)
		}
		if e.ForcedFace.defined() || e.ForcedMinGold != nil {
			forced = append(forced, id)
		}
	}
	for n, id := range c.EncounterOrder {
		mixed := []string{id}
		for i := 0; i < len(forced) && len(mixed) < 3; i++ {
			other := forced[(n+i)%len(forced)]
			if !contains(mixed, other) {
				mixed = append(mixed, other)
			}
		}
		for _, roads := range [][]string{{id}, mixed} {
			for face := 0; face <= 10; face++ {
				for gold := 0; gold <= maxGold+1; gold++ {
					s := &Run{Face: face, Gold: gold, Roads: roads}
					v := parityRoad{Face: face, Gold: gold, Roads: roads, Affordable: c.affordable(s)}
					for _, road := range roads {
						v.Allowed = append(v.Allowed, [2]bool{c.roadChoiceAllowed(s, road, "a"), c.roadChoiceAllowed(s, road, "b")})
					}
					f.Roads = append(f.Roads, v)
				}
			}
		}
	}

	// Check armor preview values for every item, including items with no
	// armor. Render totals for empty, single-slot and fully equipped sets.
	for _, id := range c.ItemOrder {
		i := c.Items[id]
		f.Armor = append(f.Armor, parityArmor{ItemID: id, Before: i.Armor, After: refinedArmor(i, true)})
	}
	addGear := func(s *Run) {
		f.Gear = append(f.Gear, parityGear{Inventory: s.Inventory, Equipped: s.Equipped, RefinedItems: s.RefinedItems, Totals: c.gear(s)})
	}
	addGear(&Run{})
	for _, id := range c.ItemOrder {
		i := c.Items[id]
		addGear(&Run{Inventory: c.ItemOrder, Equipped: map[string]string{i.Slot: id}, RefinedItems: []string{id}})
	}
	// Rotate the items in each slot so multiple full outfits cover every
	// bonus, without hardcoding catalogue IDs or generating thousands of HTML pages.
	for n := 0; n < len(c.ItemOrder); n++ {
		worn := make(map[string]string)
		for _, slot := range gearSlots {
			var ids []string
			for _, id := range c.ItemOrder {
				if c.Items[id].Slot == slot {
					ids = append(ids, id)
				}
			}
			if len(ids) > 0 {
				worn[slot] = ids[n%len(ids)]
			}
		}
		addGear(&Run{Inventory: c.ItemOrder, Equipped: worn})
	}
	for face := 0; face <= 10; face++ {
		s := &Run{Face: face}
		for base := 1; base <= maxGold+1; base++ {
			f.Prices = append(f.Prices, parityPrice{Face: face, Base: base, Actual: s.price(base)})
		}
	}
	return f
}

// Node is optional on a deployment host. On a development machine with Go
// and Node installed, this test runs via go test without a server or a seed
// tied to a particular release. Neither saves nor the leaderboard are opened.
func TestFrontendParity(t *testing.T) {
	node, err := exec.LookPath("node")
	if err != nil {
		t.Skip("frontend parity requires Node.js 18+; run go test -run '^TestFrontendParity$' -v on a machine with Go and Node")
	}
	version, err := exec.Command(node, "-p", "process.versions.node.split('.')[0]").Output()
	major, parseErr := strconv.Atoi(strings.TrimSpace(string(version)))
	if err != nil || parseErr != nil || major < 18 {
		t.Skip("frontend parity requires a working Node.js 18+ executable")
	}
	f := frontendParityFixture(t, testCatalog(t))
	// Ensure the catalogue-wide cases cannot silently become empty.
	if len(f.Cards) == 0 || len(f.Turns) == 0 || len(f.Roads) == 0 || len(f.Armor) == 0 {
		t.Fatal("empty frontend parity vectors")
	}
	data, err := json.Marshal(f)
	if err != nil {
		t.Fatal(err)
	}
	path := filepath.Join(t.TempDir(), "parity.json")
	if err := os.WriteFile(path, data, 0600); err != nil {
		t.Fatal(err)
	}
	out, err := exec.Command(node, "tests/frontend-parity.js", path).CombinedOutput()
	if err != nil {
		t.Fatalf("frontend disagrees with Go engine: %v\n%s", err, out)
	}
	t.Logf("%s", out)
}
