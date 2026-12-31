package main

import (
	"reflect"
	"testing"
)

func TestGearAcquisitionAndEquip(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(7)
	if g := c.gear(s); g.MaxEnergy != 4 || g.RegenEnergy != 3 || g.TravelHeal != 0 { t.Fatal(g) }
	s.Gold = 100
	s.Roads = []string{"gift_of_focus"}
	if err := c.encounter(s,"gift_of_focus","a"); err != nil { t.Fatal(err) }
	if s.Gold != 93 || s.Equipped["gloves"] != "focus_wraps" || !contains(s.Inventory,"focus_wraps") { t.Fatal("fixed gift/cost") }
	c.acquire(s,"lightning_gloves")
	c.acquire(s,"lightning_gloves")
	if len(s.Inventory) != 2 || s.Equipped["gloves"] != "focus_wraps" { t.Fatal("duplicate item or unwanted replacement") }
	if err := c.act(s,Action{Type:"equip",Item:"lightning_gloves"}); err != nil { t.Fatal(err) }
	g := c.gear(s)
	if g.MaxEnergy != 4 || g.RegenEnergy != 4 || !g.RenewingArmor.has(3) { t.Fatal("new equipped stats",g) }
	if c.equip(s,"jade_circlet") == nil { t.Fatal("unowned gear allowed") }
	if err := c.startCombat(s,c.Encounters["bridge_toll_bully"]); err != nil { t.Fatal(err) }
	if c.equip(s,"focus_wraps") == nil { t.Fatal("equipping in combat allowed") }
}

func TestShopEquipment(t *testing.T) {
	c := testCatalog(t)
	for _, profile := range []string{"roadside","town","capital"} {
		s := c.newRun(8)
		s.Gold,s.Face = 100,6
		if err := c.effects(s,"shop:"+profile); err != nil { t.Fatal(err) }
		id := s.Shop.Item
		if id == "" || c.Items[id].ID != id { t.Fatal("missing item",profile) }
		if c.shop(s,Action{Choice:"item",Item:"not_an_offer"}) == nil { t.Fatal("invalid item allowed") }
		a := Action{Choice:"item",Item:id}
		if err := c.shop(s,a); err != nil { t.Fatal(err) }
		if s.Gold != 100-s.price(c.Items[id].Price) || !contains(s.Inventory,id) { t.Fatal("purchase or discount failed") }
		before := undoSnapshot(t,s)
		if c.shop(s,a) == nil || before != undoSnapshot(t,s) { t.Fatal("repeat purchase changed state") }
	}
}

func TestArmorWearAndCombatReset(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(9)
	for _, id := range []string{"pilgrim_boots","cotton_trousers","iron_lotus_helm"} { c.acquire(s,id) }
	e := c.Encounters["bridge_toll_bully"]
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	f := s.Combat
	f.EnemyVitality = 100
	// Helm takes damage but renews; BL fully blocks; BM and BR wear out.
	f.Enemy.Attack = Grid{0,3,0,0,0,0,1,2,2}
	if f.Player.effectiveDefense() != (Grid{0,2,0,0,0,0,1,1,1}) { t.Fatal("missing equipment armor") }
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if f.Last.PlayerDamage != 3 || f.WornArmor != (1<<7|1<<8) { t.Fatal("incorrect damage or wear", f.Last, f.WornArmor) }
	if f.Player.Armor != (Grid{0,2,0,0,0,0,1,0,0}) { t.Fatal("armor did not wear by zone",f.Player.Armor) }
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	if s.Combat.WornArmor != 0 || s.Combat.Player.Armor != (Grid{0,2,0,0,0,0,1,1,1}) { t.Fatal("armor not reset") }
}

func TestEnergyCarryOverAndOpeningSynergy(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(10)
	for _, id := range []string{"focus_wraps","jade_circlet","breathing_vest"} { c.acquire(s,id) }
	s.Deck=[]Card{{ID:1,Ability:"high_chop"},{ID:2,Ability:"straight_punch"}}
	e := c.Encounters["bridge_toll_bully"]
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	f := s.Combat
	if f.MaxEnergy!=6 || f.RegenEnergy!=4 || f.Player.Energy!=4 || f.Player.Persistent!=Mask(1<<1) { t.Fatal("opening energy or synergy") }
	before := undoSnapshot(t,s)
	if err := c.play(s,1,""); err != nil { t.Fatal(err) }
	if f.Player.Energy!=3 { t.Fatal("opening discount") }
	if err := c.undo(s); err != nil || before!=undoSnapshot(t,s) { t.Fatal("undo did not restore opening gear state") }
	f.Enemy.Attack=Grid{}
	f.EnemyVitality=100
	f.Player.Energy=0
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if f.Player.Energy!=4 || f.Player.Persistent!=0 || f.Player.History!=0 { t.Fatal("regen or opening synergy expiry") }
	f.Enemy.Attack=Grid{}
	// Leftover energy carries forward but cannot exceed the reserve.
	f.Player.Energy=3
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if f.Player.Energy!=6 || f.RoundStartEnergy!=6 { t.Fatal("carry/cap failed") }
}

