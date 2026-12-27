package main

import (
	"encoding/json"
	"net/http"
	"net/http/cookiejar"
	"net/http/httptest"
	"reflect"
	"strings"
	"testing"
)

// Replays the same recommendations the player sees, through the real
// validated action dispatcher. Changing a card cost, encounter pattern or
// reward must deliberately update the lesson if this test stops working.
func replayTutorial(t *testing.T, c *Catalog, s *Run, stopStep int) {
	t.Helper()
	for i:=0; i<160; i++ {
		if s.Step>=stopStep || s.Phase=="finished" { return }
		hint:=tutorialRecommendation(c,s)
		if hint.Action==nil || hint.Action.Type=="restart_lesson" || hint.Action.Type=="undo" {
			t.Fatalf("lesson %d %s round guide stopped: %+v, state=%+v",s.Step+1,s.Phase,hint,s.Combat)
		}
		if strings.HasPrefix(hint.Text,"Adapt the sequence:") || strings.HasPrefix(hint.Text,"No affordable technique") || strings.HasPrefix(hint.Text,"End the round. No further") {
			t.Fatalf("unchanged tutorial should follow its authored script: lesson %d: %s",s.Step+1,hint.Text)
		}
		if hint.Action.Type=="play" && (hint.Preview==nil || hint.Preview.Cost>s.Combat.Player.Energy || hint.Text=="") {
			t.Fatal("missing or unaffordable combat advice",hint)
		}
		if err:=c.act(s,*hint.Action);err!=nil {
			t.Fatalf("lesson %d %s, action %+v: %v",s.Step+1,s.Phase,*hint.Action,err)
		}
		// Save/load within every lesson, including an unresolved combat.
		data,err:=json.Marshal(s);if err!=nil { t.Fatal(err) }
		var loaded Run
		if err=json.Unmarshal(data,&loaded);err!=nil { t.Fatal(err) }
		*s=loaded
		if s.Vitality<0 || s.Gold<0 || s.Face<0 || s.Face>10 || len(s.Deck)<minDeck || s.Mode!=modeTutorial {
			t.Fatalf("invalid tutorial state after %+v",*hint.Action)
		}
		if s.Combat!=nil && s.Combat.Player.Energy<0 { t.Fatal("negative tutorial energy") }
	}
	t.Fatal("tutorial replay exceeded action budget")
}

func TestTutorialReplay(t *testing.T) {
	c:=testCatalog(t)
	s,err:=c.newTutorialRun();if err!=nil { t.Fatal(err) }
	replayTutorial(t,c,s,len(tutorialLessons))
	if s.Mode!=modeTutorial || s.Phase!="finished" || s.Outcome!="Tutorial complete" ||
		s.Step!=8 || len(s.Log)!=8 || s.Chapter!=1 || s.Stats.Wins!=3 ||
		s.Stats.Losses!=0 || s.RandomCounter!=0 || s.Vitality<=0 ||
		s.Equipped["chest"]!="breathing_vest" || tutorialCard(s,"jump",false)!=0 ||
		!tutorialUpgraded(s,"right_cross_punch") || len(s.TutorialCheckpoint)!=0 {
		t.Fatalf("tutorial did not finish as designed: %+v",s)
	}
	for i,lesson:=range tutorialLessons {
		if want:=c.Encounters[lesson.Encounter].Name; s.Log[i].Name!=want {
			t.Fatalf("lesson %d: %q, want %q",i,s.Log[i].Name,want)
		}
	}
	// Catalogue ordering changes (including adding unrelated content) must
	// not reshuffle these lessons, hands or offers.
	for i,j:=0,len(c.AbilityOrder)-1;i<j;i,j=i+1,j-1 { c.AbilityOrder[i],c.AbilityOrder[j]=c.AbilityOrder[j],c.AbilityOrder[i] }
	for i,j:=0,len(c.EncounterOrder)-1;i<j;i,j=i+1,j-1 { c.EncounterOrder[i],c.EncounterOrder[j]=c.EncounterOrder[j],c.EncounterOrder[i] }
	other,err:=c.newTutorialRun();if err!=nil { t.Fatal(err) }
	replayTutorial(t,c,other,len(tutorialLessons))
	if !reflect.DeepEqual(s,other) { t.Fatal("tutorial changed when catalogue order changed") }
}

