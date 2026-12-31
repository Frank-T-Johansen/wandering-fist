package main

import (
	"bytes"
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"image/jpeg"
	"image/png"
	"io"
	"io/fs"
	"os"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// Avoid flooding failed deployment tests with routine synthetic player audits.
// TestStructuredActionAudit still captures and checks its own logger.
func TestMain(m *testing.M) {
	defaultAuditLogger.SetOutput(io.Discard)
	os.Exit(m.Run())
}

func TestHTTPPersistenceAndSecurity(t *testing.T) {
	c := testCatalog(t)
	dir := t.TempDir()
	s := &Server{catalog: c, dir: dir}
	h := s.handler()
	req := func(h http.Handler, method, path, body string, cookie *http.Cookie, origin, header string) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
		if cookie != nil {
			r.AddCookie(cookie)
		}
		if origin != "" {
			r.Header.Set("Origin", origin)
		}
		if header != "" {
			r.Header.Set("X-WF-Action", header)
		}
		r.Header.Set("Content-Type", "application/json")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	newBody := `{"type":"new","revision":0,"seed":123}`
	if w := req(h, "POST", "/api/action", newBody, nil, "http://evil.example", "1"); w.Code != 403 {
		t.Fatal("cross origin allowed")
	}
	if w := req(h, "POST", "/api/action", newBody, nil, "http://localhost", ""); w.Code != 403 {
		t.Fatal("missing header allowed")
	}
	w := req(h, "POST", "/api/action", newBody, nil, "http://localhost", "1")
	if w.Code != 200 {
		t.Fatalf("new: %d %s", w.Code, w.Body.String())
	}
	version := w.Header().Get("X-WF-Catalog-Version")
	if len(version) != 64 || w.Header().Get("Cache-Control") != "no-store" {
		t.Fatal("missing catalogue fingerprint or cache control")
	}
	cookie := w.Result().Cookies()[0]
	if !cookie.HttpOnly || cookie.SameSite != http.SameSiteStrictMode || len(cookie.Value) != 64 {
		t.Fatal("unsafe cookie")
	}
	if w.Header().Get("Content-Security-Policy") == "" {
		t.Fatal("missing CSP")
	}
	var run Run
	if e := json.Unmarshal(w.Body.Bytes(), &run); e != nil {
		t.Fatal(e)
	}
	if run.Revision != 1 {
		t.Fatal("revision")
	}
	h2 := (&Server{catalog: c, dir: dir}).handler()
	w = req(h2, "GET", "/api/catalog", "", cookie, "", "")
	if w.Code != 200 || w.Header().Get("X-WF-Catalog-Version") != version {
		t.Fatal("catalogue fingerprint differs from action response")
	}
	w = req(h2, "GET", "/api/state", "", cookie, "", "")
	if w.Header().Get("X-WF-Catalog-Version") != version {
		t.Fatal("state fingerprint differs from action response")
	}
	var resumed Run
	if e := json.Unmarshal(w.Body.Bytes(), &resumed); e != nil || resumed.Seed != 123 || len(resumed.Deck) != 12 {
		t.Fatal("save failed")
	}
	w = req(h2, "POST", "/api/action", `{"type":"continue","revision":0}`, cookie, "http://localhost", "1")
	if w.Code != 409 || w.Header().Get("X-WF-Catalog-Version") != version {
		t.Fatal("stale revision accepted")
	}
	w = req(h2, "POST", "/api/action", `{"type":"continue","revision":1}`, cookie, "http://localhost", "1")
	if w.Code != 400 {
		t.Fatal("illegal state transition accepted")
	}
	road, choice := "", ""
	for _, id := range run.Roads {
		for _, candidate := range []string{"a", "b"} {
			if c.roadChoiceAllowed(&run, id, candidate) {
				road, choice = id, candidate
				break
			}
		}
		if road != "" {
			break
		}
	}
	if road == "" {
		t.Fatal("no eligible road in test seed")
	}
	w = req(h2, "POST", "/api/action", fmt.Sprintf(`{"type":"encounter","revision":1,"encounter":%q,"choice":%q}`, road, choice), cookie, "http://localhost", "1")
	if w.Code != 200 {
		t.Fatalf("choose road: %d %s", w.Code, w.Body.String())
	}
	w = req(h2, "GET", "/api/state", "", nil, "", "")
	if strings.TrimSpace(w.Body.String()) != "null" {
		t.Fatal("session isolation failed")
	}
	w = req(h2, "GET", "/data/ability.csv", "", nil, "", "")
	if w.Code != 404 {
		t.Fatal("unexpected asset exposure")
	}
}

func TestCatalogVersionChanges(t *testing.T) {
	fingerprint := func(c *Catalog) string {
		h := (&Server{catalog: c, dir: t.TempDir()}).handler()
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/api/catalog", nil))
		if w.Code != 200 {
			t.Fatalf("catalog: %d", w.Code)
		}
		return w.Header().Get("X-WF-Catalog-Version")
	}
	original := fingerprint(testCatalog(t))
	fresh := testCatalog(t)
	if len(original) != 64 || fingerprint(fresh) != original {
		t.Fatal("catalogue fingerprint must be stable across identical deployments")
	}
	a := fresh.Abilities["straight_punch"]
	a.Cost++
	fresh.Abilities["straight_punch"] = a
	if fingerprint(fresh) == original {
		t.Fatal("changing an existing technique must change the fingerprint")
	}
}

// Locale scripts must be available from the embedded, CSP-compatible frontend.
func TestLocaleScriptDelivery(t *testing.T) {
	c := testCatalog(t)
	h := (&Server{catalog: c, dir: t.TempDir()}).handler()
	for path, marker := range map[string]string{
		"/locale-data.js": "WF_LOCALE_ROWS",
		"/music.js": "WF_MUSIC",
		"/changelog.js": "WF_CHANGELOG_ROWS",
		"/i18n.js":        "WF_I18N",
	} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 200 || !strings.Contains(w.Body.String(), marker) ||
			!strings.Contains(w.Header().Get("Content-Type"), "javascript") {
			t.Fatalf("locale script %s: %d %v", path, w.Code, w.Header())
		}
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("POST", path, nil))
		if w.Code != 405 {
			t.Fatalf("unexpected method accepted for locale script %s: %d", path, w.Code)
		}
	}
}

