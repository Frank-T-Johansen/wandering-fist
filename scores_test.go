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
	if !entry.Ranked || entry.Initials!="ABC" || entry.Score!=151 || len(entry.Journey)!=2 || entry.Journey[1].Points!=150 || strings.Contains(w.Body.String(),id) { t.Fatal(entry) }
}
