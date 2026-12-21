package main

// The native balance runner uses the real combat engine (Turn.play, targets,
// price, effectiveAttack, effectiveDefense, damage). The independent Python
// runner in tests/card_balance.py uses the same generator and report schema.
import (
	"encoding/csv"
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"strconv"
	"testing"
)

const balanceSeed uint64 = 20261217

type balanceRandom struct{ state uint64 }

// SplitMix64 with rejection sampling, identical to the reference simulator.
func (r *balanceRandom) below(n int) int {
	bound := uint64(n)
	threshold := -bound % bound
	for {
		r.state += 0x9E3779B97F4A7C15
		z := r.state
		z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9
		z = (z ^ (z >> 27)) * 0x94D049BB133111EB
		z ^= z >> 31
		if z >= threshold {
			return int(z % bound)
		}
	}
}

type balancePlay struct {
	index, cost int
}

type balanceHand [7]int

// One left-to-right pass, optionally terminating at the first illegal play.
// Legal zero-energy techniques remain playable even after energy reaches zero.
func balancePlayHand(t *testing.T, cards []Ability, hand balanceHand, rng *balanceRandom, policy string, budget int) (Turn, []balancePlay) {
	t.Helper()
	turn := freshTurn()
	turn.Energy = budget
	played := make([]balancePlay, 0, len(hand))
	for _, idx := range hand {
		a := cards[idx]
		price := turn.price(a)
		targets := turn.targets(a)
		if price > turn.Energy || (a.TargetRule != "fixed" && targets == 0) {
			if policy == "stop" {
				break
			}
			continue
		}
		target := ""
		if a.TargetRule != "fixed" {
			pick := rng.below(targets.count())
			for i, z := range zones {
				if targets.has(i) {
					if pick == 0 {
						target = z
						break
					}
					pick--
				}
			}
		}
		if err := turn.play(a, Card{Ability: a.ID}, target); err != nil {
			t.Fatalf("simulator accepted illegal card %s: %v", a.ID, err)
		}
		played = append(played, balancePlay{index: idx, cost: price})
	}
	return turn, played
}

type balanceStats [13]int64

var balanceRawHeader = []string{
	"drawn_copies", "played_copies", "energy_paid",
	"drawn_wins", "drawn_ties", "drawn_losses", "drawn_damage_for", "drawn_damage_against",
	"played_wins", "played_ties", "played_losses", "played_damage_for", "played_damage_against",
}

var balanceDerivedHeader = []string{
	"drawn_hands", "played_hands", "play_rate_pct", "drawn_win_pct", "drawn_score_pct",
	"played_win_pct", "played_score_pct", "drawn_avg_damage_margin", "played_avg_damage_margin",
	"avg_energy_paid",
}

func balanceRecord(stats []balanceStats, hand balanceHand, played []balancePlay, done, taken int) {
	outcome := 1
	if done > taken {
		outcome = 0
	} else if done < taken {
		outcome = 2
	}
	// Seven cards are small enough that an O(7²) duplicate check avoids maps
	// and allocations. Count occurrences separately from distinct hands.
	for i, idx := range hand {
		row := &stats[idx]
		row[0]++
		first := true
		for j := 0; j < i; j++ {
			if hand[j] == idx {
				first = false
				break
			}
		}
		if first {
			row[3+outcome]++
			row[6] += int64(done)
			row[7] += int64(taken)
		}
	}
	for i, p := range played {
		row := &stats[p.index]
		row[1]++
		row[2] += int64(p.cost)
		first := true
		for j := 0; j < i; j++ {
			if played[j].index == p.index {
				first = false
				break
			}
		}
		if first {
			row[8+outcome]++
			row[11] += int64(done)
			row[12] += int64(taken)
		}
	}
}

type balanceSummary struct {
	Matches     int    `json:"matches"`
	Seed        uint64 `json:"seed"`
	Policy      string `json:"policy"`
	Budget      int `json:"energy"`
	Designs     int    `json:"designs"`
	LeftWins    int64  `json:"left_wins"`
	RightWins   int64  `json:"right_wins"`
	Ties        int64  `json:"ties"`
	TotalDamage int64  `json:"total_damage"`
	TotalEnergy int64  `json:"total_energy"`
	TotalPlays  int64  `json:"total_plays"`
}

func balanceRun(t *testing.T, cards []Ability, rounds int, seed uint64, policy string, budget int) ([]balanceStats, balanceSummary) {
	t.Helper()
	rng := &balanceRandom{state: seed}
	stats := make([]balanceStats, len(cards))
	s := balanceSummary{Matches: rounds, Seed: seed, Policy: policy, Budget: budget, Designs: len(cards)}
	for i := 0; i < rounds; i++ {
		var left, right balanceHand
		for j := range left {
			left[j] = rng.below(len(cards))
		}
		for j := range right {
			right[j] = rng.below(len(cards))
		}
		l, lp := balancePlayHand(t, cards, left, rng, policy, budget)
		r, rp := balancePlayHand(t, cards, right, rng, policy, budget)
		_, dl := damage(l.effectiveAttack(), r.effectiveDefense())
		_, dr := damage(r.effectiveAttack(), l.effectiveDefense())
		switch {
		case dl > dr:
			s.LeftWins++
		case dl < dr:
			s.RightWins++
		default:
			s.Ties++
		}
		s.TotalDamage += int64(dl + dr)
		s.TotalEnergy += int64(2*budget - l.Energy - r.Energy)
		s.TotalPlays += int64(len(lp) + len(rp))
		balanceRecord(stats, left, lp, dl, dr)
		balanceRecord(stats, right, rp, dr, dl)
	}
	return stats, s
}

