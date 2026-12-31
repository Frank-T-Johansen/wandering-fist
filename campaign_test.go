package main

import (
	"encoding/json"
	"net/http"
	"strings"
	"testing"
)

func TestEncounterMessagesStayScoped(t *testing.T) {
	c := testCatalog(t)
	s := c.newRun(1)
	// Reproduce the reported sequence: the previous encounter gives gold
	// and Slip Left, then the fisherman offers a different technique.
	previous := c.Encounters["bridge_toll_bully"]
	previous.AEffects = "gold:5;learn_named:slip_left"
	c.Encounters[previous.ID] = previous
	s.Roads = []string{previous.ID}
	if err:=c.encounter(s,previous.ID,"a");err!=nil { t.Fatal(err) }
	s.Combat.Player=Turn{Attack:Grid{previous.Vitality}};s.Combat.Enemy=Turn{}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if err:=c.reward(s,Action{Ability:"slip_left"});err!=nil { t.Fatal(err) }
	if !contains(s.EncounterMessages,"Gold +5") || !contains(s.EncounterMessages,"Learned Slip Left") {
		t.Fatal("previous rewards not scoped",s.EncounterMessages)
	}
	if err:=c.next(s);err!=nil { t.Fatal(err) }
	if len(s.EncounterMessages)!=0 { t.Fatal("scope did not clear after leaving") }
	s.msg("Travel message")
	if len(s.EncounterMessages)!=0 { t.Fatal("travel message leaked into encounter scope") }
	fisherman:=c.Encounters["the_patient_fisherman"]
	s.Roads=[]string{fisherman.ID}
	if err:=c.encounter(s,fisherman.ID,"a");err!=nil { t.Fatal(err) }
	want:=fisherman.Name+": "+fisherman.ALabel
	if s.Phase!="reward" || len(s.EncounterMessages)!=1 || s.EncounterMessages[0]!=want {
		t.Fatal("fisherman reward has stale messages",s.EncounterMessages)
	}
	if !contains(s.Messages,"Gold +5") || !contains(s.Messages,"Learned Slip Left") || !contains(s.Messages,"Travel message") {
		t.Fatal("rolling history lost")
	}
	view:=publicRun(s,c).(map[string]interface{})
	if msgs,ok:=view["encounterMessages"].([]string);!ok || len(msgs)!=1 || msgs[0]!=want {
		t.Fatal("private scope not reflected correctly in public view",view)
	}
	// Scope survives saving and reloading. Old saves can be reconstructed
	// safely when the exact current encounter opening still exists.
	server:=&Server{catalog:c,dir:t.TempDir()}
	id,err:=newSessionID();if err!=nil { t.Fatal(err) }
	for _,old:=range []bool{false,true} {
		saved:=*s
		if old { saved.EncounterMessages=nil }
		if err:=server.save(id,&saved);err!=nil { t.Fatal(err) }
		got,err:=server.read(id)
		if err!=nil || len(got.EncounterMessages)!=1 || got.EncounterMessages[0]!=want {
			t.Fatal("scope lost during save/reload or legacy migration",got,err)
		}
	}
	clipped:=*s
	clipped.EncounterMessages=nil
	clipped.Messages=[]string{"Gold +5","Learned Slip Left"}
	if err:=server.save(id,&clipped);err!=nil { t.Fatal(err) }
	got,err:=server.read(id)
	if err!=nil || len(got.EncounterMessages)!=0 { t.Fatal("legacy migration guessed an unknown boundary",err) }
	if err:=c.reward(got,Action{Ability:"feint_low"});err!=nil { t.Fatal(err) }
	if !contains(got.EncounterMessages,"Learned Feint Low") || contains(got.EncounterMessages,"Learned Slip Left") {
		t.Fatal("legacy reward mixed scopes",got.EncounterMessages)
	}
	// Resolve the active encounter, then skip an unavailable road.
	if err:=c.reward(s,Action{Ability:"feint_low"});err!=nil { t.Fatal(err) }
	if !contains(s.EncounterMessages,"Learned Feint Low") || contains(s.EncounterMessages,"Learned Slip Left") { t.Fatal("reward scope wrong") }
	if err:=c.next(s);err!=nil { t.Fatal(err) }
	s.Roads=nil
	if err:=c.act(s,Action{Type:"skip_road"});err!=nil { t.Fatal(err) }
	if len(s.EncounterMessages)!=1 || s.EncounterMessages[0]!="You continue without an encounter." { t.Fatal("skipped road scope wrong",s.EncounterMessages) }
	for i:=0;i<25;i++ { s.msg("Current scoped event") }
	if len(s.Messages)!=18 || len(s.EncounterMessages)!=18 || contains(s.EncounterMessages,want) {
		t.Fatal("unbounded or incorrect message history")
	}
	if err:=c.next(s);err!=nil { t.Fatal(err) }
	if len(s.EncounterMessages)!=0 { t.Fatal("skip road scope survived travel") }
}

