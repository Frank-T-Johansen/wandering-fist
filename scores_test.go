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
	restarted:=(&Server{catalog:c,dir:s.dir}).handler()
	w:=req(restarted,"GET","/api/scores","","",false)
	var scores []HighScore
	if w.Code!=200 || json.Unmarshal(w.Body.Bytes(),&scores)!=nil || len(scores)!=1 { t.Fatal(w.Code,w.Body.String()) }
	entry:=scores[0]
	if !entry.Ranked || entry.Initials!="ABC" || entry.Score!=finalVictoryPoints+1 || len(entry.Journey)!=2 || entry.Journey[1].Points!=finalVictoryPoints || strings.Contains(w.Body.String(),id) { t.Fatal(entry) }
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
	if err!=nil || len(scores)!=1 || !scores[0].Ranked || scores[0].Outcome!="Death" || scores[0].Score!=2 { t.Fatal("ranked death did not retain score",scores,err) }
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
	if err != nil || len(entries)!=1 || entries[0].Ranked || entries[0].Score!=151 || entries[0].Journey[0].Points!=150 {
		t.Fatal("archived score changed",entries,err)
	}
}
