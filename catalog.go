package main

import (
	"crypto/sha256"
	"embed"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"strconv"
	"strings"
)

//go:embed data/*.csv web/*
var assets embed.FS

var zones = [9]string{"TL", "TM", "TR", "ML", "MM", "MR", "BL", "BM", "BR"}

type Mask uint16
type Grid [9]int

func zone(s string) int {
	for i, v := range zones {
		if s == v {
			return i
		}
	}
	return -1
}
func parseMask(s string) (Mask, error) {
	var m Mask
	for _, v := range strings.Fields(s) {
		i := zone(v)
		if i < 0 {
			return 0, fmt.Errorf("invalid zone %q", v)
		}
		m |= 1 << i
	}
	return m, nil
}
func parseGrid(s string) (Grid, error) {
	var g Grid
	p := strings.Split(s, "/")
	if len(p) != 3 {
		return g, fmt.Errorf("invalid grid %q", s)
	}
	for r, row := range p {
		if len(row) != 3 {
			return g, fmt.Errorf("invalid grid %q", s)
		}
		for c, ch := range row {
			if ch < '0' || ch > '9' {
				return g, fmt.Errorf("invalid grid %q", s)
			}
			g[r*3+c] = int(ch - '0')
		}
	}
	return g, nil
}
func (g Grid) add(h Grid) Grid {
	for i := range g {
		g[i] += h[i]
	}
	return g
}
func damage(a, d Grid) (Grid, int) {
	var g Grid
	n := 0
	for i := range g {
		g[i] = max(0, a[i]-d[i])
		n += g[i]
	}
	return g, n
}
func min(a, b int) int {
	if a < b {
		return a
	}
	return b
}
func max(a, b int) int {
	if a > b {
		return a
	}
	return b
}
func (m Mask) has(i int) bool { return i >= 0 && i < 9 && m&(1<<i) != 0 }
func (m Mask) count() int {
	n := 0
	for i := 0; i < 9; i++ {
		if m.has(i) {
			n++
		}
	}
	return n
}
func (m Mask) first() int {
	for i := 0; i < 9; i++ {
		if m.has(i) {
			return i
		}
	}
	return -1
}

// FaceRequirement contains inclusive, optional reputation bounds.
// A nil bound imposes no restriction; explicit zero is meaningful.
type FaceRequirement struct {
	Min *int `json:"min,omitempty"`
	Max *int `json:"max,omitempty"`
}

func parseFaceRequirement(row map[string]string, prefix string) (FaceRequirement, error) {
	var req FaceRequirement
	for _, bound := range []struct {
		name string
		dest **int
	}{{prefix + "min_face", &req.Min}, {prefix + "max_face", &req.Max}} {
		raw := strings.TrimSpace(row[bound.name])
		if raw == "" {
			continue
		}
		n, err := strconv.Atoi(raw)
		if err != nil || n < 0 || n > 10 {
			return req, fmt.Errorf("invalid %s %q: expected 0–10 or blank", bound.name, raw)
		}
		*bound.dest = &n
	}
	if req.Min != nil && req.Max != nil && *req.Min > *req.Max {
		return req, fmt.Errorf("minimum Face exceeds maximum Face")
	}
	return req, nil
}

func (r FaceRequirement) defined() bool { return r.Min != nil || r.Max != nil }

func (r FaceRequirement) allows(face int) bool {
	return (r.Min == nil || face >= *r.Min) && (r.Max == nil || face <= *r.Max)
}

func (r FaceRequirement) label() string {
	switch {
	case r.Min != nil && r.Max != nil:
		return fmt.Sprintf("Face %d–%d", *r.Min, *r.Max)
	case r.Min != nil:
		return fmt.Sprintf("Face %d+", *r.Min)
	case r.Max != nil:
		return fmt.Sprintf("Face %d or below", *r.Max)
	default:
		return "Any Face"
	}
}

// Technique tags describe themes independently of mechanical card categories.
// Keep this vocabulary shared by catalogue validation and reward filters.
var techniqueTags = []string{
	"aerial", "arm", "balance", "body", "counter", "evasion", "feint", "fist",
	"flow", "footwork", "grapple", "guard", "hand-form", "kick", "palm",
	"power", "precision", "stance", "sweep",
}

func parseTechniqueTags(raw, separator string) ([]string, error) {
	tags := strings.Fields(raw)
	if separator != "" {
		tags = strings.Split(raw, separator)
	}
	if len(tags) == 0 {
		return nil, fmt.Errorf("missing technique tags")
	}
	seen := map[string]bool{}
	for _, tag := range tags {
		if !contains(techniqueTags, tag) || seen[tag] {
			return nil, fmt.Errorf("unknown or repeated technique tag %q", tag)
		}
		seen[tag] = true
	}
	return tags, nil
}