func TestTutorialCheckpointAndDeviation(t *testing.T) {
	c:=testCatalog(t)
	s,err:=c.newTutorialRun();if err!=nil { t.Fatal(err) }
	initialDeck:=append([]Card{},s.Deck...)
	if err=c.act(s,*tutorialRecommendation(c,s).Action);err!=nil { t.Fatal(err) }
	wrong:=tutorialCard(s,"right_cross_punch",false)
	if err=c.act(s,Action{Type:"play",Card:wrong});err!=nil { t.Fatal(err) }
	if a:=tutorialRecommendation(c,s).Action;a==nil||a.Type!="undo" { t.Fatal("guide did not offer undo") }
	if err=c.act(s,Action{Type:"undo"});err!=nil { t.Fatal(err) }
	if a:=tutorialRecommendation(c,s).Action;a==nil||a.Card!=tutorialCard(s,"high_block",false) { t.Fatal("guide did not resume") }
	s.Revision=22;s.AuditID="test-checkpoint"
	if err=c.act(s,Action{Type:"restart_lesson"});err!=nil { t.Fatal(err) }
	if s.Phase!="travel" || s.Combat!=nil || s.Step!=0 || s.Revision!=22 || s.AuditID!="test-checkpoint" || !reflect.DeepEqual(s.Deck,initialDeck) { t.Fatal("invalid checkpoint restoration") }

	replayTutorial(t,c,s,3)
	if s.Step!=3 || s.Phase!="travel" { t.Fatal("did not reach shop") }
	gold,deckSize,logLength:=s.Gold,len(s.Deck),len(s.Log)
	if err=c.act(s,*tutorialRecommendation(c,s).Action);err!=nil { t.Fatal(err) }
	if err=c.act(s,Action{Type:"shop",Choice:"leave"});err!=nil { t.Fatal(err) }
	if err=c.act(s,Action{Type:"continue"});err==nil { t.Fatal("skipped required shop lesson") }
	if a:=tutorialRecommendation(c,s).Action;a==nil||a.Type!="restart_lesson" { t.Fatal("no recovery guidance") }
	if err=c.act(s,Action{Type:"restart_lesson"});err!=nil { t.Fatal(err) }
	if s.Gold!=gold || len(s.Deck)!=deckSize || len(s.Log)!=logLength || s.Shop!=nil || s.Step!=3 { t.Fatal("retry lost earlier lessons") }
	replayTutorial(t,c,s,len(tutorialLessons))
	if s.Outcome!="Tutorial complete" { t.Fatal(s.Outcome) }

	regular:=c.newRunWithMode(modeRanked,0)
	if err=c.act(regular,Action{Type:"restart_lesson"});err==nil { t.Fatal("ranked checkpoint action accepted") }
}

