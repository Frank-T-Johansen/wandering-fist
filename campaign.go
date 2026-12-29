package main

import (
	"errors"
	"fmt"
)

// Version 2 rebalances encounter scores; older scores are archived, not rewritten.
const campaignRulesVersion = 2
const finalVictoryPoints = 200
const legacyFinalVictoryPoints = 150
const surrenderCost = 2

// Totals include only committed rounds: Undo cannot increase statistics.
type JourneyStats struct {
	Wins int `json:"wins"`
	Draws int `json:"draws"`
	Losses int `json:"losses"`
	Surrenders int `json:"surrenders"`
	DamageDealt int `json:"damageDealt"`
	DamageReceived int `json:"damageReceived"`
	EnergySaved int `json:"energySaved"`
	ArmorPrevented int `json:"armorPrevented"`
	HighestFace int `json:"highestFace"`
	GoldEarned int `json:"goldEarned"`
	GoldSpent int `json:"goldSpent"`
	Techniques map[string]int `json:"techniques"`
	CauseOfDeath string `json:"causeOfDeath,omitempty"`
	Partial bool `json:"partial,omitempty"`
}

func (s *Run) adjustGold(n int) {
	old:=s.Gold
	s.Gold=max(0,s.Gold+n)
	if s.Gold>=old { s.Stats.GoldEarned+=s.Gold-old } else { s.Stats.GoldSpent+=old-s.Gold }
}
func (s *Run) adjustFace(n int) {
	s.Face=max(0,min(10,s.Face+n))
	s.Stats.HighestFace=max(s.Stats.HighestFace,s.Face)
}

func (s *Run) record(name,outcome string,points int,note string) {
	// Migrate old entries to the previous scoring rule, preserving points.
	for len(s.EntryPoints)<len(s.Log) {
		old:=s.Log[len(s.EntryPoints)]
		p:=1
		if old.Outcome=="Victory" { p=3 }
		if old.Outcome=="Defeat" || old.Outcome=="Death" || old.Outcome=="Surrender" { p=0 }
		s.EntryPoints=append(s.EntryPoints,p)
	}
	s.Log=append(s.Log,Entry{name,outcome})
	s.EntryPoints=append(s.EntryPoints,points)
	if note!="" {
		if s.EntryNotes==nil { s.EntryNotes=map[int]string{} }
		s.EntryNotes[len(s.Log)-1]=note
	}
}

func (c *Catalog) recordRound(s *Run,f *Combat,playerBefore,enemyBefore int,r *RoundResult) {
	s.Stats.DamageReceived+=min(playerBefore,r.PlayerDamage)
	s.Stats.DamageDealt+=min(enemyBefore,r.EnemyDamage)
	if s.Stats.Techniques==nil { s.Stats.Techniques=map[string]int{} }
	f.LongestChain=max(f.LongestChain,len(f.Player.Played))
	for _,move:=range f.Player.Played {
		a:=c.ability(move.Card)
		s.Stats.Techniques[a.ID]++
		s.Stats.EnergySaved+=max(0,a.Cost-move.Cost)
		if a.Rarity=="rare" { f.UsedRare=true }
	}
	attack:=f.Enemy.effectiveAttack()
	defense:=f.Player.effectiveDefense()
	for i,atk:=range attack {
		without:=max(0,atk-(defense[i]-f.Player.Armor[i]))
		with:=max(0,atk-defense[i])
		s.Stats.ArmorPrevented+=without-with
		if without>0 && with==0 { s.Stats.ArmorPrevented+=f.Vulnerability[i] }
		if atk>with { f.BlockedRows |= 1<<(i/3) }
	}
}
// Avoid rewarding a restriction that the player cannot break. The deck
// cannot change during combat, so the offered objective stays consistent.
func (c *Catalog) combatObjective(s *Run, e Encounter) string {
	if e.Objective == "no_rare" {
		for _, card := range s.Deck {
			if c.Abilities[card.Ability].Rarity == "rare" { return e.Objective }
		}
		return "swift"
	}
	return e.Objective
}

func (c *Catalog) objectiveMet(s *Run,e Encounter,f *Combat) bool {
	switch c.combatObjective(s,e) {
	case "swift": return f.Round<=3
	case "no_rare": return !f.UsedRare
	case "three_rows": return f.BlockedRows==7
	case "chain": return f.LongestChain>=5
	default: return false
	}
}

