package main

import "sort"

// Construct an allowlisted browser view, never marshal the private save to
// an HTTP response. New internal fields remain private unless explicitly added.
// A known deck and unordered pile contents are intentional; future draw order is private.
type publicPileEntry struct {
	Ability  string `json:"ability"`
	Upgraded bool   `json:"upgraded"`
	Count    int    `json:"count"`
}

// Group identical copies and sort by ability/upgrade, never by draw order or
// card ID. The browser can shuffle this presentation list without learning the
// private sequence, consuming game RNG, or altering the saved combat.
func publicPile(cards []Card) []publicPileEntry {
	type key struct {
		ability  string
		upgraded bool
	}
	counts := make(map[key]int)
	for _, card := range cards {
		counts[key{card.Ability, card.Upgraded}]++
	}
	entries := make([]publicPileEntry, 0, len(counts))
	for k, n := range counts {
		entries = append(entries, publicPileEntry{k.ability, k.upgraded, n})
	}
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].Ability != entries[j].Ability {
			return entries[i].Ability < entries[j].Ability
		}
		return !entries[i].Upgraded && entries[j].Upgraded
	})
	return entries
}

func publicRun(run *Run, c *Catalog) interface{} {
	if run == nil { return nil }
	view := map[string]interface{}{
		"version": run.Version, "revision": run.Revision,
		"mode": run.Mode, "phase": run.Phase, "rulesVersion":run.RulesVersion,
		"mercyBonus":run.MercyBonus,"mercyFlawless":run.MercyFlawless,"entryPoints":run.EntryPoints,"entryNotes":run.EntryNotes,"stats":run.Stats,"refinedItems":run.RefinedItems,
		"chapter": run.Chapter, "chapterLength": run.ChapterLength, "step": run.Step,
		"gold": run.Gold, "face": run.Face, "vitality": run.Vitality,
		"maxVitality": run.MaxVitality, "score": run.Score,
		"scoreSubmitted": run.ScoreSubmitted, "endBonus": endResourceBonus(run),
		"deck": run.Deck, "inventory": run.Inventory, "equipped": run.Equipped,
		"foundCursedItems": run.FoundCursedItems,
		"roads": run.Roads, "encounter": run.Encounter, "reward": run.Reward,
		"shop": run.Shop, "log": run.Log, "messages": run.Messages, "encounterMessages": run.EncounterMessages,
		"outcome": run.Outcome, "finalResult": run.FinalResult, "lastFight": run.LastFight,
	}
	if run.Mode == modePractice { view["seed"] = run.Seed }
	if run.Mode == modeTutorial {
		view["tutorialTotal"] = len(tutorialLessons)
		view["tutorialHint"] = tutorialRecommendation(c,run)
		// Current road only: the encounter preview must describe the fixed
		// tutorial reward, not the normal random selection.
		if lesson := run.tutorialLesson(); run.Phase == "travel" && lesson != nil && lesson.Learn != "" {
			view["tutorialLearn"] = lesson.Learn
		}
	}
	if f := run.Combat; f != nil {
		view["combat"] = map[string]interface{}{
			"encounter": f.Encounter, "round": f.Round, "fightType":f.FightType,
			"enemyVitality": f.EnemyVitality,
			"drawCount": len(f.Draw), "discardCount": len(f.Discard),
			"drawContents": publicPile(f.Draw), "discardContents": publicPile(f.Discard),
			"hand": f.Hand, "stances": f.Stances, "spentStances": f.SpentStances,
			"handSize": f.HandSize, "maxEnergy": f.MaxEnergy,
			"regenEnergy": f.RegenEnergy, "roundHealing": f.LastRoundHealing, "armor": f.Armor, "wornArmor": f.WornArmor,
			"renewingArmor": f.RenewingArmor, "vulnerability": f.Vulnerability,
			"player": f.Player, "enemy": f.Enemy, "last": f.Last,
		}
	}
	return view
}
