package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

func TestJourneyScoring(t *testing.T) {
	run:=&Run{Chapter:4, FinalResult:"Victory"}
	for i:=0;i<48;i++ { run.Log=append(run.Log,Entry{"Sparring", "Victory"}) }
	run.Log=append(run.Log,Entry{"Final", "Victory"})
	score,entries:=journeyScore(run)
	if score!=294 || entries[48].Points!=150 || 2*entries[48].Points<score { t.Fatal(score,entries[48]) }
	run.RulesVersion=campaignRulesVersion
	score,entries=journeyScore(run)
	if score!=48*3+finalVictoryPoints || entries[48].Points!=finalVictoryPoints || 2*entries[48].Points<score { t.Fatal(score,entries[48]) }
	run.Chapter=3
	run.Log=[]Entry{{"Shop","Visit shop"},{"Fight","Defeat"},{"Fight","Draw"},{"Fight","Victory"}}
	score,entries=journeyScore(run)
	if score!=5 || entries[1].Points!=0 { t.Fatal(score,entries) }
}

func TestScoreSubmissionHTTP(t *testing.T) {
	c:=testCatalog(t)
	s:=&Server{catalog:c,dir:t.TempDir()}
	id,e:=newSessionID();if e!=nil { t.Fatal(e) }
	run:=c.newRunWithMode(modeRanked,0)
	run.Revision=7
	if e=s.save(id,run);e!=nil { t.Fatal(e) }
	req:=func(h http.Handler,method,path,body,origin string,authenticated bool)*httptest.ResponseRecorder{
		r:=httptest.NewRequest(method,"http://localhost"+path,strings.NewReader(body))
		if authenticated { r.AddCookie(&http.Cookie{Name:cookieName,Value:id}) }
		r.Header.Set("Content-Type","application/json")
		r.Header.Set("X-WF-Action","1")
		if origin!="" { r.Header.Set("Origin",origin) }
		w:=httptest.NewRecorder();h.ServeHTTP(w,r);return w
	}
	h:=s.handler()
	submit:=func(initials string)*httptest.ResponseRecorder{
		return req(h,"POST","/api/action",fmt.Sprintf(`{"type":"submit_score","revision":7,"initials":%q}`,initials),"",true)
	}
	if w:=submit("ABC");w.Code!=400 { t.Fatal("unfinished score accepted",w.Code) }
	run.Phase="finished";run.Chapter=4;run.FinalResult="Victory";run.Outcome="Victory"
	run.Log=[]Entry{{"First road","Draw"},{"Last duel","Victory"}}
	run.Gold,run.Face=17,7
	// Equip a refined chest item, leave the other chest item in inventory,
	// and include renewing armor and additional hand size.
	c.acquire(run,"breathing_vest")
	c.acquire(run,"padded_vest")
	c.acquire(run,"cloudwalker_boots")
	c.acquire(run,"woven_headband")
	c.acquire(run,"crane_gloves")
	run.RefinedItems = []string{"breathing_vest"}
	expected := c.gear(run)
	if expected.Armor[4]!=2 || expected.RegenEnergy!=baseRegenEnergy+1 ||
		expected.HandSize!=handSize+1 || expected.MaxVitality!=maxVitality ||
		!expected.RenewingArmor.has(7) || !expected.OpeningSynergy.has(5) ||
		expected.RoundHeal!=1 || expected.TravelHeal!=1 || expected.MaxEnergy!=baseMaxEnergy+1 { t.Fatal("fixture gear",expected) }
	if e=s.save(id,run);e!=nil { t.Fatal(e) }
	for _,bad:=range []string{"","AB","ABCD","A1B","<X>","ÅBC"," A ","A\nB"} {
		if w:=submit(bad);w.Code!=400 { t.Fatal("invalid initials accepted",bad,w.Code) }
	}
	body:=`{"type":"submit_score","revision":7,"initials":"ABC"}`
	if w:=req(h,"POST","/api/action",body,"http://evil.example",true);w.Code!=403 { t.Fatal("cross origin accepted") }
	if w:=req(h,"POST","/api/action",body,"",false);w.Code!=409 { t.Fatal("anonymous submission accepted") }
	if w:=req(h,"POST","/api/action",`{"type":"submit_score","revision":7,"initials":"ABC","score":99999}`,"",true);w.Code!=400 { t.Fatal("client score accepted") }
	if w:=submit("abc");w.Code!=200 { t.Fatal(w.Code,w.Body.String()) }
	if w:=submit("XYZ");w.Code!=409 { t.Fatal("stale replay accepted") }
	if w:=req(h,"POST","/api/action",`{"type":"submit_score","revision":8,"initials":"XYZ"}`,"",true);w.Code!=400 { t.Fatal("second submission accepted") }
	// A later rebalance must not alter the recorded item or totals.
	changed := c.Items["breathing_vest"]
	changed.Armor[4] = 8
	changed.RegenEnergy = 0
	c.Items[changed.ID] = changed
	restarted:=(&Server{catalog:c,dir:s.dir}).handler()
	w:=req(restarted,"GET","/api/scores","","",false)
	var scores []HighScore
	if w.Code!=200 || json.Unmarshal(w.Body.Bytes(),&scores)!=nil || len(scores)!=1 { t.Fatal(w.Code,w.Body.String()) }
	entry:=scores[0]
	if !entry.Ranked || entry.Initials!="ABC" || entry.Score!=finalVictoryPoints+1+5+3 || len(entry.Journey)!=2 || entry.Journey[1].Points!=finalVictoryPoints || strings.Contains(w.Body.String(),id) { t.Fatal(entry) }
	if entry.EndBonus==nil || *entry.EndBonus!=(EndResourceBonus{Gold:17,Face:7,GoldPoints:5,FacePoints:3}) {
		t.Fatal("ending resources or point breakdown missing",entry.EndBonus)
	}
	loaded, err := s.read(id)
	if err!=nil || !loaded.ScoreSubmitted || loaded.Score!=entry.Score || loaded.EndBonus==nil || *loaded.EndBonus!=*entry.EndBonus {
		t.Fatal("submitted result changed on reload",loaded,err)
	}
	equipment := entry.Equipment
	if equipment==nil || equipment.Totals!=expected || len(equipment.Items)!=5 {
		t.Fatal("equipment snapshot missing or changed",equipment)
	}
	breathing,padded,boots,headband := equipment.Items[0],equipment.Items[1],equipment.Items[2],equipment.Items[3]
	if breathing.ID!="breathing_vest" || !breathing.Equipped || !breathing.Upgraded ||
		breathing.Armor[4]!=2 || breathing.RegenEnergy!=1 ||
		padded.ID!="padded_vest" || padded.Equipped || padded.Upgraded || padded.MaxVitality!=2 ||
		!boots.Equipped || !boots.Renewing || !headband.Equipped || headband.HandSize!=1 {
		t.Fatal("wrong historical item values",equipment.Items)
	}
	// Object member order is not part of the JSON API. Inspect exact keys,
	// including the new vulnerability field, rather than serialized prefixes.
	var wire []map[string]json.RawMessage
	if err := json.Unmarshal(w.Body.Bytes(), &wire); err != nil || len(wire) != 1 {
		t.Fatal("invalid score response", err)
	}
	var wireEquipment, wireTotals map[string]json.RawMessage
	if err := json.Unmarshal(wire[0]["equipment"], &wireEquipment); err != nil {
		t.Fatal("missing equipment object", err)
	}
	if err := json.Unmarshal(wireEquipment["totals"], &wireTotals); err != nil {
		t.Fatal("missing equipment totals", err)
	}
	for _, key := range []string{"maxEnergy", "regenEnergy", "maxVitality", "handSize", "roundHeal", "travelHeal", "armor", "renewingArmor", "openingSynergy", "vulnerability"} {
		if _, ok := wireTotals[key]; !ok {
			t.Fatalf("missing equipment totals JSON field %q", key)
		}
	}
	var wireItems []map[string]json.RawMessage
	if err := json.Unmarshal(wireEquipment["items"], &wireItems); err != nil || len(wireItems) != 5 {
		t.Fatal("missing equipment items", err)
	}
	for _, item := range wireItems {
		for _, key := range []string{"id", "equipped", "upgraded", "armor", "vulnerability"} {
			if _, ok := item[key]; !ok {
				t.Fatalf("missing equipment item JSON field %q", key)
			}
		}
	}
}