func TestArtworkDelivery(t *testing.T) {
	c := testCatalog(t)
	h := (&Server{catalog: c, dir: t.TempDir()}).handler()
	for group, id := range map[string]string{
		"abilities": "high_chop", "items": "springstep_boots", "encounters": "stone_steps",
	} {
		url := c.Artwork[group][id]
		if !strings.HasPrefix(url, "/art/"+group+"/"+id+".webp?v=") {
			t.Fatalf("missing or malformed artwork URL: %q", url)
		}
		for _, method := range []string{"GET", "HEAD"} {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest(method, url, nil))
			if w.Code != 200 || w.Header().Get("Content-Type") != "image/webp" ||
				!strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
				t.Fatalf("artwork %s %s: %d %v", method, url, w.Code, w.Header())
			}
			if method == "GET" && (w.Body.Len() < 12 || string(w.Body.Bytes()[8:12]) != "WEBP") {
				t.Fatal("response is not a WebP image")
			}
			if method == "HEAD" && w.Body.Len() != 0 {
				t.Fatal("HEAD returned body")
			}
		}
		path, _, _ := strings.Cut(url, "?")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path+"?v=old", nil))
		if w.Code != 200 || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("old asset URL must not be cached permanently")
		}
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("POST", url, nil))
		if w.Code != 405 {
			t.Fatal("unexpected method accepted for artwork")
		}
	}
	for _, path := range []string{"/art/", "/art/abilities/", "/art/abilities/missing.webp", "/data/ability.csv"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != 404 {
			t.Fatalf("unexpected static route %s: %d", path, w.Code)
		}
	}
}

// Every base technique in the initial deck has an illustration, so all
// starting hands can be used to evaluate the art treatment.
func TestStarterTechniqueArtwork(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.AbilityOrder {
		if c.Abilities[id].Starter > 0 && c.Artwork["abilities"][id] == "" {
			t.Errorf("starter technique %s is missing artwork", id)
		}
	}
}

// All strike technique designs have individually mapped illustrations.
func TestStrikeTechniqueArtwork(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.AbilityOrder {
		if c.Abilities[id].Category == "strike" && c.Artwork["abilities"][id] == "" {
			t.Errorf("strike technique %s is missing artwork", id)
		}
	}
}

