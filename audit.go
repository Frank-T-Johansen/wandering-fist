package main

import (
	"crypto/sha256"
	"encoding/json"
	"fmt"
	"log"
	"os"
	"strings"
	"time"
)

// One structured journal entry per action attempt. No raw request bodies,
// cookies, IP addresses, RNG state, future draws or arbitrary rejected input.
var defaultAuditLogger = log.New(os.Stderr, "WF_AUDIT ", 0)

type auditEvent struct {
	Time string `json:"time"`
	Event string `json:"event"`
	Session string `json:"session,omitempty"`
	Journey string `json:"journey,omitempty"`
	PreviousJourney string `json:"previousJourney,omitempty"`
	Action string `json:"action,omitempty"`
	RequestedRevision *int `json:"requestedRevision,omitempty"`
	Status int `json:"status"`
	Reason string `json:"reason"`
	DurationMS int64 `json:"durationMs"`
	Selection map[string]interface{} `json:"selection,omitempty"`
	Before map[string]interface{} `json:"before,omitempty"`
	After map[string]interface{} `json:"after,omitempty"`
	Visible map[string]interface{} `json:"visible,omitempty"`
	ScoreID string `json:"scoreId,omitempty"`
}

func auditSession(id string) string {
	if id == "" { return "" }
	return fmt.Sprintf("%x",sha256.Sum256([]byte("wf-audit-session:"+id)))
}
func auditJourney(id string, run *Run) string {
	if run.AuditID != "" { return run.AuditID }
	// Old journeys predate the per-run ID; these are always unranked.
	return "legacy-"+fmt.Sprintf("%x",sha256.Sum256([]byte("wf-audit-legacy:"+id)))
}
func auditActionType(kind string) string {
	switch kind {
	case "new","new_tutorial","restart_lesson","encounter","equip","unequip","play","undo","end_round","surrender","mercy","reward","shop","continue","skip_road","submit_score":
		return kind
	default: return "unknown"
	}
}
func auditPosition(run *Run) map[string]interface{} {
	pos:=map[string]interface{}{
		"mode":run.Mode,"rulesVersion":run.RulesVersion,"revision":run.Revision,"phase":run.Phase,"chapter":run.Chapter,"step":run.Step,
		"encounter":run.Encounter,"vitality":run.Vitality,"gold":run.Gold,"face":run.Face,
		"score":run.Score,"deckSize":len(run.Deck),"resolved":len(run.Log),
	}
	if run.Reward != nil { pos["rewardKind"] = run.Reward.Kind }
	if f:=run.Combat; f!=nil {
		pos["round"],pos["energy"],pos["enemyVitality"]=f.Round,f.Player.Energy,f.EnemyVitality
	}
	return pos
}

// Log only fields relevant to accepted actions. Ignored client fields are not
// written, even if the surrounding request was legal.
func auditSelection(a Action, before map[string]interface{}) map[string]interface{} {
	m:=map[string]interface{}{}
	switch a.Type {
	case "new":
		m["customSeed"]=a.Seed!=nil
	case "encounter":
		m["encounter"],m["choice"]=a.Encounter,a.Choice
	case "play":
		m["card"],m["target"]=a.Card,a.Target
	case "reward":
		if a.Choice=="skip" {
			m["choice"]="skip"
		} else {
			m["choice"]="take"
			switch before["rewardKind"] {
			case "learn": m["ability"]=a.Ability
			case "upgrade", "remove": m["card"]=a.Card
			}
		}
	case "mercy": m["choice"]=a.Choice
	case "shop":
		m["choice"]=a.Choice
		switch a.Choice {
		case "learn": m["ability"]=a.Ability
		case "item","sell","trade_item","trade_training","refine_item": m["item"]=a.Item
		case "upgrade", "remove": m["card"]=a.Card
		}
	case "equip","unequip":
		m["item"]=a.Item
	case "submit_score":
		m["initials"]=strings.ToUpper(a.Initials)
	}
	return m
}

// The visible state after accepted changes is adequate to investigate legal
// moves, offers, combat damage and the final score without leaking hidden RNG.
func auditVisible(run *Run, action string) map[string]interface{} {
	m:=map[string]interface{}{}
	if run.Phase=="travel" { m["roads"]=run.Roads }
	if run.Reward!=nil { m["reward"]=run.Reward }
	if run.Shop!=nil { m["shop"]=run.Shop }
	if action=="new" || action=="new_tutorial" || action=="restart_lesson" || action=="reward" || action=="shop" || action=="encounter" || action=="equip" || action=="end_round" || action=="surrender" || action=="mercy" {
		m["deck"],m["inventory"],m["equipped"]=run.Deck,run.Inventory,run.Equipped
		m["refinedItems"]=run.RefinedItems
	}
	if f:=run.Combat;f!=nil {
		m["hand"],m["played"],m["enemyIntent"]=f.Hand,f.Player.Played,f.Enemy.Played
		m["attack"],m["defense"]=f.Player.effectiveAttack(),f.Player.effectiveDefense()
		m["drawCount"],m["discardCount"]=len(f.Draw),len(f.Discard)
	}
	if (action=="end_round" || action=="surrender" || action=="mercy") && run.LastFight!=nil { m["exchange"]=run.LastFight }
	if n:=len(run.Log);n>0 {
		m["lastEncounter"]=run.Log[n-1]
		if n<=len(run.EntryPoints) { m["lastEncounterPoints"]=run.EntryPoints[n-1] }
		if note:=run.EntryNotes[n-1];note!="" { m["lastEncounterNote"]=note }
	}
	if run.Phase=="finished" { m["outcome"]=run.Outcome;m["stats"]=run.Stats }
	return m
}
func (s *Server) writeAudit(event auditEvent) {
	event.Time=time.Now().UTC().Format(time.RFC3339Nano)
	data,err:=json.Marshal(event)
	if err!=nil { log.Printf("audit encoding failed: %v",err); return }
	logger:=s.audit
	if logger==nil { logger=defaultAuditLogger }
	logger.Print(string(data))
}
