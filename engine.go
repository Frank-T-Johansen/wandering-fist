package main

import (
	"crypto/rand"
	"encoding/binary"
	"errors"
	"fmt"
	mathrand "math/rand"
	"strconv"
	"strings"
)

const maxVitality = 20
const minDeck = 8
const energy = 5
const handSize = 6
const encountersPerChapter = 16

type Card struct {
	ID       int    `json:"id"`
	Ability  string `json:"ability"`
	Upgraded bool   `json:"upgraded"`
}
type Played struct {
	Card      Card   `json:"card"`
	Cost      int    `json:"cost"`
	Target    string `json:"target,omitempty"`
	HandIndex *int   `json:"handIndex,omitempty"` // Original position immediately before play; absent in older saves.
}
type Turn struct {
	Energy     int      `json:"energy"`
	Attack     Grid     `json:"attack"`
	Armor Grid `json:"armor"`
	Defense    Grid     `json:"defense"`
	Immediate  Mask     `json:"immediate"`
	Persistent Mask     `json:"persistent"`
	History    Mask     `json:"history"`
	StanceSynergy Mask `json:"stanceSynergy,omitempty"`
	StanceAttack Mask `json:"stanceAttack,omitempty"`
	StanceDefense Mask `json:"stanceDefense,omitempty"`
	Played     []Played `json:"played"`
}

func freshTurn() Turn { return Turn{Energy: energy, Played: []Played{}} }
func (t Turn) price(a Ability) int {
	return max(0, a.Cost-(a.Affinity&(t.Immediate|t.Persistent|t.StanceSynergy)).count())
}
func (t Turn) targets(a Ability) Mask {
	switch a.TargetRule {
	case "choose_mask":
		return a.TargetMask
	case "synergy_history":
		return t.History
	}
	return 0
}
// Taking a new stance replaces all bonuses of the previous one.
func (t *Turn) applyStance(a Ability) {
	t.StanceSynergy = a.StanceSynergy
	t.StanceAttack = a.StanceAttack
	t.StanceDefense = a.StanceDefense
	t.History |= a.StanceSynergy
}
func (t Turn) effectiveAttack() Grid {
	g := t.Attack
	for i := range g {
		if g[i] > 0 && t.StanceAttack.has(i) { g[i]++ }
	}
	return g
}
func (t Turn) effectiveDefense() Grid {
	g := t.Defense.add(t.Armor)
	for i := range g {
		if t.Defense[i] > 0 && t.StanceDefense.has(i) { g[i]++ }
	}
	return g
}
func (t *Turn) play(a Ability, card Card, target string) error {
	cost := t.price(a)
	if cost > t.Energy {
		return errors.New("Not enough energy.")
	}
	i := zone(target)
	if a.TargetRule != "fixed" {
		if !t.targets(a).has(i) {
			return errors.New("Choose a legal target.")
		}
	} else if target != "" {
		return errors.New("This technique does not select a target.")
	}
	t.Energy -= cost
	t.Attack = t.Attack.add(a.Attack)
	t.Defense = t.Defense.add(a.Defense)
	if i >= 0 {
		t.Attack[i] += a.TargetAmount
	}
	t.Immediate = a.Next
	t.Persistent |= a.Persistent
	t.History |= a.Next | a.Persistent
	if a.Category == "stance" { t.applyStance(a) }
	t.Played = append(t.Played, Played{Card: card, Cost: cost, Target: target})
	return nil
}
func (c *Catalog) pattern(p []string, budget int) (Turn, error) {
	t := freshTurn()
	t.Energy = budget
	for _, v := range p {
		parts := strings.Split(v, "@")
		id := strings.TrimSuffix(parts[0], "+")
		upgraded := strings.HasSuffix(parts[0], "+")
		a, ok := c.Abilities[id]
		if !ok || len(parts) > 2 || a.Category == "stance" {
			return t, fmt.Errorf("bad enemy technique %s", v)
		}
		if upgraded { a = a.upgraded() }
		target := ""
		if len(parts) == 2 {
			target = parts[1]
		} else if a.TargetRule != "fixed" {
			i := t.targets(a).first()
			if i >= 0 {
				target = zones[i]
			}
		}
		if err := t.play(a, Card{Ability: a.ID, Upgraded: upgraded}, target); err != nil {
			return t, fmt.Errorf("enemy technique %s: %w", v, err)
		}
	}
	return t, nil
}
func (c *Catalog) ability(card Card) Ability {
	a := c.Abilities[card.Ability]
	if card.Upgraded {
		return a.upgraded()
	}
	return a
}

// FightSummary describes a completed combat before any reward or recovery.
// Damage is actual vitality lost; excess damage beyond zero is kept separately.
type FightSummary struct {
	Outcome             string `json:"outcome"`
	OpponentWithdrew     bool   `json:"opponentWithdrew,omitempty"` // surviving a lethal fight at the round limit
	TimeoutRule         string `json:"timeoutRule,omitempty"` // "points", "yield", or "knockout"; empty on knockout or older save
	PlayerStartVitality int    `json:"playerStartVitality"`
	EnemyStartVitality  int    `json:"enemyStartVitality"`
	PlayerVitalityLost  int    `json:"playerVitalityLost"`
	PlayerHealing       int    `json:"playerHealing,omitempty"`
	EnemyVitalityLost   int    `json:"enemyVitalityLost"`
	PlayerOverkill      int    `json:"playerOverkill"`
	EnemyOverkill       int    `json:"enemyOverkill"`
}