func TestReplaceCommittedStance(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(11)
	s.Deck=[]Card{{ID:1,Ability:"tiger_prowl_stance"},{ID:2,Ability:"rooted_horse_stance"}}
	e := c.Encounters["bridge_toll_bully"]
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	f := s.Combat
	if err:=c.play(s,1,"");err!=nil { t.Fatal(err) }
	f.Enemy.Attack=Grid{}
	f.EnemyVitality=100
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if len(f.Stances)!=1 || f.Stances[0].ID!=1 { t.Fatal("stance not committed") }
	before:=undoSnapshot(t,s)
	if err:=c.play(s,2,"");err!=nil { t.Fatal(err) }
	if f.Player.StanceAttack!=0 || f.Player.StanceDefense==0 || f.Player.StanceSynergy!=c.Abilities["rooted_horse_stance"].StanceSynergy { t.Fatal("old stance still active") }
	if err:=c.undo(s);err!=nil || before!=undoSnapshot(t,s) { t.Fatal("undo failed to restore old stance") }
	if err:=c.play(s,2,"");err!=nil { t.Fatal(err) }
	f.Enemy.Attack=Grid{}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if len(f.Stances)!=1 || f.Stances[0].ID!=2 || len(f.SpentStances)!=1 || f.SpentStances[0].ID!=1 || len(f.Hand)!=0 { t.Fatal("replaced stance should be exhausted") }
}

func TestLegacyGearMigration(t *testing.T) {
	c:=testCatalog(t)
	s:=c.newRun(12)
	s.Version=1
	s.Inventory=nil
	s.Equipped=nil
	s.Phase="combat"
	a,b,d:=Card{ID:1,Ability:"tiger_prowl_stance"},Card{ID:2,Ability:"rooted_horse_stance"},Card{ID:3,Ability:"wide_attack"}
	idx:=0
	s.Combat=&Combat{Round:2, Stances:[]Card{a,b}, Player:Turn{Energy:3,Played:[]Played{{Card:d,Cost:2,HandIndex:&idx}}}}
	c.migrateRun(s)
	f:=s.Combat
	if s.Version!=2 || !reflect.DeepEqual(f.Hand,[]Card{d}) || len(f.Player.Played)!=0 || f.Player.Energy!=3 ||
		len(f.Stances)!=1 || f.Stances[0]!=b || len(f.SpentStances)!=1 || f.SpentStances[0]!=a { t.Fatal("legacy save conversion failed",f) }
	before:=undoSnapshot(t,s)
	c.migrateRun(s)
	if before!=undoSnapshot(t,s) { t.Fatal("migration repeated") }
}

func TestOpeningSynergyBoundAndRoundHealing(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(15)
	for _, id := range []string{"springstep_boots","reed_weave_trousers","crane_gloves","shouldered_jacket","jade_circlet"} {
		c.acquire(s,id)
	}
	if g := c.gear(s); g.OpeningSynergy.count()!=5 || g.RoundHeal!=1 || g.MaxEnergy!=6 {
		t.Fatal("gear slot/synergy bound incorrect",g)
	}
	// Opening synergy cannot cover more than five zones even with every slot magical.
	e:=c.Encounters["bridge_toll_bully"]
	s.Vitality=10
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	if s.Vitality!=11 || s.Combat.RoundHealing!=1 { t.Fatal("opening gear healing failed") }
	s.Combat.EnemyVitality=1
	s.Combat.Enemy.Attack=Grid{}
	s.Combat.Player.Attack=Grid{100}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	// The bridge reward first pauses at learning; no extra victory healing.
	if s.Vitality!=11 || s.Combat!=nil || s.Log[len(s.Log)-1].Outcome!="Victory" { t.Fatal("round gear healing failed") }
}

func TestOpeningEnergyBaselineAndRegenGear(t *testing.T) {
	c := testCatalog(t)
	e := c.Encounters["bridge_toll_bully"]
	for _, tc := range []struct {
		item string
		max, regen, opening int
	}{
		{"",4,3,3},
		{"breathing_vest",4,4,4},
		{"focus_wraps",5,3,3},
		{"river_dragon_trousers",5,4,4},
	} {
		s := c.newRun(13)
		if tc.item != "" { c.acquire(s,tc.item) }
		if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
		f := s.Combat
		if f.MaxEnergy != tc.max || f.RegenEnergy != tc.regen || f.Player.Energy != tc.opening || f.RoundStartEnergy != tc.opening {
			t.Fatalf("%s: wanted %d/%d, regen %d, got %+v",tc.item,tc.opening,tc.max,tc.regen,f)
		}
		f.Enemy.Attack = Grid{}
		f.EnemyVitality = 100
		// Save one energy: round two must carry it until reaching the cap.
		f.Player.Energy = 1
		if err := c.endRound(s); err != nil { t.Fatal(err) }
		if f.Player.Energy != min(tc.max,tc.regen+1) { t.Fatal("carry-over failed",tc.item) }
	}
}

