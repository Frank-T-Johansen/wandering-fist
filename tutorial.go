package main

import (
	"encoding/json"
	"errors"
	"fmt"
	"sort"
)

// The tutorial is an authored sequence, not a seed into the campaign. These
// definitions are shared by the server's recommendations and the replay test.
// Increment tutorialVersion when old lesson checkpoints become incompatible.
const tutorialVersion = 1

type tutorialMove struct {
	Ability, Target, Explain string
}

type tutorialLesson struct {
	Encounter, Title, Introduce string
	Draw []string
	Rounds [][]tutorialMove
	Learn string
}

var tutorialStarter = []string{
	"left_gate_guard", "right_gate_guard", "centerline_guard", "checking_palm",
	"left_cross_punch", "right_cross_punch", "low_block", "high_block",
	"high_chop", "wide_attack", "low_sweep", "jump",
}

var tutorialLessons = []tutorialLesson{
	{
		Encounter: "village_sparring_ring", Title: "The first lesson",
		Introduce: "Start with a practice bout. Inspect the enemy attack and plan your defense.",
		Learn: "open_hand_ready",
		Draw: []string{"right_cross_punch","high_block","low_block","checking_palm","jump","centerline_guard","left_gate_guard","wide_attack","low_sweep","left_cross_punch","right_gate_guard","high_chop"},
		Rounds: [][]tutorialMove{
			{
				{"high_block", "", "Block the high attack. Defense subtracts damage in matching zones."},
				{"checking_palm", "", "Match the previous low-center synergy to play this technique for free."},
				{"centerline_guard", "", "Use the middle-center opening to defend at a discount."},
			},
			{
				{"left_gate_guard", "", "Prepare an opening on the left with a cheap guard."},
				{"wide_attack", "", "Match the left synergy to attack both flanks for less energy."},
				{"low_sweep", "", "Follow the low-center opening to attack the legs."},
				{"left_cross_punch", "", "The sweep opens the flanks. Follow with a discounted punch."},
				{"right_gate_guard", "", "Use the last opening for a free guard before ending the round."},
			},
		},
	},
	{
		Encounter: "stone_steps", Title: "Learning a technique",
		Introduce: "Learn a technique that can target a previous synergy.",
		Learn: "somersault_kick",
	},
	{
		Encounter: "ferry_queue_brawl", Title: "The challenger",
		Introduce: "A duel leaves lasting injuries. Use immediate, round-long and historical synergy.",
		Draw: []string{"open_hand_ready","high_chop","somersault_kick","centerline_guard","right_gate_guard","low_block","high_block","checking_palm","right_cross_punch","low_sweep","wide_attack","left_gate_guard","jump","left_cross_punch"},
		Rounds: [][]tutorialMove{
			{
				{"open_hand_ready", "", "The underlined middle-center dot lasts the whole round."},
				{"centerline_guard", "", "The round-long center synergy discounts this guard even when the immediate opening is elsewhere."},
				{"high_chop", "", "Use the immediate high-center opening to attack at a discount."},
				{"somersault_kick", "BM", "Choose low center in the history grid. Past openings remain valid targets this round."},
			},
			{
				{"right_cross_punch", "", "Attack the exposed center and right. Plan the whole round before committing."},
				{"left_gate_guard", "", "The punch opens the left side. Play the matching guard for free."},
				{"wide_attack", "", "Use the guard's flank opening to add attack."},
				{"checking_palm", "", "Use the low-center opening for a free final attack and defense."},
			},
		},
	},
	{
		Encounter: "the_traveling_merchant", Title: "The merchant",
		Introduce: "Gold buys equipment, techniques and deck services. Prepare for the next fight.",
	},
	{
		Encounter: "the_unclaimed_purse", Title: "A question of reputation",
		Introduce: "Return the purse for honor instead of gold. Face can unlock choices or attract challenges.",
	},
	{
		Encounter: "a_quiet_dojo", Title: "Improving a technique",
		Introduce: "Pay for a lesson. Upgrading a card permanently improves that individual copy.",
	},
	{
		Encounter: "roadside_cutpurse", Title: "The ambush",
		Introduce: "This fight is lethal. Zero vitality ends the journey. Use your stance and gear to survive.",
		Draw: []string{"right_gate_guard","high_block","low_sweep","right_cross_punch","somersault_kick","checking_palm","centerline_guard","wide_attack","tiger_prowl_stance","left_cross_punch","low_block","left_gate_guard","high_chop","open_hand_ready"},
		Rounds: [][]tutorialMove{
			{
				{"low_sweep", "", "Your vest adds energy regeneration and armor. Sweep to open both flanks."},
				{"tiger_prowl_stance", "", "Both flank openings make this stance free. Its combat bonuses last until replaced."},
				{"right_cross_punch", "", "Use the stance synergy. Your upgraded punch gains attack in the marked zone."},
				{"right_gate_guard", "", "The punch supplies an immediate opening for a free guard."},
				{"somersault_kick", "TR", "Choose top right in the history grid and add defense in every zone."},
			},
		},
	},
	{
		Encounter: "mountain_spring", Title: "A moment of peace",
		Introduce: "Rest to recover vitality. Balance healing, gear and learning with future risks.",
	},
}