type RoundResult struct {
	Round          int  `json:"round"`
	ToPlayer       Grid `json:"toPlayer"`
	ToEnemy        Grid `json:"toEnemy"`
	PlayerDamage   int  `json:"playerDamage"`
	EnemyDamage    int  `json:"enemyDamage"`
	PlayerVitality int  `json:"playerVitality"`
	EnemyVitality  int  `json:"enemyVitality"`
	Summary        *FightSummary `json:"summary,omitempty"`
}
type Combat struct {
	FightType string `json:"fightType,omitempty"`
	UsedRare bool `json:"usedRare,omitempty"`
	BlockedRows int `json:"blockedRows,omitempty"`
	LongestChain int `json:"longestChain,omitempty"`
	Encounter     string       `json:"encounter"`
	Round         int          `json:"round"`
	Pattern       int          `json:"pattern"`
	EnemyVitality int          `json:"enemyVitality"`
	StartVitality int          `json:"startVitality"`
	RoundHealing int           `json:"roundHealing,omitempty"`
	LastRoundHealing int       `json:"lastRoundHealing,omitempty"`
	StartEnemyVitality int     `json:"startEnemyVitality,omitempty"`
	Draw          []Card       `json:"draw"`
	Hand          []Card       `json:"hand"`
	Discard       []Card       `json:"discard"`
	// Stances holds the one stance committed at the start of this round.
	Stances []Card `json:"stances,omitempty"`
	SpentStances []Card `json:"spentStances,omitempty"`
	HandSize int `json:"handSize,omitempty"`
	MaxEnergy int `json:"maxEnergy"`
	RegenEnergy int `json:"regenEnergy"`
	RoundStartEnergy int `json:"roundStartEnergy"`
	Armor Grid `json:"armor"`
	Vulnerability Grid `json:"vulnerability"`
	WornArmor Mask `json:"wornArmor"`
	RenewingArmor Mask `json:"renewingArmor"`
	OpeningSynergy Mask `json:"openingSynergy"`
	Player        Turn         `json:"player"`
	Enemy         Turn         `json:"enemy"`
	Last          *RoundResult `json:"last,omitempty"`
}
type Reward struct {
	ForgetAfter bool `json:"forgetAfter,omitempty"`
	Kind   string   `json:"kind"`
	Offers []string `json:"offers"`
	Count  int      `json:"count"`
}
type Shop struct {
	Profile string   `json:"profile"`
	Item string `json:"item,omitempty"`
	Offers  []string `json:"offers"`
	Used    []string `json:"used"`
}
type Entry struct {
	Name    string `json:"name"`
	Outcome string `json:"outcome"`
}
const (
	modeRanked = "ranked"
	modePractice = "practice"
	modeTutorial = "tutorial"
	modeLegacy = "legacy"
)

type Run struct {
	TutorialVersion int `json:"tutorialVersion,omitempty"`
	TutorialCheckpoint []byte `json:"tutorialCheckpoint,omitempty"`
	RulesVersion int `json:"rulesVersion,omitempty"`
	EntryPoints []int `json:"entryPoints,omitempty"`
	EntryNotes map[int]string `json:"entryNotes,omitempty"`
	Stats JourneyStats `json:"stats"`
	RefinedItems []string `json:"refinedItems,omitempty"`
	MercyBonus int `json:"mercyBonus,omitempty"`
	MercyFlawless bool `json:"mercyFlawless,omitempty"`
	Mode string `json:"mode,omitempty"`
	AuditID string `json:"auditId,omitempty"`
	Version       int          `json:"version"`
	Revision      int          `json:"revision"`
	Seed          int64        `json:"seed"`
	RandomCounter int64        `json:"randomCounter"`
	Phase         string       `json:"phase"`
	Chapter       int          `json:"chapter"`
	Step          int          `json:"step"`
	Gold          int          `json:"gold"`
	Face          int          `json:"face"`
	Vitality      int          `json:"vitality"`
	MaxVitality int `json:"maxVitality"`
	Score int `json:"score"`
	ScoreSubmitted bool `json:"scoreSubmitted,omitempty"`
	EndBonus *EndResourceBonus `json:"endBonus,omitempty"`
	NextID        int          `json:"nextId"`
	Deck          []Card       `json:"deck"`
	Inventory []string `json:"inventory"`
	FoundCursedItems []string `json:"foundCursedItems,omitempty"` // Per-journey history, independent of ownership.
	Equipped map[string]string `json:"equipped"`
	Roads         []string     `json:"roads"`
	TravelPile    []string     `json:"travelPile"`
	TravelDiscard []string     `json:"travelDiscard,omitempty"`
	CommonPile []string `json:"commonPile,omitempty"`
	CommonDiscard []string `json:"commonDiscard,omitempty"`
	CommonReady bool `json:"commonReady,omitempty"`
	ChapterLength int          `json:"chapterLength,omitempty"`
	Encounter     string       `json:"encounter,omitempty"`
	Combat        *Combat      `json:"combat,omitempty"`
	Pending       []string     `json:"pending"`
	Reward        *Reward      `json:"reward,omitempty"`
	Shop          *Shop        `json:"shop,omitempty"`
	Log           []Entry      `json:"log"`
	Messages      []string     `json:"messages"`
	EncounterMessages []string `json:"encounterMessages,omitempty"` // Separate current encounter from rolling history.
	Outcome       string       `json:"outcome,omitempty"`
	FinalResult   string       `json:"finalResult,omitempty"`
	LastFight     *RoundResult `json:"lastFight,omitempty"`
}

// OS-backed randomness for ranked journeys. math/rand supplies bounded
// sampling and shuffling, not the random bits; each source value comes from
// crypto/rand. Seed is deliberately a no-op for this non-deterministic source.
type secureSource struct{}
func (secureSource) Seed(int64) {}
func (secureSource) Uint64() uint64 {
	var b [8]byte
	if _, err := rand.Read(b[:]); err != nil { panic(err) }
	return binary.LittleEndian.Uint64(b[:])
}
func (s secureSource) Int63() int64 { return int64(s.Uint64() >> 1) }