func TestRankedDeathScoreAfterReload(t *testing.T) {
	c:=testCatalog(t)
	server:=&Server{catalog:c,dir:t.TempDir()}
	id,err:=newSessionID();if err!=nil { t.Fatal(err) }
	run:=c.newRunWithMode(modeRanked,0)
	run.Revision=7
	run.record("First road","Victory",2,"")
	run.Chapter=2
	e:=c.Encounters["patrol_county"]
	run.Encounter=e.ID
	if err=c.startCombat(run,e);err!=nil { t.Fatal(err) }
	run.Combat.Player=Turn{};run.Combat.Enemy=Turn{Attack:Grid{100}}
	if err=c.endRound(run);err!=nil { t.Fatal(err) }
	if run.Outcome!="Death" || run.Phase!="finished" || run.Mode!=modeRanked { t.Fatal("ranked lethal death",run) }
	if err=server.save(id,run);err!=nil { t.Fatal(err) }
	restarted:=&Server{catalog:c,dir:server.dir}
	loaded,err:=restarted.read(id)
	if err!=nil || loaded.Mode!=modeRanked || loaded.RulesVersion!=campaignRulesVersion { t.Fatal("rank lost on restart",err) }
	req:=httptest.NewRequest("POST","http://localhost/api/action",strings.NewReader(`{"type":"submit_score","revision":7,"initials":"ABC"}`))
	req.AddCookie(&http.Cookie{Name:cookieName,Value:id})
	req.Header.Set("Content-Type","application/json")
	req.Header.Set("X-WF-Action","1")
	w:=httptest.NewRecorder();restarted.handler().ServeHTTP(w,req)
	if w.Code!=200 { t.Fatal(w.Code,w.Body.String()) }
	scores,err:=restarted.readScores()
	if err!=nil || len(scores)!=1 || !scores[0].Ranked || scores[0].Outcome!="Death" || scores[0].Score!=2+12/3+3/2 { t.Fatal("ranked death did not retain score",scores,err) }
	if gear:=scores[0].Equipment; gear==nil || gear.Items==nil || len(gear.Items)!=0 || gear.Totals!=c.gear(run) {
		t.Fatal("empty final equipment should still have recorded base stats",gear)
	}
}