func TestTutorialHTTPIsolation(t *testing.T) {
	srv:=&Server{catalog:testCatalog(t),dir:t.TempDir()}
	h:=srv.handler()
	req:=func(method,path,body string,tutorial bool,cookies ...*http.Cookie)*httptest.ResponseRecorder {
		r:=httptest.NewRequest(method,"http://localhost"+path,strings.NewReader(body))
		r.Header.Set("X-WF-Action","1");r.Header.Set("Content-Type","application/json")
		if tutorial { r.Header.Set("X-WF-Tutorial","1") }
		for _,cookie:=range cookies { r.AddCookie(cookie) }
		w:=httptest.NewRecorder();h.ServeHTTP(w,r);return w
	}
	regular:=req("POST","/api/action",`{"type":"new","revision":0}`,false)
	if regular.Code!=200 { t.Fatal(regular.Code,regular.Body.String()) }
	mainCookie:=regular.Result().Cookies()[0]
	if w:=req("POST","/api/action",`{"type":"new_tutorial","revision":1}`,false,mainCookie);w.Code!=400 { t.Fatal("tutorial replaced regular save",w.Code) }
	if w:=req("POST","/api/action",`{"type":"new","revision":0}`,true,mainCookie);w.Code!=400 { t.Fatal("ranked game entered tutorial slot",w.Code) }
	if w:=req("POST","/api/action",`{"type":"new_tutorial","revision":0,"seed":123}`,true,mainCookie);w.Code!=400 { t.Fatal("custom tutorial seed accepted",w.Code) }
	created:=req("POST","/api/action",`{"type":"new_tutorial","revision":0}`,true,mainCookie)
	if created.Code!=200 { t.Fatal(created.Code,created.Body.String()) }
	lessonCookie:=created.Result().Cookies()[0]
	if lessonCookie.Name!=cookieName+"_tutorial" || lessonCookie.Value==mainCookie.Value { t.Fatal("tutorial does not have a separate save cookie") }
	data:=decodePublic(t,created)
	if data["mode"]!=modeTutorial || data["tutorialHint"]==nil || data["tutorialTotal"]!=float64(8) { t.Fatal("missing tutorial guide") }
	for _,key:=range []string{"tutorialCheckpoint","seed","randomCounter","travelPile"} { if _,ok:=data[key];ok { t.Fatal("leaked",key) } }
	if w:=req("POST","/api/action",`{"type":"submit_score","revision":1,"initials":"ABC"}`,true,mainCookie,lessonCookie);w.Code!=400 { t.Fatal("tutorial score accepted",w.Code) }
	if w:=req("POST","/api/action",`{"type":"restart_lesson","revision":0}`,true,mainCookie,lessonCookie);w.Code!=409 { t.Fatal("stale restart accepted",w.Code) }
	if w:=req("POST","/api/action",`{"type":"restart_lesson","revision":1}`,true,mainCookie,lessonCookie);w.Code!=200 { t.Fatal("restart failed",w.Body.String()) }

	original:=req("GET","/api/state","",false,mainCookie,lessonCookie)
	if original.Code!=200 || !reflect.DeepEqual(decodePublic(t,regular),decodePublic(t,original)) { t.Fatal("regular journey changed") }
	resumed:=req("GET","/api/state","",true,mainCookie,lessonCookie)
	if resumed.Code!=200 || decodePublic(t,resumed)["revision"]!=float64(2) { t.Fatal("tutorial did not resume") }
	forged:=&http.Cookie{Name:lessonCookie.Name,Value:mainCookie.Value}
	if w:=req("GET","/api/state","",true,forged);w.Code!=409 { t.Fatal("cross-mode cookie accepted",w.Code) }
	srv.testInstance=true
	r:=httptest.NewRequest("GET","/api/state",nil);r.Header.Set("X-WF-Tutorial","1")
	if srv.slotCookieName(r)!=testCookieName+"_tutorial" { t.Fatal("test tutorial cookie conflicts with production") }
}

// Exercise the real Set-Cookie / Cookie round trip over HTTPS, including the
// first encounter action, with no pre-existing regular save. The deployment
// config test separately checks the intervening Nginx cookie allowlist.
func TestTutorialHTTPSFirstBout(t *testing.T) {
	for _, profile := range []struct {
		name string
		test bool
	}{
		{"production", false},
		{"test", true},
	} {
		t.Run(profile.name, func(t *testing.T) {
			srv := &Server{catalog: testCatalog(t), dir: t.TempDir(), secure: true, testInstance: profile.test}
			h := httptest.NewTLSServer(srv.handler())
			defer h.Close()
			client := h.Client()
			jar, err := cookiejar.New(nil)
			if err != nil {
				t.Fatal(err)
			}
			client.Jar = jar
			request := func(method, path, body string, tutorial bool) map[string]interface{} {
				t.Helper()
				r, err := http.NewRequest(method, h.URL+path, strings.NewReader(body))
				if err != nil {
					t.Fatal(err)
				}
				if method == "POST" {
					r.Header.Set("Content-Type", "application/json")
					r.Header.Set("X-WF-Action", "1")
					r.Header.Set("Origin", h.URL)
				}
				if tutorial {
					r.Header.Set("X-WF-Tutorial", "1")
				}
				resp, err := client.Do(r)
				if err != nil {
					t.Fatal(err)
				}
				defer resp.Body.Close()
				var data map[string]interface{}
				if err = json.NewDecoder(resp.Body).Decode(&data); err != nil {
					t.Fatal(err)
				}
				if resp.StatusCode != http.StatusOK {
					t.Fatalf("%s %s: %d %v", method, path, resp.StatusCode, data)
				}
				return data
			}
			if data := request("GET", "/api/state", "", true); data != nil {
				t.Fatal("fresh browser had a tutorial")
			}
			created := request("POST", "/api/action", `{"type":"new_tutorial","revision":0}`, true)
			if created["phase"] != "travel" || created["mode"] != modeTutorial {
				t.Fatal("tutorial failed to initialize", created)
			}
			combat := request("POST", "/api/action", `{"type":"encounter","revision":1,"encounter":"village_sparring_ring","choice":"a"}`, true)
			if combat["phase"] != "combat" || combat["mode"] != modeTutorial || combat["revision"] != float64(2) {
				t.Fatal("first tutorial bout did not start", combat)
			}
			if data := request("GET", "/api/state", "", false); data != nil {
				t.Fatal("tutorial cookie accessed the regular slot")
			}
			regular := request("POST", "/api/action", `{"type":"new","revision":0,"seed":42}`, false)
			if regular["mode"] != modePractice {
				t.Fatal("regular journey not created", regular)
			}
			resumed := request("GET", "/api/state", "", true)
			if resumed["phase"] != "combat" || resumed["revision"] != float64(2) || resumed["mode"] != modeTutorial {
				t.Fatal("tutorial did not resume with both cookies present", resumed)
			}
			if data := request("GET", "/api/state", "", false); data["revision"] != float64(1) || data["mode"] != modePractice {
				t.Fatal("regular journey was changed by tutorial", data)
			}
		})
	}
}

