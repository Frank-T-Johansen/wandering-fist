package main

import (
	"errors"
	"fmt"
	"strings"
)

const baseMaxEnergy = 4
const baseRegenEnergy = 3

var gearSlots = []string{"boots", "pants", "gloves", "chest", "helmet"}
var armorZones = map[string]Mask{
	"boots": 1 << 7,
	"pants": 1<<6 | 1<<8,
	"gloves": 1<<3 | 1<<5,
	"chest": 1<<4 | 1<<0 | 1<<2,
	"helmet": 1 << 1,
}

type Item struct {
	ID string `json:"id"`
	Name string `json:"name"`
	Slot string `json:"slot"`
	Rarity string `json:"rarity"`
	Price int `json:"price"`
	Cursed bool `json:"cursed,omitempty"`
	Vulnerability Grid `json:"vulnerability"`
	Armor Grid `json:"armor"`
	Renewing bool `json:"renewing"`
	HandSize int `json:"handSize"`
	MaxVitality int `json:"maxVitality"`
	MaxEnergy int `json:"maxEnergy"`
	RegenEnergy int `json:"regenEnergy"`
	TravelHeal int `json:"travelHeal"`
	RoundHeal int `json:"roundHeal"`
	OpeningSynergy Mask `json:"openingSynergy"`
	Description string `json:"description"`
}

type gearStats struct {
	Vulnerability Grid `json:"vulnerability"`
	MaxEnergy int `json:"maxEnergy"`
	RegenEnergy int `json:"regenEnergy"`
	TravelHeal int `json:"travelHeal"`
	RoundHeal int `json:"roundHeal"`
	HandSize int `json:"handSize"`
	MaxVitality int `json:"maxVitality"`
	Armor Grid `json:"armor"`
	RenewingArmor Mask `json:"renewingArmor"`
	OpeningSynergy Mask `json:"openingSynergy"`
}

func (c *Catalog) loadItems() error {
	return readCSV("data/item.csv", func(m map[string]string) error {
		i := Item{ID:m["id"], Name:m["name"], Slot:m["slot"], Rarity:m["rarity"], Price:num(m,"price"), HandSize:num(m,"hand_size"), MaxVitality:num(m,"max_vitality"), MaxEnergy:num(m,"max_energy"), RegenEnergy:num(m,"regen_energy"), TravelHeal:num(m,"travel_heal"), RoundHeal:num(m,"round_heal"), Description:m["description"]}
		var err error
		switch m["cursed"] {
		case "", "false":
		case "true": i.Cursed = true
		default: return errors.New("invalid cursed flag")
		}
		if m["vulnerability_grid"] != "" {
			i.Vulnerability, err = parseGrid(m["vulnerability_grid"])
			if err != nil { return err }
		}
		i.Armor, err = parseGrid(m["armor_grid"])
		if err != nil { return err }
		i.OpeningSynergy, err = parseMask(m["opening_synergy"])
		if err != nil { return err }
		switch m["armor_mode"] {
		case "wear":
		case "renew": i.Renewing = true
		default: return errors.New("unknown armor mode")
		}
		allowed := armorZones[i.Slot]
		if i.ID == "" || i.Name == "" || c.Items[i.ID].ID != "" || allowed == 0 || i.Price < 1 ||
			!contains([]string{"common","uncommon","rare"}, i.Rarity) ||
			i.OpeningSynergy.count() > 1 || (i.Renewing && i.Rarity != "rare" && !i.Cursed) {
			return fmt.Errorf("invalid item %s", i.ID)
		}
		// Ordinary gear keeps its original bounds; curses permit deliberately
		// stronger positive stats paired with signed penalties or exposed zones.
		if !i.Cursed {
			if (i.MaxVitality != 0 && i.MaxVitality != map[string]int{"common":2,"uncommon":4,"rare":6}[i.Rarity]) ||
				i.HandSize < 0 || i.HandSize > 1 || (i.HandSize > 0 && (i.MaxEnergy > 0 || i.RegenEnergy > 0)) ||
				i.MaxEnergy < 0 || i.MaxEnergy > 1 || i.RegenEnergy < 0 || i.RegenEnergy > 1 ||
				i.TravelHeal < 0 || i.TravelHeal > 1 || i.RoundHeal < 0 || i.RoundHeal > 2 || i.Vulnerability != (Grid{}) {
				return fmt.Errorf("invalid ordinary item %s", i.ID)
			}
		} else {
			if i.MaxVitality < -6 || i.MaxVitality > 6 ||
				i.HandSize < -1 || i.HandSize > 1 ||
				i.MaxEnergy < -1 || i.MaxEnergy > 2 || i.RegenEnergy < -1 || i.RegenEnergy > 2 ||
				i.TravelHeal < 0 || i.TravelHeal > 1 || i.RoundHeal < 0 || i.RoundHeal > 2 ||
				(i.MaxVitality >= 0 && i.HandSize >= 0 && i.MaxEnergy >= 0 && i.RegenEnergy >= 0 && i.Vulnerability == (Grid{})) {
				return fmt.Errorf("invalid curse for %s", i.ID)
			}
			for _, v := range i.Vulnerability { if v > 2 { return fmt.Errorf("invalid vulnerability for %s", i.ID) } }
		}
		for z, v := range i.Armor {
			if v > 2 || (v != 0 && !allowed.has(z)) { return fmt.Errorf("invalid armor zone for %s", i.ID) }
		}
		c.Items[i.ID] = i
		c.ItemOrder = append(c.ItemOrder, i.ID)
		return nil
	})
}