// A themed reward accepts any listed tag (OR), not all of them.
func (a Ability) matchesTags(tags []string) bool {
	for _, tag := range tags {
		if contains(a.Tags, tag) { return true }
	}
	return false
}

type Ability struct {
	ID            string          `json:"id"`
	Name          string          `json:"name"`
	Category      string          `json:"category"`
	Tags          []string        `json:"tags"`
	Rarity        string          `json:"rarity"`
	Starter       int             `json:"starter"`
	Cost          int             `json:"cost"`
	Affinity      Mask            `json:"affinity"`
	Next          Mask            `json:"next"`
	Persistent    Mask            `json:"persistent"`
	Attack        Grid            `json:"attack"`
	Defense       Grid            `json:"defense"`
	TargetRule    string          `json:"targetRule"`
	TargetMask    Mask            `json:"targetMask"`
	TargetAmount  int             `json:"targetAmount"`
	UpgradeKind   string          `json:"upgradeKind"`
	UpgradeCell   int             `json:"upgradeCell"`
	UpgradeAmount int             `json:"upgradeAmount"`
	UpgradeMask   Mask            `json:"upgradeMask"`
	Inspiration   string          `json:"inspiration"`
	Flavor        string          `json:"flavor"`
	LearnFace     FaceRequirement `json:"learnFace"`
	StanceSynergy Mask `json:"stanceSynergy"`
	StanceAttack Mask `json:"stanceAttack"`
	StanceDefense Mask `json:"stanceDefense"`
}

func (a Ability) upgraded() Ability {
	switch a.UpgradeKind {
	case "attack":
		a.Attack[a.UpgradeCell] += a.UpgradeAmount
	case "defense":
		a.Defense[a.UpgradeCell] += a.UpgradeAmount
	case "cost":
		a.Cost += a.UpgradeAmount
	case "target_amount":
		a.TargetAmount += a.UpgradeAmount
	case "next":
		a.Next |= a.UpgradeMask
	case "round":
		a.Persistent |= a.UpgradeMask
	case "stance_attack":
		a.StanceAttack |= a.UpgradeMask
	case "stance_defense":
		a.StanceDefense |= a.UpgradeMask
	}
	return a
}

type Encounter struct {
	ID          string          `json:"id"`
	Chapter     string          `json:"chapter"`
	Name        string          `json:"name"`
	Kind        string          `json:"kind"`
	Description string          `json:"description"`
	ALabel      string          `json:"aLabel"`
	ACost       int             `json:"aCost"`
	Opponent    string          `json:"opponent"`
	Vitality    int             `json:"vitality"`
	RoundLimit  int             `json:"roundLimit"`
	Patterns    [][]string      `json:"patterns"`
	AEffects    string          `json:"aEffects"`
	Loss        string          `json:"loss"`
	BLabel      string          `json:"bLabel"`
	BCost       int             `json:"bCost"`
	BEffects    string          `json:"bEffects"`
	BDescription string         `json:"bDescription,omitempty"`
	AFace       FaceRequirement `json:"aFace"`
	BFace       FaceRequirement `json:"bFace"`
	BMaxGold    *int            `json:"bMaxGold,omitempty"`
	ForcedFace FaceRequirement `json:"forcedFace"`
	ForcedMinGold *int `json:"forcedMinGold,omitempty"`
	EnemyEnergy int `json:"enemyEnergy"`
	KnockoutOnly bool `json:"knockoutOnly"`
	OpponentYields bool `json:"opponentYields,omitempty"`
	FightType string `json:"fightType,omitempty"`
	Style string `json:"style,omitempty"`
	APoints int `json:"aPoints"`
	BPoints int `json:"bPoints"`
	Mercy bool `json:"mercy,omitempty"`
	Objective string `json:"objective,omitempty"`
	AmbushOnly bool `json:"ambushOnly,omitempty"`
}
type Catalog struct {
	Artwork map[string]map[string]string `json:"artwork,omitempty"`
	Items map[string]Item `json:"items"`
	ItemOrder []string `json:"itemOrder"`
	Abilities      map[string]Ability   `json:"abilities"`
	Encounters     map[string]Encounter `json:"encounters"`
	AbilityOrder   []string             `json:"abilityOrder"`
	EncounterOrder []string             `json:"encounterOrder"`
}

