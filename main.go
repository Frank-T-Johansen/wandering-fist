package main

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"io/fs"
	"log"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"time"
)

type Server struct {
	catalog *Catalog
	dir     string
	secure  bool
	testInstance bool
	mu      sync.Mutex
	audit   *log.Logger
}

const cookieName = "wandering_fist"
const testCookieName = "wandering_fist_test"

func tutorialSlot(r *http.Request) bool { return r.Header.Get("X-WF-Tutorial") == "1" }
func (s *Server) slotCookieName(r *http.Request) string {
	name := s.sessionCookieName()
	if tutorialSlot(r) { return name+"_tutorial" }
	return name
}
func slotMatches(run *Run,r *http.Request) bool {
	return run==nil || (run.Mode==modeTutorial)==tutorialSlot(r)
}

func (s *Server) sessionCookieName() string {
	if s.testInstance {
		return testCookieName
	}
	return cookieName
}
func (s *Server) sessionID(r *http.Request) string {
	c, e := r.Cookie(s.slotCookieName(r))
	if e != nil || len(c.Value) != 64 {
		return ""
	}
	if _, e = hex.DecodeString(c.Value); e != nil {
		return ""
	}
	return c.Value
}
func newSessionID() (string, error) {
	var b [32]byte
	_, e := rand.Read(b[:])
	return hex.EncodeToString(b[:]), e
}
func (s *Server) read(id string) (*Run, error) {
	if id == "" {
		return nil, nil
	}
	f, e := os.Open(filepath.Join(s.dir, id+".json"))
	if os.IsNotExist(e) {
		return nil, nil
	}
	if e != nil {
		return nil, e
	}
	defer f.Close()
	var run Run
	if e = json.NewDecoder(io.LimitReader(f, 512*1024)).Decode(&run); e != nil {
		return nil, e
	}
	if run.Version == 1 { s.catalog.migrateRun(&run) }
	if run.Mode == "" { run.Mode = modeLegacy }
	// Ranking rules changed; older ranked runs remain playable,
	// but are not comparable to runs that started under the new rules.
	if run.RulesVersion!=campaignRulesVersion && run.Mode==modeRanked { run.Mode=modeLegacy }
	// Statistics were introduced in rules version 1. A scoring-only change
	// must not label complete historical statistics as partial.
	if run.RulesVersion<1 { run.Stats.Partial=true }
	if run.Version != 2 {
		return nil, errors.New("unsupported save version")
	}
	s.catalog.restoreEncounterMessages(&run)
	s.catalog.restoreCursedDiscoveries(&run)
	// Optional audit-based backfill can update a previously submitted
	// high score. Keep its still-saved result consistent with the archive.
	if run.Phase=="finished" && run.ScoreSubmitted && run.EndBonus==nil && run.RulesVersion==campaignRulesVersion {
		if scores,err:=s.readScores();err==nil {
			key:=scoreID(id,run.Revision-1)
			for _,entry:=range scores {
				if entry.ID==key { run.EndBonus=entry.EndBonus;break }
			}
		}
	}
	// Recompute the capacity for existing v0.3.0 combats. Preserve the
	// unresolved round's starting energy and plays so Undo remains exact.
	if run.Combat != nil {
		run.Combat.MaxEnergy = s.catalog.gear(&run).MaxEnergy
	}
	s.refreshDerived(&run)
	return &run, nil
}
func (s *Server) save(id string, run *Run) error {
	f, e := os.CreateTemp(s.dir, ".save-*")
	if e != nil {
		return e
	}
	defer os.Remove(f.Name())
	defer f.Close()
	if e = json.NewEncoder(f).Encode(run); e != nil {
		return e
	}
	if e = f.Sync(); e != nil {
		return e
	}
	if e = f.Close(); e != nil {
		return e
	}
	return os.Rename(f.Name(), filepath.Join(s.dir, id+".json"))
}
func reply(w http.ResponseWriter, status int, v interface{}) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.WriteHeader(status)
	if e := json.NewEncoder(w).Encode(v); e != nil {
		log.Printf("response: %v", e)
	}
}
func fail(w http.ResponseWriter, status int, msg string) {
	reply(w, status, map[string]string{"error": msg})
}
func method(w http.ResponseWriter, r *http.Request, want string) bool {
	if r.Method != want {
		w.Header().Set("Allow", want)
		fail(w, 405, "Method not allowed.")
		return false
	}
	return true
}
func (s *Server) internal(w http.ResponseWriter, e error) {
	// Filesystem paths may contain bearer session identifiers.
	var pathErr *os.PathError
	var linkErr *os.LinkError
	switch {
	case errors.As(e, &pathErr):
		log.Printf("server filesystem error: %s: %v", pathErr.Op, pathErr.Err)
	case errors.As(e, &linkErr):
		log.Printf("server filesystem error: %s: %v", linkErr.Op, linkErr.Err)
	default:
		log.Printf("server error: %v", e)
	}
	fail(w, 500, "Could not access the saved game. Check the server log.")
}
func sameOrigin(r *http.Request) bool {
	if r.Header.Get("X-WF-Action") != "1" || r.Header.Get("Sec-Fetch-Site") == "cross-site" {
		return false
	}
	if origin := r.Header.Get("Origin"); origin != "" {
		u, e := url.Parse(origin)
		if e != nil || u.Host != r.Host || (u.Scheme != "https" && u.Scheme != "http") {
			return false
		}
	}
	return true
}
func (s *Server) action(w http.ResponseWriter, r *http.Request) {
	started := time.Now()
	id := s.sessionID(r)
	event := auditEvent{Event: "action", Status: 500, Reason: "internal_error", Session: auditSession(id)}
	defer func() {
		event.DurationMS = time.Since(started).Milliseconds()
		s.writeAudit(event)
	}()
	reject := func(status int, reason, message string) {
		event.Status, event.Reason = status, reason
		fail(w,status,message)
	}
	if r.Method != "POST" {
		w.Header().Set("Allow", "POST")
		reject(405,"wrong_method","Method not allowed.")
		return
	}
	if !sameOrigin(r) {
		reject(403,"cross_origin","Cross-origin action rejected.")
		return
	}
	if strings.Split(r.Header.Get("Content-Type"), ";")[0] != "application/json" {
		reject(415,"content_type","Expected application/json.")
		return
	}
	r.Body = http.MaxBytesReader(w, r.Body, 8192)
	defer r.Body.Close()
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	var a Action
	if e := d.Decode(&a); e != nil {
		reject(400,"invalid_json","Invalid action.")
		return
	}
	if e := d.Decode(new(interface{})); e != io.EOF {
		reject(400,"invalid_json","Invalid action body.")
		return
	}
	event.Action, event.RequestedRevision = auditActionType(a.Type), &a.Revision
	s.mu.Lock()
	defer s.mu.Unlock()
	run, e := s.read(id)
	if e != nil {
		event.Reason = "read_failed"
		s.internal(w, e)
		return
	}
	if !slotMatches(run,r) {
		reject(409,"wrong_journey_slot","Saved journey belongs to a different game mode.")
		return
	}
	if run != nil {
		event.Journey = auditJourney(id,run)
		event.Before = auditPosition(run)
	}
	if a.Type == "new" || a.Type == "new_tutorial" {
		if (a.Type=="new_tutorial")!=tutorialSlot(r) || (a.Type=="new_tutorial" && a.Seed!=nil) {
			reject(400,"invalid_journey_mode","Select the correct journey mode.")
			return
		}
		if run != nil && a.Revision != run.Revision {
			reject(409,"stale_revision","Game changed in another tab. Refresh and try again.")
			return
		}
		if a.Seed != nil && (*a.Seed < 0 || *a.Seed > (1<<53)-1) {
			reject(400,"invalid_seed","Seed out of range.")
			return
		}
		journeyID, err := newSessionID()
		if err != nil {
			event.Reason = "random_failed"
			s.internal(w,err)
			return
		}
		var next *Run
		if a.Type=="new_tutorial" {
			next,err=s.catalog.newTutorialRun()
			if err!=nil { event.Reason="tutorial_setup_failed"; s.internal(w,err); return }
		} else if a.Seed != nil {
			next = s.catalog.newRun(*a.Seed)
		} else {
			next = s.catalog.newRunWithMode(modeRanked,0)
		}
		next.AuditID = journeyID
		if run != nil {
			next.Revision = run.Revision + 1
			event.PreviousJourney = event.Journey
		} else {
			next.Revision = 1
			id, e = newSessionID()
			if e != nil {
				event.Reason = "random_failed"
				s.internal(w, e)
				return
			}
		}
		run = next
		event.Session = auditSession(id)
		event.Journey = auditJourney(id,run)
	} else {
		if run == nil {
			reject(409,"no_journey","Start a journey first.")
			return
		}
		if a.Revision != run.Revision {
			reject(409,"stale_revision","Game changed in another tab. Refresh and try again.")
			return
		}
		if a.Type == "submit_score" {
			if run.Mode != modeRanked {
				reject(400,"unranked_journey","Only new randomly generated ranked journeys qualify for high scores.")
				return
			}
			if run.Phase != "finished" || run.ScoreSubmitted || !validInitials(a.Initials) {
				reject(400,"invalid_score_submission","Submit exactly three letters A–Z once per completed journey.")
				return
			}
			if e = s.submitScore(id,run,a.Initials); e != nil {
				event.Reason = "score_store_failed"
				s.internal(w,e)
				return
			}
			event.ScoreID = scoreID(id,run.Revision)
		} else if e = s.catalog.act(run, a); e != nil {
			reject(400,"rule_rejected",e.Error())
			return
		}
		run.Revision++
	}
	s.refreshDerived(run)
	if e = s.save(id, run); e != nil {
		event.Reason = "save_failed"
		s.internal(w, e)
		return
	}
	event.Status, event.Reason = 200,"accepted"
	event.Selection = auditSelection(a,event.Before)
	event.After = auditPosition(run)
	event.Visible = auditVisible(run,a.Type)
	http.SetCookie(w, &http.Cookie{Name: s.slotCookieName(r), Value: id, Path: "/", HttpOnly: true, Secure: s.secure, SameSite: http.SameSiteStrictMode, MaxAge: 60 * 60 * 24 * 90})
	reply(w, 200, publicRun(run,s.catalog))
}
func (s *Server) handler() http.Handler {
	// The catalogue is immutable for the lifetime of this handler. Hash it once
	// so open browser tabs can detect added or rebalanced content on any API
	// response, without downloading the full catalogue after every action.
	data, err := json.Marshal(s.catalog)
	if err != nil {
		panic(fmt.Errorf("catalog fingerprint: %w", err))
	}
	catalogVersion := fmt.Sprintf("%x", sha256.Sum256(data))
	// Advertise the exact source files embedded in this running process.
	// Health verification must identify the release, not just a live socket.
	sourceHashes := make(map[string]string)
	for _, name := range []string{"data/ability.csv", "data/travel.csv", "data/item.csv", "web/index.html", "web/app.js", "web/changelog.js"} {
		content, err := assets.ReadFile(name)
		if err != nil {
			panic(fmt.Errorf("release fingerprint: %w", err))
		}
		sourceHashes[name] = fmt.Sprintf("%x", sha256.Sum256(content))
	}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/state", func(w http.ResponseWriter, r *http.Request) {
		if !method(w, r, "GET") {
			return
		}
		s.mu.Lock()
		defer s.mu.Unlock()
		run, e := s.read(s.sessionID(r))
		if e != nil {
			s.internal(w, e)
			return
		}
		if !slotMatches(run,r) { fail(w,409,"Saved journey belongs to a different game mode."); return }
		reply(w, 200, publicRun(run,s.catalog))
	})
	mux.HandleFunc("/api/action", s.action)
	mux.HandleFunc("/api/scores", s.highScores)
	mux.HandleFunc("/api/catalog", func(w http.ResponseWriter, r *http.Request) {
		if method(w, r, "GET") {
			reply(w, 200, s.catalog)
		}
	})
	mux.HandleFunc("/healthz", func(w http.ResponseWriter, r *http.Request) {
		if method(w, r, "GET") {
			status := map[string]interface{}{
				"status": "ok",
				"sourceHashes": sourceHashes,
				"equipmentCount": len(s.catalog.Items),
			}
			if s.testInstance {
				status["instance"] = "test"
			}
			reply(w, 200, status)
		}
	})
	web, _ := fs.Sub(assets, "web")
	static := http.FileServer(http.FS(web))
	// An explicit server-side marker, not a guessed port, distinguishes the
	// test UI and gives browser tutorial cookies independent names.
	var testPage string
	if s.testInstance {
		page, err := assets.ReadFile("web/index.html")
		if err != nil {
			panic(err)
		}
		const productionMarker = `data-instance="production"`
		if !strings.Contains(string(page), productionMarker) {
			panic("missing instance marker in index.html")
		}
		testPage = strings.Replace(string(page), productionMarker, `data-instance="test"`, 1)
	}
	artRoutes := map[string]string{}
	for _, group := range s.catalog.Artwork {
		for _, artworkURL := range group {
			path, query, _ := strings.Cut(artworkURL, "?")
			artRoutes[path] = query
		}
	}
	uiArtworkIDs := []string{"face", "gold", "heart", "laurel", "journey"}
	for face := 0; face <= 10; face++ {
		uiArtworkIDs = append(uiArtworkIDs, fmt.Sprintf("face-%d", face))
	}
	for _, language := range []string{"en", "zh-cn", "ja", "ko", "es", "de", "it", "nb", "fr"} {
		uiArtworkIDs = append(uiArtworkIDs, "language-"+language)
	}
	for _, id := range uiArtworkIDs {
		name := "art/ui/" + id + ".webp"
		if data, err := assets.ReadFile("web/" + name); err == nil {
			artRoutes["/"+name] = fmt.Sprintf("v=%x", sha256.Sum256(data))
		}
	}
	// The share card is a JPEG (rather than WebP) for broad crawler support.
	// Like game artwork, it is served only from an explicit embedded path.
	const socialPreview = "/art/ui/social-preview.jpg"
	if data, err := assets.ReadFile("web" + socialPreview); err == nil {
		artRoutes[socialPreview] = fmt.Sprintf("v=%x", sha256.Sum256(data))
	}
	// The seven music tracks and entrance cue are explicitly allowlisted, never an open
	// directory. Content hashes make only the expected versions immutable.
	musicRoutes := map[string]string{}
	for _, id := range []string{"title", "travel", "shop", "practice", "duel", "lethal", "master", "shop-bell"} {
		name := "/music/" + id + ".mp3"
		if data, err := assets.ReadFile("web" + name); err == nil {
			musicRoutes[name] = fmt.Sprintf("v=%x", sha256.Sum256(data))
		}
	}
	// Browser-tab and home-screen bookmark icons use fixed, allowlisted paths.
	iconTypes := map[string]string{
		"/favicon.ico":          "image/x-icon",
		"/apple-touch-icon.png": "image/png",
	}
	mux.HandleFunc("/", func(w http.ResponseWriter, r *http.Request) {
		artQuery, isArt := artRoutes[r.URL.Path]
		musicQuery, isMusic := musicRoutes[r.URL.Path]
		iconType, isIcon := iconTypes[r.URL.Path]
		if !isArt && !isMusic && !isIcon && r.URL.Path != "/" && r.URL.Path != "/app.js" && r.URL.Path != "/style.css" && r.URL.Path != "/i18n.js" && r.URL.Path != "/locale-data.js" && r.URL.Path != "/music.js" && r.URL.Path != "/changelog.js" {
			http.NotFound(w, r)
			return
		}
		if r.Method != "GET" && r.Method != "HEAD" {
			w.WriteHeader(405)
			return
		}
		if isArt {
			if r.URL.Path == socialPreview {
				w.Header().Set("Content-Type", "image/jpeg")
				// Stable unversioned URL for sharing and downloads. Crawlers
				// may cache independently; ordinary clients revalidate daily.
				w.Header().Set("Cache-Control", "public, max-age=86400")
			} else {
				w.Header().Set("Content-Type", "image/webp")
			}
			if r.URL.RawQuery == artQuery {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
		}
		if isMusic {
			w.Header().Set("Content-Type", "audio/mpeg")
			if r.URL.RawQuery == musicQuery {
				w.Header().Set("Cache-Control", "public, max-age=31536000, immutable")
			}
		}
		if isIcon {
			w.Header().Set("Content-Type", iconType)
			w.Header().Set("Cache-Control", "public, max-age=86400")
		}
		if s.testInstance && r.URL.Path == "/" {
			w.Header().Set("Content-Type", "text/html; charset=utf-8")
			http.ServeContent(w, r, "index.html", time.Time{}, strings.NewReader(testPage))
			return
		}
		static.ServeHTTP(w, r)
	})
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Content-Security-Policy", "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; media-src 'self'; img-src 'self'; font-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'")
		w.Header().Set("X-Content-Type-Options", "nosniff")
		w.Header().Set("X-Frame-Options", "DENY")
		w.Header().Set("Referrer-Policy", "no-referrer")
		w.Header().Set("Permissions-Policy", "camera=(), microphone=(), geolocation=()")
		w.Header().Set("Cache-Control", "no-store")
		if strings.HasPrefix(r.URL.Path, "/api/") {
			w.Header().Set("X-WF-Catalog-Version", catalogVersion)
		}
		if s.testInstance {
			w.Header().Set("X-Robots-Tag", "noindex, nofollow")
		}
		if s.secure {
			w.Header().Set("Strict-Transport-Security", "max-age=31536000")
		}
		mux.ServeHTTP(w, r)
	})
}
func main() {
	listen := flag.String("listen", "127.0.0.1:8080", "HTTP listen address")
	dir := flag.String("data-dir", "./saves", "directory for server-side saves")
	secure := flag.Bool("secure-cookie", false, "require HTTPS session cookies (behind HTTPS proxy)")
	testInstance := flag.Bool("test-instance", false, "use test session cookie, visible test marker and noindex")
	check := flag.Bool("check", false, "validate embedded game catalog and exit")
	flag.Parse()
	c, e := loadCatalog()
	if e != nil {
		log.Fatal(e)
	}
	if *check {
		fmt.Printf("Validated %d abilities, %d encounters and %d items.\n", len(c.Abilities), len(c.Encounters), len(c.Items))
		return
	}
	if e = os.MkdirAll(*dir, 0700); e != nil {
		log.Fatal(e)
	}
	s := &Server{catalog: c, dir: *dir, secure: *secure, testInstance: *testInstance}
	server := &http.Server{Addr: *listen, Handler: s.handler(), ReadHeaderTimeout: 5 * time.Second, ReadTimeout: 10 * time.Second, WriteTimeout: 15 * time.Second, IdleTimeout: 45 * time.Second, MaxHeaderBytes: 16384}
	log.Printf("Wandering Fist listening on %s", *listen)
	log.Fatal(server.ListenAndServe())
}