// Reproduce the mobile report: a learner spends all three energy in round
// one rather than saving one, then follows the opening three round-two plays.
// The old guide asked for an unaffordable Left Cross Punch at this point.
func TestTutorialReducedCarryover(t *testing.T) {
	c:=testCatalog(t)
	s,err:=c.newTutorialRun();if err!=nil { t.Fatal(err) }
	act:=func(a Action) { t.Helper(); if err:=c.act(s,a);err!=nil { t.Fatalf("%+v: %v",a,err) } }
	play:=func(id string) { t.Helper(); act(Action{Type:"play",Card:tutorialCard(s,id,false)}) }
	act(*tutorialRecommendation(c,s).Action)
	play("high_block")
	play("checking_palm")
	play("right_cross_punch")
	if s.Combat.Player.Energy!=0 { t.Fatal("test needs zero energy carryover") }
	act(Action{Type:"end_round"})
	if s.Combat.Round!=2 || s.Combat.Player.Energy!=3 || s.Vitality!=14 || s.Combat.EnemyVitality!=11 { t.Fatal("test needs the reported second round") }
	// The fallback may recommend an alternative even at the beginning of
	// this round. Verify recommendation generation does not mutate the save.
	before,_:=json.Marshal(s)
	h:=tutorialRecommendation(c,s)
	after,_:=json.Marshal(s)
	if !reflect.DeepEqual(before,after) || h.Action==nil { t.Fatal("guide altered its source state") }
	clone:=new(Run)
	if err:=json.Unmarshal(before,clone);err!=nil { t.Fatal(err) }
	if err:=c.act(clone,*h.Action);err!=nil { t.Fatal("unusable alternative at start of second round",err) }
	play("left_gate_guard")
	play("wide_attack")
	play("low_sweep")
	if s.Combat.Player.Energy!=0 { t.Fatal("test needs zero remaining energy") }
	_, deal := damage(s.Combat.Player.effectiveAttack(),s.Combat.Enemy.effectiveDefense())
	_, receive := damage(s.Combat.Enemy.effectiveAttack(),s.Combat.Player.effectiveDefense())
	// The original report showed 7/4. In v0.4.56 Needle Fist gains
	// one attack at top middle, which the player's sequence leaves open.
	if deal != 7 || receive != 5 {
		t.Fatalf("expected current catalogue projections 7/5, got %d/%d", deal, receive)
	}
	h=tutorialRecommendation(c,s)
	if h.Action==nil || h.Action.Type!="end_round" || h.Preview!=nil {
		t.Fatalf("expected End round rather than disabled punch: %+v",h)
	}
	act(*h.Action)
	// A third round is outside the authored two-round script. A learner can
	// still receive legal advice and continue; failure can be restarted.
	for i:=0;i<20 && s.Phase=="combat";i++ {
		h=tutorialRecommendation(c,s)
		if h.Action==nil || h.Action.Type=="restart_lesson" || h.Action.Type=="undo" { t.Fatalf("guide stuck in combat: %+v",h) }
		if h.Action.Type=="play" && (h.Preview==nil || h.Preview.Cost>s.Combat.Player.Energy) { t.Fatal("unaffordable third-round play") }
		act(*h.Action)
	}
	if s.Phase=="combat" { t.Fatal("did not exit practice bout") }
	if h=tutorialRecommendation(c,s);h.Action==nil { t.Fatal("missing post-fight recommendation") }
}