func TestExistingCombatEnergyCapacity(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(22)
	s.Deck = []Card{{ID:1,Ability:"straight_punch"}}
	if err := c.startCombat(s,c.Encounters["bridge_toll_bully"]); err != nil { t.Fatal(err) }
	// Emulate a v0.3.0 combat save, with the old capacity and a played card.
	s.Combat.MaxEnergy = 3
	if err := c.play(s,1,""); err != nil { t.Fatal(err) }
	remaining := s.Combat.Player.Energy
	server := &Server{catalog:c,dir:t.TempDir()}
	if err := server.save("energy-test",s); err != nil { t.Fatal(err) }
	resumed,err := server.read("energy-test")
	if err != nil { t.Fatal(err) }
	if resumed.Combat.MaxEnergy != 4 || resumed.Combat.Player.Energy != remaining || resumed.Combat.RoundStartEnergy != 3 {
		t.Fatal("capacity update changed unresolved sequence")
	}
	if err := c.undo(resumed); err != nil || resumed.Combat.Player.Energy != 3 {
		t.Fatal("undo after capacity update failed",err)
	}
}

func TestHandSizeEquipment(t *testing.T) {
	c := testCatalog(t)
	e := c.Encounters["bridge_toll_bully"]
	for _, tc := range []struct {
		items []string
		hand, max, regen int
	}{
		{nil, 6, 4, 3},
		{[]string{"practice_trousers"}, 7, 4, 3},
		{[]string{"flowing_form_wraps"}, 7, 4, 3},
		{[]string{"practice_trousers", "flowing_form_wraps"}, 8, 4, 3},
		{[]string{"practice_trousers", "focus_wraps"}, 7, 5, 3},
	} {
		s := c.newRun(30)
		for _, id := range tc.items { c.acquire(s, id) }
		if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
		f := s.Combat
		if len(f.Hand) != tc.hand || f.HandSize != tc.hand || f.MaxEnergy != tc.max || f.RegenEnergy != tc.regen {
			t.Fatal("incorrect equipped hand size or energy", tc.items, f)
		}
		f.Enemy.Attack = Grid{}
		if err := c.endRound(s); err != nil { t.Fatal(err) }
		if len(f.Hand) != tc.hand || len(f.Hand)+len(f.Draw)+len(f.Discard) != len(s.Deck) {
			t.Fatal("next-round draw or card conservation failed", tc.items)
		}
	}
}

func TestLegacyHandSizeTransition(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(31)
	if err := c.startCombat(s, c.Encounters["bridge_toll_bully"]); err != nil { t.Fatal(err) }
	// An older save has no hand-size field and has already dealt seven cards.
	f := s.Combat
	f.HandSize = 0
	f.Hand = append(f.Hand, f.Draw[0])
	f.Draw = f.Draw[1:]
	server := &Server{catalog:c, dir:t.TempDir()}
	if err := server.save("hand-test",s); err != nil { t.Fatal(err) }
	resumed, err := server.read("hand-test")
	if err != nil { t.Fatal(err) }
	f = resumed.Combat
	if len(f.Hand) != 7 { t.Fatal("migration changed the unresolved hand") }
	f.Enemy.Attack = Grid{}
	if err := c.endRound(resumed); err != nil { t.Fatal(err) }
	if f.HandSize != 6 || len(f.Hand) != 6 {
		t.Fatal("legacy save did not pick up new hand size on next draw")
	}
}

func TestMaximumVitalityEquipment(t *testing.T) {
	c:=testCatalog(t)
	s:=c.newRun(8)
	c.acquire(s,"reed_sandals")
	c.acquire(s,"padded_vest")
	if c.gear(s).MaxVitality!=24 || s.Vitality!=20 { t.Fatal("maximum must not grant free healing") }
	if err:=c.effects(s,"heal:30");err!=nil { t.Fatal(err) }
	if s.Vitality!=24 { t.Fatal("new healing limit",s.Vitality) }
	c.acquire(s,"pilgrim_boots")
	if err:=c.equip(s,"pilgrim_boots");err!=nil { t.Fatal(err) }
	if c.gear(s).MaxVitality!=22 || s.Vitality!=22 { t.Fatal("replacement must clamp current vitality") }
	c.acquire(s,"iron_lotus_helm")
	if c.gear(s).MaxVitality!=28 || s.Vitality!=22 { t.Fatal("rare vitality bonus") }
	c.acquire(s,"cloth_wraps")
	if c.gear(s).HandSize!=7 { t.Fatal("common draw bonus") }
	c.acquire(s,"practice_trousers")
	if c.gear(s).HandSize!=8 { t.Fatal("draw bonuses must stack") }
}