// Every guard and movement design has an independently mapped illustration.
func TestGuardAndMovementArtwork(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.AbilityOrder {
		category := c.Abilities[id].Category
		if (category == "guard" || category == "movement") && c.Artwork["abilities"][id] == "" {
			t.Errorf("%s technique %s is missing artwork", category, id)
		}
	}
}

// The complete equipment catalogue has individual artwork for every item.
func TestEquipmentArtwork(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.ItemOrder {
		if c.Artwork["items"][id] == "" {
			t.Errorf("equipment %s is missing artwork", id)
		}
	}
}

// Every selectable encounter in the catalogue has a dedicated image.
func TestEncounterArtwork(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.EncounterOrder {
		if c.Encounters[id].AmbushOnly { continue }
		if c.Artwork["encounters"][id] == "" {
			t.Errorf("encounter %s is missing artwork", id)
		}
	}
}

// All illustrations must be embedded before a release may be installed.
func TestTitleArtworkDelivery(t *testing.T) {
	data, err := assets.ReadFile("web/art/ui/journey.webp")
	if err != nil {
		t.Fatal(err)
	}
	url := fmt.Sprintf("/art/ui/journey.webp?v=%x", sha256.Sum256(data))
	js, err := assets.ReadFile("web/app.js")
	if err != nil || !strings.Contains(string(js), url) {
		t.Fatal("title page does not use the content-versioned illustration")
	}
	h := (&Server{catalog: testCatalog(t), dir: t.TempDir()}).handler()
	for _, method := range []string{"GET", "HEAD"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(method, url, nil))
		if w.Code != 200 || w.Header().Get("Content-Type") != "image/webp" || !strings.Contains(w.Header().Get("Cache-Control"), "immutable") {
			t.Fatalf("title artwork %s: %d %v", method, w.Code, w.Header())
		}
		if method == "GET" && w.Body.Len() != len(data) || method == "HEAD" && w.Body.Len() != 0 {
			t.Fatal("unexpected title artwork body length")
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", url, nil))
	if w.Code != 405 {
		t.Fatal("title artwork accepted POST")
	}
}

func TestCompleteTechniqueAndStatusArtwork(t *testing.T) {
	c := testCatalog(t)
	for _, id := range c.AbilityOrder {
		if c.Artwork["abilities"][id] == "" {
			t.Errorf("technique %s is missing artwork", id)
		}
	}
	h := (&Server{catalog: c, dir: t.TempDir()}).handler()
	uiArtworkIDs := []string{"face", "gold", "heart", "laurel", "journey",
		"face-0", "face-1", "face-2", "face-3", "face-4", "face-5",
		"face-6", "face-7", "face-8", "face-9", "face-10"}
	for _, language := range []string{"en", "zh-cn", "ja", "ko", "es", "de", "it", "nb", "fr"} {
		uiArtworkIDs = append(uiArtworkIDs, "language-"+language)
	}
	for _, id := range uiArtworkIDs {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", "/art/ui/"+id+".webp", nil))
		if w.Code != 200 || w.Header().Get("Content-Type") != "image/webp" ||
			w.Body.Len() < 12 || string(w.Body.Bytes()[8:12]) != "WEBP" {
			t.Errorf("UI artwork %s missing or invalid", id)
		}
	}
}

// Sharing services must be able to fetch the cover and metadata without
// executing JavaScript, creating a session or accepting a cookie.
func TestSocialPreview(t *testing.T) {
	const path = "/art/ui/social-preview.jpg"
	const url = "https://wander.ymera.com" + path
	h := (&Server{catalog: testCatalog(t), dir: t.TempDir()}).handler()
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "http://alternate.example/", nil))
	if w.Code != http.StatusOK {
		t.Fatalf("landing page status: %d", w.Code)
	}
	for _, tag := range []string{
		`<meta property="og:type" content="website">`,
		`<meta property="og:title" content="The Wandering Fist">`,
		`<meta property="og:url" content="https://wander.ymera.com/">`,
		`<meta property="og:image" content="` + url + `">`,
		`<meta property="og:image:type" content="image/jpeg">`,
		`<meta property="og:image:width" content="1200">`,
		`<meta property="og:image:height" content="630">`,
		`<meta name="twitter:card" content="summary_large_image">`,
		`<meta name="twitter:image" content="` + url + `">`,
	} {
		if !strings.Contains(w.Body.String(), tag) {
			t.Errorf("missing share metadata %s", tag)
		}
	}
	if w.Header().Get("Set-Cookie") != "" {
		t.Fatal("landing page unexpectedly created a session")
	}
	for _, method := range []string{"GET", "HEAD"} {
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest(method, path, nil))
		if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "image/jpeg" ||
			w.Header().Get("Set-Cookie") != "" || !strings.Contains(w.Header().Get("Cache-Control"), "public") {
			t.Fatalf("share image %s: %d %v", method, w.Code, w.Header())
		}
		if method == "GET" {
			cfg, err := jpeg.DecodeConfig(bytes.NewReader(w.Body.Bytes()))
			if err != nil || cfg.Width != 1200 || cfg.Height != 630 {
				t.Fatalf("expected 1200 × 630 JPEG: %+v %v", cfg, err)
			}
		} else if w.Body.Len() != 0 {
			t.Fatal("share image HEAD returned a body")
		}
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("POST", path, nil))
	if w.Code != http.StatusMethodNotAllowed {
		t.Fatal("share image accepted POST")
	}
	w = httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/art/ui/not-a-share-image.jpg", nil))
	if w.Code != http.StatusNotFound {
		t.Fatal("unlisted JPEG unexpectedly accessible")
	}
}