func readCSV(name string, fn func(map[string]string) error) error {
	f, e := assets.Open(name)
	if e != nil {
		return e
	}
	defer f.Close()
	r := csv.NewReader(f)
	h, e := r.Read()
	if e != nil {
		return e
	}
	for n := 2; ; n++ {
		v, e := r.Read()
		if e == io.EOF {
			return nil
		}
		if e != nil {
			return e
		}
		m := map[string]string{}
		for i, k := range h {
			m[k] = v[i]
		}
		if e = fn(m); e != nil {
			return fmt.Errorf("%s line %d: %w", name, n, e)
		}
	}
}
func num(m map[string]string, k string) int {
	if m[k] == "" {
		return 0
	}
	n, e := strconv.Atoi(m[k])
	if e != nil {
		panic(fmt.Sprintf("invalid numeric field %s: %s", k, m[k]))
	}
	return n
}
func loadCatalog() (c *Catalog, err error) {
	defer func() {
		if r := recover(); r != nil {
			c = nil
			err = fmt.Errorf("catalog: %v", r)
		}
	}()
	c = &Catalog{Abilities: map[string]Ability{}, Encounters: map[string]Encounter{}, Items: map[string]Item{}}
	err = readCSV("data/ability.csv", func(m map[string]string) error {
		a := Ability{ID: m["id"], Name: m["name"], Category: m["category"], Rarity: m["rarity"], Starter: num(m, "starter_copies"), Cost: num(m, "cost"), TargetRule: m["target_rule"], TargetAmount: num(m, "target_amount"), UpgradeKind: m["upgrade_kind"], UpgradeCell: zone(m["upgrade_cell"]), UpgradeAmount: num(m, "upgrade_amount"), Inspiration: m["inspiration"], Flavor: m["flavor"]}
		for k, p := range map[string]*Mask{"affinity": &a.Affinity, "next_synergy": &a.Next, "round_synergy": &a.Persistent, "target_mask": &a.TargetMask, "upgrade_mask": &a.UpgradeMask, "stance_synergy": &a.StanceSynergy, "stance_attack": &a.StanceAttack, "stance_defense": &a.StanceDefense} {
			v, e := parseMask(m[k])
			if e != nil {
				return e
			}
			*p = v
		}
		var e error
		a.Tags, e = parseTechniqueTags(m["tags"], "")
		if e != nil { return e }
		a.LearnFace, e = parseFaceRequirement(m, "")
		if e != nil {
			return e
		}
		a.Attack, e = parseGrid(m["attack_grid"])
		if e != nil {
			return e
		}
		a.Defense, e = parseGrid(m["defense_grid"])
		if e != nil {
			return e
		}
		if a.ID == "" || c.Abilities[a.ID].ID != "" || a.Cost < 1 || a.Cost > 5 || a.Affinity == 0 || a.Starter < 0 {
			return fmt.Errorf("invalid ability %s", a.ID)
		}
		switch a.TargetRule {
		case "fixed":
			if a.TargetAmount != 0 {
				return fmt.Errorf("fixed target amount")
			}
		case "choose_mask":
			if a.TargetMask == 0 || a.TargetAmount < 1 {
				return fmt.Errorf("empty target mask")
			}
		case "synergy_history":
			if a.TargetAmount < 1 {
				return fmt.Errorf("empty target attack")
			}
		default:
			return fmt.Errorf("unknown target rule")
		}
		switch a.UpgradeKind {
		case "attack", "defense":
			if a.UpgradeCell < 0 {
				return fmt.Errorf("bad upgrade cell")
			}
		case "cost", "target_amount", "next", "round", "stance_attack", "stance_defense":
		default:
			return fmt.Errorf("bad upgrade type")
		}
		if contains(a.Tags, "stance") != (a.Category == "stance") {
			return fmt.Errorf("stance tag must match stance category: %s", a.ID)
		}
		if a.Category == "stance" {
			if a.StanceSynergy.count() != 1 || (a.StanceAttack == 0 && a.StanceDefense == 0) ||
				a.Attack != (Grid{}) || a.Defense != (Grid{}) || a.TargetRule != "fixed" || a.Next != 0 || a.Persistent != 0 {
				return fmt.Errorf("invalid combat stance %s", a.ID)
			}
			if a.UpgradeKind != "cost" && !(a.UpgradeKind == "stance_attack" && a.StanceAttack != 0 && a.UpgradeMask != 0) &&
				!(a.UpgradeKind == "stance_defense" && a.StanceDefense != 0 && a.UpgradeMask != 0) {
				return fmt.Errorf("invalid stance upgrade %s", a.ID)
			}
		} else if a.StanceSynergy != 0 || a.StanceAttack != 0 || a.StanceDefense != 0 || strings.HasPrefix(a.UpgradeKind, "stance_") {
			return fmt.Errorf("stance effect on nonstance %s", a.ID)
		}
		c.Abilities[a.ID] = a
		c.AbilityOrder = append(c.AbilityOrder, a.ID)
		return nil
	})
	if err != nil {
		return nil, err
	}
	if err = c.loadItems(); err != nil { return nil, err }
	err = readCSV("data/travel.csv", func(m map[string]string) error {
		e := Encounter{ID: m["id"], Chapter: m["chapter"], Name: m["name"], Kind: m["kind"], Description: m["description"], ALabel: m["option_a_label"], ACost: num(m, "option_a_cost"), Opponent: m["opponent"], Vitality: num(m, "vitality"), RoundLimit: num(m, "round_limit"), AEffects: m["win_or_a_effects"], Loss: m["loss_effects"], BLabel: m["option_b_label"], BCost: num(m, "option_b_cost"), BEffects: m["option_b_effects"], BDescription: m["option_b_description"]}
		var faceErr error
		e.AFace, faceErr = parseFaceRequirement(m, "option_a_")
		if faceErr != nil {
			return faceErr
		}
		e.BFace, faceErr = parseFaceRequirement(m, "option_b_")
		if faceErr != nil {
			return faceErr
		}
		if raw := strings.TrimSpace(m["option_b_max_gold"]); raw != "" {
			limit, err := strconv.Atoi(raw)
			if err != nil || limit < 0 || limit < e.BCost || e.BLabel == "" {
				return fmt.Errorf("%s: invalid option_b_max_gold", e.ID)
			}
			e.BMaxGold = &limit
		}
		e.ForcedFace, faceErr = parseFaceRequirement(m, "forced_")
		if faceErr != nil { return faceErr }
		if raw := strings.TrimSpace(m["forced_min_gold"]); raw != "" {
			limit, err := strconv.Atoi(raw)
			if err != nil || limit < 0 { return fmt.Errorf("%s: invalid forced_min_gold", e.ID) }
			e.ForcedMinGold = &limit
		}
		e.FightType, e.Style, e.Objective = m["fight_type"], m["style"], m["objective"]
		e.APoints, e.BPoints = num(m,"option_a_points"), num(m,"option_b_points")
		e.Mercy = m["mercy"] == "true"
		e.AmbushOnly = m["ambush_only"] == "true"
		if e.Chapter == "final" {
			if e.Kind != "combat" || e.APoints != finalVictoryPoints {
				return fmt.Errorf("final challenge must award %d base points", finalVictoryPoints)
			}
		} else if e.APoints < 1 || e.APoints > 3 || (e.BLabel != "" && (e.BPoints < 1 || e.BPoints > 3)) {
			return fmt.Errorf("regular encounter points must be 1–3")
		}
		if e.Kind == "combat" {
			if !contains([]string{"practice","duel","lethal"},e.FightType) || e.Style=="" { return fmt.Errorf("missing fight type/style") }
			if e.Objective!="" && !contains([]string{"swift","no_rare","three_rows","chain"},e.Objective) { return fmt.Errorf("unknown objective") }
			if e.Mercy && (e.FightType=="practice" || e.Chapter=="final") { return fmt.Errorf("mercy requires a non-final duel or lethal fight") }
		} else if e.FightType!="" || e.Mercy || e.Objective!="" { return fmt.Errorf("combat options on event") }
		e.EnemyEnergy = num(m, "enemy_energy")
		if e.EnemyEnergy == 0 { e.EnemyEnergy = energy }
		if m["knockout_only"] != "" {
			e.KnockoutOnly, faceErr = strconv.ParseBool(m["knockout_only"])
			if faceErr != nil { return faceErr }
		}
		if raw := strings.TrimSpace(m["opponent_yields"]); raw != "" {
			e.OpponentYields, faceErr = strconv.ParseBool(raw)
			if faceErr != nil { return fmt.Errorf("invalid opponent_yields: %w", faceErr) }
		}
		if e.OpponentYields && (e.Kind != "combat" || e.FightType != "lethal" || e.KnockoutOnly) {
			return fmt.Errorf("opponent_yields requires lethal combat without an explicit knockout-only rule")
		}
		if e.EnemyEnergy < 1 || e.EnemyEnergy > 10 { return fmt.Errorf("invalid enemy energy") }
		if !contains([]string{"1","2","3","common","final"}, e.Chapter) { return fmt.Errorf("invalid encounter deck %q", e.Chapter) }
		if e.ForcedFace.defined() || e.ForcedMinGold != nil {
			if e.Kind != "combat" || e.ACost != 0 || e.Chapter == "final" { return fmt.Errorf("forced encounter must be a free nonfinal combat") }
			for face:=0; face<=10; face++ {
				if (e.ForcedMinGold != nil || e.ForcedFace.allows(face)) && !e.AFace.allows(face) { return fmt.Errorf("forced encounter must be available at every triggering Face") }
			}
		}
		if e.Chapter == "final" && (e.ACost != 0 || e.AFace.Min != nil || e.AFace.Max != nil || e.BLabel != "") {
			return fmt.Errorf("final challenge must remain free, unrestricted and without an alternative")
		}
		if e.ID == "" || c.Encounters[e.ID].ID != "" || e.ACost < 0 || e.BCost < 0 || e.ALabel == "" || (e.BDescription != "" && e.BLabel == "") {
			return fmt.Errorf("invalid encounter %s", e.ID)
		}
		if e.Kind == "combat" {
			if e.Vitality < 1 || e.RoundLimit < 1 || m["opponent_patterns"] == "" {
				return fmt.Errorf("invalid combat")
			}
			for _, p := range strings.Split(m["opponent_patterns"], ";") {
				e.Patterns = append(e.Patterns, strings.Split(p, ">"))
			}
		}
		c.Encounters[e.ID] = e
		c.EncounterOrder = append(c.EncounterOrder, e.ID)
		return nil
	})
	if err != nil {
		return nil, err
	}
	for _, id := range c.EncounterOrder {
		e := c.Encounters[id]
		for _, p := range e.Patterns {
			if _, err := c.pattern(p, e.EnemyEnergy); err != nil {
				return nil, fmt.Errorf("%s: %w", id, err)
			}
		}
		for _, fx := range []string{e.AEffects, e.Loss, e.BEffects} {
			for _, t := range splitEffects(fx) {
				if err := c.validateEffect(t); err != nil {
					return nil, fmt.Errorf("%s: %w", id, err)
				}
			}
		}
	}
	// Curse ambushes are combat continuations, not independent travel cards.
	for chapter:=1; chapter<=3; chapter++ {
		for _, roll := range []int{0,20} {
			id := curseAmbushID(chapter,roll)
			e := c.Encounters[id]
			if !e.AmbushOnly || e.Chapter != strconv.Itoa(chapter) || e.Kind != "combat" || e.FightType != "lethal" ||
				e.AEffects != "cursed_item:1" || e.Loss != "" || e.APoints != 1 || e.BLabel != "" ||
				e.Mercy || e.Objective != "" || e.ACost != 0 || e.AFace.defined() || e.ForcedFace.defined() || e.ForcedMinGold != nil {
				return nil, fmt.Errorf("invalid curse ambush %s", id)
			}
			if roll == 20 {
				for _, pattern := range e.Patterns {
					turn, err := c.pattern(pattern,e.EnemyEnergy)
					if err != nil || turn.Defense != (Grid{}) { return nil, fmt.Errorf("ghost must never defend: %s",id) }
					for _, move := range turn.Played {
						a := c.ability(move.Card)
						if a.Category != "strike" || a.Defense != (Grid{}) { return nil,fmt.Errorf("ghost must use attack-only techniques: %s",id) }
					}
				}
			}
		}
	}
	if err := c.loadArtwork(); err != nil {
		return nil, err
	}
	return c, nil
}

// Discover illustrations by stable card ID. Missing illustrations are valid.
func (c *Catalog) loadArtwork() error {
	c.Artwork = map[string]map[string]string{}
	for group, ids := range map[string][]string{
		"abilities": c.AbilityOrder, "items": c.ItemOrder, "encounters": c.EncounterOrder,
	} {
		for _, id := range ids {
			name := "art/" + group + "/" + id + ".webp"
			if strings.Contains(id, "/") || !fs.ValidPath(name) {
				return fmt.Errorf("invalid artwork id %q", id)
			}
			data, err := assets.ReadFile("web/" + name)
			if errors.Is(err, fs.ErrNotExist) {
				continue
			}
			if err != nil {
				return err
			}
			if len(data) < 12 || string(data[:4]) != "RIFF" || string(data[8:12]) != "WEBP" {
				return fmt.Errorf("invalid WebP artwork: %s", name)
			}
			if c.Artwork[group] == nil {
				c.Artwork[group] = map[string]string{}
			}
			c.Artwork[group][id] = fmt.Sprintf("/%s?v=%x", name, sha256.Sum256(data))
		}
	}
	return nil
}