func TestCampaignFightTypesAndSurrender(t *testing.T) {
	c:=testCatalog(t)
	for _,tc:=range []struct{id,kind,outcome string; hp,points int}{
		{"village_sparring_ring","practice","Draw",4,1},
		{"bridge_toll_bully","duel","Draw",4,1},
		{"roadside_cutpurse","lethal","Death",0,0},
	} {
		s:=c.newRun(9)
		e:=c.Encounters[tc.id]
		if e.FightType!=tc.kind { t.Fatal(e.FightType,tc.kind) }
		s.Vitality=4;s.Encounter=e.ID
		if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
		f:=s.Combat
		f.EnemyVitality=1;f.Player=Turn{Attack:Grid{100}};f.Enemy=Turn{Attack:Grid{100}}
		if err:=c.endRound(s);err!=nil { t.Fatal(err) }
		if len(s.Log)!=1 || s.Log[0].Outcome!=tc.outcome || s.Vitality!=tc.hp || s.EntryPoints[0]!=tc.points || s.Combat!=nil { t.Fatal(tc,s) }
		if tc.kind=="lethal" && (s.Phase!="finished" || s.Outcome!="Death" || s.Stats.CauseOfDeath!=e.Name || s.Stats.Losses!=1) { t.Fatal("lethal fight continued") }
		if tc.kind!="lethal" && s.Phase=="finished" { t.Fatal("safe fight ended campaign") }
	}
	s:=c.newRun(9);e:=c.Encounters["roadside_cutpurse"]
	s.Encounter=e.ID;s.Face=2
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	before:=undoSnapshot(t,s)
	if err:=c.act(s,Action{Type:"surrender"});err==nil || undoSnapshot(t,s)!=before { t.Fatal("first-round surrender accepted or run changed") }
	// Resolve an actual first round before testing the existing Face restriction.
	s.Combat.Player=Turn{}
	s.Combat.Enemy=Turn{Attack:Grid{2}}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if s.Combat==nil || s.Combat.Round!=2 || s.Vitality!=18 { t.Fatal("first round did not resolve",s) }
	s.Face=1
	before=undoSnapshot(t,s)
	if c.surrender(s)==nil || undoSnapshot(t,s)!=before { t.Fatal("insufficient Face surrender") }
	s.Face=2;s.Combat.Enemy.Attack=Grid{100}
	if err:=c.surrender(s);err!=nil { t.Fatal(err) }
	if s.Face!=0 || s.Phase!="aftermath" || s.Vitality!=18 || s.EntryPoints[0]!=0 || s.Stats.Surrenders!=1 || s.Stats.DamageReceived!=2 || s.LastFight==nil || s.LastFight.Round!=1 { t.Fatal("surrender did not preserve first round or avoid further exchange",s) }
	if !contains(s.EncounterMessages,"Your opponent accepts your surrender and lets you live.") { t.Fatal("missing lethal surrender explanation") }
	if c.surrender(s)==nil { t.Fatal("second surrender accepted") }
}

func TestMercyAndObjectiveScoring(t *testing.T) {
	c:=testCatalog(t)
	for _,choice:=range []string{"spare","loot"} {
		s:=c.newRun(14);e:=c.Encounters["patrol_village"]
		s.Encounter=e.ID;s.Face=1
		if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
		s.Combat.Player=Turn{Attack:Grid{100}};s.Combat.Enemy=Turn{}
		if err:=c.endRound(s);err!=nil { t.Fatal(err) }
		if s.Phase!="mercy" || len(s.Log)!=0 || s.Gold!=12 { t.Fatal("premature guard reward") }
		b:=undoSnapshot(t,s)
		if c.mercy(s,"bad")==nil || b!=undoSnapshot(t,s) { t.Fatal("illegal mercy choice changed state") }
		if err:=c.mercy(s,choice);err!=nil { t.Fatal(err) }
		want:=3
		if choice=="spare" { want=4;if s.Face!=2 || s.Gold!=12 || s.Reward!=nil { t.Fatal("wrong mercy reward",s) } } else if s.Gold!=15 || s.Reward==nil { t.Fatal("wrong loot reward",s) }
		if s.EntryPoints[0]!=want || s.Log[0].Outcome!="Victory" || s.EntryNotes[0]=="" || c.mercy(s,choice)==nil { t.Fatal("mercy selected twice or wrong points") }
	}
	s:=c.newRun(4);e:=c.Encounters["the_proud_apprentice"]
	s.Encounter=e.ID
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	s.Combat.Player=Turn{Attack:Grid{100}};s.Combat.Enemy=Turn{}
	oldGold:=s.Gold
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if s.EntryPoints[0]!=min(3,e.APoints+1)+1 || !strings.Contains(s.EntryNotes[0],"Combat objective completed") || !strings.Contains(s.EntryNotes[0],"Flawless victory") || s.Gold!=oldGold { t.Fatal("wrong objective reward",s) }
	// A timeout cannot count as victory against a non-yielding lethal opponent.
	s=c.newRun(4);e=c.Encounters["rain_on_the_stone_road"]
	s.Encounter=e.ID
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	s.Combat.Round=e.RoundLimit;s.Combat.Enemy=Turn{};s.Combat.Player=Turn{Attack:Grid{1}}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if s.Log[0].Outcome!="Defeat" || s.Vitality!=20 || !s.LastFight.Summary.OpponentWithdrew || s.EntryNotes[0]!="Opponent withdrew; you survived" { t.Fatal("lethal timeout was not a narrated loss") }
}