func (s *Run) tutorialLesson() *tutorialLesson {
	if s.Mode != modeTutorial || s.TutorialVersion != tutorialVersion || s.Step < 0 || s.Step >= len(tutorialLessons) {
		return nil
	}
	return &tutorialLessons[s.Step]
}

func (c *Catalog) newTutorialRun() (*Run, error) {
	s := &Run{
		Version: 2, RulesVersion: campaignRulesVersion, Mode: modeTutorial,
		TutorialVersion: tutorialVersion, Chapter: 1, ChapterLength: len(tutorialLessons),
		Gold: 25, Face: 3, Vitality: maxVitality, MaxVitality: maxVitality,
		Stats: JourneyStats{HighestFace:3, Techniques:map[string]int{}},
		Deck: []Card{}, Inventory: []string{}, Equipped: map[string]string{},
		Log: []Entry{}, Messages: []string{},
	}
	for _, id := range tutorialStarter {
		if c.Abilities[id].ID == "" { return nil, fmt.Errorf("missing tutorial technique %s", id) }
		s.add(id)
	}
	for _, lesson := range tutorialLessons {
		if c.Encounters[lesson.Encounter].ID == "" { return nil, fmt.Errorf("missing tutorial encounter %s", lesson.Encounter) }
	}
	if err := c.openTutorialLesson(s); err != nil { return nil, err }
	return s, nil
}

func (c *Catalog) openTutorialLesson(s *Run) error {
	lesson := s.tutorialLesson()
	if lesson == nil { return errors.New("This tutorial version is no longer available.") }
	s.Phase = "travel"
	s.Roads = []string{lesson.Encounter}
	s.Encounter = ""
	s.EncounterMessages = nil
	s.LastFight = nil
	// One bounded checkpoint, no nested snapshots. Keep prior successful
	// lessons and restore resources/deck/gear on retry.
	s.TutorialCheckpoint = nil
	snapshot, err := json.Marshal(s)
	if err != nil { return err }
	s.TutorialCheckpoint = snapshot
	return nil
}

func (c *Catalog) restartTutorialLesson(s *Run) error {
	if s.Mode != modeTutorial || s.TutorialVersion != tutorialVersion || len(s.TutorialCheckpoint) == 0 || s.Step >= len(tutorialLessons) {
		return errors.New("No tutorial lesson to restart.")
	}
	var checkpoint Run
	if err := json.Unmarshal(s.TutorialCheckpoint, &checkpoint); err != nil { return err }
	if checkpoint.Mode != modeTutorial || checkpoint.TutorialVersion != tutorialVersion || checkpoint.Step != s.Step {
		return errors.New("Invalid tutorial checkpoint.")
	}
	checkpoint.Revision, checkpoint.AuditID = s.Revision, s.AuditID
	checkpoint.TutorialCheckpoint = s.TutorialCheckpoint
	*s = checkpoint
	return nil
}