func (c *Catalog) gear(s *Run) gearStats {
	g := gearStats{MaxEnergy:baseMaxEnergy, RegenEnergy:baseRegenEnergy, HandSize:handSize, MaxVitality:maxVitality}
	for _, slot := range gearSlots {
		id := s.Equipped[slot]
		i, ok := c.Items[id]
		if !ok || !contains(s.Inventory,id) || i.Slot != slot { continue }
		g.HandSize += i.HandSize
		g.MaxVitality += i.MaxVitality
		g.MaxEnergy += i.MaxEnergy
		g.RegenEnergy += i.RegenEnergy
		g.TravelHeal += i.TravelHeal
		g.RoundHeal += i.RoundHeal
		g.OpeningSynergy |= i.OpeningSynergy
		g.Vulnerability = g.Vulnerability.add(i.Vulnerability)
		g.Armor = g.Armor.add(refinedArmor(i,contains(s.RefinedItems,id)))
		if i.Renewing {
			for n, a := range i.Armor { if a > 0 { g.RenewingArmor |= 1 << n } }
		}
	}
	// Bounds protect against stacked penalties, including future cursed items.
	g.MaxVitality = max(1,g.MaxVitality)
	g.HandSize = max(1,g.HandSize)
	g.MaxEnergy = max(1,g.MaxEnergy)
	g.RegenEnergy = max(1,g.RegenEnergy)
	// One opening zone per item, five slots; never all nine zones.
	return g
}

func (c *Catalog) acquire(s *Run, id string) {
	i := c.Items[id]
	if contains(s.Inventory,id) {
		s.msg("You already own " + i.Name + ".")
		return
	}
	s.Inventory = append(s.Inventory,id)
	if s.Equipped == nil { s.Equipped = map[string]string{} }
	s.msg("Received " + i.Name + ".")
	if !i.Cursed && s.Equipped[i.Slot] == "" {
		s.Equipped[i.Slot] = id
		s.msg("Equipped " + i.Name + ".")
	}
	if i.Cursed {
		s.rememberCursedItem(id)
		s.msg("Cursed equipment must be equipped manually.")
	}
}

func (c *Catalog) equip(s *Run, id string) error {
	if !contains([]string{"travel","shop","reward","aftermath"},s.Phase) || s.Combat != nil {
		return errors.New("Change equipment only between combats.")
	}
	i, ok := c.Items[id]
	if !ok || !contains(s.Inventory,id) { return errors.New("You do not own this item.") }
	if s.Equipped == nil { s.Equipped = map[string]string{} }
	s.Equipped[i.Slot] = id
	s.Vitality = min(s.Vitality,c.gear(s).MaxVitality)
	s.msg("Equipped " + i.Name + ".")
	return nil
}

// Curses are always opt-in, and can be removed between fights even if
// the player has no replacement in that slot.
func (c *Catalog) unequip(s *Run, id string) error {
	if !contains([]string{"travel","shop","reward","aftermath"},s.Phase) || s.Combat != nil {
		return errors.New("Change equipment only between combats.")
	}
	i, ok := c.Items[id]
	if !ok || !i.Cursed || s.Equipped[i.Slot] != id { return errors.New("This cursed item is not equipped.") }
	delete(s.Equipped,i.Slot)
	s.Vitality = min(s.Vitality,c.gear(s).MaxVitality)
	s.msg("Unequipped " + i.Name + ".")
	return nil
}

// Once discovered, a cursed item is unique for the entire journey, even
// after it leaves the inventory. Keep an ordered, deduplicated save field.
func (s *Run) rememberCursedItem(id string) {
	if !contains(s.FoundCursedItems, id) {
		s.FoundCursedItems = append(s.FoundCursedItems, id)
	}
}