func TestCutpurseSurrenderAtRoundLimit(t *testing.T) {
	c := testCatalog(t)
	e := c.Encounters["roadside_cutpurse"]
	if !e.OpponentYields || e.FightType != "lethal" || e.RoundLimit != 3 {
		t.Fatal("cutpurse encounter must be lethal and surrender-capable")
	}
	for _, tc := range []struct {
		name string
		dealt, received, gold, hp, face, points int
		outcome, rule string
	}{
		{"clear lead", 6, 4, 19, 17, 4, 3, "Victory", "yield"},
		{"proportional lead despite raw deficit", 5, 7, 19, 14, 4, 3, "Victory", "yield"},
		{"flawless surrender", 1, 0, 19, 20, 4, 4, "Victory", "yield"},
		{"opponent leads", 2, 5, 6, 15, 2, 0, "Defeat", "yield"},
		{"tie no surrender", 0, 0, 6, 20, 2, 0, "Defeat", "yield"},
		{"knockout", 11, 3, 19, 18, 4, 3, "Victory", ""},
		{"player dies", 5, 20, 12, 0, 3, 0, "Death", ""},
		{"double knockout fatal", 11, 20, 12, 0, 3, 0, "Death", ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := c.newRun(1)
			s.Encounter = e.ID
			if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
			s.Combat.Round = e.RoundLimit
			s.Combat.Player = Turn{Attack: Grid{tc.dealt}}
			s.Combat.Enemy = Turn{Attack: Grid{tc.received}}
			if err := c.endRound(s); err != nil { t.Fatal(err) }
			score,entries := journeyScore(s)
			r := s.LastFight.Summary
			expectedScore:=tc.points
			if tc.outcome=="Death" { expectedScore += tc.gold/3 + tc.face/2 }
			if r.Outcome != tc.outcome || r.TimeoutRule != tc.rule || score != expectedScore ||
				s.Gold != tc.gold || s.Vitality != tc.hp || s.Face != tc.face || len(entries)!=1 || entries[0].Outcome!=tc.outcome {
				t.Fatalf("incorrect result: score %d, summary %+v, gold %d, HP %d, Face %d",score,r,s.Gold,s.Vitality,s.Face)
			}
			if r.OpponentWithdrew != (tc.rule=="yield" && tc.outcome=="Defeat") { t.Fatal("wrong lethal survivor explanation",r) }
			surrendered:=tc.rule=="yield" && tc.outcome=="Victory"
			if strings.Contains(entries[0].Note,"Opponent surrendered") != surrendered { t.Fatal("incorrect surrender note",entries[0]) }
			if tc.points==4 && !strings.Contains(entries[0].Note,"Flawless victory") { t.Fatal("missing flawless bonus") }
			if tc.outcome=="Death" {
				if s.Phase!="finished" || s.Outcome!="Death" { t.Fatal("lethal danger lost") }
			} else if s.Phase!="aftermath" { t.Fatal("failed to resolve encounter") }
			if tc.outcome=="Victory" && (s.Stats.Wins!=1 || s.Stats.Surrenders!=0) { t.Fatal("opponent surrender must count as victory") }
			if c.endRound(s)==nil { t.Fatal("duplicate encounter reward") }
		})
	}
	// Do not surrender before the declared round limit.
	s:=c.newRun(1);s.Encounter=e.ID
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	s.Combat.Player=Turn{Attack:Grid{10}};s.Combat.Enemy=Turn{}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if s.Phase!="combat" || s.Combat.Round!=2 || s.Combat.EnemyVitality!=1 || len(s.Log)!=0 || s.Gold!=12 {
		t.Fatal("early surrender")
	}
}

func TestGearServicesAndSpecialTraining(t *testing.T) {
	c:=testCatalog(t);s:=c.newRun(1)
	s.Gold=100
	c.acquire(s,"springstep_boots");c.acquire(s,"pilgrim_boots")
	s.Phase="shop";s.Shop=&Shop{Profile:"town",Item:"focus_wraps"}
	original:=c.gear(s).Armor
	if err:=c.shop(s,Action{Choice:"refine_item",Item:"springstep_boots"});err!=nil { t.Fatal(err) }
	if c.gear(s).Armor[7]!=original[7]+1 || s.Gold!=94 { t.Fatal("armor refinement",s) }
	before:=undoSnapshot(t,s)
	if c.shop(s,Action{Choice:"refine_item",Item:"springstep_boots"})==nil || undoSnapshot(t,s)!=before { t.Fatal("repeat refinement") }
	// A stale browser cannot use the removed direct trade service.
	if c.shop(s,Action{Choice:"trade_item",Item:"pilgrim_boots"})==nil || undoSnapshot(t,s)!=before { t.Fatal("removed trade must not mutate state") }
	// Selling and purchasing separately remains the supported workflow.
	expectedGold:=s.Gold+max(1,c.Items["pilgrim_boots"].Price/2)-s.price(c.Items["focus_wraps"].Price)
	if err:=c.shop(s,Action{Choice:"sell",Item:"pilgrim_boots"});err!=nil { t.Fatal(err) }
	if err:=c.shop(s,Action{Choice:"item",Item:"focus_wraps"});err!=nil { t.Fatal(err) }
	if contains(s.Inventory,"pilgrim_boots") || !contains(s.Inventory,"focus_wraps") || s.Gold!=expectedGold { t.Fatal("separate sale and purchase",s) }
	old:=s.Gold
	if err:=c.shop(s,Action{Choice:"sell",Item:"springstep_boots"});err!=nil { t.Fatal(err) }
	if contains(s.Inventory,"springstep_boots") || contains(s.RefinedItems,"springstep_boots") || s.Equipped["boots"]!="" || s.Gold!=old+max(1,c.Items["springstep_boots"].Price/2) { t.Fatal("sale did not remove ownership/refinement",s) }
	before=undoSnapshot(t,s)
	if c.shop(s,Action{Choice:"sell",Item:"springstep_boots"})==nil || undoSnapshot(t,s)!=before { t.Fatal("double sale") }
	c.acquire(s,"springstep_boots");c.acquire(s,"pilgrim_boots")
	if err:=c.shop(s,Action{Choice:"trade_training",Item:"pilgrim_boots"});err!=nil { t.Fatal(err) }
	if s.Phase!="reward" || s.Reward.Kind!="upgrade" || contains(s.Inventory,"pilgrim_boots") { t.Fatal("exchange for training") }
	if got,want:=s.Messages[len(s.Messages)-1],"Exchanged "+c.Items["pilgrim_boots"].Name+" for a technique upgrade.";got!=want { t.Fatalf("exchange message = %q, want %q",got,want) }
	if err:=c.reward(s,Action{Card:s.Deck[0].ID});err!=nil || s.Phase!="shop" || !s.Deck[0].Upgraded { t.Fatal("training did not return to shop",err) }
	if err:=c.shop(s,Action{Choice:"leave"});err!=nil { t.Fatal(err) }
	if err:=c.effects(s,"replace:common:3");err!=nil { t.Fatal(err) }
	n:=len(s.Deck)
	id:=""
	for _,candidate:=range s.Reward.Offers { if c.Abilities[candidate].LearnFace.allows(s.Face) { id=candidate;break } }
	if id=="" { t.Fatal("no replacement offer") }
	if err:=c.reward(s,Action{Ability:id});err!=nil || s.Reward==nil || s.Reward.Kind!="remove" { t.Fatal("no replacement removal",err) }
	if err:=c.reward(s,Action{Card:s.Deck[0].ID});err!=nil || len(s.Deck)!=n { t.Fatal("replacement size",err) }
	if err:=c.effects(s,"learn_special:guard:3");err!=nil { t.Fatal(err) }
	if len(s.Reward.Offers)!=3 { t.Fatal("special offers",s.Reward) }
	for _,id:=range s.Reward.Offers { if c.Abilities[id].Category!="guard" || c.Abilities[id].Rarity=="starter" { t.Fatal("wrong specialist offer",id) } }
}