// The hand is scripted using actual card copies, not injected combat effects.
// The normal deal, discard, reshuffle, energy and attack rules still apply.
func shuffleCombatDraw(s *Run, cards []Card) {
	if lesson := s.tutorialLesson(); lesson != nil {
		priority := map[string]int{}
		for i, id := range lesson.Draw { priority[id] = i+1 }
		rank := func(card Card) int {
			if n := priority[card.Ability]; n != 0 { return n }
			return len(lesson.Draw)+1
		}
		sort.SliceStable(cards, func(i,j int) bool {
			a,b := rank(cards[i]),rank(cards[j])
			if a != b { return a < b }
			return cards[i].ID < cards[j].ID
		})
		return
	}
	s.rng().Shuffle(len(cards), func(i,j int) { cards[i],cards[j] = cards[j],cards[i] })
}

func tutorialCard(s *Run, ability string, unupgraded bool) int {
	for _, card := range s.Deck {
		if card.Ability == ability && (!unupgraded || !card.Upgraded) { return card.ID }
	}
	return 0
}

func tutorialUpgraded(s *Run, ability string) bool {
	for _, card := range s.Deck { if card.Ability == ability && card.Upgraded { return true } }
	return false
}

// Learners may experiment using the ordinary legal controls, but if they
// bypass a required learning outcome, the checkpoint is always recoverable.
func tutorialGoalMet(s *Run) bool {
	if s.tutorialLesson() == nil { return false }
	victory := s.LastFight != nil && s.LastFight.Summary != nil && s.LastFight.Summary.Outcome == "Victory"
	switch s.Step {
	case 0: return victory && tutorialCard(s,"open_hand_ready",false) != 0
	case 1: return tutorialCard(s,"somersault_kick",false) != 0
	case 2,6: return victory
	case 3: return s.Equipped["chest"] == "breathing_vest" && tutorialCard(s,"tiger_prowl_stance",false) != 0 && tutorialCard(s,"jump",false) == 0 && s.Gold>=3 && s.Vitality>=7
	case 4: return len(s.Log)>0 && s.Log[len(s.Log)-1].Outcome == "Return the purse"
	case 5: return tutorialUpgraded(s,"right_cross_punch")
	case 7: return len(s.Log)>0 && s.Log[len(s.Log)-1].Outcome == "Recover at the spring"
	}
	return false
}

func (c *Catalog) nextTutorial(s *Run) error {
	if !tutorialGoalMet(s) { return errors.New("Complete the recommended lesson or restart it.") }
	s.Step++
	if s.Step == len(tutorialLessons) {
		s.Phase = "finished"
		s.Encounter = ""
		s.EncounterMessages = nil
		s.TutorialCheckpoint = nil
		s.Outcome = "Tutorial complete"
		return nil
	}
	return c.openTutorialLesson(s)
}

// Only the next visible recommendation is projected. No checkpoint, future
// cards, future actions, or private state are included in the public view.
type tutorialHint struct {
	Title string `json:"title"`
	Text string `json:"text"`
	Action *Action `json:"action,omitempty"`
}