// Recover old saves from evidence still available in the save. Rolling
// messages are bounded, so a long-ago sale may no longer be recoverable.
func (c *Catalog) restoreCursedDiscoveries(s *Run) {
	for _, id := range c.ItemOrder {
		i := c.Items[id]
		if !i.Cursed || contains(s.FoundCursedItems, id) {
			continue
		}
		if contains(s.Inventory, id) {
			s.rememberCursedItem(id)
			continue
		}
		for _, history := range [][]string{s.Messages, s.EncounterMessages} {
			for _, message := range history {
				if message == "Received "+i.Name+"." ||
					message == "Equipped "+i.Name+"." ||
					message == "Unequipped "+i.Name+"." ||
					message == "Exchanged "+i.Name+" for a technique upgrade." ||
					(strings.HasPrefix(message, "Sold "+i.Name+" for ") && strings.HasSuffix(message, " gold.")) {
					s.rememberCursedItem(id)
					break
				}
			}
		}
	}
}

func (c *Catalog) cursedCandidates(s *Run) []string {
	ids := []string{}
	for _, id := range c.ItemOrder {
		if c.Items[id].Cursed && !contains(s.Inventory,id) && !contains(s.FoundCursedItems,id) {
			ids = append(ids,id)
		}
	}
	return ids
}

// A vulnerability adds damage once per zone, only after defense and armor
// have failed to stop a strike. It never damages an unattacked zone.
func damageWithVulnerability(a, d, vulnerability Grid) (Grid, int) {
	hits, total := damage(a,d)
	for z, hit := range hits {
		if hit > 0 { hits[z] += vulnerability[z]; total += vulnerability[z] }
	}
	return hits,total
}

// Exactly one unowned item per visit; rarity varies by merchant tier.
func (c *Catalog) shopItem(s *Run, profile string) string {
	rarities := []string{"common", "uncommon", "rare"}
	weights := map[string][3]int{
		"roadside": {65, 30, 5},
		"town":     {35, 50, 15},
		"capital":  {15, 45, 40},
	}
	w := weights[profile]
	var groups [3][]string
	total := 0
	for n, rarity := range rarities {
		for _, id := range c.ItemOrder {
			if !c.Items[id].Cursed && c.Items[id].Rarity == rarity && !contains(s.Inventory, id) {
				groups[n] = append(groups[n], id)
			}
		}
		if len(groups[n]) > 0 { total += w[n] }
	}
	if total == 0 { return "" }
	rng := s.rng()
	pick := rng.Intn(total)
	for n, ids := range groups {
		if len(ids) == 0 { continue }
		if pick < w[n] { return ids[rng.Intn(len(ids))] }
		pick -= w[n]
	}
	return ""
}

func (f *Combat) activeArmor() Grid {
	g := f.Armor
	for i := range g {
		if f.WornArmor.has(i) && !f.RenewingArmor.has(i) { g[i] = 0 }
	}
	return g
}

// A wear-out zone is spent only when damage remains AFTER all defense.
func (f *Combat) wearArmor(hits Grid) {
	for i, hit := range hits {
		if hit > 0 && f.Armor[i] > 0 && !f.RenewingArmor.has(i) { f.WornArmor |= 1 << i }
	}
}

// Convert older saves without losing the journey, cards, or completed rounds.
// Restart only an uncommitted combat round under the new rules.
func (c *Catalog) migrateRun(s *Run) {
	if s.Version != 1 { return }
	s.Version = 2
	s.Inventory = []string{}
	s.Equipped = map[string]string{}
	if f := s.Combat; f != nil {
		for n:=len(f.Player.Played)-1; n>=0; n-- {
			move := f.Player.Played[n]
			i := len(f.Hand)
			if move.HandIndex != nil && *move.HandIndex >= 0 && *move.HandIndex <= i { i = *move.HandIndex }
			f.Hand = append(f.Hand,Card{})
			copy(f.Hand[i+1:], f.Hand[i:])
			f.Hand[i] = move.Card
		}
		if n := len(f.Stances); n > 1 {
			f.SpentStances = append(f.SpentStances,f.Stances[:n-1]...)
			f.Stances = f.Stances[n-1:]
		}
		f.MaxEnergy, f.RegenEnergy, f.RoundStartEnergy = baseMaxEnergy, baseRegenEnergy, min(baseMaxEnergy, baseRegenEnergy)
		f.Player = c.roundWithStances(f)
		s.msg("Equipment rules updated. Your unresolved combat round has been reset.")
	}
	if s.Shop != nil { s.Shop.Item = c.shopItem(s,s.Shop.Profile) }
	// Previously dealt and completed roads remain intact. New chapter cards
	// enter normally at the next chapter; insert only new shared gift roads.
	if s.CommonReady {
		for _, id := range c.EncounterOrder {
			e := c.Encounters[id]
			if e.Chapter != "common" || len(id)<5 || id[:5]!="gift_" { continue }
			if contains(s.CommonPile,id)||contains(s.CommonDiscard,id)||contains(s.Roads,id)||s.Encounter==id { continue }
			seen := false
			for _, entry := range s.Log { if entry.Name==e.Name { seen = true; break } }
			if !seen { s.CommonPile=append(s.CommonPile,id) }
		}
	}
}