// The rebalance separates comparable ranked scores from older results without
// erasing saved progress, historical points, or fully collected statistics.
func TestScoringRebalancePreservesVersionOneRecords(t *testing.T) {
	c := testCatalog(t)
	server := &Server{catalog:c,dir:t.TempDir()}
	id, err := newSessionID()
	if err != nil { t.Fatal(err) }
	old := c.newRunWithMode(modeRanked,0)
	old.RulesVersion = 1
	old.record("Bridge Toll Bully","Victory",1,"")
	old.Stats.Wins = 1
	if err := server.save(id,old); err != nil { t.Fatal(err) }
	loaded, err := server.read(id)
	if err != nil { t.Fatal(err) }
	if loaded.Mode != modeLegacy || loaded.Score != 1 || loaded.EntryPoints[0] != 1 ||
		loaded.Stats.Partial || loaded.Stats.Wins != 1 {
		t.Fatal("previously recorded progress changed",loaded)
	}
	// A journey that already finished keeps its stored boss points.
	old.Chapter,old.FinalResult,old.Outcome,old.Phase = 4,"Victory","Victory","finished"
	old.record("The Master of the Nine Gates","Victory",legacyFinalVictoryPoints,"")
	if err := server.save(id,old); err != nil { t.Fatal(err) }
	loaded,err = server.read(id)
	if err != nil || loaded.Mode != modeLegacy || loaded.Score != 151 ||
		loaded.EntryPoints[1] != legacyFinalVictoryPoints { t.Fatal("old final victory re-scored",loaded,err) }
	if err := server.saveScores([]HighScore{{ID:"v1",Ranked:true,RulesVersion:1,Score:151,Journey:[]ScoredEntry{{Name:"Final",Outcome:"Victory",Points:150}}}}); err != nil { t.Fatal(err) }
	entries,err := server.readScores()
	if err != nil || len(entries)!=1 || entries[0].Ranked || entries[0].Score!=151 || entries[0].Journey[0].Points!=150 || entries[0].Equipment!=nil {
		t.Fatal("archived score changed",entries,err)
	}
}