func tutorialRecommendation(s *Run) tutorialHint {
	if s.TutorialVersion != tutorialVersion {
		return tutorialHint{Title:"Tutorial updated", Text:"The lessons have changed. Start a new tutorial; your regular journey is unaffected.", Action:&Action{Type:"new_tutorial"}}
	}
	lesson := s.tutorialLesson()
	if lesson == nil { return tutorialHint{Title:"Tutorial complete"} }
	hint := func(text string, a Action) tutorialHint { return tutorialHint{lesson.Title,text,&a} }
	retry := func() tutorialHint {
		return hint("Restart this lesson to return to the planned exercise.", Action{Type:"restart_lesson"})
	}
	switch s.Phase {
	case "travel":
		return hint(lesson.Introduce, Action{Type:"encounter", Encounter:lesson.Encounter, Choice:"a"})
	case "combat":
		f := s.Combat
		if f == nil || f.Round < 1 || f.Round > len(lesson.Rounds) { return retry() }
		moves := lesson.Rounds[f.Round-1]
		n := len(f.Player.Played)
		for i, p := range f.Player.Played {
			if i >= len(moves) || p.Card.Ability != moves[i].Ability || p.Target != moves[i].Target {
				return hint("Undo the last play to return to the recommended combination, or restart the lesson.", Action{Type:"undo"})
			}
		}
		if n == len(moves) {
			return hint("Check the predicted damage and end the round. Both attacks resolve simultaneously.", Action{Type:"end_round"})
		}
		move := moves[n]
		for _, card := range f.Hand {
			if card.Ability == move.Ability {
				return hint(move.Explain, Action{Type:"play", Card:card.ID, Target:move.Target})
			}
		}
		return retry()
	case "reward":
		if s.Reward == nil { return retry() }
		if s.Reward.Kind == "learn" && lesson.Learn != "" && contains(s.Reward.Offers, lesson.Learn) {
			text := "Learn this technique. Its persistent synergy discounts matching techniques all round."
			if s.Step == 1 { text = "Learn this technique. Its attack can target any synergy offered earlier this round." }
			return hint(text, Action{Type:"reward", Ability:lesson.Learn})
		}
		if s.Step == 5 && s.Reward.Kind == "upgrade" {
			if id := tutorialCard(s,"right_cross_punch",true); id != 0 {
				return hint("Upgrade this punch. Read the upgrade line to see the extra damage and zone.", Action{Type:"reward", Card:id})
			}
			if tutorialUpgraded(s,"right_cross_punch") {
				return hint("Your punch is already upgraded. You can decline this reward.", Action{Type:"reward", Choice:"skip"})
			}
		}
		return retry()
	case "shop":
		if s.Shop == nil || s.Step != 3 { return retry() }
		if s.Equipped["chest"] != "breathing_vest" {
			if contains(s.Inventory,"breathing_vest") {
				return hint("Equip the vest on the Equipment page. New gear automatically fills an empty slot.",Action{Type:"equip",Item:"breathing_vest"})
			}
			if s.Shop.Item != "breathing_vest" || contains(s.Shop.Used,"item:breathing_vest") { return retry() }
			return hint("Buy this vest. It protects the center and regenerates one extra energy each round.",Action{Type:"shop",Choice:"item",Item:"breathing_vest"})
		}
		if tutorialCard(s,"tiger_prowl_stance",false)==0 {
			if !contains(s.Shop.Offers,"tiger_prowl_stance") || contains(s.Shop.Used,"learn:tiger_prowl_stance") || s.Gold < s.price(4) { return retry() }
			return hint("Buy this stance. Stances start in your opening hand and grant combat-long bonuses until replaced.",Action{Type:"shop",Choice:"learn",Ability:"tiger_prowl_stance"})
		}
		if id:=tutorialCard(s,"jump",false); id!=0 {
			if contains(s.Shop.Used,"remove") || s.Gold < s.price(5) { return retry() }
			return hint("Forget this technique. Removing a card makes the remaining ones easier to draw.",Action{Type:"shop",Choice:"remove",Card:id})
		}
		if s.Vitality<7 {
			if contains(s.Shop.Used,"heal") || s.Gold < s.price(4)+3 { return retry() }
			return hint("Recover vitality before the lethal fight. Duel injuries carry forward.",Action{Type:"shop",Choice:"heal"})
		}
		if s.Gold<3 { return retry() }
		return hint("Leave the shop when you are done. Your purchases and equipment stay with you.",Action{Type:"shop",Choice:"leave"})
	case "aftermath":
		if tutorialGoalMet(s) { return hint("Read the encounter result and continue to the next lesson.",Action{Type:"continue"}) }
		return retry()
	case "finished":
		if s.Outcome=="Death" { return retry() }
	}
	return retry()
}