func (c *Catalog) resolveFight(s *Run,e Encounter,f *Combat,outcome string) error {
	r:=s.LastFight
	fatal:=f.FightType=="lethal" && s.Vitality==0
	win:=outcome=="Victory"
	points,note:=0,""
	switch outcome {
	case "Victory": s.Stats.Wins++; points=max(1,e.APoints)
	case "Draw": if !fatal { s.Stats.Draws++;points=1 } else { s.Stats.Losses++ }
	default: s.Stats.Losses++
	}
	s.Combat=nil
	if fatal {
		s.Stats.CauseOfDeath=e.Name
		s.Pending=nil;s.Reward=nil;s.Shop=nil
		s.Outcome="Death"
		s.FinalResult="Death"
		s.Phase="finished"
		s.record(e.Name,"Death",0,"Lethal combat")
		s.msg("Your journey ends at "+e.Name+".")
		if r!=nil && r.Summary!=nil { r.Summary.Outcome="Death" }
		return nil
	}
	if f.FightType=="practice" {
		s.Vitality=min(max(f.StartVitality,s.Vitality),c.gear(s).MaxVitality)
		s.msg("Sparring injuries have no lasting effect.")
	} else if !win && s.Vitality==0 {
		s.Vitality=min(6,f.StartVitality)
		s.msg(fmt.Sprintf("You recover to %d vitality after being defeated.",s.Vitality))
	}
	if s.Chapter==4 {
		s.FinalResult=outcome
	}
	bonus:=win && f.FightType!="" && s.Chapter!=4 && r!=nil && c.objectiveMet(s,e,f)
	if bonus {
		note="Combat objective completed"
		if points<3 { points++ } else { s.adjustFace(1);note+=" (+1 Face)" }
		s.msg(note+".")
	}
	if win && r != nil && r.Summary != nil && r.Summary.TimeoutRule == "yield" {
		if note != "" { note += " · " }
		note += "Opponent surrendered"
		s.msg(e.Opponent+" surrenders.")
	}
	// The round limit can end a lethal encounter without either fighter
	// dying. A surviving player still suffers the usual non-win effects.
	if !win && f.FightType=="lethal" && r!=nil && r.PlayerVitality>0 && r.EnemyVitality>0 &&
		r.Summary!=nil && r.Summary.TimeoutRule!="" {
		r.Summary.OpponentWithdrew=true
		note="Opponent withdrew; you survived"
	}
	// Check actual damage before any practice recovery or encounter healing.
	// This is a global bonus, independent of the optional objective or
	// the usual three-point cap (including the final challenge).
	flawless := win && r != nil && f.damageReceived(r.PlayerVitality) == 0
	if flawless {
		points++
		if note != "" { note += " · " }
		note += "Flawless victory (+1 point)"
		s.msg("Flawless victory: +1 victory point.")
	}
	if win && e.Mercy && f.FightType!="" {
		s.MercyBonus=points-max(1,e.APoints)
		s.MercyFlawless=flawless
		s.Phase="mercy"
		s.msg("The defeated guards await your decision.")
		return nil
	}
	s.record(e.Name,outcome,points,note)
	s.msg(e.Name+" — "+outcome)
	if win {
		// Sparring loss/win heal effects must not convert sparring into free healing.
		fx:=e.AEffects
		if f.FightType=="practice" { fx=withoutHealing(fx) }
		return c.effects(s,fx)
	}
	fx:=e.Loss
	if f.FightType=="practice" { fx=withoutHealing(fx) }
	return c.effects(s,fx)
}
func withoutHealing(fx string) string {
	out:=""
	for _,x:=range splitEffects(fx) {
		if len(x)>=5 && x[:5]=="heal:" { continue }
		if out!="" { out+=";" };out+=x
	}
	return out
}

func (c *Catalog) surrender(s *Run) error {
	if s.Phase!="combat" || s.Combat==nil { return errors.New("No active fight to surrender.") }
	if s.Combat.Round<2 { return errors.New("You must complete at least one round before surrendering.") }
	if s.Face<surrenderCost { return errors.New("Surrender requires at least 2 Face.") }
	f:=s.Combat;e:=c.Encounters[f.Encounter]
	s.adjustFace(-surrenderCost)
	// Uncommitted moves are discarded; no further exchange or reward.
	s.Stats.Surrenders++;s.Stats.Losses++
	if f.FightType=="practice" { s.Vitality=min(max(f.StartVitality,s.Vitality),c.gear(s).MaxVitality) }
	// Retain the last committed exchange; surrender resolves no additional damage.
	s.LastFight=f.Last
	s.record(e.Name,"Surrender",0,"Lost 2 Face")
	s.Combat=nil;s.Pending=nil;s.Reward=nil;s.Shop=nil
	s.Phase="aftermath"
	if s.Chapter==4 { s.FinalResult="Defeat" }
	s.msg("You concede the fight and lose 2 Face.")
	if f.FightType=="lethal" { s.msg("Your opponent accepts your surrender and lets you live.") }
	return nil
}