func balanceCheck(t *testing.T, stats []balanceStats, s balanceSummary) {
	t.Helper()
	var drawn, played, paid int64
	for _, r := range stats {
		drawn += r[0]
		played += r[1]
		paid += r[2]
		drawnHands, playedHands := r[3]+r[4]+r[5], r[8]+r[9]+r[10]
		if r[1] > r[0] || playedHands > drawnHands || drawnHands > r[0] || r[2] > 5*r[1] {
			t.Fatalf("inconsistent card counts: %v", r)
		}
	}
	if s.LeftWins+s.RightWins+s.Ties != int64(s.Matches) || drawn != int64(s.Matches)*14 ||
		played != s.TotalPlays || paid != s.TotalEnergy || paid > int64(s.Matches)*int64(2*s.Budget) {
		t.Fatalf("inconsistent results: %+v, drawn=%d, played=%d, paid=%d", s, drawn, played, paid)
	}
}

func balanceRatio(n, d float64) float64 {
	if d == 0 {
		return 0
	}
	return n / d
}

func balanceValues(r balanceStats) []string {
	dh, ph := r[3]+r[4]+r[5], r[8]+r[9]+r[10]
	values := make([]string, 0, len(balanceRawHeader)+len(balanceDerivedHeader))
	for _, v := range r {
		values = append(values, strconv.FormatInt(v, 10))
	}
	values = append(values, strconv.FormatInt(dh, 10), strconv.FormatInt(ph, 10))
	f := func(n, d int64) float64 { return balanceRatio(float64(n), float64(d)) }
	for _, value := range []float64{
		100 * f(r[1], r[0]),
		100 * f(r[3], dh),
		100 * balanceRatio(float64(r[3])+0.5*float64(r[4]), float64(dh)),
		100 * f(r[8], ph),
		100 * balanceRatio(float64(r[8])+0.5*float64(r[9]), float64(ph)),
		f(r[6]-r[7], dh),
		f(r[11]-r[12], ph),
		f(r[2], r[1]),
	} {
		values = append(values, strconv.FormatFloat(value, 'f', 6, 64))
	}
	return values
}

func balanceRows(cards []Ability, stats []balanceStats) [][]string {
	header := []string{"id", "name", "rarity", "category", "base_cost"}
	header = append(header, balanceRawHeader...)
	header = append(header, balanceDerivedHeader...)
	rows := [][]string{header}
	for i, a := range cards {
		row := []string{a.ID, a.Name, a.Rarity, a.Category, strconv.Itoa(a.Cost)}
		rows = append(rows, append(row, balanceValues(stats[i])...))
	}
	return rows
}

func balanceRarities(cards []Ability, stats []balanceStats) [][]string {
	header := []string{"rarity", "designs"}
	header = append(header, balanceRawHeader...)
	header = append(header, balanceDerivedHeader...)
	rows := [][]string{header}
	for _, rarity := range []string{"starter", "common", "uncommon", "rare"} {
		var r balanceStats
		n := 0
		for i, a := range cards {
			if a.Rarity != rarity {
				continue
			}
			n++
			for j, v := range stats[i] {
				r[j] += v
			}
		}
		if n > 0 {
			rows = append(rows, append([]string{rarity, strconv.Itoa(n)}, balanceValues(r)...))
		}
	}
	return rows
}

func balanceWriteCSV(path string, rows [][]string) error {
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	w := csv.NewWriter(f)
	err = w.WriteAll(rows)
	closeErr := f.Close()
	if err != nil {
		return err
	}
	return closeErr
}

func balanceWrite(t *testing.T, dir string, cards []Ability, stats []balanceStats, s balanceSummary) {
	t.Helper()
	if err := os.MkdirAll(dir, 0755); err != nil {
		t.Fatal(err)
	}
	if err := balanceWriteCSV(filepath.Join(dir, "cards.csv"), balanceRows(cards, stats)); err != nil {
		t.Fatal(err)
	}
	if err := balanceWriteCSV(filepath.Join(dir, "rarities.csv"), balanceRarities(cards, stats)); err != nil {
		t.Fatal(err)
	}
	data, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "summary.json"), append(data, '\n'), 0644); err != nil {
		t.Fatal(err)
	}
}