func TestRoundHealingAndCombatAccounting(t *testing.T) {
	c := testCatalog(t)
	// Heal on round one and again on round two. Heal exactly once even
	// when undoing moves or saving/reloading the current round.
	s := c.newRun(5)
	c.acquire(s,"crane_gloves")
	s.Vitality = 14
	e := c.Encounters["the_red_sash_duelist"]
	s.Encounter = e.ID
	s.Deck = []Card{{ID:1,Ability:"basic_guard"}}
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	if s.Vitality != 15 || s.Combat.RoundHealing != 1 { t.Fatal("opening healing",s) }
	if err := c.play(s,1,""); err != nil { t.Fatal(err) }
	if err := c.undo(s); err != nil || s.Vitality != 15 || s.Combat.RoundHealing != 1 { t.Fatal("undo repeated healing",err) }
	server := &Server{catalog:c,dir:t.TempDir()}
	if err := server.save("healing-test",s); err != nil { t.Fatal(err) }
	resumed, err := server.read("healing-test")
	if err != nil { t.Fatal(err) }
	s = resumed
	if s.Vitality != 15 || s.Combat.RoundHealing != 1 { t.Fatal("reload repeated healing") }
	s.Combat.Player, s.Combat.Enemy = Turn{}, Turn{Attack:Grid{1}}
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if s.Vitality != 15 || s.Combat.RoundHealing != 2 || s.Combat.LastRoundHealing != 1 { t.Fatal("round two healing") }
	s.Combat.Player, s.Combat.Enemy = Turn{Attack:Grid{100}}, Turn{}
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	f := s.LastFight.Summary
	if s.Vitality != 15 || f.PlayerHealing != 2 || f.PlayerVitalityLost != 1 || s.Stats.DamageReceived != 1 ||
		s.EntryPoints[0] != min(3,e.APoints+1) { t.Fatal("healed damage earned flawless points or extra healing", s) }
	// A flawless winner can start below max and heal during combat.
	s = c.newRun(6)
	c.acquire(s,"crane_gloves"); c.acquire(s,"phoenix_robe")
	s.Vitality = 19; s.Encounter = e.ID
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	if c.gear(s).RoundHeal != 3 || s.Vitality != 20 || s.Combat.RoundHealing != 1 { t.Fatal("stacking or cap failed") }
	s.Combat.Player,s.Combat.Enemy=Turn{Attack:Grid{100}},Turn{}
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if s.EntryPoints[0]!=min(3,e.APoints+1)+1 || s.LastFight.Summary.PlayerVitalityLost!=0 { t.Fatal("healing invalidated flawless victory") }

	// Even when all received damage has been offset by regeneration,
	// timeout scoring must not treat the damage as zero.
	s=c.newRun(7); c.acquire(s,"crane_gloves"); s.Vitality=10
	e=c.Encounters["bridge_toll_bully"]; s.Encounter=e.ID
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	for i:=0;i<e.RoundLimit;i++ {
		s.Combat.Player,s.Combat.Enemy=Turn{},Turn{Attack:Grid{1}}
		if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	}
	if s.Log[0].Outcome!="Defeat" || s.Vitality!=10 ||
		s.LastFight.Summary.PlayerVitalityLost!=e.RoundLimit || s.LastFight.Summary.PlayerHealing!=e.RoundLimit {
		t.Fatal("timeout ignored cumulative damage",s)
	}
	// Practice restores injuries without doubling healing; a net
	// round-healing gain above entry vitality is retained.
	for _, hit := range []int{0,4} {
		s=c.newRun(8); c.acquire(s,"crane_gloves"); s.Vitality=10
		e=c.Encounters["village_sparring_ring"]; s.Encounter=e.ID
		if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
		s.Combat.Player,s.Combat.Enemy=Turn{Attack:Grid{100}},Turn{Attack:Grid{hit}}
		if err:=c.endRound(s);err!=nil { t.Fatal(err) }
		if s.Vitality!=max(10,11-hit) || s.LastFight.Summary.PlayerVitalityLost!=hit { t.Fatal("practice healing/recovery",s) }
	}
	// Mercy must not trigger another round of healing.
	s=c.newRun(9);c.acquire(s,"crane_gloves");s.Vitality=10
	e=c.Encounters["patrol_village"];s.Encounter=e.ID
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	s.Combat.Player,s.Combat.Enemy=Turn{Attack:Grid{100}},Turn{}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if err:=c.mercy(s,"spare");err!=nil || s.Vitality!=11 { t.Fatal("mercy gave extra healing",err) }
}