func TestEndResourceBonus(t *testing.T) {
	c := testCatalog(t)
	for _, tc := range []struct{gold,face,goldPoints,facePoints int}{
		{0,0,0,0}, {2,1,0,0}, {3,2,1,1}, {17,7,5,3}, {30,10,10,5},
	} {
		for _, outcome := range []string{"Victory","Draw","Defeat","Death"} {
			r := c.newRun(1)
			r.Gold,r.Face = tc.gold,tc.face
			r.record("First road","Passed",1,"")
			if score,_:=journeyScore(r);score!=1 || endResourceBonus(r)!=nil {
				t.Fatal("bonus granted before end",score)
			}
			r.Phase,r.Outcome = "finished",outcome
			b := endResourceBonus(r)
			if b==nil || *b!=(EndResourceBonus{Gold:tc.gold,Face:tc.face,GoldPoints:tc.goldPoints,FacePoints:tc.facePoints}) {
				t.Fatal("wrong end bonus",tc,b)
			}
			score,entries := journeyScore(r)
			if score!=1+tc.goldPoints+tc.facePoints || len(entries)!=1 || entries[0].Points!=1 {
				t.Fatal("incorrect total or encounter history",score,entries)
			}
			r.Mode=modeTutorial
			if score,_:=journeyScore(r);score!=1 || endResourceBonus(r)!=nil {
				t.Fatal("tutorial received end bonus",score)
			}
		}
	}
}

func TestHistoricalRankedScoresRemainUnchanged(t *testing.T) {
	c:=testCatalog(t)
	server:=&Server{catalog:c,dir:t.TempDir()}
	id,err:=newSessionID()
	if err!=nil { t.Fatal(err) }
	r:=c.newRunWithMode(modeRanked,0)
	r.Phase,r.Outcome,r.ScoreSubmitted="finished","Death",true
	r.Gold,r.Face=100,10
	r.record("Old road","Passed",2,"")
	if err=server.save(id,r);err!=nil { t.Fatal(err) }
	if err=server.saveScores([]HighScore{{ID:"historical",Ranked:true,RulesVersion:campaignRulesVersion,Score:2,Initials:"OLD"}});err!=nil { t.Fatal(err) }
	loaded,err:=server.read(id)
	if err!=nil || loaded.Mode!=modeRanked || loaded.Score!=2 || loaded.EndBonus!=nil {
		t.Fatal("historical submitted journey was changed",loaded,err)
	}
	entries,err:=server.readScores()
	if err!=nil || len(entries)!=1 || !entries[0].Ranked || entries[0].Score!=2 || entries[0].EndBonus!=nil {
		t.Fatal("historical ranked score was changed",entries,err)
	}
	// The current rules version, including an in-progress pre-update journey,
	// remains ranked; only the newly completed result gains the bonus.
	loaded.Phase,loaded.ScoreSubmitted="travel",false
	if err=server.save(id,loaded);err!=nil { t.Fatal(err) }
	loaded,err=server.read(id)
	if err!=nil || loaded.Mode!=modeRanked || loaded.Score!=2 || loaded.EndBonus!=nil {
		t.Fatal("active ranked journey was changed",loaded,err)
	}
	loaded.Phase="finished"
	server.refreshDerived(loaded)
	if loaded.Score!=2+100/3+10/2 { t.Fatal("newly finished journey lacks bonus",loaded.Score) }
	if err=server.submitScore(id,loaded,"NEW");err!=nil { t.Fatal(err) }
	entries,err=server.readScores()
	if err!=nil || len(entries)!=2 || !entries[0].Ranked || !entries[1].Ranked || entries[0].Score!=40 || entries[1].Score!=2 {
		t.Fatal("mixed ranked leaderboard invalid",entries,err)
	}
}


// A historical entry updated by the opt-in journal backfill is also shown
// correctly if the corresponding previously submitted journey still exists.
func TestRecoveredArchivedBonusShownOnReload(t *testing.T) {
	c:=testCatalog(t)
	server:=&Server{catalog:c,dir:t.TempDir()}
	id,err:=newSessionID()
	if err!=nil { t.Fatal(err) }
	r:=c.newRunWithMode(modeRanked,0)
	r.Revision,r.Phase,r.Outcome,r.ScoreSubmitted=8,"finished","Victory",true
	r.Gold,r.Face=17,7
	r.record("Last road","Victory",3,"")
	if err=server.save(id,r);err!=nil { t.Fatal(err) }
	bonus:=&EndResourceBonus{Gold:17,Face:7,GoldPoints:5,FacePoints:3}
	if err=server.saveScores([]HighScore{{ID:scoreID(id,7),Ranked:true,RulesVersion:campaignRulesVersion,Score:11,EndBonus:bonus}});err!=nil { t.Fatal(err) }
	loaded,err:=server.read(id)
	if err!=nil || loaded.Score!=11 || loaded.EndBonus==nil || *loaded.EndBonus!=*bonus {
		t.Fatal("matching archived bonus missing from saved result",loaded,err)
	}
}