func (s *Run) rng() *mathrand.Rand {
	s.RandomCounter++
	if s.Mode == modeRanked {
		return mathrand.New(secureSource{})
	}
	return mathrand.New(mathrand.NewSource(s.Seed + s.RandomCounter*7919))
}
func appendMessage(history []string, v string) []string {
	history = append(history, v)
	if len(history) > 18 {
		history = history[len(history)-18:]
	}
	return history
}
func (s *Run) msg(v string) {
	s.Messages = appendMessage(s.Messages, v)
	// A skipped road also opens a scope (even without an encounter ID).
	// Legacy saves in an active encounter start recording new messages here.
	if s.Encounter != "" || s.EncounterMessages != nil {
		s.EncounterMessages = appendMessage(s.EncounterMessages, v)
	}
}
// Recover the scope of an older saved encounter only when its exact opening
// message is still in the bounded history. If it was clipped, don't guess.
func (c *Catalog) restoreEncounterMessages(s *Run) {
	if s.EncounterMessages != nil || s.Encounter == "" { return }
	e, ok := c.Encounters[s.Encounter]
	if !ok { return }
	for i := len(s.Messages)-1; i >= 0; i-- {
		m := s.Messages[i]
		if m == e.Name+": "+e.ALabel || (e.BLabel != "" && m == e.Name+": "+e.BLabel) {
			s.EncounterMessages = append([]string{}, s.Messages[i:]...)
			return
		}
	}
}
func (s *Run) add(id string) { s.NextID++; s.Deck = append(s.Deck, Card{ID: s.NextID, Ability: id}) }
func (c *Catalog) newRun(seed int64) *Run {
	return c.newRunWithMode(modePractice, seed)
}
func (c *Catalog) newRunWithMode(mode string, seed int64) *Run {
	s := &Run{Version: 2, RulesVersion: campaignRulesVersion, Mode: mode, Stats: JourneyStats{HighestFace:3, Techniques:map[string]int{}}, Inventory: []string{}, Equipped: map[string]string{}, Seed: seed, Chapter: 1, ChapterLength: encountersPerChapter, Gold: 12, Face: 3, Vitality: maxVitality, Deck: []Card{}, Log: []Entry{}, Messages: []string{}}
	for _, id := range c.AbilityOrder {
		for n := 0; n < c.Abilities[id].Starter; n++ {
			s.add(id)
		}
	}
	s.msg("Your journey begins. Choose a road.")
	c.enterChapter(s)
	return s
}
func (c *Catalog) enterChapter(s *Run) {
	if !s.CommonReady {
		// Legacy saves start using the common deck at their next chapter. Do not reoffer a completed encounter.
		seen := map[string]bool{}
		for _, entry := range s.Log { seen[entry.Name] = true }
		for _, id := range c.EncounterOrder {
			e := c.Encounters[id]
			if e.Chapter == "common" && !e.AmbushOnly && !seen[e.Name] { s.CommonPile = append(s.CommonPile, id) }
		}
		s.rng().Shuffle(len(s.CommonPile), func(i,j int){s.CommonPile[i],s.CommonPile[j]=s.CommonPile[j],s.CommonPile[i]})
		s.CommonReady = true
	}
	s.TravelPile = []string{}
	s.TravelDiscard = nil
	chapter := strconv.Itoa(s.Chapter)
	if s.Chapter == 4 {
		chapter = "final"
	}
	for _, id := range c.EncounterOrder {
		if c.Encounters[id].Chapter == chapter && !c.Encounters[id].AmbushOnly {
			s.TravelPile = append(s.TravelPile, id)
		}
	}
	if s.Chapter < 4 {
		s.rng().Shuffle(len(s.TravelPile), func(i, j int) { s.TravelPile[i], s.TravelPile[j] = s.TravelPile[j], s.TravelPile[i] })
	}
	c.roads(s)
}
// Recycle only unchosen roads when a source pile runs out. Shared cards remain across chapters.
func (s *Run) drawRoad(pile, discard *[]string) string {
	if len(*pile) == 0 && len(*discard) > 0 {
		*pile = *discard
		*discard = nil
		s.rng().Shuffle(len(*pile), func(i,j int){(*pile)[i],(*pile)[j]=(*pile)[j],(*pile)[i]})
	}
	if len(*pile) == 0 { return "" }
	id := (*pile)[0]
	*pile = (*pile)[1:]
	return id
}

func (c *Catalog) roads(s *Run) {
	s.Roads = []string{}
	if s.Chapter == 4 {
		s.Roads = append(s.Roads, s.TravelPile...)
		s.TravelPile = nil
		s.Phase = "travel"
		return
	}
	// 65% full chapter draws; otherwise replace one of three roads with a shared encounter.
	shared := s.CommonReady && s.rng().Intn(100) < 35
	for i:=0; i<3; i++ {
		id := ""
		if i == 2 && shared { id = s.drawRoad(&s.CommonPile, &s.CommonDiscard) }
		if id == "" { id = s.drawRoad(&s.TravelPile, &s.TravelDiscard) }
		if id == "" && s.CommonReady { id = s.drawRoad(&s.CommonPile, &s.CommonDiscard) }
		if id != "" { s.Roads = append(s.Roads, id) }
	}
	s.rng().Shuffle(len(s.Roads), func(i,j int){s.Roads[i],s.Roads[j]=s.Roads[j],s.Roads[i]})
	s.Phase = "travel"
}
func contains(xs []string, x string) bool {
	for _, v := range xs {
		if v == x {
			return true
		}
	}
	return false
}
func (s *Run) cardIndex(id int) int {
	for i, v := range s.Deck {
		if v.ID == id {
			return i
		}
	}
	return -1
}
func (s *Run) upgradable() bool {
	for _, x := range s.Deck {
		if !x.Upgraded {
			return true
		}
	}
	return false
}
func (e Encounter) canChoose(s *Run, choice string) bool {
	switch choice {
	case "a":
		return e.ACost <= s.Gold && e.AFace.allows(s.Face)
	case "b":
		return e.Chapter != "final" && e.BLabel != "" && e.BCost <= s.Gold && e.BFace.allows(s.Face) &&
			(e.BMaxGold == nil || s.Gold <= *e.BMaxGold)
	default:
		return false
	}
}