// Cursed items are acquired only via the deterministic undiscovered event pool.
// They are deliberately never auto-equipped, even into an empty slot.
func TestCursedLootAndShopExclusion(t *testing.T) {
	c := testCatalog(t)
	seen := map[string]bool{}
	roads := []string{"plundered_grave","forsaken_shrine","forgotten_battlefield"}
	costs := map[string]int{"plundered_grave": 2, "forsaken_shrine": 3, "forgotten_battlefield": 3}
	for seed:=int64(0); seed<100; seed++ {
		s := c.newRun(seed)
		for _, road := range roads {
			s.Phase, s.Roads, s.Face = "travel", []string{road}, 10
			seedCurseRisk(s, "none")
			old := len(s.Inventory)
			oldVitality := s.Vitality
			if err := c.encounter(s,road,"a"); err!=nil { t.Fatal(err) }
			if len(s.Inventory)!=old+1 || len(s.Equipped)!=0 { t.Fatal("curse acquisition",s.Inventory,s.Equipped) }
			id := s.Inventory[old]
			if !c.Items[id].Cursed || s.Face!=10-costs[road] { t.Fatal("wrong cursed reward",id,s.Face) }
			seen[id]=true
			if s.Vitality!=oldVitality || c.gear(s).MaxVitality!=20 { t.Fatal("undisturbed looting or unequipped curse changed vitality") }
		}
	}
	if len(seen)!=5 { t.Fatal("incomplete cursed pool",seen) }
	s := c.newRun(1)
	for _, id := range c.ItemOrder {
		if !c.Items[id].Cursed { c.acquire(s,id) }
	}
	for _, profile := range []string{"roadside","town","capital"} {
		if got:=c.shopItem(s,profile); got!="" { t.Fatal("curse appeared in shop",got) }
	}
	s.Phase, s.Shop, s.Gold = "shop", &Shop{Profile:"capital",Item:"gravewind_boots"},100
	if c.shop(s,Action{Choice:"item",Item:"gravewind_boots"})==nil { t.Fatal("cursed shop purchase allowed") }
	for id := range seen { c.acquire(s,id) }
	s.Phase,s.Roads,s.Face="travel",[]string{roads[0]},10
	if c.roadChoiceAllowed(s,roads[0],"a") || c.encounter(s,roads[0],"a")==nil || s.Face!=10 || s.Vitality!=20 { t.Fatal("exhausted curse pool should lock looting without costs") }
	if err:=c.encounter(s,roads[0],"b"); err!=nil { t.Fatal("safe option unavailable",err) }
}

func TestCursedDiscoveryPersistsAfterSale(t *testing.T) {
	c := testCatalog(t)
	server := &Server{catalog: c, dir: t.TempDir()}
	session, err := newSessionID()
	if err != nil {
		t.Fatal(err)
	}
	s := c.newRun(42)
	roads := []string{"plundered_grave", "forsaken_shrine", "forgotten_battlefield"}
	all := c.cursedCandidates(s)
	seen := map[string]bool{}
	// Revisit synthetic encounter fixtures to exercise the entire pool.
	for n := range all {
		road := roads[n%len(roads)]
		s.Phase, s.Roads, s.Face = "travel", []string{road}, 10
		seedCurseRisk(s, "none")
		if !c.roadChoiceAllowed(s, road, "a") {
			t.Fatal("undiscovered item should remain available", n)
		}
		if err := c.encounter(s, road, "a"); err != nil {
			t.Fatal(err)
		}
		if len(s.Inventory) != 1 {
			t.Fatal("expected one new cursed item", s.Inventory)
		}
		id := s.Inventory[0]
		if !c.Items[id].Cursed || seen[id] || !contains(s.FoundCursedItems, id) {
			t.Fatal("duplicate or unrecorded discovery", id, s.FoundCursedItems)
		}
		seen[id] = true
		s.Phase, s.Shop = "shop", &Shop{Profile: "town"}
		if err := c.shop(s, Action{Choice: "sell", Item: id}); err != nil {
			t.Fatal(err)
		}
		if len(s.Inventory) != 0 || !contains(s.FoundCursedItems, id) || contains(c.cursedCandidates(s), id) {
			t.Fatal("selling erased a discovery", id)
		}
		if err := c.shop(s, Action{Choice: "leave"}); err != nil {
			t.Fatal(err)
		}
		// No rolling messages remain: the dedicated history must suffice.
		s.Messages, s.EncounterMessages = nil, nil
		if err := server.save(session, s); err != nil {
			t.Fatal(err)
		}
		s, err = server.read(session)
		if err != nil || s == nil {
			t.Fatal("cannot reload save", err)
		}
		if len(s.FoundCursedItems) != n+1 || len(c.cursedCandidates(s)) != len(all)-n-1 {
			t.Fatal("discovery pool changed after reload", s.FoundCursedItems)
		}
		view := publicRun(s, c).(map[string]interface{})
		if !reflect.DeepEqual(view["foundCursedItems"], s.FoundCursedItems) {
			t.Fatal("browser cannot see discovery history", view["foundCursedItems"])
		}
	}
	for _, road := range roads {
		s.Phase, s.Roads, s.Face = "travel", []string{road}, 10
		vitality, gold, random := s.Vitality, s.Gold, s.RandomCounter
		if c.roadChoiceAllowed(s, road, "a") || c.encounter(s, road, "a") == nil ||
			s.Face != 10 || s.Vitality != vitality || s.Gold != gold || s.RandomCounter != random {
			t.Fatal("exhausted pool must reject looting without costs", road)
		}
		if !c.roadChoiceAllowed(s, road, "b") {
			t.Fatal("respectful option must remain available", road)
		}
	}
	fresh := c.newRun(42)
	if len(fresh.FoundCursedItems) != 0 || !reflect.DeepEqual(c.cursedCandidates(fresh), all) {
		t.Fatal("new journey should reset discoveries")
	}
}