func TestCampaignStatisticsAndLegacy(t *testing.T) {
	c:=testCatalog(t);s:=c.newRun(3);e:=c.Encounters["bridge_toll_bully"]
	s.Encounter=e.ID
	if err:=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	f:=s.Combat
	f.Player=Turn{Attack:Grid{3},Armor:Grid{2},Played:[]Played{{Card:Card{Ability:"straight_punch"},Cost:1}}}
	f.Enemy=Turn{Attack:Grid{4}}
	if err:=c.endRound(s);err!=nil { t.Fatal(err) }
	if s.Stats.DamageDealt!=3 || s.Stats.DamageReceived!=2 || s.Stats.ArmorPrevented!=2 || s.Stats.EnergySaved!=1 || s.Stats.Techniques["straight_punch"]!=1 { t.Fatal("statistics",s.Stats) }
	s.adjustGold(5);s.adjustGold(-2);s.adjustFace(2)
	if s.Stats.GoldEarned!=5 || s.Stats.GoldSpent!=2 || s.Stats.HighestFace!=5 { t.Fatal("resource statistics",s.Stats) }
	// Scores and sessions from different campaign rules cannot compete.
	server:=&Server{catalog:c,dir:t.TempDir()}
	id,err:=newSessionID();if err!=nil { t.Fatal(err) }
	// Ordinary balance and encounter adjustments (including the final
	// duel rule) retain the current scoring version and ranked status.
	s.Mode=modeRanked;s.RulesVersion=campaignRulesVersion
	if err=server.save(id,s);err!=nil { t.Fatal(err) }
	current,err:=server.read(id)
	if err!=nil || current.Mode!=modeRanked || current.Stats.Partial { t.Fatal("current ranked journey was downgraded",err) }
	s.Mode=modeRanked;s.RulesVersion=0
	if err=server.save(id,s);err!=nil { t.Fatal(err) }
	got,err:=server.read(id)
	if err!=nil || got.Mode!=modeLegacy || !got.Stats.Partial { t.Fatal("old ranked journey not migrated",err) }
	if err=server.saveScores([]HighScore{{ID:"old",Ranked:true,RulesVersion:0,Score:294}});err!=nil { t.Fatal(err) }
	scores,err:=server.readScores()
	if err!=nil || len(scores)!=1 || scores[0].Ranked { t.Fatal("old score still ranked",scores,err) }
}

func TestDeathCanSubmitRankedScore(t *testing.T) {
	c:=testCatalog(t);server:=&Server{catalog:c,dir:t.TempDir()};id,err:=newSessionID();if err!=nil {t.Fatal(err)}
	s:=c.newRunWithMode(modeRanked,0);e:=c.Encounters["roadside_cutpurse"]
	s.Encounter=e.ID;s.Revision=5
	if err=c.startCombat(s,e);err!=nil { t.Fatal(err) }
	s.Combat.Enemy=Turn{Attack:Grid{100}};s.Combat.Player=Turn{}
	if err=c.endRound(s);err!=nil { t.Fatal(err) }
	if err=server.save(id,s);err!=nil { t.Fatal(err) }
	w:=securityRequest(server.handler(),"POST","/api/action",`{"type":"submit_score","revision":5,"initials":"ABC"}`,&http.Cookie{Name:cookieName,Value:id})
	if w.Code!=200 { t.Fatal(w.Code,w.Body.String()) }
	var view map[string]interface{}
	if json.Unmarshal(w.Body.Bytes(),&view)!=nil || view["outcome"]!="Death" { t.Fatal("death response") }
	scores,err:=server.readScores()
	if err!=nil || len(scores)!=1 || scores[0].Outcome!="Death" || scores[0].Score!=12/3+3/2 || !scores[0].Ranked { t.Fatal(scores,err) }
}