func (c *Catalog) mercy(s *Run,choice string) error {
	if s.Phase!="mercy" || !c.Encounters[s.Encounter].Mercy { return errors.New("No mercy decision available.") }
	e:=c.Encounters[s.Encounter]
	fx,note,points:="face:1","Spared the guards",3
	switch choice {
	case "spare":
	case "loot": fx,note,points=e.AEffects,"Finished the guards and took their loot",e.APoints+s.MercyBonus
	default: return errors.New("Invalid mercy choice.")
	}
	if s.MercyFlawless {
		if choice == "spare" { points++ }
		note += " · Flawless victory (+1 point)"
	}
	s.MercyBonus=0
	s.MercyFlawless=false
	s.record(e.Name,"Victory",points,note)
	s.msg(note+".")
	return c.effects(s,fx)
}

func (c *Catalog) specialOffers(s *Run,category string,n int) []string {
	ids:=[]string{}
	for _,id:=range c.AbilityOrder {
		a:=c.Abilities[id]
		if a.Category==category && a.Rarity!="starter" && a.Rarity!="rare" && a.LearnFace.allows(s.Face) { ids=append(ids,id) }
	}
	s.rng().Shuffle(len(ids),func(i,j int){ids[i],ids[j]=ids[j],ids[i]})
	return ids[:min(n,len(ids))]
}

// One refinement strengthens the first occupied armor zone. All magical
// properties remain unchanged, and refinement is lost when gear leaves you.
func refinedArmor(i Item,refined bool) Grid {
	g:=i.Armor
	if refined {
		for z,v:=range g { if v>0 { g[z]++;break } }
	}
	return g
}
func removeString(xs []string,x string) []string {
	for i,v:=range xs { if v==x { return append(xs[:i],xs[i+1:]...) } }
	return xs
}
func (c *Catalog) removeItem(s *Run,i Item) {
	// Preserve discoveries even when an old save's gear is sold or exchanged.
	if i.Cursed { s.rememberCursedItem(i.ID) }
	s.Inventory=removeString(s.Inventory,i.ID)
	s.RefinedItems=removeString(s.RefinedItems,i.ID)
	if s.Equipped[i.Slot]==i.ID { delete(s.Equipped,i.Slot) }
	s.Vitality=min(s.Vitality,c.gear(s).MaxVitality)
}
func (c *Catalog) gearService(s *Run,a Action) error {
	sh:=s.Shop
	i,ok:=c.Items[a.Item]
	if !ok || !contains(s.Inventory,a.Item) { return errors.New("You do not own this equipment.") }
	value:=max(1,i.Price/2)
	if a.Choice=="sell" {
		c.removeItem(s,i);s.adjustGold(value);s.msg(fmt.Sprintf("Sold %s for %d gold.",i.Name,value));return nil
	}
	if contains(sh.Used,a.Choice) { return errors.New("Service already used this visit.") }
	if sh.Profile=="roadside" { return errors.New("Find a town or capital merchant for this service.") }
	switch a.Choice {
	case "refine_item":
		if contains(s.RefinedItems,i.ID) || i.Armor==(Grid{}) { return errors.New("This item cannot be upgraded.") }
		cost:=s.price(6)
		if s.Gold<cost { return errors.New("Not enough gold.") }
		s.adjustGold(-cost);s.RefinedItems=append(s.RefinedItems,i.ID);s.msg("Upgraded "+i.Name)
	case "trade_training":
		if s.Equipped[i.Slot]==i.ID { return errors.New("Equip other gear before trading this item.") }
		if !s.upgradable() { return errors.New("No technique available to upgrade.") }
		// Complete the service before returning to the same shop.
		c.removeItem(s,i);sh.Used=append(sh.Used,a.Choice)
		s.Reward=&Reward{Kind:"upgrade",Count:1};s.Phase="reward"
		s.msg("Exchanged "+i.Name+" for a technique upgrade.")
		return nil
	default: return errors.New("Unknown gear service.")
	}
	sh.Used=append(sh.Used,a.Choice)
	return nil
}