func TestLegacyCursedDiscoveryRecovery(t *testing.T) {
	c := testCatalog(t)
	server := &Server{catalog: c, dir: t.TempDir()}
	session, err := newSessionID()
	if err != nil {
		t.Fatal(err)
	}
	s := c.newRun(42)
	all := c.cursedCandidates(s)
	s.Inventory = []string{all[0], "focus_wraps"}
	s.Messages = []string{"Received " + c.Items[all[1]].Name + ".", "Sold " + c.Items[all[2]].Name + " for 10 gold.", "Received Focus Wraps."}
	s.EncounterMessages = []string{"Equipped " + c.Items[all[3]].Name + "."}
	if err := server.save(session, s); err != nil {
		t.Fatal(err)
	}
	s, err = server.read(session)
	if err != nil || s == nil {
		t.Fatal("cannot reload legacy save", err)
	}
	if !reflect.DeepEqual(s.FoundCursedItems, all[:4]) || !reflect.DeepEqual(c.cursedCandidates(s), all[4:]) {
		t.Fatal("legacy discoveries not recovered", s.FoundCursedItems)
	}
	c.restoreCursedDiscoveries(s)
	if !reflect.DeepEqual(s.FoundCursedItems, all[:4]) {
		t.Fatal("restoration duplicated discoveries", s.FoundCursedItems)
	}
	s.Messages, s.EncounterMessages = nil, nil
	if err := server.save(session, s); err != nil {
		t.Fatal(err)
	}
	s, err = server.read(session)
	if err != nil || s == nil || !reflect.DeepEqual(s.FoundCursedItems, all[:4]) {
		t.Fatal("recovered discovery history did not persist", err)
	}
}

func TestCursedGearTradeoffsAndDamage(t *testing.T) {
	c:=testCatalog(t)
	s:=c.newRun(12)
	c.acquire(s,"gravewind_boots")
	if err:=c.equip(s,"gravewind_boots"); err!=nil { t.Fatal(err) }
	g:=c.gear(s)
	if s.Vitality!=17 || g.MaxVitality!=17 || g.MaxEnergy!=6 || g.Vulnerability[1]!=1 { t.Fatal("curse stats",g,s.Vitality) }
	if err:=c.unequip(s,"gravewind_boots"); err!=nil || c.gear(s).MaxVitality!=20 || s.Vitality!=17 { t.Fatal("removing curse must not heal",err) }
	if err:=c.equip(s,"gravewind_boots"); err!=nil { t.Fatal(err) }
	a,d,v:=Grid{0,2,0,0,3,0,0,0,0},Grid{0,1,0,0,3,0,0,0,0},Grid{2,1,0,0,2,0,0,0,0}
	hits,total:=damageWithVulnerability(a,d,v)
	if hits!=(Grid{0,2,0,0,0,0,0,0,0}) || total!=2 { t.Fatal("vulnerability must require an unblocked hit",hits,total) }
	if err:=c.startCombat(s,c.Encounters["bridge_toll_bully"]); err!=nil { t.Fatal(err) }
	f:=s.Combat
	if f.Vulnerability!=g.Vulnerability || f.MaxEnergy!=6 { t.Fatal("curse not applied at combat start") }
	if c.unequip(s,"gravewind_boots")==nil { t.Fatal("unequip during combat allowed") }
	f.Player, f.Enemy=freshTurn(),freshTurn()
	f.Player.Defense[1],f.Enemy.Attack[1]=1,2
	if err:=c.endRound(s); err!=nil { t.Fatal(err) }
	if s.Vitality!=15 || s.LastFight.ToPlayer[1]!=2 || s.Stats.DamageReceived!=2 { t.Fatal("curse damage resolution",s.Vitality,s.LastFight) }
	if s.Combat==nil || s.Combat.Vulnerability[1]!=1 { t.Fatal("curse lost across rounds") }
	final:=c.finalEquipment(s)
	if final.Totals.Vulnerability[1]!=1 || !final.Items[0].Cursed { t.Fatal("curse absent in score snapshot") }
}


