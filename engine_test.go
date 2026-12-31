package main

import (
	"encoding/json"
	"math/rand"
	"os"
	"reflect"
	"strconv"
	"strings"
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
	if len(c.Abilities) != 167 || len(c.Encounters) != 128 || len(c.Items) != 37 {
		t.Fatal("unexpected catalog size")
	}
	s := c.newRun(1)
	if len(s.Deck) != 12 || len(s.Roads) != 3 {
		t.Fatal("invalid start")
	}
}
// v0.3.8 balances base-card incidence, not the frequency of discounts
// in play. A future intentional catalogue change may revise this target.
func TestCatalogueSynergyBalance(t *testing.T) {
	c := testCatalog(t)
	var used, given [9]int
	for _, a := range c.Abilities {
		for i := range zones {
			if a.Affinity.has(i) { used[i]++ }
			if (a.Next | a.Persistent | a.StanceSynergy).has(i) { given[i]++ }
		}
	}
	want := [9]int{19, 46, 19, 32, 47, 32, 18, 46, 18}
	if used != want || given != want {
		t.Fatalf("base synergy incidence changed: used %v, given %v, want %v", used, given, want)
	}
}

// Every offered zone must feed a different other starter when several
// zones are offered. The complete directed graph must also be connected.
func TestStarterSynergyCircle(t *testing.T) {
    c := testCatalog(t)
    s := c.newRun(1)
    starters := map[string]Ability{}
    var used, given Mask
    for _, card := range s.Deck {
        a := c.ability(card)
        if _, exists := starters[a.ID]; exists || a.Starter != 1 || a.Rarity != "starter" {
            t.Fatal("duplicate or nonstarter in new deck", card)
        }
        starters[a.ID] = a
        used |= a.Affinity
        given |= a.Next
    }
    if len(starters) != 12 || used.count() != 9 || given.count() != 9 { t.Fatal("incomplete starter coverage", used, given) }
    for id, a := range starters {
        if a.Next == 0 { t.Fatal("starter has no follow-up", id) }
        var match func(int, map[string]bool) bool
        match = func(z int, assigned map[string]bool) bool {
            if z == len(zones) { return true }
            if !a.Next.has(z) { return match(z+1, assigned) }
            for k,b := range starters {
                if k==id || assigned[k] || !b.Affinity.has(z) { continue }
                assigned[k]=true
                if match(z+1,assigned) { return true }
                delete(assigned,k)
            }
            return false
        }
        if !match(0,map[string]bool{}) { t.Fatal("not enough distinct follow-ups",id) }
        reached := map[string]bool{id:true}
        for {
            before := len(reached)
            for k,b := range starters {
                if reached[k] { continue }
                for j := range reached {
                    if starters[j].Next & b.Affinity != 0 { reached[k]=true; break }
                }
            }
            if len(reached)==before { break }
        }
        if len(reached)!=len(starters) { t.Fatal("disconnected starter",id,reached) }
    }
    for _, id := range []string{"basic_guard","parry","straight_punch"} {
        if a := c.Abilities[id]; a.Starter != 0 || a.Rarity != "common" { t.Fatal("old technique missing or still a starter",id) }
    }
    p := freshTurn()
    p.Energy=3
    for _, id := range []string{"checking_palm","centerline_guard","high_chop"} {
        a:=c.Abilities[id]
        if p.price(a)!=1 { t.Fatal("incorrect starter chain price",id,p.price(a)) }
        if err:=p.play(a,Card{Ability:id},"");err!=nil { t.Fatal(err) }
    }
    if p.Energy!=0 || p.Attack!=(Grid{0,4,0,0,1}) || p.Defense!=(Grid{0,2,0,1,5,1,0,3}) { t.Fatal("incorrect starter chain grids",p) }
}

func TestNewSynergyCombos(t *testing.T) {
	c := testCatalog(t)
	for _, tc := range []struct {
		name string
		budget int
		ids []string
		costs []int
		attack Grid
	}{
		{"high to center", 4, []string{"jump", "left_ridge_hand", "straight_punch"}, []int{3, 0, 1}, Grid{5, 0, 0, 0, 5}},
		{"low to flank", 3, []string{"duck", "foot_hook", "reverse_punch"}, []int{3, 0, 0}, Grid{0, 0, 0, 3, 0, 0, 5}},
		{"persistent center", 5, []string{"left_side_weave", "straight_punch", "elbow_strike"}, []int{3, 1, 0}, Grid{0, 0, 0, 0, 10}},
	} {
		t.Run(tc.name, func(t *testing.T) {
			p := freshTurn()
			p.Energy = tc.budget
			for i, id := range tc.ids {
				a := c.Abilities[id]
				if got := p.price(a); got != tc.costs[i] {
					t.Fatalf("%s costs %d, want %d", id, got, tc.costs[i])
				}
				if err := p.play(a, Card{Ability:id}, ""); err != nil { t.Fatal(err) }
			}
			remaining := tc.budget
			for _, cost := range tc.costs {
				remaining -= cost
			}
			if p.Energy != remaining || p.Attack != tc.attack {
				t.Fatal("unexpected sequence result", p)
			}
		})
	}
	p := freshTurn()
	card := Card{Ability:"spear_hand_return", Upgraded:true}
	a := c.ability(card)
	if err := p.play(a, card, "BL"); err == nil { t.Fatal("invalid target accepted") }
	if err := p.play(a, card, "MM"); err != nil || p.Attack[4] != 5 || p.Energy != 3 {
		t.Fatal("refined target technique did not resolve", p, err)
	}
}