func (e Encounter) forced(face, gold int) bool {
	return (e.ForcedFace.defined() && e.ForcedFace.allows(face)) ||
		(e.ForcedMinGold != nil && gold >= *e.ForcedMinGold)
}

func (c *Catalog) hasForcedRoad(s *Run) bool {
	for _, id := range s.Roads {
		if c.Encounters[id].forced(s.Face, s.Gold) { return true }
	}
	return false
}

func (c *Catalog) roadChoiceAllowed(s *Run, id, choice string) bool {
	e := c.Encounters[id]
	if e.AmbushOnly { return false }
	if c.hasForcedRoad(s) && !e.forced(s.Face, s.Gold) { return false }
	fx := e.AEffects
	if choice == "b" { fx = e.BEffects }
	return e.canChoose(s, choice) && (!contains(splitEffects(fx),"cursed_item:1") || len(c.cursedCandidates(s)) > 0)
}

func (c *Catalog) discardRoads(s *Run, chosen string) {
	for _, id := range s.Roads {
		if id != chosen {
			if s.CommonReady && c.Encounters[id].Chapter == "common" {
				s.CommonDiscard = append(s.CommonDiscard, id)
			} else { s.TravelDiscard = append(s.TravelDiscard, id) }
		}
	}
	s.Roads = nil
}

func (c *Catalog) affordable(s *Run) bool {
	for _, id := range s.Roads {
		if c.roadChoiceAllowed(s, id, "a") || c.roadChoiceAllowed(s, id, "b") {
			return true
		}
	}
	return false
}
func (c *Catalog) encounter(s *Run, id, choice string) error {
	if s.Phase != "travel" || !contains(s.Roads, id) {
		return errors.New("This road is not available.")
	}
	e := c.Encounters[id]
	if e.AmbushOnly { return errors.New("This road is not available.") }
	if c.hasForcedRoad(s) && !e.forced(s.Face, s.Gold) { return errors.New("You must choose one of the forced encounters.") }
	cost, fx, label, requirement := e.ACost, e.AEffects, e.ALabel, e.AFace
	if choice == "b" && e.BLabel != "" && e.Chapter != "final" {
		cost, fx, label, requirement = e.BCost, e.BEffects, e.BLabel, e.BFace
	} else if choice != "a" {
		return errors.New("Invalid encounter option.")
	}
	if !requirement.allows(s.Face) {
		return fmt.Errorf("This option requires %s.", requirement.label())
	}
	if s.Gold < cost {
		return errors.New("Not enough gold.")
	}
	if choice == "b" && e.BMaxGold != nil && s.Gold > *e.BMaxGold {
		return fmt.Errorf("This option requires %d gold or less.", *e.BMaxGold)
	}
	if contains(splitEffects(fx),"cursed_item:1") && len(c.cursedCandidates(s)) == 0 {
		return errors.New("You have already found every cursed item.")
	}
	s.EncounterMessages = nil
	s.adjustGold(-cost)
	s.Encounter = id
	c.discardRoads(s, id)
	s.LastFight = nil
	s.msg(e.Name + ": " + label)
	if e.Kind == "combat" && choice == "a" {
		return c.startCombat(s, e)
	}
	points:=e.APoints
	if choice=="b" { points=e.BPoints; if e.BDescription != "" { s.msg(e.BDescription) } }
	// Roll once, only after a valid looting choice. The ambush replaces
	// the event resolution, so there is no double entry or extra road.
	if contains(splitEffects(fx),"cursed_item:1") && s.Chapter >= 1 && s.Chapter <= 3 {
		if ambushID := curseAmbushID(s.Chapter,s.rng().Intn(100)); ambushID != "" {
			// Apply the Face cost immediately, but withhold the relic until victory.
			var immediate []string
			for _, effect := range splitEffects(fx) {
				if effect != "cursed_item:1" { immediate = append(immediate,effect) }
			}
			if err := c.effects(s,strings.Join(immediate,";")); err != nil { return err }
			ambush := c.Encounters[ambushID]
			s.Encounter = ambushID
			s.msg(ambush.Description)
			return c.startCombat(s,ambush)
		}
	}
	s.record(e.Name,label,max(1,points),"")
	return c.effects(s, fx)
}
// A single roll produces mutually exclusive risks: 20% patrol, 10% ghost.
func curseAmbushID(chapter, roll int) string {
	if chapter < 1 || chapter > 3 || roll < 0 || roll >= 30 { return "" }
	kind := "ghost"
	if roll < 20 { kind = "officials" }
	return fmt.Sprintf("curse_%s_%d",kind,chapter)
}