func TestHollowCuirassTopLeftOpening(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(12)
	c.acquire(s, "hollow_cuirass")
	if err := c.equip(s, "hollow_cuirass"); err != nil {
		t.Fatal(err)
	}
	const topLeft = Mask(1 << 0)
	if g := c.gear(s); g.OpeningSynergy != topLeft {
		t.Fatal("Hollow Cuirass must grant top-left opening synergy", g.OpeningSynergy)
	}
	if err := c.startCombat(s, c.Encounters["bridge_toll_bully"]); err != nil {
		t.Fatal(err)
	}
	f := s.Combat
	if f.OpeningSynergy != topLeft || f.Player.Persistent != topLeft || f.Player.History != topLeft {
		t.Fatal("top-left opening missing from first round")
	}
	f.Round = 2
	next := c.roundWithStances(f)
	if next.Persistent != 0 || next.History != 0 {
		t.Fatal("equipment opening must expire after round one")
	}
}

func TestCursedLootNoMinimumFaceOrFixedInjury(t *testing.T) {
	c := testCatalog(t)
	for road, faceCost := range map[string]int{"plundered_grave": 2, "forsaken_shrine": 3, "forgotten_battlefield": 3} {
		for face := 0; face <= 10; face++ {
			for _, vitality := range []int{1, 2, 20} {
				for _, choice := range []string{"a", "b"} {
					s := c.newRun(1)
					s.Phase, s.Roads, s.Face, s.Vitality, s.Gold = "travel", []string{road}, face, vitality, 0
					seedCurseRisk(s, "none")
					if !c.roadChoiceAllowed(s, road, choice) {
						t.Fatal("choice unavailable", road, face, vitality, choice)
					}
					if err := c.encounter(s, road, choice); err != nil {
						t.Fatal(road, face, vitality, choice, err)
					}
					if choice == "a" {
						if s.Vitality != vitality || s.Face != max(0, face-faceCost) || len(s.Inventory) != 1 || len(s.Equipped) != 0 || !c.Items[s.Inventory[0]].Cursed {
							t.Fatal("wrong cursed reward or cost", road, face, vitality, s.Vitality, s.Face, s.Inventory)
						}
					} else if s.Vitality != vitality || s.Face != min(10, face+1) || len(s.Inventory) != 0 {
						t.Fatal("respectful option affected vitality or gear", road, face, vitality, s.Vitality, s.Face, s.Inventory)
					}
					if s.Gold != 0 {
						t.Fatal("unexpected gold cost", road, choice)
					}
				}
			}
		}
	}
	for _, effect := range []string{"injury:0", "injury:-1", "injury:bad", "injury:1:2"} {
		if err := c.validateEffect(effect); err == nil {
			t.Fatal("accepted invalid injury effect", effect)
		}
	}
	if err := c.validateEffect("injury:1"); err != nil {
		t.Fatal(err)
	}
}

// The five new uncommon designs use the standard equipment, shop and combat
// paths. Equipping the set must not grant free vitality or extra energy.
func TestExpandedUncommonEquipment(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(84)
	ids := []string{"traveller_satchel_boots", "reinforced_trousers", "herbalist_gloves", "mountain_jacket", "serenity_circlet"}
	for _, id := range ids {
		i := c.Items[id]
		if i.ID != id || i.Rarity != "uncommon" || i.Cursed || i.Renewing {
			t.Fatalf("invalid new uncommon equipment: %+v", i)
		}
		c.acquire(s, id)
		if s.Equipped[i.Slot] != id {
			t.Fatal("empty slot should be filled by ordinary gear", id)
		}
		// With only this ordinary item unowned, every merchant can offer it.
		for _, profile := range []string{"roadside", "town", "capital"} {
			shopRun := c.newRun(84)
			for _, other := range c.ItemOrder {
				if other != id && !c.Items[other].Cursed {
					shopRun.Inventory = append(shopRun.Inventory, other)
				}
			}
			if got := c.shopItem(shopRun, profile); got != id {
				t.Fatalf("%s did not offer %s: %s", profile, id, got)
			}
		}
	}
	g := c.gear(s)
	wantArmor := Grid{2, 1, 2, 1, 1, 1, 2, 1, 2}
	wantSynergy := Mask(1<<0 | 1<<3 | 1<<4)
	if g.Armor != wantArmor || g.OpeningSynergy != wantSynergy || g.RenewingArmor != 0 ||
		g.HandSize != 7 || g.MaxVitality != 24 || g.TravelHeal != 1 || g.RoundHeal != 1 ||
		g.MaxEnergy != 4 || g.RegenEnergy != 3 || g.Vulnerability != (Grid{}) || s.Vitality != 20 {
		t.Fatal("wrong combined uncommon equipment stats", g, s.Vitality)
	}
	if err := c.startCombat(s, c.Encounters["bridge_toll_bully"]); err != nil {
		t.Fatal(err)
	}
	f := s.Combat
	if f.Player.Armor != wantArmor || f.Player.Persistent != wantSynergy || f.Player.History != wantSynergy ||
		f.HandSize != 7 || len(f.Hand) != 7 || s.Vitality != 21 {
		t.Fatal("new gear did not affect first combat round")
	}
	f.EnemyVitality = 100
	f.Enemy.Attack = Grid{}
	if err := c.endRound(s); err != nil {
		t.Fatal(err)
	}
	if f.Player.Persistent != 0 || f.Player.History != 0 || s.Vitality != 22 || len(f.Hand) != 7 {
		t.Fatal("opening synergy must expire; round healing and hand size must persist")
	}
}

