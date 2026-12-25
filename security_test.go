package main

import (
	"bytes"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
	"time"
)

func securityRequest(h http.Handler, method, path, body string, cookie *http.Cookie) *httptest.ResponseRecorder {
	r := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("X-WF-Action", "1")
	if cookie != nil {
		r.AddCookie(cookie)
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w,r)
	return w
}

func decodePublic(t *testing.T, w *httptest.ResponseRecorder) map[string]interface{} {
	t.Helper()
	var view map[string]interface{}
	if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &view) != nil {
		t.Fatalf("state: %d %s", w.Code, w.Body.String())
	}
	for _,key := range []string{"randomCounter","travelPile","travelDiscard","commonPile","commonDiscard","commonReady","pending","auditId","nextId"} {
		if _,ok := view[key]; ok { t.Fatalf("private field exposed: %s", key) }
	}
	return view
}

func TestPrivateStateAndRankedModeHTTP(t *testing.T) {
	c := testCatalog(t)
	s := &Server{catalog:c,dir:t.TempDir()}
	h := s.handler()
	w := securityRequest(h,"POST","/api/action",`{"type":"new","revision":0}`,nil)
	view := decodePublic(t,w)
	if view["mode"] != modeRanked {
		t.Fatal("random journey is not ranked",view["mode"])
	}
	if _,ok := view["seed"]; ok { t.Fatal("ranked seed exposed") }
	cookie := w.Result().Cookies()[0]
	run,err := s.read(cookie.Value)
	if err != nil || run == nil || run.Mode != modeRanked || len(run.AuditID)!=64 || len(run.TravelPile)==0 {
		t.Fatalf("ranked save missing private state: %v",err)
	}
	if err = c.startCombat(run,c.Encounters["bridge_toll_bully"]); err != nil { t.Fatal(err) }
	if err = s.save(cookie.Value,run);err != nil { t.Fatal(err) }
	view = decodePublic(t,securityRequest(h,"GET","/api/state","",cookie))
	f,ok := view["combat"].(map[string]interface{})
	if !ok { t.Fatal("missing combat view") }
	for _,key := range []string{"draw","discard","pattern"} {
		if _,ok := f[key];ok { t.Fatalf("private combat field exposed: %s",key) }
	}
	if f["drawCount"] != float64(len(run.Combat.Draw)) || f["discardCount"] != float64(len(run.Combat.Discard)) || f["hand"]==nil || f["enemy"]==nil {
		t.Fatal("public combat view incomplete",f)
	}
	for key, pile := range map[string][]Card{"drawContents":run.Combat.Draw, "discardContents":run.Combat.Discard} {
		var got []publicPileEntry
		encoded, err := json.Marshal(f[key])
		if err != nil || json.Unmarshal(encoded, &got) != nil || !reflect.DeepEqual(got, publicPile(pile)) {
			t.Fatalf("%s: %s",key,encoded)
		}
		for _, entry := range f[key].([]interface{}) {
			if len(entry.(map[string]interface{})) != 3 { t.Fatal("extra pile fields",entry) }
		}
	}
	// Verify the same projection after an accepted combat action.
	view = decodePublic(t,securityRequest(h,"POST","/api/action",`{"type":"end_round","revision":1}`,cookie))
	if _,ok := view["seed"];ok { t.Fatal("ranked seed exposed by action") }
	if f,ok := view["combat"].(map[string]interface{});ok {
		if _,ok := f["draw"];ok { t.Fatal("draw pile exposed by action") }
	}
	// An explicit zero seed is practice, not ranked.
	w = securityRequest(h,"POST","/api/action",`{"type":"new","revision":2,"seed":0}`,cookie)
	view = decodePublic(t,w)
	if view["mode"] != modePractice || view["seed"] != float64(0) { t.Fatal("zero seed must be practice") }
	practice,err := s.read(cookie.Value)
	if err != nil || practice == nil { t.Fatal(err) }
	same := c.newRun(0)
	if !reflect.DeepEqual(practice.Roads,same.Roads) || !reflect.DeepEqual(practice.TravelPile,same.TravelPile) ||
		!reflect.DeepEqual(practice.CommonPile,same.CommonPile) { t.Fatal("practice seed no longer reproducible") }
	if practice.AuditID==run.AuditID { t.Fatal("new journey reused audit ID") }
}

func TestUnrankedCannotSubmitHTTP(t *testing.T) {
	c := testCatalog(t)
	s := &Server{catalog:c,dir:t.TempDir()}
	h := s.handler()
	for _,mode := range []string{modePractice,""} {
		id,err := newSessionID()
		if err != nil { t.Fatal(err) }
		run := c.newRun(123)
		run.Mode=mode
		run.Revision=9
		run.Phase="finished"
		run.Chapter=4
		run.Outcome="Victory"
		run.FinalResult="Victory"
		run.Log=[]Entry{{"Final duel","Victory"}}
		if err=s.save(id,run);err!=nil { t.Fatal(err) }
		cookie := &http.Cookie{Name:cookieName,Value:id}
		view := decodePublic(t,securityRequest(h,"GET","/api/state","",cookie))
		want:=mode
		if want=="" { want=modeLegacy }
		if view["mode"]!=want { t.Fatalf("mode %q, want %q",view["mode"],want) }
		w := securityRequest(h,"POST","/api/action",`{"type":"submit_score","revision":9,"initials":"ABC"}`,cookie)
		if w.Code!=400 { t.Fatal("unranked score accepted",w.Code,w.Body.String()) }
	}
	scores,err := s.readScores()
	if err!=nil || len(scores)!=0 { t.Fatal("unranked score persisted",err,scores) }
}