func TestReputationEncounterAlternatives(t *testing.T) {
	c := testCatalog(t)
	bandits := []string{"bandits_village", "bandits_county", "bandits_provincial", "wayside_robbers"}
	officials := []string{"patrol_village", "patrol_county", "patrol_provincial", "roadside_sparrer"}
	for _, group := range []struct {
		ids []string
		meal bool
	}{
		{bandits, true},
		{officials, false},
	} {
		for _, id := range group.ids {
			t.Run(id, func(t *testing.T) {
				e := c.Encounters[id]
				for face := 0; face <= 10; face++ {
					for gold := 0; gold <= 8; gold++ {
						s := c.newRun(1)
						s.Roads = []string{id, "bridge_toll_bully"}
						s.Face, s.Gold, s.Vitality = face, gold, 19
						want := face <= 3 && gold >= 3
						if group.meal {
							want = face < 7 && gold < 3
							if id == "bandits_county" { want = face <= 5 && gold <= 5 }
						}
						if !c.roadChoiceAllowed(s, id, "a") || c.roadChoiceAllowed(s, id, "b") != want {
							t.Fatalf("face=%d gold=%d: wrong road eligibility", face, gold)
						}
						before := undoSnapshot(t, s)
						err := c.act(s, Action{Type: "encounter", Encounter: id, Choice: "b"})
						if !want {
							if err == nil || undoSnapshot(t, s) != before {
								t.Fatalf("face=%d gold=%d: rejected alternative changed state", face, gold)
							}
							continue
						}
						if err != nil {
							t.Fatal(err)
						}
						if s.Phase != "aftermath" || s.Combat != nil || s.Reward != nil || s.LastFight != nil || len(s.Roads) != 0 ||
							len(s.Log) != 1 || s.Log[0].Name != e.Name || s.Log[0].Outcome != e.BLabel || len(s.EntryPoints) != 1 || s.EntryPoints[0] != e.BPoints ||
							s.Stats.Wins != 0 || s.Stats.Losses != 0 || s.Stats.Draws != 0 {
							t.Fatalf("alternative did not resolve as a noncombat encounter: %+v", s)
						}
						if group.meal {
							if s.Gold != gold || s.Face != face || s.Vitality != 20 || s.EntryPoints[0] != 1 {
								t.Fatal("incorrect meal effects or healing cap", s)
							}
						} else if s.Gold != gold-3 || s.Face != max(0, face-1) || s.Vitality != 20 || s.EntryPoints[0] != 2 || s.Stats.GoldSpent != 3 {
							t.Fatal("incorrect bribe effects", s)
						}
						if c.act(s, Action{Type: "encounter", Encounter: id, Choice: "b"}) == nil {
							t.Fatal("resolved alternative could be repeated")
						}
					}
				}
			})
		}
	}
	// A meal heals exactly two when there is room, but cannot bypass a
	// different encounter that is forced by the player's low Face.
	s := c.newRun(1)
	s.Roads = []string{"bandits_village", "patrol_village"}
	s.Face, s.Gold, s.Vitality = 3, 2, 10
	before := undoSnapshot(t, s)
	if c.roadChoiceAllowed(s, "bandits_village", "b") ||
		c.act(s, Action{Type: "encounter", Encounter: "bandits_village", Choice: "b"}) == nil ||
		c.act(s, Action{Type: "skip_road"}) == nil || undoSnapshot(t, s) != before {
		t.Fatal("meal bypassed a forced encounter")
	}
	s.Face = 4
	if err := c.act(s, Action{Type: "encounter", Encounter: "bandits_village", Choice: "b"}); err != nil || s.Vitality != 12 {
		t.Fatal("meal failed to heal exactly two", err)
	}
	// Of several forced authority encounters, bribing either is legal.
	s = c.newRun(1)
	s.Roads = []string{"patrol_village", "roadside_sparrer", "bridge_toll_bully"}
	s.Face, s.Gold = 0, 3
	if !c.hasForcedRoad(s) || !c.roadChoiceAllowed(s, "patrol_village", "b") ||
		!c.roadChoiceAllowed(s, "roadside_sparrer", "b") ||
		c.roadChoiceAllowed(s, "bridge_toll_bully", "a") {
		t.Fatal("wrong forced bribe eligibility")
	}
	if err := c.act(s, Action{Type: "encounter", Encounter: "roadside_sparrer", Choice: "b"}); err != nil || s.Face != 0 || s.Gold != 0 {
		t.Fatal("bribe failed at Face zero", err)
	}
}