func (c *Catalog) startCombat(s *Run, e Encounter) error {
	f := &Combat{FightType: e.FightType, Encounter: e.ID, Round: 1, Pattern: 0, EnemyVitality: e.Vitality, StartVitality: s.Vitality, StartEnemyVitality: e.Vitality, Draw: append([]Card{}, s.Deck...), Discard: []Card{}}
	g := c.gear(s)
	f.MaxEnergy, f.RegenEnergy, f.HandSize = g.MaxEnergy, g.RegenEnergy, g.HandSize
	f.Armor, f.RenewingArmor, f.OpeningSynergy, f.Vulnerability = g.Armor, g.RenewingArmor, g.OpeningSynergy, g.Vulnerability
	f.RoundStartEnergy = min(f.MaxEnergy, f.RegenEnergy)
	s.Combat = f
	s.Phase = "combat"
	shuffleCombatDraw(s,f.Draw)
	return c.startRound(s)
}
func (c *Catalog) roundWithStances(f *Combat) Turn {
	t := freshTurn()
	if f.RoundStartEnergy > 0 { t.Energy = f.RoundStartEnergy }
	t.Armor = f.activeArmor()
	if f.Round == 1 {
		t.Persistent = f.OpeningSynergy
		t.History = f.OpeningSynergy
	}
	if n := len(f.Stances); n > 0 { t.applyStance(c.ability(f.Stances[n-1])) }
	return t
}
func (c *Catalog) startRound(s *Run) error {
	f := s.Combat
	// Only a genuinely new round heals. Loading a save or replaying
	// uncommitted moves through Undo never calls startRound.
	gear := c.gear(s)
	oldVitality := s.Vitality
	s.Vitality = min(gear.MaxVitality, s.Vitality+gear.RoundHeal)
	f.LastRoundHealing = max(0, s.Vitality-oldVitality)
	f.RoundHealing += f.LastRoundHealing
	if f.LastRoundHealing > 0 {
		s.msg(fmt.Sprintf("Equipment restores %d vitality at the start of round %d.", f.LastRoundHealing, f.Round))
	}
	f.Player = c.roundWithStances(f)
	f.Hand = []Card{}
	// Existing saves retain their already dealt hand; set the new limit on
	// the next draw if the field is absent.
	if f.HandSize == 0 { f.HandSize = c.gear(s).HandSize }
	if f.Round == 1 {
		// Every stance copy is an opening-hand card. The draw pile has already
		// been shuffled, so preserve its random order within both groups.
		remaining := make([]Card, 0, len(f.Draw))
		for _, card := range f.Draw {
			if c.ability(card).Category == "stance" {
				f.Hand = append(f.Hand, card)
			} else {
				remaining = append(remaining, card)
			}
		}
		f.Draw = remaining
	}
	// Stances occupy the usual hand slots. A deck with more than its hand limit
	// stances keeps all of them; later rounds draw at most that limit.
	for len(f.Hand) < f.HandSize {
		if len(f.Draw) == 0 {
			if len(f.Discard) == 0 {
				break
			}
			f.Draw = f.Discard
			f.Discard = []Card{}
			shuffleCombatDraw(s,f.Draw)
		}
		f.Hand = append(f.Hand, f.Draw[0])
		f.Draw = f.Draw[1:]
	}
	var err error
	e := c.Encounters[f.Encounter]
	f.Enemy, err = c.pattern(e.Patterns[f.Pattern % len(e.Patterns)], e.EnemyEnergy)
	return err
}
func (c *Catalog) play(s *Run, id int, target string) error {
	if s.Phase != "combat" || s.Combat == nil {
		return errors.New("No active combat.")
	}
	f := s.Combat
	for i, card := range f.Hand {
		if card.ID == id {
			if err := f.Player.play(c.ability(card), card, target); err != nil {
				return err
			}
			f.Player.Played[len(f.Player.Played)-1].HandIndex = &i
			f.Hand = append(f.Hand[:i], f.Hand[i+1:]...)
			return nil
		}
	}
	return errors.New("That card is not in your hand.")
}

// Undo only the most recent play of the current, unresolved round.
// Replay the remaining sequence to reconstruct masks, costs and grids exactly.
func (c *Catalog) undo(s *Run) error {
	if s.Phase != "combat" || s.Combat == nil {
		return errors.New("No active combat.")
	}
	f := s.Combat
	n := len(f.Player.Played)
	if n == 0 {
		return errors.New("No technique to undo this round.")
	}
	last := f.Player.Played[n-1]
	restored := c.roundWithStances(f)
	for _, move := range f.Player.Played[:n-1] {
		if err := restored.play(c.ability(move.Card), move.Card, move.Target); err != nil {
			return fmt.Errorf("Could not reconstruct the round: %w", err)
		}
		restored.Played[len(restored.Played)-1].HandIndex = move.HandIndex
	}
	// Older saves did not retain hand order; restore at the end in that case.
	i := len(f.Hand)
	if last.HandIndex != nil && *last.HandIndex >= 0 && *last.HandIndex <= i {
		i = *last.HandIndex
	}
	f.Hand = append(f.Hand, Card{})
	copy(f.Hand[i+1:], f.Hand[i:])
	f.Hand[i] = last.Card
	f.Player = restored
	return nil
}

// All in-combat vitality gains come from round-start healing. This
// preserves actual damage across healed rounds and older saves (zero healing).
func (f *Combat) damageReceived(vitality int) int {
	return max(0, f.StartVitality+f.RoundHealing-vitality)
}

