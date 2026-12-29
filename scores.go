package main

import (
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"time"
)

const scoreLimit = 100

type ScoredEntry struct {
	Name string `json:"name"`
	Outcome string `json:"outcome"`
	Points int `json:"points"`
	Note string `json:"note,omitempty"`
}

// Record effective item values, not catalogue references. Later balance
// changes must not rewrite the equipment used in a completed journey.
type ScoredGearItem struct {
	Item
	Equipped bool `json:"equipped"`
	Upgraded bool `json:"upgraded"`
}

type ScoreEquipment struct {
	Items []ScoredGearItem `json:"items"`
	Totals gearStats `json:"totals"`
}

func (c *Catalog) finalEquipment(run *Run) *ScoreEquipment {
	snapshot := &ScoreEquipment{
		Items: make([]ScoredGearItem,0,len(run.Inventory)),
		Totals: c.gear(run),
	}
	for _,id := range run.Inventory {
		i,ok := c.Items[id]
		if !ok { continue }
		upgraded := contains(run.RefinedItems,id)
		i.Armor = refinedArmor(i,upgraded)
		snapshot.Items = append(snapshot.Items,ScoredGearItem{
			Item:i, Equipped:run.Equipped[i.Slot]==id, Upgraded:upgraded,
		})
	}
	return snapshot
}

// Store the exact ending resources and their awarded points with new
// results so future scoring changes need not estimate historical values.
type EndResourceBonus struct {
	Gold int `json:"gold"`
	Face int `json:"face"`
	GoldPoints int `json:"goldPoints"`
	FacePoints int `json:"facePoints"`
}

// Do not retroactively change already submitted journeys or those from
// superseded ranking rules. An unfinished journey never receives this bonus.
func endResourceBonus(run *Run) *EndResourceBonus {
	if run.Phase != "finished" || run.Mode == modeTutorial || run.RulesVersion < 2 {
		return nil
	}
	if run.EndBonus != nil { return run.EndBonus }
	if run.ScoreSubmitted { return nil }
	gold, face := max(0, run.Gold), max(0, run.Face)
	return &EndResourceBonus{Gold:gold, Face:face, GoldPoints:gold/3, FacePoints:face/2}
}

type HighScore struct {
	Ranked bool `json:"ranked"`
	RulesVersion int `json:"rulesVersion,omitempty"`
	Stats *JourneyStats `json:"stats,omitempty"`
	Equipment *ScoreEquipment `json:"equipment,omitempty"`
	EndBonus *EndResourceBonus `json:"endBonus,omitempty"`
	ID string `json:"id"`
	Initials string `json:"initials"`
	Score int `json:"score"`
	Outcome string `json:"outcome"`
	Date string `json:"date"`
	Journey []ScoredEntry `json:"journey"`
}

// A journey's legitimate progress is its server-maintained log, not the
// number of HTTP requests, cards played, purchases or undo actions.
func journeyScore(run *Run) (int, []ScoredEntry) {
	points := 0
	entries := make([]ScoredEntry, 0, len(run.Log))
	for i, entry := range run.Log {
		p := 1
		switch entry.Outcome {
		case "Defeat","Death","Surrender": p = 0
		case "Victory":
			p = 3
			if i == len(run.Log)-1 && run.Chapter == 4 && run.FinalResult == "Victory" {
				// More than every possible non-final encounter combined.
				// This fallback is only for logs without explicit EntryPoints.
				// Pre-rebalance victories must keep their historical value.
				p = legacyFinalVictoryPoints
				if run.RulesVersion >= 2 { p = finalVictoryPoints }
			}
		}
		if i<len(run.EntryPoints) { p=run.EntryPoints[i] }
		points += p
		entries = append(entries, ScoredEntry{Name:entry.Name,Outcome:entry.Outcome,Points:p,Note:run.EntryNotes[i]})
	}
	if bonus := endResourceBonus(run); bonus != nil { points += bonus.GoldPoints + bonus.FacePoints }
	return points, entries
}