// Choose a deterministic practice seed for a specified branch without
// consuming the run's actual random roll.
func seedCurseRisk(s *Run, kind string) {
	for seed:=s.Seed;;seed++ {
		probe := *s
		probe.Seed = seed
		roll := probe.rng().Intn(100)
		if (kind=="none" && roll>=30) || (kind=="officials" && roll<20) || (kind=="ghost" && roll>=20 && roll<30) {
			s.Seed=seed
			return
		}
	}
}

func TestCurseAmbushes(t *testing.T) {
	c := testCatalog(t)
	roads := []string{"plundered_grave","forsaken_shrine","forgotten_battlefield"}
	for index, road := range roads {
		chapter := index+1
		counts:=map[string]int{}
		for roll:=0;roll<100;roll++ { counts[curseAmbushID(chapter,roll)]++ }
		if counts[""]!=70 || counts[curseAmbushID(chapter,0)]!=20 || counts[curseAmbushID(chapter,20)]!=10 { t.Fatal("incorrect risk distribution",counts) }
		for _,kind:=range []string{"officials","ghost"} {
			for _,result:=range []string{"Victory","Death","Defeat","Surrender"} {
				s:=c.newRun(42)
				s.Chapter=chapter
				c.enterChapter(s)
				for _,id:=range append(append([]string{},s.TravelPile...),s.Roads...) {
					if c.Encounters[id].AmbushOnly { t.Fatal("ambush appeared as a travel card",id) }
				}
				s.Roads=[]string{road}
				s.Face=10
				seedCurseRisk(s,kind)
				if err:=c.encounter(s,road,"a");err!=nil { t.Fatal(err) }
				cost:=3;if chapter==1 { cost=2 }
				if s.Phase!="combat" || s.Combat==nil || len(s.Log)!=0 || len(s.Inventory)!=0 || len(s.FoundCursedItems)!=0 || s.Vitality!=20 || s.Face!=10-cost { t.Fatal("invalid initial ambush",chapter,kind,s) }
				e:=c.Encounters[s.Combat.Encounter]
				if !e.AmbushOnly || s.Encounter!=e.ID || e.FightType!="lethal" || e.ID!=curseAmbushID(chapter,map[string]int{"officials":0,"ghost":20}[kind]) { t.Fatal("wrong ambush",e) }
				if kind=="ghost" && s.Combat.Enemy.Defense!=(Grid{}) { t.Fatal("ghost defended") }
				// Exercise the real round resolution, including fatal exchanges.
				switch result {
				case "Victory":
					s.Combat.Player,s.Combat.Enemy=Turn{Attack:Grid{100}},Turn{}
					if err:=c.endRound(s);err!=nil { t.Fatal(err) }
				case "Death":
					s.Combat.Player,s.Combat.Enemy=Turn{},Turn{Attack:Grid{100}}
					if err:=c.endRound(s);err!=nil { t.Fatal(err) }
				case "Defeat":
					s.Combat.Round=e.RoundLimit
					s.Combat.Player,s.Combat.Enemy=Turn{},Turn{Attack:Grid{1}}
					if err:=c.endRound(s);err!=nil { t.Fatal(err) }
				case "Surrender":
					s.Combat.Round=2
					if err:=c.surrender(s);err!=nil { t.Fatal(err) }
				}
				if len(s.Log)!=1 || s.Combat!=nil { t.Fatal("ambush did not resolve exactly once",result,s.Log) }
				if result=="Victory" {
					if len(s.Inventory)!=1 || len(s.FoundCursedItems)!=1 || len(s.Equipped)!=0 || s.Face!=10-cost || s.Phase!="aftermath" { t.Fatal("incorrect victory loot",s) }
				} else if len(s.Inventory)!=0 || len(s.FoundCursedItems)!=0 { t.Fatal("loot granted without victory",result) }
				if result=="Death" && (s.Phase!="finished" || s.Vitality!=0) { t.Fatal("ambush was not lethal") }
			}
		}
		s:=c.newRun(5);s.Chapter=chapter;s.Roads=[]string{road};seedCurseRisk(s,"officials")
		before:=s.RandomCounter
		if err:=c.encounter(s,road,"b");err!=nil || s.Phase!="aftermath" || s.RandomCounter!=before || len(s.Inventory)!=0 { t.Fatal("peaceful path rolled for ambush",err) }
		s.Phase="travel";s.Roads=[]string{curseAmbushID(chapter,0)}
		if c.roadChoiceAllowed(s,s.Roads[0],"a") || c.encounter(s,s.Roads[0],"a")==nil { t.Fatal("trigger-only combat selectable") }
	}
}