func (c *Catalog) endRound(s *Run) error {
	if s.Phase != "combat" || s.Combat == nil {
		return errors.New("No active combat.")
	}
	f := s.Combat
	e := c.Encounters[f.Encounter]
	gp, dp := damageWithVulnerability(f.Enemy.effectiveAttack(), f.Player.effectiveDefense(), f.Vulnerability)
	ge, de := damage(f.Player.effectiveAttack(), f.Enemy.effectiveDefense())
	playerBefore, enemyBefore := s.Vitality, f.EnemyVitality
	s.Vitality = max(0, playerBefore-dp)
	f.EnemyVitality = max(0, enemyBefore-de)
	result := &RoundResult{Round: f.Round, ToPlayer: gp, ToEnemy: ge, PlayerDamage: dp, EnemyDamage: de, PlayerVitality: s.Vitality, EnemyVitality: f.EnemyVitality}
	f.Last = result
	c.recordRound(s,f,playerBefore,enemyBefore,result)
	f.wearArmor(gp)
	s.LastFight = result
	s.msg(fmt.Sprintf("Round %d: dealt %d, received %d damage.", f.Round, de, dp))
	over := s.Vitality == 0 || f.EnemyVitality == 0 || f.Round == e.RoundLimit
	if over {
		win := f.EnemyVitality == 0 && s.Vitality > 0
		outcome := "Defeat"
		timeoutRule := ""
		if f.EnemyVitality == 0 && s.Vitality == 0 {
			outcome = "Draw"
		} else if s.Vitality > 0 && f.EnemyVitality > 0 {
			// Both survived the round limit. Duels compare proportional
			// damage; a yielding lethal opponent concedes only on a strict
			// damage lead. Other lethal opponents still require a knockout.
			yields := f.FightType == "lethal" && e.OpponentYields
			if e.KnockoutOnly || (f.FightType == "lethal" && !yields) {
				timeoutRule = "knockout"
			} else {
				timeoutRule = "points"
				if yields { timeoutRule = "yield" }
				a := (e.Vitality - f.EnemyVitality) * c.gear(s).MaxVitality
				b := f.damageReceived(s.Vitality) * e.Vitality
				win = a > b
				if a == b && !yields {
					outcome = "Draw"
				}
			}
		}
		// Record the combat-only result before knockout
		// recovery or encounter effects change vitality. Earlier rounds cannot
		// have overkill because reaching zero ends combat immediately.
		if win {
			outcome = "Victory"
		}
		startEnemy := f.StartEnemyVitality
		if startEnemy == 0 {
			// Saves already in combat before this feature retain their original
			// start vitality; the encounter supplies the opponent's initial HP.
			startEnemy = e.Vitality
		}
		result.Summary = &FightSummary{
			Outcome: outcome,
			TimeoutRule: timeoutRule,
			PlayerStartVitality: f.StartVitality,
			EnemyStartVitality: startEnemy,
			PlayerVitalityLost: f.damageReceived(result.PlayerVitality),
			PlayerHealing: f.RoundHealing,
			EnemyVitalityLost: max(0, startEnemy-result.EnemyVitality),
			PlayerOverkill: max(0, dp-playerBefore),
			EnemyOverkill: max(0, de-enemyBefore),
		}
		return c.resolveFight(s,e,f,outcome)

	}
	for _, p := range f.Player.Played {
		if c.ability(p.Card).Category == "stance" {
			f.SpentStances = append(f.SpentStances, f.Stances...)
			f.Stances = []Card{p.Card}
		} else {
			f.Discard = append(f.Discard, p.Card)
		}
	}
	f.Discard = append(f.Discard, f.Hand...)
	f.RoundStartEnergy = min(f.MaxEnergy, f.Player.Energy+f.RegenEnergy)
	f.Round++
	f.Pattern = (f.Pattern + 1) % len(e.Patterns)
	return c.startRound(s)
}
func splitEffects(x string) []string {
	if x == "" {
		return nil
	}
	return strings.Split(x, ";")
}
func (c *Catalog) validateEffect(t string) error {
	p := strings.Split(t, ":")
	bad := fmt.Errorf("invalid effect %q", t)
	if len(p) < 2 {
		return bad
	}
	switch p[0] {
	case "gold", "face", "heal", "injury", "upgrade", "remove":
		if len(p) != 2 {
			return bad
		}
		n, e := strconv.Atoi(p[1])
		if e != nil || ((p[0] == "heal" || p[0] == "injury" || p[0] == "upgrade" || p[0] == "remove") && n < 1) {
			return bad
		}
	case "learn","replace":
		if (len(p) != 3 && len(p) != 4) || !contains([]string{"common", "uncommon", "rare"}, p[1]) {
			return bad
		}
		n, e := strconv.Atoi(p[2])
		if e != nil || n < 1 {
			return bad
		}
		if len(p) == 4 {
			tags, err := parseTechniqueTags(p[3], "|")
			if err != nil { return fmt.Errorf("%s: %w", t, err) }
			// Require enough distinct, learnable matches at each possible Face.
			// This prevents empty paid lessons, accidental off-theme fallbacks
			// and silently inflated rarities when authoring a new encounter.
			for face := 0; face <= 10; face++ {
				for _, tier := range rewardTiers(p[1], n) {
					if len(c.taggedCandidates(tier.rarity, tags, face)) < tier.count {
						return fmt.Errorf("%s: insufficient %s matches at Face %d", t, tier.rarity, face)
					}
				}
			}
		}
	case "learn_special":
		if len(p)!=3 || !contains([]string{"strike","guard","movement","hybrid","form","setup","stance"},p[1]) { return bad }
		n,e:=strconv.Atoi(p[2]); if e!=nil || n<1 || n>8 { return bad }
	case "learn_named":
		if len(p) != 2 || c.Abilities[p[1]].ID == "" {
			return bad
		}
	case "item":
		if len(p) != 2 || c.Items[p[1]].ID == "" || c.Items[p[1]].Cursed { return bad }
	case "cursed_item":
		if len(p) != 2 || p[1] != "1" || len(c.cursedCandidates(&Run{})) == 0 { return bad }
	case "shop":
		if len(p) != 2 || !contains([]string{"roadside", "town", "capital"}, p[1]) {
			return bad
		}
	default:
		return bad
	}
	return nil
}
func (c *Catalog) sample(s *Run, rarity string, n int) []string {
	ids := []string{}
	for _, id := range c.AbilityOrder {
		if c.Abilities[id].Rarity == rarity {
			ids = append(ids, id)
		}
	}
	s.rng().Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] })
	return ids[:min(n, len(ids))]
}
// A reward's rarity is its highest tier, not the rarity of all its choices.
type rewardTier struct {
	rarity string
	count int
}

func rewardTiers(rarity string, n int) []rewardTier {
	tiers := []rewardTier{}
	if n <= 0 { return tiers }
	if rarity == "rare" {
		tiers = append(tiers, rewardTier{"rare", 1})
		n--
	}
	if n > 0 && (rarity == "rare" || rarity == "uncommon") {
		tiers = append(tiers, rewardTier{"uncommon", 1})
		n--
	}
	if n > 0 { tiers = append(tiers, rewardTier{"common", n}) }
	return tiers
}

func (c *Catalog) taggedCandidates(rarity string, tags []string, face int) []string {
	ids := []string{}
	for _, id := range c.AbilityOrder {
		a := c.Abilities[id]
		if a.Rarity == rarity && a.matchesTags(tags) && a.LearnFace.allows(face) {
			ids = append(ids, id)
		}
	}
	return ids
}

