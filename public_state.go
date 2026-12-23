package main

// Construct an allowlisted browser view, never marshal the private save to
// an HTTP response. New internal fields remain private unless explicitly added.
// A known deck and card counts are intentional; the order of future draws is not.
func publicRun(run *Run) interface{} {
	if run == nil { return nil }
	view := map[string]interface{}{
		"version": run.Version, "revision": run.Revision,
		"mode": run.Mode, "phase": run.Phase, "rulesVersion":run.RulesVersion,
		"mercyBonus":run.MercyBonus,"mercyFlawless":run.MercyFlawless,"entryPoints":run.EntryPoints,"entryNotes":run.EntryNotes,"stats":run.Stats,"refinedItems":run.RefinedItems,
		"chapter": run.Chapter, "chapterLength": run.ChapterLength, "step": run.Step,
		"gold": run.Gold, "face": run.Face, "vitality": run.Vitality,
		"maxVitality": run.MaxVitality, "score": run.Score,
		"scoreSubmitted": run.ScoreSubmitted,
		"deck": run.Deck, "inventory": run.Inventory, "equipped": run.Equipped,
		"roads": run.Roads, "encounter": run.Encounter, "reward": run.Reward,
		"shop": run.Shop, "log": run.Log, "messages": run.Messages, "encounterMessages": run.EncounterMessages,
		"outcome": run.Outcome, "finalResult": run.FinalResult, "lastFight": run.LastFight,
	}
	if run.Mode == modePractice { view["seed"] = run.Seed }
	if f := run.Combat; f != nil {
		view["combat"] = map[string]interface{}{
			"encounter": f.Encounter, "round": f.Round, "fightType":f.FightType,
			"enemyVitality": f.EnemyVitality,
			"drawCount": len(f.Draw), "discardCount": len(f.Discard),
			"hand": f.Hand, "stances": f.Stances, "spentStances": f.SpentStances,
			"handSize": f.HandSize, "maxEnergy": f.MaxEnergy,
			"regenEnergy": f.RegenEnergy, "roundHealing": f.LastRoundHealing, "armor": f.Armor, "wornArmor": f.WornArmor,
			"renewingArmor": f.RenewingArmor,
			"player": f.Player, "enemy": f.Enemy, "last": f.Last,
		}
	}
	return view
}