func TestRankedScoresAreSeparateFromLegacy(t *testing.T) {
	s:=&Server{catalog:testCatalog(t),dir:t.TempDir()}
	legacy:=make([]HighScore,scoreLimit)
	for i:=range legacy {
		legacy[i]=HighScore{ID:fmt.Sprint(i),Initials:"OLD",Score:294,Outcome:"Victory"}
	}
	if err:=s.saveScores(legacy);err!=nil { t.Fatal(err) }
	id,err:=newSessionID()
	if err!=nil { t.Fatal(err) }
	run:=s.catalog.newRunWithMode(modeRanked,0)
	run.Phase="finished"
	run.Log=[]Entry{{"First encounter","Passed"}}
	if err=s.submitScore(id,run,"NEW");err!=nil { t.Fatal(err) }
	scores,err:=s.readScores()
	if err!=nil || len(scores)!=scoreLimit+1 { t.Fatal("legacy scores displaced ranked entry",err,len(scores)) }
	ranked:=0
	for _,score:=range scores { if score.Ranked { ranked++;if score.Initials!="NEW" { t.Fatal(score) } } }
	if ranked!=1 { t.Fatal("incorrect ranked flag count",ranked) }
}

func TestStructuredActionAudit(t *testing.T) {
	var buf bytes.Buffer
	s:=&Server{catalog:testCatalog(t),dir:t.TempDir(),audit:log.New(&buf,"",0)}
	h:=s.handler()
	w:=securityRequest(h,"POST","/api/action",`{"type":"new","revision":0,"seed":987654321,"initials":"IGNORED_PAYLOAD"}`,nil)
	view:=decodePublic(t,w)
	cookie:=w.Result().Cookies()[0]
	run,err:=s.read(cookie.Value)
	if err!=nil || run==nil { t.Fatal(err) }
	if view["mode"]!=modePractice { t.Fatal("expected practice") }
	if w:=securityRequest(h,"POST","/api/action",`{"type":"continue","revision":0}`,cookie);w.Code!=409 { t.Fatal(w.Code) }
	if w:=securityRequest(h,"POST","/api/action",`{"type":"continue","revision":1}`,cookie);w.Code!=400 { t.Fatal(w.Code) }
	if w:=securityRequest(h,"POST","/api/action",`{"type":"unknown-ATTACK_PAYLOAD","revision":1}`,cookie);w.Code!=400 { t.Fatal(w.Code) }
	if w:=securityRequest(h,"POST","/api/action",`{"type":"new","revision":1}`,cookie);w.Code!=200 { t.Fatal(w.Code) }
	raw:=buf.String()
	for _,secret:=range []string{cookie.Value,"987654321","IGNORED_PAYLOAD","ATTACK_PAYLOAD","travelPile","randomCounter","auditId"} {
		if strings.Contains(raw,secret) { t.Fatalf("audit leaks %q",secret) }
	}
	lines:=strings.Split(strings.TrimSpace(raw),"\n")
	if len(lines)!=5 { t.Fatal("wrong number of audit entries",len(lines)) }
	var events []auditEvent
	for _,line:=range lines {
		var e auditEvent
		if err:=json.Unmarshal([]byte(line),&e);err!=nil { t.Fatal(err) }
		if _,err:=time.Parse(time.RFC3339Nano,e.Time);err!=nil { t.Fatal(err) }
		if e.Session != auditSession(cookie.Value) { t.Fatal("session correlation missing") }
		events=append(events,e)
	}
	if events[0].Reason!="accepted" || events[0].Journey!=run.AuditID || events[0].Visible["roads"]==nil ||
		events[1].Reason!="stale_revision" || events[2].Reason!="rule_rejected" || events[3].Action!="unknown" ||
		events[4].PreviousJourney!=run.AuditID || events[4].Journey==run.AuditID || events[4].After["mode"]!=modeRanked {
		t.Fatal("audit missing expected details",events)
	}
}

func TestPublicPileContentsNeverExposeOrder(t *testing.T) {
	cards := []Card{{ID: 9, Ability: "b"}, {ID: 7, Ability: "a", Upgraded: true}, {ID: 2, Ability: "a"}, {ID: 6, Ability: "b"}}
	original := append([]Card(nil), cards...)
	want := []publicPileEntry{{"a", false, 1}, {"a", true, 1}, {"b", false, 2}}
	if got := publicPile(cards); !reflect.DeepEqual(got, want) { t.Fatal(got) }
	if !reflect.DeepEqual(cards, original) { t.Fatal("pile was modified") }
	for i, j := 0, len(cards)-1; i<j; i,j=i+1,j-1 { cards[i], cards[j] = cards[j], cards[i] }
	if got := publicPile(cards); !reflect.DeepEqual(got, want) { t.Fatal("ordering leaked", got) }
	for _, pile := range [][]Card{nil, {}} {
		if encoded, _ := json.Marshal(publicPile(pile)); string(encoded) != "[]" { t.Fatal(string(encoded)) }
	}
}