// Browser-tab and mobile bookmark icons are served without a game session.
func TestSiteIcons(t *testing.T) {
	h := (&Server{catalog: testCatalog(t), dir: t.TempDir()}).handler()
	index, err := assets.ReadFile("web/index.html")
	if err != nil {
		t.Fatal(err)
	}
	for _, icon := range []struct {
		path string
		contentType string
	}{
		{"/favicon.ico", "image/x-icon"},
		{"/apple-touch-icon.png", "image/png"},
	} {
		data, err := assets.ReadFile("web" + icon.path)
		if err != nil {
			t.Fatal(err)
		}
		if !strings.Contains(string(index), `href="`+icon.path+`?`) {
			t.Fatalf("missing HTML icon link: %s", icon.path)
		}
		for _, method := range []string{"GET", "HEAD"} {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest(method, icon.path+"?v=test", nil))
			if w.Code != 200 || w.Header().Get("Content-Type") != icon.contentType ||
				w.Header().Get("Cache-Control") != "public, max-age=86400" || w.Header().Get("Set-Cookie") != "" {
				t.Fatalf("icon %s %s: %d %v", method, icon.path, w.Code, w.Header())
			}
			if method == "GET" && !bytes.Equal(w.Body.Bytes(), data) || method == "HEAD" && w.Body.Len() != 0 {
				t.Fatal("unexpected icon response")
			}
		}
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("POST", icon.path, nil))
		if w.Code != http.StatusMethodNotAllowed {
			t.Fatal("icon accepted POST")
		}
		if icon.contentType == "image/png" {
			cfg, err := png.DecodeConfig(bytes.NewReader(data))
			if err != nil || cfg.Width != 180 || cfg.Height != 180 {
				t.Fatalf("invalid bookmark icon: %+v %v", cfg, err)
			}
		} else if len(data) < 6 || !bytes.Equal(data[:6], []byte{0, 0, 1, 0, 4, 0}) {
			t.Fatal("expected four-size ICO")
		}
	}
	w := httptest.NewRecorder()
	h.ServeHTTP(w, httptest.NewRequest("GET", "/unknown-icon.png", nil))
	if w.Code != http.StatusNotFound {
		t.Fatal("unlisted icon unexpectedly accessible")
	}
}