func (s *Server) refreshDerived(run *Run) {
	run.MaxVitality = s.catalog.gear(run).MaxVitality
	run.Vitality = min(run.MaxVitality,run.Vitality)
	run.EndBonus = endResourceBonus(run)
	run.Score,_ = journeyScore(run)
}

func validInitials(name string) bool {
	if len(name) != 3 { return false }
	for i:=0;i<len(name);i++ {
		b:=name[i]
		if !(b>='A' && b<='Z' || b>='a' && b<='z') { return false }
	}
	return true
}

// Called only under the server mutex. The filename cannot come from a client.
func (s *Server) readScores() ([]HighScore,error) {
	f,e:=os.Open(filepath.Join(s.dir,"highscores.json"))
	if os.IsNotExist(e) { return []HighScore{},nil }
	if e!=nil { return nil,e }
	defer f.Close()
	var scores []HighScore
	e=json.NewDecoder(io.LimitReader(f,4*1024*1024)).Decode(&scores)
	if scores==nil { scores=[]HighScore{} }
	for i:=range scores { if scores[i].RulesVersion!=campaignRulesVersion { scores[i].Ranked=false } }
	return scores,e
}

func (s *Server) saveScores(scores []HighScore) error {
	f,e:=os.CreateTemp(s.dir,".scores-*")
	if e!=nil { return e }
	defer os.Remove(f.Name())
	defer f.Close()
	if e=json.NewEncoder(f).Encode(scores);e!=nil { return e }
	if e=f.Sync();e!=nil { return e }
	if e=f.Close();e!=nil { return e }
	return os.Rename(f.Name(),filepath.Join(s.dir,"highscores.json"))
}

// A revision identifies this finished journey even after the service restarts.
// Hash a secret session token; never publish the token itself.
func scoreID(id string,revision int) string {
	return fmt.Sprintf("%x",sha256.Sum256([]byte(fmt.Sprintf("score:%s:%d",id,revision))))
}
func (s *Server) submitScore(id string, run *Run, initials string) error {
	if run.Mode!=modeRanked || run.RulesVersion!=campaignRulesVersion { return errors.New("Unranked journey.") }
	if run.Phase!="finished" || run.ScoreSubmitted { return errors.New("Only one score may be submitted per completed journey.") }
	if !validInitials(initials) { return errors.New("Enter exactly three letters A–Z.") }
	score,journey:=journeyScore(run)
	bonus:=endResourceBonus(run)
	key:=scoreID(id,run.Revision)
	scores,e:=s.readScores()
	if e!=nil { return e }
	for _,entry:=range scores {
		if entry.ID==key { run.EndBonus=entry.EndBonus;run.ScoreSubmitted=true;return nil }
	}
	scores=append(scores,HighScore{Ranked:true,RulesVersion:campaignRulesVersion,Stats:&run.Stats,Equipment:s.catalog.finalEquipment(run),EndBonus:bonus,ID:key,Initials:strings.ToUpper(initials),Score:score,Outcome:run.Outcome,Date:time.Now().UTC().Format(time.RFC3339),Journey:journey})
	sort.SliceStable(scores,func(i,j int)bool{return scores[i].Score>scores[j].Score})
	// Keep every existing legacy entry. Old scores never
	// displace newly ranked journeys. Old files have Ranked=false.
	kept:=scores[:0]
	counts:=map[bool]int{}
	for _,entry:=range scores {
		if !entry.Ranked || counts[entry.Ranked]<scoreLimit { kept=append(kept,entry);counts[entry.Ranked]++ }
	}
	scores=kept
	if e=s.saveScores(scores);e!=nil { return e }
	run.EndBonus=bonus
	run.ScoreSubmitted=true
	return nil
}

func (s *Server) highScores(w http.ResponseWriter,r *http.Request) {
	if !method(w,r,"GET") { return }
	s.mu.Lock()
	defer s.mu.Unlock()
	scores,e:=s.readScores()
	if e!=nil { s.internal(w,e);return }
	reply(w,200,scores)
}