func TestGlobalFlawlessVictory(t *testing.T) {
	c := testCatalog(t)
	for _, tc := range []struct {
		id string
		priorDamage, finalDamage, base, points int
		chapter int
		mercy string
	}{
		{"village_sparring_ring", 0, 0, 1, 2, 1, ""},
		{"village_sparring_ring", 0, 1, 1, 1, 1, ""},
		{"bridge_toll_bully", 1, 0, 1, 1, 1, ""},
		{"bridge_toll_bully", 0, 0, 3, 4, 1, ""},
		{"roadside_cutpurse", 0, 0, 2, 3, 1, ""},
		{"the_master_of_the_nine_gates", 0, 0, finalVictoryPoints, finalVictoryPoints+1, 4, ""},
		{"the_master_of_the_nine_gates", 1, 0, finalVictoryPoints, finalVictoryPoints, 4, ""},
		{"patrol_village", 0, 0, 2, 4, 1, "spare"},
		{"patrol_village", 0, 1, 2, 3, 1, "spare"},
		{"patrol_village", 0, 0, 2, 3, 1, "loot"},
		{"patrol_village", 1, 0, 2, 2, 1, "loot"},
	} {
		e := c.Encounters[tc.id]
		old := e
		e.APoints = tc.base
		c.Encounters[tc.id] = e
		s := c.newRun(9)
		s.Chapter, s.Encounter = tc.chapter, e.ID
		s.Vitality = 16 // A flawless victory need not start at full health.
		if err := c.startCombat(s, e); err != nil { t.Fatal(err) }
		if tc.priorDamage > 0 {
			s.Combat.Player = Turn{}
			s.Combat.Enemy = Turn{Attack: Grid{tc.priorDamage}}
			if err := c.endRound(s); err != nil { t.Fatal(err) }
			if s.Phase != "combat" || s.Vitality != 16-tc.priorDamage { t.Fatal("prior round failed", s) }
		}
		s.Combat.Player = Turn{Attack: Grid{100}, Defense: Grid{2}}
		// Block two attack points; only actual damage after defense matters.
		s.Combat.Enemy = Turn{Attack: Grid{2+tc.finalDamage}}
		if err := c.endRound(s); err != nil { t.Fatal(err) }
		if tc.mercy != "" {
			if s.Phase != "mercy" || s.MercyFlawless != (tc.priorDamage+tc.finalDamage == 0) {
				t.Fatal("incorrect pending mercy bonus", tc, s)
			}
			// Reload a pending guard choice to ensure the bonus survives a restart.
			wire, err := json.Marshal(s)
			if err != nil { t.Fatal(err) }
			var resumed Run
			if err := json.Unmarshal(wire, &resumed); err != nil { t.Fatal(err) }
			s = &resumed
			if err := c.mercy(s, tc.mercy); err != nil { t.Fatal(err) }
		}
		if len(s.EntryPoints) != 1 || s.EntryPoints[0] != tc.points || s.Log[0].Outcome != "Victory" ||
			strings.Contains(s.EntryNotes[0], "Flawless victory") != (tc.priorDamage+tc.finalDamage == 0) {
			t.Fatalf("%+v: wrong flawless reward, points %v notes %v", tc, s.EntryPoints, s.EntryNotes)
		}
		c.Encounters[tc.id] = old
	}
	// An objective at the normal cap still awards Face; flawless remains +1 VP.
	e := c.Encounters["the_proud_apprentice"]
	e.APoints = 3
	c.Encounters[e.ID] = e
	s := c.newRun(1)
	s.Encounter = e.ID
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	s.Combat.Player, s.Combat.Enemy = Turn{Attack: Grid{100}}, Turn{}
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if s.EntryPoints[0] != 4 || s.Face != 5 || !strings.Contains(s.EntryNotes[0],"Combat objective completed (+1 Face)") {
		t.Fatal("objective cap interferes with global bonus", s)
	}
	// Damage-free draw does not earn a victory bonus.
	s = c.newRun(1)
	e = c.Encounters["bridge_toll_bully"]
	s.Encounter = e.ID
	if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
	s.Combat.Round = e.RoundLimit
	s.Combat.Player, s.Combat.Enemy = Turn{}, Turn{}
	if err := c.endRound(s); err != nil { t.Fatal(err) }
	if s.Log[0].Outcome != "Draw" || s.EntryPoints[0] != 1 || strings.Contains(s.EntryNotes[0],"Flawless victory") {
		t.Fatal("draw earned victory bonus", s)
	}
}

func TestWealthDrivenBandits(t *testing.T) {
	c := testCatalog(t)
	for _, id := range []string{"bandits_county","bandits_provincial","wayside_robbers","bandits_village","rain_on_the_stone_road"} {
		for face:=0;face<=10;face++ {
			for gold:=0;gold<=12;gold++ {
				s:=c.newRun(1)
				s.Face,s.Gold=face,gold
				s.Roads=[]string{id,"bridge_toll_bully"}
				want:=gold>=8
				if id=="bandits_village" { want=face>=7 }
				if id=="rain_on_the_stone_road" { want=gold>=11 }
				if c.hasForcedRoad(s)!=want || c.roadChoiceAllowed(s,"bridge_toll_bully","a")==want ||
					!c.roadChoiceAllowed(s,id,"a") {
					t.Fatalf("%s Face %d gold %d: incorrect forced gate",id,face,gold)
				}
				if want {
					b:=undoSnapshot(t,s)
					if c.act(s,Action{Type:"encounter",Encounter:"bridge_toll_bully",Choice:"a"})==nil ||
						c.act(s,Action{Type:"skip_road"})==nil || undoSnapshot(t,s)!=b {
						t.Fatal("forced gold or Face gate bypass")
					}
				}
			}
		}
	}
	// A wealthy traveler must fight Rain when offered, not on unrelated roads.
	s:=c.newRun(1)
	s.Face,s.Gold=10,11
	s.Roads=[]string{"bridge_toll_bully"}
	if c.hasForcedRoad(s) { t.Fatal("unoffered Rain encounter forced a fight") }
	s.Roads=[]string{"rain_on_the_stone_road","bridge_toll_bully"}
	if err:=c.act(s,Action{Type:"encounter",Encounter:"rain_on_the_stone_road",Choice:"a"});err!=nil || s.Phase!="combat" || s.Gold!=11 {
		t.Fatal("forced Rain encounter must remain a free fight",err)
	}
	// Both independent conditions may be active simultaneously.
	s=c.newRun(1)
	s.Face,s.Gold=3,8
	s.Roads=[]string{"patrol_village","wayside_robbers","bridge_toll_bully"}
	if !c.roadChoiceAllowed(s,"patrol_village","b") ||
		!c.roadChoiceAllowed(s,"wayside_robbers","a") ||
		c.roadChoiceAllowed(s,"bridge_toll_bully","a") {
		t.Fatal("mixed forced encounter choice failed")
	}
	// The bribe stays a valid alternative when both roads are forced.
	if err:=c.act(s,Action{Type:"encounter",Encounter:"patrol_village",Choice:"b"});err!=nil || s.Gold!=5 {
		t.Fatal("forced authority bribe failed",err)
	}
}