// Music is delivered as versioned, same-origin MP3 only; never expose a
// directory or the private original WAV/continuation files.
func TestMusicDelivery(t *testing.T) {
	h := (&Server{catalog: testCatalog(t), dir: t.TempDir()}).handler()
	js, err := assets.ReadFile("web/music.js")
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"title", "travel", "shop", "practice", "duel", "lethal", "master", "shop-bell"} {
		path := "/music/" + id + ".mp3"
		data, err := assets.ReadFile("web" + path)
		if err != nil || len(data) < 10000 {
			t.Fatalf("missing or invalid soundtrack %s: %v", id, err)
		}
		if string(data[:3]) != "ID3" && !(data[0] == 0xff && data[1]&0xe0 == 0xe0) {
			t.Fatalf("invalid MP3 header %s", id)
		}
		url := fmt.Sprintf("%s?v=%x", path, sha256.Sum256(data))
		if !strings.Contains(string(js), url) {
			t.Fatalf("soundtrack URL not content-versioned: %s", id)
		}
		for _, method := range []string{"GET", "HEAD"} {
			w := httptest.NewRecorder()
			h.ServeHTTP(w, httptest.NewRequest(method, url, nil))
			if w.Code != http.StatusOK || w.Header().Get("Content-Type") != "audio/mpeg" ||
				!strings.Contains(w.Header().Get("Cache-Control"), "immutable") || w.Header().Get("Set-Cookie") != "" {
				t.Fatalf("soundtrack %s %s: %d %v", id, method, w.Code, w.Header())
			}
			if method == "GET" && w.Body.Len() != len(data) || method == "HEAD" && w.Body.Len() != 0 {
				t.Fatal("unexpected soundtrack body length")
			}
		}
		w := httptest.NewRecorder()
		r := httptest.NewRequest("GET", url, nil)
		r.Header.Set("Range", "bytes=0-99")
		h.ServeHTTP(w, r)
		if w.Code != http.StatusPartialContent || w.Body.Len() != 100 {
			t.Fatalf("soundtrack range: %d, bytes %d", w.Code, w.Body.Len())
		}
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path+"?v=old", nil))
		if w.Code != http.StatusOK || w.Header().Get("Cache-Control") != "no-store" {
			t.Fatal("unexpected cache policy for unversioned soundtrack")
		}
		w = httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("POST", url, nil))
		if w.Code != http.StatusMethodNotAllowed {
			t.Fatal("soundtrack accepted POST")
		}
	}
	for _, path := range []string{"/music/", "/music/not-allowed.mp3", "/music/title.wav", "/music/title.dat"} {
		w := httptest.NewRecorder()
		h.ServeHTTP(w, httptest.NewRequest("GET", path, nil))
		if w.Code != http.StatusNotFound {
			t.Fatalf("unexpected soundtrack route %s: %d", path, w.Code)
		}
	}
}

