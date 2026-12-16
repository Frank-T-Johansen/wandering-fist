package main

import (
	"math/rand"
	"reflect"
	"testing"
)

func testCatalog(t *testing.T) *Catalog {
	t.Helper()
	c, e := loadCatalog()
	if e != nil {
		t.Fatal(e)
	}
	return c
}
func TestCatalog(t *testing.T) {
	c := testCatalog(t)
	if len(c.Abilities) != 114 || len(c.Encounters) != 69 {
		t.Fatal("unexpected catalog size")
	}
	s := c.newRun(1)
	if len(s.Deck) != 12 || len(s.Roads) != 3 {
		t.Fatal("invalid start")
	}
}
func TestJumpCombo(t *testing.T) {
	c := testCatalog(t)
	p := freshTurn()
	for _, x := range []struct {
		id, target string
		cost       int
	}{{"jump", "", 3}, {"high_chop", "", 1}, {"somersault_kick", "TM", 1}} {
		a := c.Abilities[x.id]
		if p.price(a) != x.cost {
			t.Fatalf("%s price %d", x.id, p.price(a))
		}
		if e := p.play(a, Card{Ability: x.id}, x.target); e != nil {
			t.Fatal(e)
		}
	}
	if p.Energy != 0 || p.Attack != (Grid{0, 4, 0, 0, 0, 0, 0, 0, 0}) || p.Defense != (Grid{1, 1, 1, 1, 1, 1, 4, 4, 4}) {
		t.Fatalf("wrong combo: %+v", p)
	}
}
func TestPersistentAndOverlap(t *testing.T) {
	c := testCatalog(t)
	p := freshTurn()
	for _, id := range []string{"horse_stance", "wide_attack", "double_palm"} {
		a := c.Abilities[id]
		if e := p.play(a, Card{Ability: id}, ""); e != nil {
			t.Fatal(e)
		}
	}
	if p.Energy != 3 {
		t.Fatalf("energy %d", p.Energy)
	}
	p.Immediate = p.Persistent
	if p.price(c.Abilities["wide_attack"]) != 0 {
		t.Fatal("bad overlap")
	}
	a := Ability{Cost: 3, Affinity: 1}
	p.Immediate = 1
	p.Persistent = 1
	if p.price(a) != 2 {
		t.Fatal("duplicate discount")
	}
}
func TestHistoryNotDiscount(t *testing.T) {
	c := testCatalog(t)
	p := freshTurn()
	a := c.Abilities["somersault_kick"]
	if p.play(a, Card{}, "TM") == nil {
		t.Fatal("illegal target accepted")
	}
	p.History = 1 << 1
	if p.price(a) != a.Cost {
		t.Fatal("history discounted cost")
	}
	if p.play(a, Card{}, "TM") != nil {
		t.Fatal("legal history target rejected")
	}
}
func TestDamage(t *testing.T) {
	g, n := damage(Grid{3, 0, 0, 0, 1, 0, 0, 4, 0}, Grid{5, 0, 0, 0, 0, 0, 0, 1, 0})
	if n != 4 || g != (Grid{0, 0, 0, 0, 1, 0, 0, 3, 0}) {
		t.Fatalf("%v %d", g, n)
	}
}
func TestUpgradeCopies(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(2)
	a := s.Deck[0]
	b := s.Deck[1]
	if e := c.changeCard(s, "upgrade", a.ID); e != nil {
		t.Fatal(e)
	}
	if !s.Deck[0].Upgraded || s.Deck[1].Upgraded || c.ability(s.Deck[0]).Defense == c.ability(b).Defense {
		t.Fatal("copies not independent")
	}
	if c.changeCard(s, "upgrade", a.ID) == nil {
		t.Fatal("double upgrade")
	}
	for len(s.Deck) > 8 {
		if e := c.changeCard(s, "remove", s.Deck[0].ID); e != nil {
			t.Fatal(e)
		}
	}
	if c.changeCard(s, "remove", s.Deck[0].ID) == nil {
		t.Fatal("removed below 8")
	}
}
func TestShop(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(42)
	s.Gold = 50
	s.Face = 6
	s.Vitality = 10
	if e := c.effects(s, "shop:roadside"); e != nil {
		t.Fatal(e)
	}
	a := Action{Choice: "learn", Ability: s.Shop.Offers[0]}
	if e := c.shop(s, a); e != nil {
		t.Fatal(e)
	}
	if s.Gold != 47 || len(s.Deck) != 13 {
		t.Fatal("purchase/discount")
	}
	if c.shop(s, a) == nil || s.Gold != 47 {
		t.Fatal("duplicate purchase")
	}
	if e := c.shop(s, Action{Choice: "heal"}); e != nil {
		t.Fatal(e)
	}
	if s.Vitality != 16 || s.Gold != 44 {
		t.Fatal("heal")
	}
	if e := c.shop(s, Action{Choice: "upgrade", Card: s.Deck[0].ID}); e != nil {
		t.Fatal(e)
	}
	if e := c.shop(s, Action{Choice: "remove", Card: s.Deck[1].ID}); e != nil {
		t.Fatal(e)
	}
	if e := c.shop(s, Action{Choice: "leave"}); e != nil || s.Phase != "aftermath" {
		t.Fatal("leave shop")
	}
}
func TestRoundOutcome(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(1)
	e := c.Encounters["bridge_toll_bully"]
	s.Encounter = e.ID
	if err := c.startCombat(s, e); err != nil {
		t.Fatal(err)
	}
	s.Vitality = 1
	s.Combat.EnemyVitality = 1
	s.Combat.Player.Attack = Grid{100}
	s.Combat.Enemy.Attack = Grid{100}
	if err := c.endRound(s); err != nil {
		t.Fatal(err)
	}
	if s.Log[0].Outcome != "Draw" || s.Vitality != 6 || s.Combat != nil {
		t.Fatal("draw/recovery failed")
	}
}
func TestDeterministicSeed(t *testing.T) {
	c := testCatalog(t)
	if !reflect.DeepEqual(c.newRun(123), c.newRun(123)) {
		t.Fatal("same seed differed")
	}
}
func TestAllEncounters(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.EncounterOrder {
		e := c.Encounters[id]
		for _, choice := range []string{"a", "b"} {
			if choice == "b" && e.BLabel == "" {
				continue
			}
			s := c.newRun(1)
			s.Gold = 100
			s.Roads = []string{id}
			if err := c.encounter(s, id, choice); err != nil {
				t.Fatalf("%s %s: %v", id, choice, err)
			}
			for k := 0; k < 30 && s.Phase != "aftermath"; k++ {
				switch s.Phase {
				case "combat":
					if err := c.endRound(s); err != nil {
						t.Fatal(err)
					}
				case "reward":
					if err := c.reward(s, Action{Choice: "skip"}); err != nil {
						t.Fatal(err)
					}
				case "shop":
					if err := c.shop(s, Action{Choice: "leave"}); err != nil {
						t.Fatal(err)
					}
				default:
					t.Fatalf("unexpected phase %s", s.Phase)
				}
			}
			if s.Phase != "aftermath" {
				t.Fatalf("stuck encounter %s", id)
			}
		}
	}
}
func TestJourneys(t *testing.T) {
	c := testCatalog(t)
	r := rand.New(rand.NewSource(10))
	for seed := int64(0); seed < 100; seed++ {
		s := c.newRun(seed)
		seen := map[string]bool{}
		for k := 0; k < 500 && s.Phase != "finished"; k++ {
			var a Action
			switch s.Phase {
			case "travel":
				for _, id := range s.Roads {
					if seen[id] {
						t.Fatal("repeated road")
					}
					seen[id] = true
				}
				ids := append([]string{}, s.Roads...)
				r.Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] })
				a.Type = "skip_road"
				for _, id := range ids {
					e := c.Encounters[id]
					if e.ACost <= s.Gold {
						a = Action{Type: "encounter", Encounter: id, Choice: "a"}
						break
					}
					if e.BLabel != "" && e.BCost <= s.Gold {
						a = Action{Type: "encounter", Encounter: id, Choice: "b"}
						break
					}
				}
			case "combat":
				f := s.Combat
				a.Type = "end_round"
				for _, card := range f.Hand {
					ab := c.ability(card)
					if f.Player.price(ab) > f.Player.Energy {
						continue
					}
					target := ""
					if ab.TargetRule != "fixed" {
						i := f.Player.targets(ab).first()
						if i < 0 {
							continue
						}
						target = zones[i]
					}
					a = Action{Type: "play", Card: card.ID, Target: target}
					break
				}
			case "reward":
				a = Action{Type: "reward", Choice: "skip"}
				switch s.Reward.Kind {
				case "learn":
					a.Choice = ""
					a.Ability = s.Reward.Offers[0]
				case "upgrade":
					for _, card := range s.Deck {
						if !card.Upgraded {
							a.Choice = ""
							a.Card = card.ID
							break
						}
					}
				case "remove":
					if len(s.Deck) > 8 {
						a.Choice = ""
						a.Card = s.Deck[0].ID
					}
				}
			case "shop":
				a = Action{Type: "shop", Choice: "leave"}
				for _, id := range s.Shop.Offers {
					if !contains(s.Shop.Used, "learn:"+id) && s.Gold >= s.price(map[string]int{"common": 4, "uncommon": 7, "rare": 10}[c.Abilities[id].Rarity]) {
						a.Choice = "learn"
						a.Ability = id
						break
					}
				}
			case "aftermath":
				a.Type = "continue"
			default:
				t.Fatalf("unexpected phase %s", s.Phase)
			}
			if err := c.act(s, a); err != nil {
				t.Fatalf("seed %d, phase %s: %v", seed, s.Phase, err)
			}
			if s.Gold < 0 || s.Face < 0 || s.Face > 10 || s.Vitality < 0 || s.Vitality > 20 || len(s.Deck) < 8 {
				t.Fatalf("invalid resources %+v", s)
			}
		}
		if s.Phase != "finished" || len(s.Log) != 13 || s.Outcome == "" {
			t.Fatalf("incomplete journey %d %s %d", seed, s.Phase, len(s.Log))
		}
	}
}