func (c *Catalog) rewardOffers(s *Run, rarity string, n int, tags []string) []string {
	offers := []string{}
	for _, tier := range rewardTiers(rarity, n) {
		if len(tags) == 0 {
			// Preserve the original unfiltered and shop reward behaviour.
			offers = append(offers, c.sample(s, tier.rarity, tier.count)...)
			continue
		}
		ids := c.taggedCandidates(tier.rarity, tags, s.Face)
		s.rng().Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] })
		offers = append(offers, ids[:min(tier.count, len(ids))]...)
	}
	return offers
}
func (c *Catalog) effects(s *Run, fx string) error {
	s.Pending = splitEffects(fx)
	return c.advanceEffects(s)
}
func (c *Catalog) advanceEffects(s *Run) error {
	for len(s.Pending) > 0 {
		t := s.Pending[0]
		s.Pending = s.Pending[1:]
		p := strings.Split(t, ":")
		n, _ := strconv.Atoi(p[1])
		switch p[0] {
		case "gold":
			old := s.Gold
			s.adjustGold(n)
			s.msg(fmt.Sprintf("Gold %+d", s.Gold-old))
		case "face":
			old := s.Face
			s.adjustFace(n)
			s.msg(fmt.Sprintf("Face %+d", s.Face-old))
		case "heal":
			old := s.Vitality
			s.Vitality = min(c.gear(s).MaxVitality, s.Vitality+n)
			s.msg(fmt.Sprintf("Vitality +%d", s.Vitality-old))
		case "injury":
			// Encounter hazards are non-lethal and never revive a dead player.
			if s.Vitality > 1 {
				old := s.Vitality
				s.Vitality = max(1, s.Vitality-n)
				s.msg(fmt.Sprintf("Vitality %+d", s.Vitality-old))
			}
		case "learn","replace","learn_special":
			k, _ := strconv.Atoi(p[2])
			var offers []string
			if lesson:=s.tutorialLesson(); lesson!=nil {
				if lesson.Learn=="" || c.Abilities[lesson.Learn].ID=="" { return errors.New("Tutorial reward unavailable.") }
				offers=[]string{lesson.Learn}
			} else if p[0] == "learn_special" {
				offers = c.specialOffers(s, p[1], k)
			} else {
				var tags []string
				if len(p) == 4 {
					var err error
					tags, err = parseTechniqueTags(p[3], "|")
					if err != nil { return err }
				}
				offers = c.rewardOffers(s, p[1], k, tags)
			}
			s.Reward = &Reward{Kind:"learn", Offers:offers, Count:1, ForgetAfter:p[0]=="replace"}
			s.Phase = "reward"
			return nil
		case "learn_named":
			s.Reward = &Reward{Kind: "learn", Offers: []string{p[1]}, Count: 1}
			s.Phase = "reward"
			return nil
		case "upgrade", "remove":
			if (p[0] == "upgrade" && s.upgradable()) || (p[0] == "remove" && len(s.Deck) > minDeck) {
				s.Reward = &Reward{Kind: p[0], Count: n}
				s.Phase = "reward"
				return nil
			}
			s.msg("No eligible card for " + p[0] + ".")
		case "item":
			c.acquire(s, p[1])
		case "cursed_item":
			ids := c.cursedCandidates(s)
			if len(ids) > 0 { c.acquire(s,ids[s.rng().Intn(len(ids))]) }
		case "shop":
			s.Shop = &Shop{Profile: p[1], Offers: []string{}, Used: []string{}}
			if s.Mode==modeTutorial {
				s.Shop.Offers=[]string{"tiger_prowl_stance"}
				s.Shop.Item="breathing_vest"
				s.Phase="shop"
				return nil
			}
			switch p[1] {
			case "roadside":
				s.Shop.Offers = append(c.sample(s, "common", 2), c.sample(s, "uncommon", 1)...)
			case "town":
				s.Shop.Offers = append(c.sample(s, "common", 1), c.sample(s, "uncommon", 2)...)
			case "capital":
				s.Shop.Offers = append(c.sample(s, "uncommon", 1), c.sample(s, "rare", 2)...)
			}
			s.Shop.Item = c.shopItem(s, p[1])
			s.Phase = "shop"
			return nil
		default:
			return fmt.Errorf("unknown effect %q", t)
		}
	}
	// Pause so the player can read the outcome before travelling again.
	s.Phase = "aftermath"
	return nil
}
func (c *Catalog) changeCard(s *Run, kind string, id int) error {
	i := s.cardIndex(id)
	if i < 0 {
		return errors.New("Card not found.")
	}
	x := s.Deck[i]
	switch kind {
	case "upgrade":
		if x.Upgraded {
			return errors.New("Already upgraded.")
		}
		s.Deck[i].Upgraded = true
		s.msg("Upgraded " + c.Abilities[x.Ability].Name)
	case "remove":
		if len(s.Deck) <= minDeck {
			return errors.New("Minimum deck size is eight.")
		}
		s.Deck = append(s.Deck[:i], s.Deck[i+1:]...)
		s.msg("Forgot " + c.Abilities[x.Ability].Name)
	default:
		return errors.New("Invalid card service.")
	}
	return nil
}
func (c *Catalog) reward(s *Run, a Action) error {
	if s.Phase != "reward" || s.Reward == nil {
		return errors.New("No reward available.")
	}
	r := s.Reward
	if a.Choice != "skip" {
		switch r.Kind {
		case "learn":
			if !contains(r.Offers, a.Ability) {
				return errors.New("Technique not offered.")
			}
			if req := c.Abilities[a.Ability].LearnFace; !req.allows(s.Face) {
				return fmt.Errorf("Learning this technique requires %s.", req.label())
			}
			s.add(a.Ability)
			s.msg("Learned " + c.Abilities[a.Ability].Name)
			if r.ForgetAfter { s.Reward=&Reward{Kind:"remove",Count:1};return nil }
		case "upgrade", "remove":
			if err := c.changeCard(s, r.Kind, a.Card); err != nil {
				return err
			}
			r.Count--
			if r.Count > 0 && ((r.Kind == "upgrade" && s.upgradable()) || (r.Kind == "remove" && len(s.Deck) > minDeck)) {
				return nil
			}
		}
	}
	s.Reward = nil
	if s.Shop!=nil { s.Phase="shop";return nil }
	return c.advanceEffects(s)
}
func (s *Run) price(base int) int {
	if s.Face >= 6 {
		return max(1, base-1)
	}
	return base
}
func (c *Catalog) shop(s *Run, a Action) error {
	if s.Phase != "shop" || s.Shop == nil {
		return errors.New("No shop available.")
	}
	sh := s.Shop
	if contains([]string{"sell","trade_training","refine_item"},a.Choice) { return c.gearService(s,a) }
	if a.Choice == "leave" {
		s.Shop = nil
		return c.advanceEffects(s)
	}
	price := 0
	key := a.Choice
	switch a.Choice {
	case "learn":
		if !contains(sh.Offers, a.Ability) {
			return errors.New("Technique not in stock.")
		}
		if req := c.Abilities[a.Ability].LearnFace; !req.allows(s.Face) {
			return fmt.Errorf("Learning this technique requires %s.", req.label())
		}
		key = "learn:" + a.Ability
		price = map[string]int{"common": 4, "uncommon": 7, "rare": 10}[c.Abilities[a.Ability].Rarity]
	case "item":
		i, ok := c.Items[a.Item]
		if !ok || i.Cursed || sh.Item != a.Item { return errors.New("Item not in stock.") }
		if contains(s.Inventory,a.Item) { return errors.New("You already own this item.") }
		key = "item:" + a.Item
		price = i.Price
	case "upgrade", "remove":
		price = 5
	case "heal":
		price = 4
		if s.Vitality >= c.gear(s).MaxVitality {
			return errors.New("Already at full vitality.")
		}
	default:
		return errors.New("Unknown shop action.")
	}
	if contains(sh.Used, key) {
		return errors.New("Already purchased this visit.")
	}
	price = s.price(price)
	if s.Gold < price {
		return errors.New("Not enough gold.")
	}
	switch a.Choice {
	case "learn":
		s.add(a.Ability)
		s.msg("Purchased " + c.Abilities[a.Ability].Name)
	case "item":
		c.acquire(s, a.Item)
	case "upgrade", "remove":
		if err := c.changeCard(s, a.Choice, a.Card); err != nil {
			return err
		}
	case "heal":
		s.Vitality = min(c.gear(s).MaxVitality, s.Vitality+6)
		s.msg("Recovered vitality.")
	}
	s.adjustGold(-price)
	sh.Used = append(sh.Used, key)
	return nil
}
func (c *Catalog) next(s *Run) error {
	if s.Phase != "aftermath" {
		return errors.New("Resolve the current encounter first.")
	}
	if s.Mode==modeTutorial { return c.nextTutorial(s) }
	s.Encounter = ""
	s.EncounterMessages = nil
	s.Step++
	if s.Chapter == 4 {
		s.Phase = "finished"
		s.Outcome = s.FinalResult
		return nil
	}
	// Old saves predate the longer campaign and retain four encounters per chapter.
	length := s.ChapterLength
	if length == 0 {
		length = 4
	}
	if heal := c.gear(s).TravelHeal; heal > 0 && s.Vitality < c.gear(s).MaxVitality {
		old := s.Vitality
		s.Vitality = min(c.gear(s).MaxVitality, s.Vitality+heal)
		s.msg(fmt.Sprintf("Equipment restores %d vitality while travelling.", s.Vitality-old))
	}
	if s.Step >= length {
		s.Step = 0
		s.Chapter++
		s.Vitality = min(c.gear(s).MaxVitality, s.Vitality+4)
		s.msg("A new chapter begins. Recover up to 4 vitality.")
		c.enterChapter(s)
	} else {
		c.roads(s)
	}
	return nil
}