func TestJumpCombo(t *testing.T) {
	c := testCatalog(t)
	p := freshTurn()
	p.Energy = 4
	for _, x := range []struct {
		id, target string
		cost       int
	}{{"jump", "", 3}, {"high_chop", "", 1}, {"somersault_kick", "TM", 0}} {
		a := c.Abilities[x.id]
		if p.price(a) != x.cost {
			t.Fatalf("%s price %d", x.id, p.price(a))
		}
		if e := p.play(a, Card{Ability: x.id}, x.target); e != nil {
			t.Fatal(e)
		}
	}
	if p.Energy != 0 || p.Attack != (Grid{0, 5, 0, 0, 0, 0, 0, 0, 0}) || p.Defense != (Grid{1, 1, 1, 1, 1, 1, 4, 4, 4}) {
		t.Fatalf("wrong combo: %+v", p)
	}
}
func TestMovementEnergyUpgrade(t *testing.T) {
	c := testCatalog(t)
	for _, id := range []string{"jump", "duck"} {
		t.Run(id, func(t *testing.T) {
			base := c.ability(Card{Ability: id})
			card := Card{Ability: id, Upgraded: true}
			improved := c.ability(card)
			if base.Cost != 3 || improved.Cost != 2 || base.UpgradeKind != "cost" || base.UpgradeAmount != -1 {
				t.Fatalf("expected a 3 to 2 energy upgrade, got %d to %d", base.Cost, improved.Cost)
			}
			if improved.Attack != base.Attack || improved.Defense != base.Defense || improved.Affinity != base.Affinity || improved.Next != base.Next || improved.Persistent != base.Persistent {
				t.Fatal("energy upgrade must not change combat grids or synergies")
			}
			turn := freshTurn()
			turn.Energy = 2
			if err := turn.play(base, Card{Ability: id}, ""); err == nil {
				t.Fatal("unupgraded movement was affordable with 2 energy")
			}
			if err := turn.play(improved, card, ""); err != nil || turn.Energy != 0 || turn.Immediate != base.Next || turn.Defense != base.Defense {
				t.Fatal("upgraded movement did not resolve at 2 energy", turn, err)
			}
			turn = freshTurn()
			turn.Immediate = base.Affinity
			turn.Energy = 1
			if err := turn.play(improved, card, ""); err != nil || turn.Energy != 0 || turn.Played[0].Cost != 1 {
				t.Fatal("affinity discount did not stack with upgrade", turn, err)
			}
		})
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
	// Explicitly make two copies; the new starter deck has no duplicates.
	s.Deck[1].Ability = s.Deck[0].Ability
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
	offer := ""
	for _, id := range s.Shop.Offers {
		if c.Abilities[id].Rarity == "common" && c.Abilities[id].LearnFace.allows(s.Face) {
			offer = id
			break
		}
	}
	if offer == "" {
		t.Fatal("no eligible common shop offer")
	}
	a := Action{Choice: "learn", Ability: offer}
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
// Full-fight summaries must reconcile vitality across every round and remain
// stable when the game applies healing, recovery or reward choices afterward.
func TestCombatSummary(t *testing.T) {
	for _, tc := range []struct {
		name                     string
		start, end, current      int
		enemyEnd                 int
		dealt, received          []int
		outcome                  string
		gear, legacyMidFight     bool
		playerOver, enemyOver    int
	}{
		{"proud apprentice screenshot", 20, 11, 11, 0, []int{2, 3, 2, 6}, []int{3, 2, 3, 1}, "Victory", false, true, 0, 0},
		{"overkill and round healing", 12, 9, 9, 0, []int{20}, []int{4}, "Victory", true, false, 0, 7},
		{"double knockout and recovery", 4, 0, 4, 0, []int{18}, []int{7}, "Draw", false, false, 3, 5},
		{"timeout win while injured", 12, 5, 5, 5, []int{2, 2, 2, 2}, []int{1, 2, 2, 2}, "Victory", false, false, 0, 0},
		{"timeout loss", 20, 11, 11, 12, []int{1, 0, 0, 0}, []int{3, 2, 3, 1}, "Defeat", false, false, 0, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			c := testCatalog(t)
			s := c.newRun(1)
			e := c.Encounters["the_proud_apprentice"]
			// This fixture tests lasting duel damage, not practice restoration.
			e.FightType="duel"
			s.Vitality, s.Encounter = tc.start, e.ID
			if tc.gear {
				c.acquire(s, "crane_gloves")
			}
			if err := c.startCombat(s, e); err != nil {
				t.Fatal(err)
			}
			for i := range tc.dealt {
				f := s.Combat
				if f == nil {
					t.Fatal("fight ended early")
				}
				// Set effective attacks directly to isolate resolution from drawing.
				f.Player = Turn{Attack: Grid{tc.dealt[i]}}
				f.Enemy = Turn{Attack: Grid{tc.received[i]}}
				if err := c.endRound(s); err != nil {
					t.Fatal(err)
				}
				if i < len(tc.dealt)-1 {
					if s.Combat == nil || s.LastFight == nil || s.LastFight.Summary != nil {
						t.Fatal("premature final summary")
					}
					if tc.legacyMidFight {
						// Simulate a pre-upgrade save, including its persisted HP.
						s.Combat.StartEnemyVitality = 0
					}
					data, err := json.Marshal(s)
					if err != nil {
						t.Fatal(err)
					}
					var resumed Run
					if err := json.Unmarshal(data, &resumed); err != nil {
						t.Fatal(err)
					}
					s = &resumed
				}
			}
			r := s.LastFight
			if s.Combat != nil || r == nil || r.Summary == nil || r.Round != len(tc.dealt) {
				t.Fatal("missing completed summary")
			}
			healing := 0
			if tc.gear { healing = 1 }
			want := FightSummary{
				PlayerHealing: healing,
				Outcome: tc.outcome, PlayerStartVitality: tc.start, EnemyStartVitality: e.Vitality,
				PlayerVitalityLost: tc.start + healing - tc.end, EnemyVitalityLost: e.Vitality - tc.enemyEnd,
				PlayerOverkill: tc.playerOver, EnemyOverkill: tc.enemyOver,
			}
			if tc.end > 0 && tc.enemyEnd > 0 { want.TimeoutRule = "points" }
			if *r.Summary != want || r.PlayerVitality != tc.end || r.EnemyVitality != tc.enemyEnd || s.Vitality != tc.current {
				t.Fatalf("summary %+v, want %+v; last round %+v, current HP %d", *r.Summary, want, r, s.Vitality)
			}
			if r.PlayerDamage != tc.received[len(tc.received)-1] || r.EnemyDamage != tc.dealt[len(tc.dealt)-1] {
				t.Fatal("last-round statistics were overwritten")
			}
			if s.Log[len(s.Log)-1].Outcome != tc.outcome {
				t.Fatal("summary disagrees with combat result")
			}
			if s.Phase == "reward" {
				if err := c.reward(s, Action{Choice: "skip"}); err != nil {
					t.Fatal(err)
				}
			}
			data, err := json.Marshal(s)
			if err != nil {
				t.Fatal(err)
			}
			var resumed Run
			if err := json.Unmarshal(data, &resumed); err != nil {
				t.Fatal(err)
			}
			if !reflect.DeepEqual(resumed.LastFight, r) {
				t.Fatal("summary not preserved through rewards and save/load")
			}
		})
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
		if e.AmbushOnly { continue }
		for _, choice := range []string{"a", "b"} {
			if choice == "b" && e.BLabel == "" {
				continue
			}
			s := c.newRun(1)
			s.Gold = 100
			req := e.AFace
			if choice == "b" {
				req = e.BFace
				if e.BMaxGold != nil { s.Gold = min(s.Gold, *e.BMaxGold) }
			}
			for face := 0; face <= 10; face++ {
				if req.allows(face) {
					s.Face = face
					break
				}
			}
			s.Roads = []string{id}
			if err := c.encounter(s, id, choice); err != nil {
				t.Fatalf("%s %s: %v", id, choice, err)
			}
			// Lethal combat may end the journey rather than returning to the road.
			for k := 0; k < 30 && s.Phase != "aftermath" && s.Phase != "finished"; k++ {
				var err error
				switch s.Phase {
				case "combat":
					err = c.endRound(s)
				case "reward":
					err = c.reward(s, Action{Choice: "skip"})
				case "shop":
					err = c.shop(s, Action{Choice: "leave"})
				case "mercy":
					err = c.mercy(s, "spare")
				default:
					t.Fatalf("%s %s: unexpected phase %s", id, choice, s.Phase)
				}
				if err != nil {
					t.Fatalf("%s %s: %v", id, choice, err)
				}
			}
			if s.Phase == "finished" {
				// A finished phase is only legitimate here after a lethal death.
				// Verify the terminal state rather than hiding failures by treating
				// every finished phase as a successful encounter resolution.
				if e.Kind != "combat" || e.FightType != "lethal" ||
					s.Outcome != "Death" || s.FinalResult != "Death" ||
					s.Vitality != 0 || s.Stats.CauseOfDeath != e.Name ||
					s.Combat != nil || s.Reward != nil || s.Shop != nil || len(s.Pending) != 0 ||
					len(s.Log) != 1 || s.Log[0].Outcome != "Death" ||
					len(s.EntryPoints) != 1 || s.EntryPoints[0] != 0 ||
					s.LastFight == nil || s.LastFight.Summary == nil || s.LastFight.Summary.Outcome != "Death" {
					t.Fatalf("%s %s: invalid terminal combat state: %+v", id, choice, s)
				}
				continue
			}
			if s.Phase != "aftermath" {
				t.Fatalf("%s %s: stuck encounter in phase %s", id, choice, s.Phase)
			}
		}
	}
}
func TestJourneys(t *testing.T) {
	c := testCatalog(t)
	r := rand.New(rand.NewSource(10))
	lethals:=map[string]Encounter{}
	for id,e:=range c.Encounters {
		if e.FightType=="lethal" { lethals[id]=e;e.FightType="duel";c.Encounters[id]=e }
	}
	for seed := int64(0); seed < 100; seed++ {
		if seed==50 { for id,e:=range lethals { c.Encounters[id]=e } }
		s := c.newRun(seed)
		seen := map[string]bool{}
		for k := 0; k < 3000 && s.Phase != "finished"; k++ {
			var a Action
			switch s.Phase {
			case "travel":
				if len(s.Roads) != 3 {
					t.Fatal("expected three roads")
				}
				offered := map[string]bool{}
				for _, id := range s.Roads {
					if seen[id] || offered[id] {
						t.Fatal("completed road returned or duplicate in current draw")
					}
					offered[id] = true
				}
				ids := append([]string{}, s.Roads...)
				r.Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] })
				a.Type = "skip_road"
				for _, id := range ids {
					if c.roadChoiceAllowed(s, id, "a") {
						seen[id] = true
						a = Action{Type: "encounter", Encounter: id, Choice: "a"}
						break
					}
					if c.roadChoiceAllowed(s, id, "b") {
						seen[id] = true
						a = Action{Type: "encounter", Encounter: id, Choice: "b"}
						break
					}
				}
			case "combat":
				f := s.Combat
				if f.Player.Energy < 0 || f.Player.Energy > f.MaxEnergy || len(f.Stances)>1 { t.Fatal("invalid gear/stance state") }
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
					for _, id := range s.Reward.Offers {
						if c.Abilities[id].LearnFace.allows(s.Face) {
							a.Choice = ""
							a.Ability = id
							break
						}
					}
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
			case "mercy":
				a = Action{Type:"mercy",Choice:"spare"}
			case "shop":
				a = Action{Type: "shop", Choice: "leave"}
				if id:=s.Shop.Item; id!="" && !contains(s.Inventory,id) && s.Gold>=s.price(c.Items[id].Price) {
					a = Action{Type:"shop", Choice:"item", Item:id}
					break
				}
				for _, id := range s.Shop.Offers {
					if c.Abilities[id].LearnFace.allows(s.Face) && !contains(s.Shop.Used, "learn:"+id) && s.Gold >= s.price(map[string]int{"common": 4, "uncommon": 7, "rare": 10}[c.Abilities[id].Rarity]) {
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
			if s.Gold < 0 || s.Face < 0 || s.Face > 10 || s.Vitality < 0 || s.Vitality > c.gear(s).MaxVitality || len(s.Deck) < 8 {
				t.Fatalf("invalid resources %+v", s)
			}
		}
		score,_:=journeyScore(s)
		if s.Phase != "finished" || s.Outcome=="" || len(s.Log)>49 || (s.Outcome!="Death" && len(s.Log)!=49) ||
			(s.Outcome=="Death" && (s.Vitality!=0 || s.Stats.CauseOfDeath=="")) || len(s.EntryPoints)!=len(s.Log) || score>3*encountersPerChapter*4+finalVictoryPoints+1+s.Gold/3+s.Face/2 {
			t.Fatalf("incomplete journey %d %s %d", seed, s.Phase, len(s.Log))
		}
	}
}

// A JSON round trip also tests the persisted undo information.
func undoSnapshot(t *testing.T, s *Run) string {
	t.Helper()
	data, err := json.Marshal(s)
	if err != nil {
		t.Fatal(err)
	}
	return string(data)
}

func TestUndoSequence(t *testing.T) {
	c := testCatalog(t)
	for _, sequence := range []struct {
		hand  []Card
		moves []Action
	}{
		{
			hand: []Card{{ID: 1, Ability: "high_chop"}, {ID: 2, Ability: "somersault_kick"}, {ID: 3, Ability: "jump"}},
			moves: []Action{{Type: "play", Card: 3}, {Type: "play", Card: 1}, {Type: "play", Card: 2, Target: "TM"}},
		},
		{
			hand: []Card{{ID: 1, Ability: "double_palm"}, {ID: 2, Ability: "horse_stance"}, {ID: 3, Ability: "wide_attack", Upgraded: true}, {ID: 4, Ability: "basic_guard"}},
			moves: []Action{{Type: "play", Card: 2}, {Type: "play", Card: 3}, {Type: "play", Card: 1}},
		},
	} {
		s := c.newRun(17)
		s.Phase = "combat"
		s.Combat = &Combat{Round: 1, Hand: sequence.hand, Player: freshTurn(), Enemy: freshTurn()}
		snapshots := []string{undoSnapshot(t, s)}
		for _, move := range sequence.moves {
			if err := c.act(s, move); err != nil {
				t.Fatal(err)
			}
			snapshots = append(snapshots, undoSnapshot(t, s))
		}
		// Reload the save before undoing the sequence.
		var resumed Run
		if err := json.Unmarshal([]byte(snapshots[len(snapshots)-1]), &resumed); err != nil {
			t.Fatal(err)
		}
		for i := len(sequence.moves) - 1; i >= 0; i-- {
			if err := c.act(&resumed, Action{Type: "undo"}); err != nil {
				t.Fatal(err)
			}
			if got := undoSnapshot(t, &resumed); got != snapshots[i] {
				t.Fatalf("undo %d did not exactly restore the prior run state", i)
			}
		}
		if err := c.act(&resumed, Action{Type: "undo"}); err == nil {
			t.Fatal("undo allowed at the start of the round")
		}
		for _, move := range sequence.moves {
			if err := c.act(&resumed, move); err != nil {
				t.Fatal(err)
			}
		}
		if undoSnapshot(t, &resumed) != snapshots[len(snapshots)-1] {
			t.Fatal("replayed sequence differed")
		}
	}
}

func TestBaseHandAndUndoBoundary(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(21)
	if err := c.act(s, Action{Type: "undo"}); err == nil {
		t.Fatal("undo outside combat")
	}
	e := c.Encounters["bridge_toll_bully"]
	if err := c.startCombat(s, e); err != nil {
		t.Fatal(err)
	}
	f := s.Combat
	if len(f.Hand) != handSize || len(f.Draw) != len(s.Deck)-handSize || f.Player.Energy != baseRegenEnergy || f.MaxEnergy != baseMaxEnergy {
		t.Fatal("wrong opening draw")
	}
	for _, card := range f.Hand {
		if a := c.ability(card); a.Cost <= f.Player.Energy && a.TargetRule == "fixed" {
			if err := c.act(s, Action{Type: "play", Card: card.ID}); err != nil {
				t.Fatal(err)
			}
			break
		}
	}
	// Force a nonterminal exchange so the test isolates the round boundary.
	f.Enemy.Attack = Grid{}
	f.Player.Attack = Grid{}
	wantEnergy := min(f.MaxEnergy, f.Player.Energy + f.RegenEnergy)
	if err := c.act(s, Action{Type: "end_round"}); err != nil {
		t.Fatal(err)
	}
	if f.Round != 2 || len(f.Hand) != handSize || f.Player.Energy != wantEnergy {
		t.Fatal("wrong second round")
	}
	seen := map[int]bool{}
	for _, pile := range [][]Card{f.Hand, f.Draw, f.Discard} {
		for _, card := range pile {
			if seen[card.ID] {
				t.Fatal("duplicate card across piles")
			}
			seen[card.ID] = true
		}
	}
	if len(seen) != len(s.Deck) {
		t.Fatal("card lost during reshuffle")
	}
	before := undoSnapshot(t, s)
	if err := c.act(s, Action{Type: "undo"}); err == nil || undoSnapshot(t, s) != before {
		t.Fatal("undo crossed a committed round")
	}
}

func TestUndoLegacySave(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(29)
	s.Phase = "combat"
	card := Card{ID: 1, Ability: "jump"}
	s.Combat = &Combat{Hand: []Card{{ID: 2, Ability: "high_chop"}}, Player: freshTurn()}
	// Old saves have Played entries without a HandIndex.
	if err := s.Combat.Player.play(c.ability(card), card, ""); err != nil {
		t.Fatal(err)
	}
	if err := c.act(s, Action{Type: "undo"}); err != nil {
		t.Fatal(err)
	}
	if len(s.Combat.Hand) != 2 || s.Combat.Hand[1] != card || !reflect.DeepEqual(s.Combat.Player, freshTurn()) {
		t.Fatal("legacy save undo did not restore the card and turn")
	}
}

func TestFaceRequirementParsing(t *testing.T) {
	for _, input := range []map[string]string{
		{"min_face": "-1"}, {"max_face": "11"}, {"min_face": "bad"},
		{"min_face": "6", "max_face": "4"},
	} {
		if _, err := parseFaceRequirement(input, ""); err == nil {
			t.Fatalf("accepted invalid bounds: %v", input)
		}
	}
	req, err := parseFaceRequirement(map[string]string{"max_face": "0"}, "")
	if err != nil || !req.allows(0) || req.allows(1) {
		t.Fatal("explicit zero upper bound not enforced")
	}
	req, err = parseFaceRequirement(map[string]string{"min_face": "3", "max_face": "7"}, "")
	if err != nil || req.allows(2) || !req.allows(3) || !req.allows(7) || req.allows(8) {
		t.Fatal("inclusive interval not enforced")
	}
}

func TestEncounterFaceOptions(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(1)
	s.Face = 4
	s.Gold = 20
	s.Roads = []string{"the_silent_master"}
	before := undoSnapshot(t, s)
	if err := c.act(s, Action{Type: "encounter", Encounter: "the_silent_master", Choice: "a"}); err == nil || undoSnapshot(t, s) != before {
		t.Fatal("locked choice mutated state")
	}
	if !c.affordable(s) {
		t.Fatal("free alternative should be available")
	}
	if err := c.act(s, Action{Type: "encounter", Encounter: "the_silent_master", Choice: "b"}); err != nil {
		t.Fatal(err)
	}
	s = c.newRun(2)
	s.Face = 5
	s.Roads = []string{"the_silent_master"}
	if err := c.act(s, Action{Type: "encounter", Encounter: "the_silent_master", Choice: "a"}); err != nil {
		t.Fatal("minimum boundary should allow option:", err)
	}
	s = c.newRun(3)
	s.Face = 6
	s.Roads = []string{"the_proud_apprentice"}
	if c.affordable(s) {
		t.Fatal("maximum boundary should lock road")
	}
	if err := c.act(s, Action{Type: "skip_road"}); err != nil {
		t.Fatal("no legal road must permit travelling:", err)
	}
}

func TestFaceLearningOnly(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(4)
	s.Face = 6
	s.Gold = 20
	s.Phase = "reward"
	s.Reward = &Reward{Kind: "learn", Offers: []string{"presence_of_the_master"}}
	before := undoSnapshot(t, s)
	if err := c.act(s, Action{Type: "reward", Ability: "presence_of_the_master"}); err == nil || undoSnapshot(t, s) != before {
		t.Fatal("locked learn mutated state")
	}
	s.Face = 7
	if err := c.act(s, Action{Type: "reward", Ability: "presence_of_the_master"}); err != nil {
		t.Fatal(err)
	}
	owned := s.Deck[len(s.Deck)-1]
	s.Face = 0
	s.Phase = "combat"
	s.Combat = &Combat{Hand: []Card{owned}, Player: freshTurn()}
	if err := c.act(s, Action{Type: "play", Card: owned.ID}); err != nil {
		t.Fatal("owned technique must work even after Face changes:", err)
	}
	if err := c.act(s, Action{Type: "undo"}); err != nil {
		t.Fatal(err)
	}
	s.Phase = "shop"
	s.Combat = nil
	s.Shop = &Shop{Offers: []string{"fallen_phoenix"}, Used: []string{}}
	s.Face = 3
	before = undoSnapshot(t, s)
	if err := c.act(s, Action{Type: "shop", Choice: "learn", Ability: "fallen_phoenix"}); err == nil || undoSnapshot(t, s) != before {
		t.Fatal("locked purchase mutated state")
	}
	s.Face = 2
	if err := c.act(s, Action{Type: "shop", Choice: "learn", Ability: "fallen_phoenix"}); err != nil {
		t.Fatal(err)
	}
	owned = s.Deck[len(s.Deck)-1]
	s.Face = 10
	s.Phase = "combat"
	s.Combat = &Combat{Hand: []Card{owned}, Player: freshTurn()}
	if err := c.act(s, Action{Type: "play", Card: owned.ID}); err != nil {
		t.Fatal("low-Face acquisition must remain usable at high Face:", err)
	}
}

func TestTravelRecoveryAndLegacyLength(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(5)
	s.Vitality = 10
	s.Phase = "aftermath"
	if err := c.next(s); err != nil || s.Vitality != 10 || s.Step != 1 || s.Chapter != 1 {
		t.Fatal("unexpected automatic vitality on road")
	}
	c.acquire(s, "pilgrim_boots")
	s.Phase = "aftermath"
	if err := c.next(s); err != nil || s.Vitality != 11 {
		t.Fatal("expected equipment travel healing")
	}
	s.Phase = "aftermath"
	s.Vitality = 20
	if err := c.next(s); err != nil || s.Vitality != 20 {
		t.Fatal("travel recovery must cap at max vitality")
	}
	s.Step = encountersPerChapter - 1
	s.Phase = "aftermath"
	s.Vitality = 10
	if err := c.next(s); err != nil || s.Chapter != 2 || s.Step != 0 || s.Vitality != 15 {
		t.Fatal("expected travel recovery and existing chapter bonus")
	}
	s.Chapter = 4
	s.Phase = "aftermath"
	s.FinalResult = "Victory"
	s.Vitality = 10
	if err := c.next(s); err != nil || s.Phase != "finished" || s.Vitality != 10 {
		t.Fatal("no travel recovery after final challenge")
	}
	old := c.newRun(6)
	old.ChapterLength = 0
	old.Step = 3
	old.Phase = "aftermath"
	if err := c.next(old); err != nil || old.Chapter != 2 {
		t.Fatal("legacy journey length should remain four")
	}
}

func TestStancesInOpeningHand(t *testing.T) {
	c := testCatalog(t)
	e := c.Encounters["bridge_toll_bully"]
	var stances []string
	for _, id := range c.AbilityOrder {
		if c.Abilities[id].Category == "stance" {
			stances = append(stances, id)
		}
	}
	if len(stances) == 0 {
		t.Fatal("no stances in catalogue")
	}
	// Exercise opening-hand capacity, every available design, and more
	// instances than designs without hard-coding the catalogue size.
	for _, n := range []int{0, 1, 3, handSize, handSize + 1, len(stances), len(stances) + 2} {
		for seed := int64(0); seed < 12; seed++ {
			s := c.newRun(seed)
			// Include all stance designs, upgraded copies, and duplicate instances.
			for i := 0; i < n; i++ {
				s.add(stances[i%len(stances)])
				if i%2 == 0 {
					s.Deck[len(s.Deck)-1].Upgraded = true
				}
			}
			deck := append([]Card{}, s.Deck...)
			if err := c.startCombat(s, e); err != nil {
				t.Fatal(err)
			}
			f := s.Combat
			if len(f.Hand) != max(handSize, n) || len(f.Draw) != len(deck)-len(f.Hand) || len(f.Discard) != 0 {
				t.Fatalf("seed %d, %d stances: wrong opening hand or piles", seed, n)
			}
			if f.Player.StanceSynergy != 0 || f.Player.StanceAttack != 0 || f.Player.StanceDefense != 0 || len(f.Stances) != 0 {
				t.Fatal("drawing a stance must not activate it")
			}
			// The hand contains every stance instance, with upgrade flags intact.
			checkPiles := func() {
				t.Helper()
				seen := map[int]Card{}
				for _, pile := range [][]Card{f.Hand, f.Draw, f.Discard} {
					for _, card := range pile {
						if _, exists := seen[card.ID]; exists {
							t.Fatal("duplicate card instance")
						}
						seen[card.ID] = card
					}
				}
				if len(seen) != len(deck) || !reflect.DeepEqual(s.Deck, deck) {
					t.Fatal("card lost or permanent deck changed")
				}
				for _, card := range deck {
					if got, ok := seen[card.ID]; !ok || got != card {
						t.Fatal("card instance changed", card)
					}
				}
			}
			for i, card := range f.Hand {
				if (c.ability(card).Category == "stance") != (i < n) {
					t.Fatal("all stances must be at the front of the opening hand", n, seed)
				}
			}
			checkPiles()
			// Leave all cards unplayed. Round two must first consume the
			// existing draw pile, and draw only the normal hand size even with extra stances.
			remaining := append([]Card{}, f.Draw...)
			f.Enemy.Attack = Grid{}
			if err := c.endRound(s); err != nil {
				t.Fatal(err)
			}
			if f.Round != 2 || len(f.Hand) != handSize {
					t.Fatal("later rounds must use the normal hand size")
			}
			count := min(handSize, len(remaining))
			if !reflect.DeepEqual(f.Hand[:count], remaining[:count]) {
				t.Fatal("later-round draw order changed or discard shuffled too early")
			}
			checkPiles()
		}
	}
}

func TestCombatStances(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(42)
	// A tiny controlled deck: the stance must be absent from the next draw, even after recycling.
	s.Deck = []Card{{ID: 1, Ability: "tiger_prowl_stance"}, {ID: 2, Ability: "wide_attack"}, {ID: 3, Ability: "rooted_horse_stance"}}
	e := c.Encounters["bridge_toll_bully"]
	s.Encounter = e.ID
	if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
	f := s.Combat
	// Isolate the stance sequence with a five-energy reserve.
	f.MaxEnergy, f.RoundStartEnergy, f.Player.Energy = 5, 5, 5
	before := undoSnapshot(t, s)
	if err := c.play(s, 1, ""); err != nil { t.Fatal(err) }
	if f.Player.effectiveAttack() != (Grid{}) || f.Player.price(c.Abilities["wide_attack"]) != 1 {
		t.Fatal("stance generated an attack or did not discount")
	}
	if err := c.undo(s); err != nil || undoSnapshot(t, s) != before { t.Fatal("stance undo failed", err) }
	if err := c.play(s, 1, ""); err != nil { t.Fatal(err) }
	if err := c.play(s, 2, ""); err != nil { t.Fatal(err) }
	if f.Player.effectiveAttack() != (Grid{0,0,0,3,0,3}) { t.Fatal("attack bonus missing", f.Player.effectiveAttack()) }
	if err := c.play(s, 3, ""); err != nil { t.Fatal(err) }
	if f.Player.effectiveDefense() != (Grid{}) || f.Player.effectiveAttack() != (Grid{0,0,0,2,0,2}) { t.Fatal("replacement stance bonuses incorrect") }
	// Resolve with the enemy unable to harm the player, and plenty of vitality to survive.
	f.Enemy.Attack = Grid{}
	f.EnemyVitality = 100
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if len(f.Stances) != 1 || f.Stances[0].ID != 3 || len(f.SpentStances) != 1 || f.SpentStances[0].ID != 1 || len(f.Hand) != 1 || f.Hand[0].ID != 2 || len(f.Draw) != 0 || len(f.Discard) != 0 {
		t.Fatal("active stances incorrectly returned to draw cycle")
	}
	if f.Player.price(c.Abilities["wide_attack"]) != 1 || f.Player.effectiveAttack() != (Grid{}) ||
		f.Player.effectiveDefense() != (Grid{}) || !f.Player.StanceDefense.has(7) { t.Fatal("stance did not survive round transition") }
	before = undoSnapshot(t, s)
	if err := c.play(s, 2, ""); err != nil { t.Fatal(err) }
	if err := c.undo(s); err != nil || undoSnapshot(t, s) != before { t.Fatal("undo lost committed stances") }
	if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
	if len(s.Combat.Hand) != 3 || len(s.Combat.Stances) != 0 || s.Combat.Player.StanceSynergy != 0 { t.Fatal("stances did not reset") }
	// Replaying the same stance does not stack bonuses.
	p := freshTurn()
	a := c.Abilities["tiger_prowl_stance"]
	p.Attack[3] = 2
	p.applyStance(a)
	p.applyStance(a)
	if p.effectiveAttack()[3] != 3 || p.price(c.Abilities["wide_attack"]) != 1 {
		t.Fatal("duplicate stance stacked")
	}
	if a.upgraded().StanceAttack.count() != a.StanceAttack.count()+1 { t.Fatal("stance upgrade missing") }
}

// Hybrid stances cover only one corner each and both conditional bonus masks.
func TestHybridCornerStances(t *testing.T) {
	c := testCatalog(t)
	cases := []struct{id, rarity, corner, affinity string; energy int}{
		{"swallow_wing_stance","common","TL","BL",2},
		{"mantis_hook_stance","uncommon","TR","TL",2},
		{"coiled_leopard_stance","uncommon","BL","BR",2},
		{"black_tortoise_stance","rare","BR","TR",3},
	}
	var corners Mask
	for _,tc := range cases {
		a := c.Abilities[tc.id]
		t.Run(tc.id,func(t *testing.T) {
			if a.Category!="stance" || a.Rarity!=tc.rarity || a.Starter!=0 || a.Cost!=tc.energy ||
				a.StanceSynergy != Mask(1<<zone(tc.corner)) || a.Affinity!=Mask(1<<zone(tc.affinity)) ||
				a.StanceAttack==0 || a.StanceDefense==0 {
				t.Fatal("wrong hybrid stance identity",a)
			}
			p := freshTurn()
			p.Armor = Grid{1,1,1,1,1,1,1,1,1}
			if err:=p.play(a,Card{ID:1,Ability:a.ID},"");err!=nil { t.Fatal(err) }
			if p.Energy!=energy-a.Cost || p.effectiveAttack()!=(Grid{}) || p.effectiveDefense()!=p.Armor ||
				!p.History.has(zone(tc.corner)) || p.price(Ability{Cost:1,Affinity:a.StanceSynergy})!=0 {
				t.Fatal("stance generated damage/defense or missed its corner discount",p)
			}
			for i:=range p.Attack { p.Attack[i]=2; p.Defense[i]=2 }
			wantAttack,wantDefense:=p.Attack,p.Defense.add(p.Armor)
			for i:=range wantAttack {
				if a.StanceAttack.has(i) { wantAttack[i]++ }
				if a.StanceDefense.has(i) { wantDefense[i]++ }
			}
			p.applyStance(a) // does not stack with itself
			if p.effectiveAttack()!=wantAttack || p.effectiveDefense()!=wantDefense {
				t.Fatal("hybrid stance missed or stacked bonuses")
			}
			u:=a.upgraded()
			if (u.StanceAttack.count()+u.StanceDefense.count())!=(a.StanceAttack.count()+a.StanceDefense.count()+1) ||
				u.StanceSynergy!=a.StanceSynergy || u.Cost!=a.Cost {
				t.Fatal("incorrect hybrid stance upgrade")
			}
			p.applyStance(c.Abilities["rooted_horse_stance"])
			if p.StanceAttack!=0 || p.StanceSynergy!=c.Abilities["rooted_horse_stance"].StanceSynergy {
				t.Fatal("new stance did not replace hybrid masks")
			}
		})
		corners |= a.StanceSynergy
	}
	if corners!=Mask(1<<0|1<<2|1<<6|1<<8) { t.Fatal("missing corner synergy",corners) }

	// Exercise both masks across actual play, undo and a committed round.
	s:=c.newRun(42)
	s.Deck=[]Card{{ID:1,Ability:"black_tortoise_stance"},{ID:2,Ability:"right_gate_guard"},{ID:3,Ability:"right_cross_punch"}}
	e:=c.Encounters["bridge_toll_bully"]
	s.Encounter=e.ID
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	f:=s.Combat
	f.MaxEnergy,f.RoundStartEnergy,f.Player.Energy=5,5,5
	before:=undoSnapshot(t,s)
	if err:=c.play(s,1,"");err!=nil { t.Fatal(err) }
	if err:=c.undo(s);err!=nil || undoSnapshot(t,s)!=before { t.Fatal("hybrid undo failed",err) }
	for _,id:=range []int{1,2,3} { if err:=c.play(s,id,"");err!=nil { t.Fatal(err) } }
	if f.Player.effectiveAttack()!=(Grid{0,0,0,0,3,3}) ||
		f.Player.effectiveDefense()!=(Grid{0,0,2,0,2,3,0,0,2}) {
		t.Fatal("hybrid bonuses not applied to technique grids",f.Player)
	}
	f.Enemy.Attack=Grid{}
	f.EnemyVitality=100
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	a:=c.Abilities["black_tortoise_stance"]
	if f.Round!=2 || f.Player.StanceSynergy!=a.StanceSynergy || f.Player.StanceAttack!=a.StanceAttack ||
		f.Player.StanceDefense!=a.StanceDefense || f.Player.effectiveAttack()!=(Grid{}) ||
		f.Player.effectiveDefense()!=(Grid{}) || len(f.Stances)!=1 || len(f.Hand)!=2 {
		t.Fatal("hybrid stance did not persist or returned to hand")
	}
}

func TestForcedRoads(t *testing.T) {
	c := testCatalog(t)
	for _, tc := range []struct { face int; first, second string }{
		{3, "patrol_village", "roadside_sparrer"},
		{7, "bandits_village", "wayside_robbers"},
	} {
		s := c.newRun(1)
		s.Face = tc.face
		s.Roads = []string{tc.first, tc.second, "bridge_toll_bully"}
		if !c.hasForcedRoad(s) || !c.roadChoiceAllowed(s, tc.first, "a") || !c.roadChoiceAllowed(s, tc.second, "a") ||
			c.roadChoiceAllowed(s, "bridge_toll_bully", "a") { t.Fatal("wrong forced road restriction") }
		before := undoSnapshot(t, s)
		if c.act(s, Action{Type: "skip_road"}) == nil ||
			c.act(s, Action{Type: "encounter", Encounter: "bridge_toll_bully", Choice: "a"}) == nil ||
			undoSnapshot(t, s) != before { t.Fatal("forced road bypass") }
		if err := c.encounter(s, tc.second, "a"); err != nil { t.Fatal(err) }
	}
	s := c.newRun(1)
	s.Face = 5
	s.Roads = []string{"patrol_village", "bandits_village", "bridge_toll_bully"}
	if c.hasForcedRoad(s) || !c.roadChoiceAllowed(s, "bridge_toll_bully", "a") { t.Fatal("neutral face forced a road") }
}

func TestFixedEnemyOpeningAndFinalDuel(t *testing.T) {
	c := testCatalog(t)
	for _, id := range []string{"the_master_of_the_nine_gates", "the_unbroken_dragon", "the_keeper_of_still_water"} {
		e := c.Encounters[id]
		if e.KnockoutOnly || e.FightType != "duel" || e.RoundLimit != 8 { t.Fatal("final challenge must be an eight-round duel", id) }
		a, b := c.newRun(1), c.newRun(2)
		for _, s := range []*Run{a,b} {
			s.Chapter = 4
			s.Encounter = e.ID
			if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
		}
		if !reflect.DeepEqual(a.Combat.Enemy, b.Combat.Enemy) || a.Combat.Pattern != 0 { t.Fatal("boss opening changed", id) }
		for _, tc := range []struct {
			name string
			dealt, received, points int
			outcome, rule string
		}{
			// Nine Gates: the player's exact reported 37 vs 6 damage.
			{"clear lead", e.Vitality-7, 6, finalVictoryPoints, "Victory", "points"},
			// More raw damage but a smaller proportion of maximum vitality.
			{"proportional loss", 12, 7, 0, "Defeat", "points"},
			{"equal proportions", e.Vitality/2, 10, 1, "Draw", "points"},
			{"flawless points", 1, 0, finalVictoryPoints+1, "Victory", "points"},
			{"last round knockout", e.Vitality, 1, finalVictoryPoints, "Victory", ""},
			{"double knockout", e.Vitality, 19, 1, "Draw", ""},
			{"player knockout", 0, 19, 0, "Defeat", ""},
		} {
			t.Run(id+"/"+tc.name, func(t *testing.T) {
				s := c.newRun(1)
				s.Chapter, s.Encounter, s.Vitality = 4, e.ID, 19
				if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
				// Commit the last exchange with the requested totals.
				s.Combat.Round = e.RoundLimit
				s.Combat.Player = Turn{Attack: Grid{tc.dealt}}
				s.Combat.Enemy = Turn{Attack: Grid{tc.received}}
				if err := c.endRound(s); err != nil { t.Fatal(err) }
				summary := s.LastFight.Summary
				score,_ := journeyScore(s)
				if s.FinalResult != tc.outcome || summary.Outcome != tc.outcome || summary.TimeoutRule != tc.rule ||
					summary.EnemyVitalityLost != tc.dealt || summary.PlayerVitalityLost != tc.received ||
					s.Log[len(s.Log)-1].Outcome != tc.outcome || score != tc.points {
					t.Fatalf("final challenge: score %d, result %s, summary %+v, want %s/%s/%d", score, s.FinalResult, summary, tc.outcome, tc.rule, tc.points)
				}
				if err := c.next(s); err != nil { t.Fatal(err) }
				if s.Outcome != tc.outcome || s.Phase != "finished" || s.LastFight.Summary.Outcome != s.Outcome {
					t.Fatal("final result changed when continuing from aftermath")
				}
			})
		}
	}
}

func TestLethalTimeoutStillRequiresKnockout(t *testing.T) {
	c := testCatalog(t)
	e := c.Encounters["rain_on_the_stone_road"]
	s := c.newRun(1)
	s.Encounter = e.ID
	if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
	s.Combat.Round = e.RoundLimit
	s.Combat.Player = Turn{Attack: Grid{e.Vitality-1}}
	s.Combat.Enemy = Turn{}
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	score,_ := journeyScore(s)
	if s.LastFight.Summary.Outcome != "Defeat" || s.LastFight.Summary.TimeoutRule != "knockout" ||
		s.Phase != "aftermath" || score != 0 { t.Fatal("lethal timeout must remain a nonfatal defeat", s.LastFight, score) }
}

func TestIndependentTravelPilesAndJustInTimeDraw(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(13)
	for _, id := range s.TravelPile {
		if c.Encounters[id].Chapter != "1" {
			t.Fatal("nonchapter card in chapter pile")
		}
	}
	for _, id := range s.CommonPile {
		if c.Encounters[id].Chapter != "common" {
			t.Fatal("nonshared card in shared pile")
		}
	}
	// Advance chapters without drawing shared cards: their state must not be reset.
	s.CommonPile = []string{"market_day", "the_traveling_merchant"}
	s.CommonDiscard = []string{"mountain_spring"}
	s.Chapter = 2
	c.enterChapter(s)
	shared := append(append([]string{}, s.CommonPile...), s.CommonDiscard...)
	for _, id := range s.Roads {
		if c.Encounters[id].Chapter == "common" { shared = append(shared, id) }
	}
	if len(shared) != 3 || !contains(shared, "market_day") || !contains(shared, "the_traveling_merchant") || !contains(shared, "mountain_spring") {
		t.Fatal("shared deck did not persist")
	}
	pile, discard := []string{"a"}, []string{"b", "c"}
	counter := s.RandomCounter
	if s.drawRoad(&pile, &discard) != "a" || len(discard) != 2 || s.RandomCounter != counter { t.Fatal("premature reshuffling") }
	if got := s.drawRoad(&pile, &discard); (got != "b" && got != "c") || len(discard) != 0 || len(pile) != 1 || s.RandomCounter == counter {
		t.Fatal("failed to recycle only when empty")
	}
}

func TestUpgradedEnemyPatterns(t *testing.T) {
	c := testCatalog(t)
	p, err := c.pattern([]string{"straight_punch+"}, 5)
	if err != nil || p.Attack[4] != 6 || p.Energy != 3 || len(p.Played) != 1 || !p.Played[0].Card.Upgraded {
		t.Fatal("upgraded fixed enemy technique", p, err)
	}
	p, err = c.pattern([]string{"jump+", "high_chop+", "somersault_kick+@TM"}, 4)
	if err != nil || p.Attack[1] != 7 || p.Energy != 1 || len(p.Played) != 3 || p.Played[2].Target != "TM" || !p.Played[2].Card.Upgraded {
		t.Fatal("upgraded and targeted enemy technique", p, err)
	}
	// Every regular mid/late pattern must actually spend the extra budget,
	// and include upgraded attacking techniques, not merely extra capacity.
	for _, e := range c.Encounters {
		if e.Kind != "combat" { continue }
		wantBudget, minSpend, minUpgradedAttacks := 0, 0, 0
		switch e.Chapter {
		case "2": wantBudget, minSpend, minUpgradedAttacks = 7, 5, 1
		case "3": wantBudget, minSpend, minUpgradedAttacks = 8, 6, 2
		}
		// Ghosts deliberately use fewer techniques: no defensive filler,
		// and their attack output must not exceed chapter patrols.
		if e.AmbushOnly && strings.HasPrefix(e.ID,"curse_ghost_") { minSpend=0 }
		if wantBudget > 0 && e.EnemyEnergy != wantBudget {
			t.Fatal("enemy budget", e.ID, e.EnemyEnergy)
		}
		for _, seq := range e.Patterns {
			turn, err := c.pattern(seq, e.EnemyEnergy)
			if err != nil { t.Fatal(e.ID, seq, err) }
			n := 0
			for _, play := range turn.Played {
				if !play.Card.Upgraded { continue }
				if wantBudget == 0 { t.Fatal("early/shared/final pattern unexpectedly upgraded", e.ID) }
				a := c.ability(play.Card)
				for _, v := range a.Attack {
					if v > 0 { n++; break }
				}
				if a.TargetAmount > 0 && a.Attack == (Grid{}) { n++ }
			}
			if n < minUpgradedAttacks || e.EnemyEnergy-turn.Energy < minSpend {
				t.Fatal("underpowered intended pattern", e.ID, seq, turn.Energy, n)
			}
		}
	}
}

func TestMixedLearnRewards(t *testing.T) {
	c := testCatalog(t)
	for _, tc := range []struct {
		fx string
		rarities []string
	}{
		{"learn:rare:3", []string{"rare", "uncommon", "common"}},
		{"learn:uncommon:3", []string{"uncommon", "common", "common"}},
		{"learn:common:3", []string{"common", "common", "common"}},
		{"learn:rare:1", []string{"rare"}},
		{"learn:rare:2", []string{"rare", "uncommon"}},
	} {
		for seed := int64(0); seed < 12; seed++ {
			s := c.newRun(seed)
			if err := c.effects(s, tc.fx); err != nil { t.Fatal(err) }
			if s.Reward == nil || len(s.Reward.Offers) != len(tc.rarities) {
				t.Fatal("wrong reward size", tc.fx, s.Reward)
			}
			seen := map[string]bool{}
			for i, id := range s.Reward.Offers {
				if seen[id] || c.Abilities[id].Rarity != tc.rarities[i] {
					t.Fatal("wrong reward rarities or duplicate offers", tc.fx, s.Reward.Offers)
				}
				seen[id] = true
			}
		}
	}
}

func TestConditionalStanceDefense(t *testing.T) {
	c := testCatalog(t)
	stance := c.Abilities["rooted_horse_stance"]
	p := freshTurn()
	p.applyStance(stance)
	p.Armor[6] = 1
	if p.effectiveDefense() != (Grid{0,0,0,0,0,0,1,0,0}) {
		t.Fatal("armor or stance alone triggered stance bonus", p.effectiveDefense())
	}
	// Two guards in the same zone both provide defense; the stance adds
	// one point total and also applies to defense played before the stance.
	guard := c.Abilities["low_block"]
	if err := p.play(guard,Card{ID:1,Ability:guard.ID},""); err != nil { t.Fatal(err) }
	if p.effectiveDefense() != (Grid{0,0,0,0,0,0,3,3,2}) { t.Fatal(p.effectiveDefense()) }
	if err := p.play(guard,Card{ID:2,Ability:guard.ID},""); err != nil { t.Fatal(err) }
	if p.effectiveDefense() != (Grid{0,0,0,0,0,0,4,5,3}) { t.Fatal(p.effectiveDefense()) }
	p.applyStance(c.Abilities["tiger_prowl_stance"])
	if p.effectiveDefense() != (Grid{0,0,0,0,0,0,3,4,2}) { t.Fatal("old defense bonus survived replacement",p.effectiveDefense()) }
	p.applyStance(stance)
	if p.effectiveDefense() != (Grid{0,0,0,0,0,0,4,5,3}) { t.Fatal("existing defense did not activate stance",p.effectiveDefense()) }
}

func TestThemedTechniqueRewards(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.AbilityOrder {
		a := c.Abilities[id]
		if len(a.Tags)==0 || !reflect.DeepEqual(a.Tags, a.upgraded().Tags) {
			t.Fatal("missing tags or lost tags on refinement", id)
		}
	}
	for _, fx := range []string{
		"learn:common:3:unknown", "learn:common:3:", "learn:common:3:kick|kick",
		"learn:common:3:feint", "learn:starter:3:footwork", "learn:common:3:kick:extra",
	} {
		if c.validateEffect(fx)==nil { t.Fatal("invalid themed effect accepted", fx) }
	}

	// Exercise every themed encounter reward across all Face levels and
	// seeds, including the highest rarity, uniqueness and named themes.
	tested := 0
	for _, e := range c.Encounters {
		for _, effects := range []string{e.AEffects,e.BEffects,e.Loss} {
			for _, fx := range splitEffects(effects) {
				p := strings.Split(fx, ":")
				if len(p)!=4 || (p[0]!="learn" && p[0]!="replace") { continue }
				tested++
				tags, err := parseTechniqueTags(p[3], "|")
				if err!=nil { t.Fatal(err) }
				n, err := strconv.Atoi(p[2])
				if err!=nil { t.Fatal(err) }
				expected := []string{}
				// Independent expectation, not the engine's rewardTiers.
				if p[1]=="rare" && n>0 { expected=append(expected,"rare") }
				if p[1]!="common" && len(expected)<n { expected=append(expected,"uncommon") }
				for len(expected)<n { expected=append(expected,"common") }
				for face:=0; face<=10; face++ {
					for seed:=int64(0); seed<8; seed++ {
						s:=c.newRun(seed)
						s.Face=face
						if err:=c.effects(s,fx);err!=nil { t.Fatal(e.ID,fx,err) }
						if s.Reward==nil || len(s.Reward.Offers)!=n { t.Fatal(e.ID,fx,s.Reward) }
						seen:=map[string]bool{}
						for i,id:=range s.Reward.Offers {
							a:=c.Abilities[id]
							if seen[id] || a.Rarity!=expected[i] || !a.matchesTags(tags) || !a.LearnFace.allows(face) {
								t.Fatal(e.ID,fx,face,id,s.Reward)
							}
							seen[id]=true
						}
					}
				}
			}
		}
	}
	if tested!=30 { t.Fatal("themed encounter count",tested) }
	// Stone Steps through the real road action; the rest alternative and
	// saved rewards keep their normal behaviour. An off-pool card is illegal.
	s:=c.newRun(10)
	s.Roads=[]string{"stone_steps"}
	if err:=c.encounter(s,"stone_steps","a");err!=nil { t.Fatal(err) }
	if s.Phase!="reward" || len(s.Reward.Offers)!=3 { t.Fatal(s.Reward) }
	for _,id:=range s.Reward.Offers {
		if a:=c.Abilities[id]; a.Rarity!="common" || !a.matchesTags([]string{"footwork","kick","sweep"}) {
			t.Fatal("non-footwork Stone Steps reward",id)
		}
	}
	before:=undoSnapshot(t,s)
	if err:=c.reward(s,Action{Ability:"hammer_fist"});err==nil || undoSnapshot(t,s)!=before {
		t.Fatal("accepted unoffered technique")
	}
	id:=s.Reward.Offers[0]
	if err:=c.reward(s,Action{Ability:id});err!=nil || s.Phase!="aftermath" || s.Deck[len(s.Deck)-1].Ability!=id {
		t.Fatal("themed reward did not finish encounter",err)
	}
	s=c.newRun(10)
	s.Roads=[]string{"stone_steps"}
	s.Vitality=10
	if err:=c.encounter(s,"stone_steps","b");err!=nil || s.Phase!="aftermath" || s.Vitality!=14 {
		t.Fatal("Stone Steps rest changed",err,s.Vitality)
	}
	s=c.newRun(11)
	if err:=c.effects(s,"replace:uncommon:3:counter");err!=nil || !s.Reward.ForgetAfter {
		t.Fatal("themed replacement offer",err)
	}
	if err:=c.reward(s,Action{Ability:s.Reward.Offers[0]});err!=nil || s.Reward.Kind!="remove" {
		t.Fatal("themed replacement removal",err)
	}
	// Already-issued (legacy/unfiltered) choices are grandfathered.
	s=c.newRun(12)
	s.Encounter="stone_steps"
	s.Phase="reward"
	s.Reward=&Reward{Kind:"learn",Offers:[]string{"hammer_fist"},Count:1}
	if err:=c.reward(s,Action{Ability:"hammer_fist"});err!=nil {
		t.Fatal("old offered reward rejected",err)
	}
}

// Regression from a player report, with all session identifiers removed.
// Exercise the real save loader and the engine from the exact saved round.
func TestReportedProudApprenticeSave(t *testing.T) {
	c := testCatalog(t)
	data, err := os.ReadFile("tests/fixtures/proud_apprentice_softlock.json")
	if err != nil {
		t.Fatal(err)
	}
	server := &Server{catalog: c, dir: t.TempDir()}
	id := strings.Repeat("b", 64) // synthetic, never a live session
	if err := os.WriteFile(server.dir+"/"+id+".json", data, 0600); err != nil {
		t.Fatal(err)
	}
	run, err := server.read(id)
	if err != nil || run == nil {
		t.Fatalf("read reported save: %v", err)
	}
	f := run.Combat
	if run.Revision != 99 || run.Phase != "combat" || f == nil || f.Round != 2 || f.Player.Energy != 3 || len(f.Hand) != 6 {
		t.Fatal("unexpected loaded round")
	}
	action := func(a Action) {
		t.Helper()
		if err := c.act(run, a); err != nil {
			t.Fatalf("%+v: %v", a, err)
		}
	}
	hand := append([]Card(nil), f.Hand...)
	action(Action{Type: "play", Card: 2})
	if f.Player.Energy != 2 || len(f.Hand) != 5 {
		t.Fatal("legal second-round card did not play")
	}
	action(Action{Type: "undo"})
	if !reflect.DeepEqual(f.Hand, hand) || f.Player.Energy != 3 {
		t.Fatal("undo did not restore the reported hand")
	}
	action(Action{Type: "end_round"})
	if run.Phase != "combat" || run.Combat.Round != 3 || len(run.Combat.Hand) != 6 {
		t.Fatal("could not advance past the reported round")
	}
	for i := 0; i < 4 && run.Phase == "combat"; i++ {
		action(Action{Type: "end_round"})
	}
	for i := 0; i < 4 && run.Phase == "reward"; i++ {
		action(Action{Type: "reward", Choice: "skip"})
	}
	if run.Phase != "aftermath" {
		t.Fatalf("could not resolve reported encounter: %s", run.Phase)
	}
	action(Action{Type: "continue"})
	if run.Phase != "travel" || run.Step != 2 || run.Vitality <= 0 {
		t.Fatal("could not continue the journey")
	}
}

// Common attacks should provide a small improvement over starter attacks,
// on average. This design rubric is not a combat mechanic; it deliberately
// evaluates stances and special setup techniques separately.
func TestCommonStrikeBalance(t *testing.T) {
	c := testCatalog(t)
	score := func(a Ability) int {
		n := 2*a.TargetAmount + 2*a.Affinity.count() + 2*a.Next.count() + 4*a.Persistent.count() - 4*a.Cost
		for i := range zones {
			n += 2*a.Attack[i] + a.Defense[i]
		}
		return n
	}
	totals, counts := map[string]int{}, map[string]int{}
	for _, a := range c.Abilities {
		if a.Category != "strike" || (a.Rarity != "starter" && a.Rarity != "common") {
			continue
		}
		totals[a.Rarity] += score(a)
		counts[a.Rarity]++
		// Crane Beak is a cheap, flexible selectable attack and intentionally
		// has a lower nominal score than straightforward fixed attacks.
		if a.Rarity == "common" && a.TargetRule == "fixed" && score(a) < 8 {
			t.Errorf("common strike %s scores %.1f, below target 4", a.ID, float64(score(a))/2)
		}
	}
	if counts["starter"] == 0 || counts["common"] == 0 ||
		totals["common"]*counts["starter"] <= totals["starter"]*counts["common"] {
		t.Fatalf("common strikes should average above starter strikes: totals %v counts %v", totals, counts)
	}
}

func TestChapterStanceLessons(t *testing.T) {
	c := testCatalog(t)
	for _, tc := range []struct {
		id string
		chapter int
		tiers []string
		face, vitality, gold, points int
	}{
		{"hermit_in_the_cave", 1, []string{"common", "common"}, 5, 11, 12, 2},
		{"the_still_water_master", 2, []string{"uncommon", "common"}, 4, 10, 8, 2},
		{"the_bamboo_dancer", 3, []string{"rare", "uncommon"}, 5, 10, 12, 3},
	} {
		e := c.Encounters[tc.id]
		s := c.newRun(10)
		s.Chapter = tc.chapter
		c.enterChapter(s)
		if e.Chapter != strconv.Itoa(tc.chapter) || (!contains(s.Roads, tc.id) && !contains(s.TravelPile, tc.id)) {
			t.Fatal("missing lesson in chapter pool", tc.id)
		}
		s.Roads = []string{tc.id}
		s.Face, s.Vitality, s.Gold = 4, 10, 12
		if err := c.encounter(s, tc.id, "a"); err != nil {
			t.Fatal(tc.id, err)
		}
		if tc.id == "the_bamboo_dancer" {
			if s.Phase != "combat" || s.Combat == nil || s.Combat.FightType != "duel" || s.Reward != nil {
				t.Fatal("stance duel reward before victory", s.Phase)
			}
			if err := c.resolveFight(s, e, s.Combat, "Victory"); err != nil {
				t.Fatal(err)
			}
		}
		if s.Phase != "reward" || s.Reward == nil || len(s.Reward.Offers) != 2 ||
			s.Reward.Count != 1 || s.Face != tc.face || s.Vitality != tc.vitality ||
			s.Gold != tc.gold || len(s.EntryPoints) != 1 || s.EntryPoints[0] != tc.points {
			t.Fatal(tc.id, "incorrect lesson result", s.Phase, s.Reward, s.Face, s.Vitality, s.Gold, s.EntryPoints)
		}
		if s.Reward.Offers[0] == s.Reward.Offers[1] {
			t.Fatal(tc.id, "duplicate stance")
		}
		for i, id := range s.Reward.Offers {
			a := c.Abilities[id]
			if a.Category != "stance" || a.Rarity != tc.tiers[i] {
				t.Fatal(tc.id, "incorrect stance or rarity", id)
			}
		}
		id := s.Reward.Offers[0]
		size := len(s.Deck)
		if err := c.reward(s, Action{Ability: id}); err != nil || s.Phase != "aftermath" ||
			len(s.Deck) != size+1 || s.Deck[size].Ability != id {
			t.Fatal(tc.id, "failed to learn exactly one stance", err)
		}
	}
	s := c.newRun(10)
	s.Chapter, s.Gold, s.Vitality = 2, 0, 10
	s.Roads = []string{"the_still_water_master"}
	if err := c.encounter(s, s.Roads[0], "b"); err != nil || s.Phase != "aftermath" ||
		s.Vitality != 11 || s.Gold != 0 || s.Reward != nil || len(s.EntryPoints) != 1 || s.EntryPoints[0] != 1 {
		t.Fatal("free river alternative not available", err)
	}
	s = c.newRun(10)
	s.Chapter = 3
	s.Roads = []string{"the_bamboo_dancer"}
	if err := c.encounter(s, s.Roads[0], "a"); err != nil {
		t.Fatal(err)
	}
	if err := c.resolveFight(s, c.Encounters[s.Encounter], s.Combat, "Defeat"); err != nil ||
		s.Reward != nil || s.Phase != "aftermath" || s.Face != 1 {
		t.Fatal("duel loss must not grant a stance", err, s.Reward)
	}
}