func TestLostScrollPoints(t *testing.T) {
	c:=testCatalog(t)
	for _,tc:=range []struct{choice string; points int}{{"a",1},{"b",2}} {
		s:=c.newRun(1)
		s.Roads=[]string{"the_lost_scroll"}
		if err:=c.encounter(s,"the_lost_scroll",tc.choice);err!=nil { t.Fatal(err) }
		if len(s.EntryPoints)!=1 || s.EntryPoints[0]!=tc.points { t.Fatal("Lost Scroll score",tc,s) }
	}
}

func TestEncounterRewardTuning(t *testing.T) {
	c := testCatalog(t)
	for _, tc := range []struct {
		id, choice string
		points, vitality, face int
	}{
		{"the_disputed_challenge","a",3,10,8},
		{"mountain_spring","a",1,16,5},
		{"stone_steps","b",1,14,5},
		{"the_flooded_ford","a",2,10,7},
		{"the_flooded_ford","b",1,13,4},
		{"roadside_clinic","a",2,18,5},
		{"gift_pilgrim_boots","b",1,10,5},
		{"hungry_pilgrims","b",1,10,4},
		{"the_disputed_challenge","b",1,13,4},
		{"gift_jacket","b",1,11,5},
	} {
		s := c.newRun(42)
		s.Roads = []string{tc.id}
		s.Vitality,s.Face = 10,5
		if err := c.encounter(s,tc.id,tc.choice); err != nil { t.Fatal(err) }
		if s.Phase != "aftermath" || s.Vitality != tc.vitality || s.Face != tc.face ||
			len(s.EntryPoints) != 1 || s.EntryPoints[0] != tc.points || s.Combat != nil {
			t.Fatal("wrong encounter effects", tc,s)
		}
	}
}

func TestLaterAuthoritiesAreLethal(t *testing.T) {
	c:=testCatalog(t)
	for _,id:=range []string{"patrol_county","patrol_provincial"} {
		e:=c.Encounters[id]
		if e.FightType!="lethal" || !e.Mercy { t.Fatal("later authorities must be lethal with mercy",id) }
		for _,win:=range []bool{false,true} {
			s:=c.newRun(1)
			s.Roads=[]string{id};s.Face=0;s.Gold=0
			if !c.hasForcedRoad(s) || c.roadChoiceAllowed(s,id,"b") { t.Fatal("expected forced fight",id) }
			if err:=c.act(s,Action{Type:"encounter",Encounter:id,Choice:"a"});err!=nil { t.Fatal(err) }
			if win {
				s.Combat.Player=Turn{Attack:Grid{100}}
				s.Combat.Enemy=Turn{}
			} else {
				s.Combat.Player=Turn{}
				s.Combat.Enemy=Turn{Attack:Grid{100}}
			}
			if err:=c.endRound(s);err!=nil { t.Fatal(err) }
			if win {
				if s.Phase!="mercy" { t.Fatal("knockout must permit mercy",id,s.Phase) }
				if err:=c.mercy(s,"spare");err!=nil || s.Face!=1 { t.Fatal("failed to spare",err) }
			} else if s.Phase!="finished" || s.Outcome!="Death" || s.Vitality!=0 || s.LastFight.Summary.OpponentWithdrew {
				t.Fatal("lethal defeat not fatal",id,s)
			}
		}
	}
	if c.Encounters["patrol_village"].FightType!="duel" || c.Encounters["roadside_sparrer"].FightType!="duel" { t.Fatal("early/shared watch must stay nonlethal") }
}

func TestFreeShopHasNoRedundantAlternative(t *testing.T) {
	c:=testCatalog(t)
	for _,id:=range []string{"the_traveling_merchant","the_covered_bazaar"} {
		s:=c.newRun(1);s.Roads=[]string{id};s.Gold=0;s.Face=0
		if !c.roadChoiceAllowed(s,id,"a") || c.roadChoiceAllowed(s,id,"b") { t.Fatal("incorrect free shop options",id) }
		before:=undoSnapshot(t,s)
		if c.act(s,Action{Type:"encounter",Encounter:id,Choice:"b"})==nil || undoSnapshot(t,s)!=before { t.Fatal("redundant choice accepted",id) }
		if err:=c.act(s,Action{Type:"encounter",Encounter:id,Choice:"a"});err!=nil || s.Phase!="shop" { t.Fatal("free shop not entered",err) }
		if err:=c.act(s,Action{Type:"shop",Choice:"leave"});err!=nil { t.Fatal("leaving shop without buying failed",err) }
		if s.Gold!=0 || len(s.Log)!=1 || s.EntryPoints[0]!=1 { t.Fatal("leaving free shop changed cost or points",s) }
	}
}

// Use the actual catalogue's new values, not synthetic test overrides.
func TestRiskRewardVictoryPoints(t *testing.T) {
	c := testCatalog(t)
	for _,tc := range []struct{id string; points int}{
		{"village_sparring_ring",2},
		{"bridge_toll_bully",3},
		{"rain_on_the_stone_road",3},
		{"bandits_county",3},
	} {
		for _,damage := range []int{0,1} {
			e := c.Encounters[tc.id]
			s := c.newRun(1)
			s.Encounter = e.ID
			if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
			s.Combat.Player,s.Combat.Enemy = Turn{Attack:Grid{100}},Turn{Attack:Grid{damage}}
			if err := c.endRound(s); err != nil { t.Fatal(err) }
			want := tc.points
			if damage == 0 { want++ }
			if len(s.EntryPoints)!=1 || s.EntryPoints[0]!=want || s.Log[0].Outcome!="Victory" {
				t.Fatalf("%s, damage %d: got points %v, want %d",tc.id,damage,s.EntryPoints,want)
			}
		}
	}
}