type Action struct {
	Type      string `json:"type"`
	Revision  int    `json:"revision"`
	Encounter string `json:"encounter"`
	Choice    string `json:"choice"`
	Card      int    `json:"card"`
	Target    string `json:"target"`
	Ability   string `json:"ability"`
	Item string `json:"item"`
	Seed      *int64 `json:"seed,omitempty"`
	Initials string `json:"initials,omitempty"`
}

func (c *Catalog) act(s *Run, a Action) error {
	if s.Mode==modeTutorial && s.TutorialVersion!=tutorialVersion { return errors.New("The tutorial has changed. Start a new tutorial.") }
	switch a.Type {
	case "restart_lesson":
		return c.restartTutorialLesson(s)
	case "encounter":
		return c.encounter(s, a.Encounter, a.Choice)
	case "equip":
		return c.equip(s,a.Item)
	case "unequip":
		return c.unequip(s,a.Item)
	case "play":
		return c.play(s, a.Card, a.Target)
	case "undo":
		return c.undo(s)
	case "end_round":
		return c.endRound(s)
	case "surrender":
		return c.surrender(s)
	case "mercy":
		return c.mercy(s,a.Choice)
	case "reward":
		return c.reward(s, a)
	case "shop":
		return c.shop(s, a)
	case "continue":
		return c.next(s)
	case "skip_road":
		if s.Phase != "travel" || c.affordable(s) {
			return errors.New("You have an available road.")
		}
		c.discardRoads(s, "")
		s.LastFight = nil
		s.Encounter = ""
		s.EncounterMessages = []string{}
		s.record("Uneventful road","Passed",1,"")
		s.msg("You continue without an encounter.")
		s.Phase = "aftermath"
		return nil
	default:
		return errors.New("Unknown action.")
	}
}
