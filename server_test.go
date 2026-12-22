package main

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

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