// Compare raw counts from the independent Python simulation, not formatted
// decimal columns. Run both with the same catalog, seed, policy and rounds.
func balanceCompare(t *testing.T, path string, rows [][]string) {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	want, err := csv.NewReader(f).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	if len(want) != len(rows) {
		t.Fatalf("reference rows: got %d want %d", len(rows), len(want))
	}
	n := 5 + len(balanceRawHeader)
	for i, r := range rows {
		if len(want[i]) < n || !reflect.DeepEqual(r[:n], want[i][:n]) {
			t.Fatalf("reference mismatch at card row %d: got %v, want %v", i, r[:n], want[i])
		}
	}
}

func TestRandomCardBalance(t *testing.T) {
	c := testCatalog(t)
	cards := make([]Ability, 0, len(c.AbilityOrder))
	for _, id := range c.AbilityOrder {
		cards = append(cards, c.Abilities[id])
	}
	rounds, seed, policy := 1000, balanceSeed, "skip"
	budget := min(baseMaxEnergy, baseRegenEnergy)
	if v := os.Getenv("WF_BALANCE_ENERGY"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 || n > 12 { t.Fatal("WF_BALANCE_ENERGY must be 1–12") }
		budget = n
	}
	if v := os.Getenv("WF_BALANCE_ROUNDS"); v != "" {
		n, err := strconv.Atoi(v)
		if err != nil || n < 1 {
			t.Fatal("WF_BALANCE_ROUNDS must be a positive integer")
		}
		rounds = n
	}
	if v := os.Getenv("WF_BALANCE_SEED"); v != "" {
		n, err := strconv.ParseUint(v, 10, 64)
		if err != nil {
			t.Fatal("WF_BALANCE_SEED must be an unsigned 64-bit integer")
		}
		seed = n
	}
	if v := os.Getenv("WF_BALANCE_POLICY"); v != "" {
		policy = v
	}
	if policy != "skip" && policy != "stop" {
		t.Fatal("WF_BALANCE_POLICY must be skip or stop")
	}
	stats, summary := balanceRun(t, cards, rounds, seed, policy, budget)
	balanceCheck(t, stats, summary)
	if rounds <= 1000 {
		again, s := balanceRun(t, cards, rounds, seed, policy, budget)
		if s != summary || !reflect.DeepEqual(again, stats) {
			t.Fatal("non-deterministic simulation")
		}
	}
	if ref := os.Getenv("WF_BALANCE_REFERENCE"); ref != "" {
		balanceCompare(t, ref, balanceRows(cards, stats))
		t.Log("All raw card statistics match independent Python reference.")
	}
	if dir := os.Getenv("WF_BALANCE_OUT"); dir != "" {
		balanceWrite(t, dir, cards, stats, summary)
	}
	t.Logf("matches=%d seed=%d policy=%s energy=%d cards=%d left_wins=%d right_wins=%d ties=%d mean_damage_per_hand=%.3f mean_cards_played=%.3f",
		rounds, seed, policy, budget, len(cards), summary.LeftWins, summary.RightWins, summary.Ties,
		balanceRatio(float64(summary.TotalDamage), 2*float64(rounds)),
		balanceRatio(float64(summary.TotalPlays), 2*float64(rounds)))
}

// A card duplicated within a winning hand must count as one winning hand,
// but both copies and their actual energy costs must still be counted.
func TestBalanceDuplicateHandAccounting(t *testing.T) {
	stats := make([]balanceStats, 4)
	hand := balanceHand{0, 0, 1, 2, 2, 3, 3}
	balanceRecord(stats, hand, []balancePlay{{0, 2}, {0, 1}, {1, 2}}, 9, 3)
	if got, want := stats[0], (balanceStats{2, 2, 3, 1, 0, 0, 9, 3, 1, 0, 0, 9, 3}); got != want {
		t.Fatalf("duplicate accounting got %v, want %v", got, want)
	}
	if got := stats[2]; got[3] != 1 || got[8] != 0 || got[0] != 2 {
		t.Fatalf("unplayed card accounting got %v", got)
	}
}

func TestBalancePolicies(t *testing.T) {
	// 1: illegal without prior synergy; 2: normal attack; 3: free due to synergy.
	cards := []Ability{
		{ID: "never", Cost: 5, Affinity: 1, TargetRule: "synergy_history", TargetAmount: 4},
		{ID: "setup", Cost: 3, Affinity: 1, TargetRule: "fixed", Next: 2, Persistent: 2},
		{ID: "hit", Cost: 2, Affinity: 2, TargetRule: "fixed", Attack: Grid{2}},
		{ID: "free", Cost: 1, Affinity: 2, TargetRule: "fixed", Attack: Grid{1}},
	}
	hand := balanceHand{0, 1, 2, 2, 3, 0, 0}
	rng := &balanceRandom{state: 1}
	turn, played := balancePlayHand(t, cards, hand, rng, "skip", 5)
	if len(played) != 4 || turn.Energy != 0 || turn.Attack[0] != 5 {
		t.Fatalf("wrong skip/zero-cost outcome: %+v, played=%v", turn, played)
	}
	turn, played = balancePlayHand(t, cards, hand, rng, "stop", 5)
	if len(played) != 0 || turn.Energy != 5 {
		t.Fatalf("wrong strict stop outcome: %+v", turn)
	}
}