// Victory reputation is independent of the optional combat objective and
// does not require the player to claim an offered technique or item.
func TestDuelAndLethalVictoryFace(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.EncounterOrder {
		e := c.Encounters[id]
		if e.Kind != "combat" || (e.FightType != "duel" && e.FightType != "lethal") {
			continue
		}
		t.Run(id, func(t *testing.T) {
			gain := 1
			if e.Chapter == "final" {
				gain = 3
			}
			if e.Mercy || e.AmbushOnly {
				gain = 0 // Defeating officials for loot is not prestigious.
			}
			// Isolate the base Face reward from optional objective rewards.
			original := e
			e.Objective = ""
			c.Encounters[id] = e
			defer func() { c.Encounters[id] = original }()
			for _, startingFace := range []int{3, 9, 10} {
				s := c.newRun(42)
				s.Encounter = id
				if e.Chapter == "final" {
					s.Chapter = 4
				}
				s.Face, s.Stats.HighestFace = startingFace, startingFace
				if err := c.startCombat(s, e); err != nil {
					t.Fatal(err)
				}
				s.Combat.Player, s.Combat.Enemy = Turn{Attack: Grid{100}}, Turn{}
				if err := c.endRound(s); err != nil {
					t.Fatal(err)
				}
				want := min(10, startingFace+gain)
				if e.Mercy {
					if s.Phase != "mercy" || s.Face != startingFace {
						t.Fatalf("authority fight granted Face before decision: %d", s.Face)
					}
					if err := c.mercy(s, "loot"); err != nil {
						t.Fatal(err)
					}
				}
				if s.Face != want || s.Stats.HighestFace != want || s.Stats.Wins != 1 {
					t.Fatalf("starting Face %d: got %d, highest %d; want %d", startingFace, s.Face, s.Stats.HighestFace, want)
				}
				for s.Phase == "reward" {
					if err := c.reward(s, Action{Choice: "skip"}); err != nil {
						t.Fatal(err)
					}
				}
				if s.Face != want {
					t.Fatalf("declining optional rewards changed Face: got %d, want %d", s.Face, want)
				}
			}
		})
	}
	// A draw or loss cannot grant the added victory Face.
	e := c.Encounters["bridge_toll_bully"]
	for _, enemyAttack := range []int{0, 1} {
		s := c.newRun(42)
		s.Encounter = e.ID
		if err := c.startCombat(s, e); err != nil {
			t.Fatal(err)
		}
		s.Combat.Round = e.RoundLimit
		s.Combat.Player, s.Combat.Enemy = Turn{}, Turn{Attack: Grid{enemyAttack}}
		if err := c.endRound(s); err != nil {
			t.Fatal(err)
		}
		if s.Face != 2 || s.Stats.Wins != 0 {
			t.Fatalf("non-win improperly granted Face: %d", s.Face)
		}
	}
}

// A no-rare objective must require a real deckbuilding or combat choice.
func TestNoRareObjectiveAdaptsToDeck(t *testing.T) {
	c := testCatalog(t)
	for _, id := range []string{"the_proud_apprentice", "jade_sash_rival", "iron_lotus_adept"} {
		e := c.Encounters[id]
		if e.Objective != "no_rare" { t.Fatal("expected no-rare encounter", id) }
		for _, tc := range []struct {
			name string
			rare, used bool
			round int
			bonus bool
		}{
			{"starter deck, swift victory", false, false, 3, true},
			{"starter deck, late victory", false, false, 4, false},
			{"rare owned, late victory without it", true, false, 4, true},
			{"rare owned and used, swift victory", true, true, 3, false},
		} {
			t.Run(id+"/"+tc.name,func(t *testing.T) {
				s := c.newRun(1)
				s.Encounter = e.ID
				if tc.rare { s.add("heavenly_axe") }
				want := "swift"
				if tc.rare { want = "no_rare" }
				if c.combatObjective(s,e) != want { t.Fatal("wrong objective") }
				if err := c.startCombat(s,e); err != nil { t.Fatal(err) }
				s.Combat.Round = tc.round
				s.Combat.Player, s.Combat.Enemy = Turn{Attack: Grid{100}}, Turn{}
				if tc.used {
					s.Combat.Player.Played = []Played{{Card:s.Deck[len(s.Deck)-1],Cost:4}}
				}
				if err := c.endRound(s); err != nil { t.Fatal(err) }
				// No enemy damage: the global flawless bonus is independent.
				points, face := e.APoints+1, 4 // All three have a base +1 Face reward.
				if tc.bonus {
					if e.APoints < 3 { points++ } else { face++ }
				}
				if len(s.EntryPoints)!=1 || s.EntryPoints[0]!=points || s.Face!=face ||
					strings.Contains(s.EntryNotes[0],"Combat objective completed")!=tc.bonus ||
					!strings.Contains(s.EntryNotes[0],"Flawless victory") {
					t.Fatal("wrong objective reward", s.EntryPoints, s.Face, s.EntryNotes)
				}
			})
		}
	}
	// Other encounters retain their original objective.
	s := c.newRun(1)
	for _, objective := range []string{"","swift","three_rows","chain"} {
		if c.combatObjective(s,Encounter{Objective:objective})!=objective {
			t.Fatal("unrelated objective changed",objective)
		}
	}
}