// Browser cookies are scoped by host, not TCP port. A user visiting both
// instances must resume the correct journey even when both cookies arrive.
func TestIsolatedTestInstance(t *testing.T) {
	c := testCatalog(t)
	prod := &Server{catalog: c, dir: t.TempDir(), secure: true}
	test := &Server{catalog: c, dir: t.TempDir(), secure: true, testInstance: true}
	prodHandler, testHandler := prod.handler(), test.handler()
	request := func(h http.Handler, method, port, path, body string, cookies ...*http.Cookie) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "https://game.example.org"+port+path, strings.NewReader(body))
		for _, cookie := range cookies {
			r.AddCookie(cookie)
		}
		r.Header.Set("Origin", "https://game.example.org"+port)
		r.Header.Set("Content-Type", "application/json")
		r.Header.Set("X-WF-Action", "1")
		w := httptest.NewRecorder()
		h.ServeHTTP(w, r)
		return w
	}
	newJourney := func(h http.Handler, port string, seed int, cookies ...*http.Cookie) *http.Cookie {
		t.Helper()
		w := request(h, "POST", port, "/api/action", fmt.Sprintf(`{"type":"new","revision":0,"seed":%d}`, seed), cookies...)
		if w.Code != http.StatusOK {
			t.Fatalf("test new journey: %d %s", w.Code, w.Body.String())
		}
		c := w.Result().Cookies()
		if len(c) != 1 || !c[0].Secure || !c[0].HttpOnly {
			t.Fatal("expected one secure, HttpOnly session cookie")
		}
		return c[0]
	}
	prodCookie := newJourney(prodHandler, "", 123)
	if prodCookie.Name != cookieName {
		t.Fatal("production cookie name changed")
	}
	if w := request(testHandler, "GET", ":8443", "/api/state", "", prodCookie); w.Code != 200 || strings.TrimSpace(w.Body.String()) != "null" {
		t.Fatal("test read production session")
	}
	testCookie := newJourney(testHandler, ":8443", 456, prodCookie)
	if testCookie.Name != testCookieName {
		t.Fatal("test did not issue its own cookie")
	}
	for _, tc := range []struct {
		h http.Handler
		port string
		seed int64
	}{
		{prodHandler, "", 123},
		{testHandler, ":8443", 456},
	} {
		w := request(tc.h, "GET", tc.port, "/api/state", "", prodCookie, testCookie)
		var run Run
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &run) != nil || run.Seed != tc.seed {
			t.Fatalf("wrong journey on port %s: %s", tc.port, w.Body.String())
		}
	}
	if w := request(prodHandler, "GET", "", "/api/state", "", testCookie); w.Code != 200 || strings.TrimSpace(w.Body.String()) != "null" {
		t.Fatal("production read test session")
	}
	if run, err := prod.read(testCookie.Value); err != nil || run != nil {
		t.Fatal("test save found in production directory")
	}
	// Separate storage also applies to the leaderboard: a test score cannot
	// appear on or overwrite the production list.
	if err := prod.saveScores([]HighScore{{ID: "prod", Initials: "PRD", Ranked: true, RulesVersion: campaignRulesVersion, Score: 10}}); err != nil {
		t.Fatal(err)
	}
	if err := test.saveScores([]HighScore{{ID: "test", Initials: "TST", Ranked: true, RulesVersion: campaignRulesVersion, Score: 999}}); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		h    http.Handler
		port string
		name string
	}{
		{prodHandler, "", "PRD"},
		{testHandler, ":8443", "TST"},
	} {
		w := request(tc.h, "GET", tc.port, "/api/scores", "", prodCookie, testCookie)
		var scores []HighScore
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &scores) != nil || len(scores) != 1 || scores[0].Initials != tc.name {
			t.Fatalf("leaderboard not isolated on %s: %s", tc.port, w.Body.String())
		}
	}
	w := request(testHandler, "GET", ":8443", "/", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `data-instance="test"`) || w.Header().Get("X-Robots-Tag") != "noindex, nofollow" {
		t.Fatal("missing test environment marker or noindex")
	}
	w = request(prodHandler, "GET", "", "/", "")
	if w.Code != 200 || !strings.Contains(w.Body.String(), `data-instance="production"`) || w.Header().Get("X-Robots-Tag") != "" {
		t.Fatal("production unexpectedly marked as test")
	}
	for _, tc := range []struct {
		h http.Handler
		port string
		instance string
	}{
		{testHandler, ":8443", "test"},
		{prodHandler, "", ""},
	} {
		w := request(tc.h, "GET", tc.port, "/healthz", "")
		var health struct {
			Status string `json:"status"`
			Instance string `json:"instance"`
			EquipmentCount int `json:"equipmentCount"`
			SourceHashes map[string]string `json:"sourceHashes"`
		}
		if w.Code != 200 || json.Unmarshal(w.Body.Bytes(), &health) != nil ||
			health.Status != "ok" || health.Instance != tc.instance || health.EquipmentCount != len(c.Items) {
			t.Fatal("incorrect release health response", w.Body.String())
		}
		for _, name := range []string{"data/ability.csv", "data/travel.csv", "data/item.csv", "web/index.html", "web/app.js", "web/changelog.js"} {
			content, err := os.ReadFile(name)
			if err != nil || health.SourceHashes[name] != fmt.Sprintf("%x", sha256.Sum256(content)) {
				t.Fatal("incorrect embedded file fingerprint", name, err)
			}
		}
	}
}


// Catch stale Go-embedded files before the playbook replaces the executable.
func TestEmbeddedDeploymentFilesMatchDisk(t *testing.T) {
    err := fs.WalkDir(assets, ".", func(path string, d fs.DirEntry, err error) error {
        if err != nil { return err }
        if d.IsDir() { return nil }
        embedded, err := assets.ReadFile(path)
        if err != nil { return err }
        disk, err := os.ReadFile(path)
        if err != nil { return err }
        if !bytes.Equal(embedded,disk) { return fmt.Errorf("stale embedded deployment file: %s", path) }
        return nil
    })
    if err != nil { t.Fatal(err) }
}
