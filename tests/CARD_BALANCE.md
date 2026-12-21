# Random card balance tournament

This is an offline diagnostic, not a change to gameplay or a prediction of the
win rate of an entire journey. Each match is a single simultaneous combat round.

## Run using the real Go combat engine

From the repository root:

```sh
go test ./...
WF_BALANCE_ROUNDS=1000000 WF_BALANCE_OUT=balance-results \
  go test -run '^TestRandomCardBalance$' -count=1 -v
```

The regular test suite runs 1,000 matches, verifies accounting and repeats them
with the same seed to check determinism. The explicit environment variable
increases that to 1,000,000. No server is needed. Nothing is written unless
`WF_BALANCE_OUT` is set. To vary the deterministic seed, set
`WF_BALANCE_SEED` (default 20261217, unsigned 64-bit number). To stop at the first
unplayable card instead of skipping it, set `WF_BALANCE_POLICY=stop`.

## Independent Python reference (no dependencies other than Python 3.10+)

```sh
python3 tests/card_balance.py --self-test-only
python3 tests/card_balance.py --rounds 1000000 --seed 20261217 --out balance-reference
```

The self-test checks a few known combos from the current catalog; if you
deliberately rebalance those cards, update the expected values. You can run
the tournament without those checks after making CSV changes. The reference
can also accept `--abilities path/to/ability.csv` and `--policy stop`.

Both runners use the same RNG and draw/target order. Compare the raw per-card
counts from both implementations with:

```sh
WF_BALANCE_ROUNDS=1000000 WF_BALANCE_SEED=20261217 \
  WF_BALANCE_REFERENCE=balance-reference/cards.csv WF_BALANCE_OUT=balance-results \
  go test -run '^TestRandomCardBalance$' -count=1 -v
```

Keep the catalog, seed, policy, energy budget and number of matches identical. This assertion
detects disagreement in the rules or accounting between the independent
implementations. The Go runner is authoritative.

## Match rules

- Each player draws seven independently random cards, uniformly from all
  ability designs (not weighted by rarity). Duplicate designs are allowed.
- Start each hand with three energy (override with `WF_BALANCE_ENERGY` or `--energy`; use five for the old benchmark budget) and no active stance, attack, defense or
  synergy. Use base (unupgraded) cards. No travel, Face or acquisition rules;
  every card is already owned.
- A player's default policy is to examine each card once from left to right.
  Skip a card if it cannot be paid for or legally targeted. Continue to later
  cards, including zero-cost synergy plays at zero energy. Strict stop mode
  ends the sequence at the first illegal/unaffordable card.
- Select uniformly among legal targets for targeted cards. Neither side can
  react to the opponent's hand or attacks.
- Use immediate and persistent synergy, synergy history, and stance bonuses.
  Only the most recently played stance grants bonuses. A stance attack bonus applies
  only on a square with a positive attack.
- Resolve both attacks against the other side's defense. Each of the nine
  squares contributes max(0, attack - defense). Higher total damage wins;
  equal damage is a tie. Both hands are included in the statistics.

## Output

- `cards.csv`: one row per card design, including its rarity/category/cost.
- `rarities.csv`: same measurements aggregated across designs of each rarity.
  A hand with two distinct cards of the same rarity contributes twice to that
  rarity aggregate, once per card; it is not a count of unique rarity-bearing
  hands.
- `summary.json`: matches, seed, policy, energy budget, design count, global wins/ties,
  combined energy, damage and played-card counts.

Key columns:

| Column | Meaning |
|---|---|
| drawn_copies / played_copies | Individual card copies sampled / successfully used |
| drawn_hands / played_hands | Distinct hands containing / playing the card at least once |
| drawn_wins / drawn_ties / drawn_losses | Outcomes of all hands containing the card |
| played_wins / played_ties / played_losses | Outcomes of hands that actually played the card |
| play_rate_pct | 100 * played_copies / drawn_copies |
| drawn_win_pct / played_win_pct | Wins divided by corresponding number of hands |
| drawn_score_pct / played_score_pct | 100 * (wins + 0.5 * ties) / corresponding number of hands |
| drawn_avg_damage_margin / played_avg_damage_margin | Mean hand damage dealt minus received |
| avg_energy_paid | Mean actual synergy-adjusted cost of successful plays |

The raw damage fields contain sums of damage dealt/received by the relevant hands,
and energy_paid is the sum paid for that card. A duplicate in one hand counts
only once toward each relevant hand outcome, but all individual copies and
their energy count. Zero denominators produce zero.

**Drawn score** is the main indicator: 50% is neutral, higher is better.
It includes the opportunity cost of drawing an expensive, unplayable card.
Played score helps distinguish strong-but-hard-to-play cards from weak cards,
but is conditional on the random policy being able to play them.

## Limitations

This is a useful first-pass rarity diagnostic, not an optimizer. Cards that
support later rounds (stances) cannot receive credit for those rounds.
Random card combinations and targets underestimate the value of purposeful
synergy builds and tactical defenses. Face-restricted cards are treated as
owned even if difficult to obtain. The winning-hand association is not proof
of the card's isolated causal contribution: every outcome also depends on
the other six cards and the opponent. Rarity can represent access and
specialization, not just raw damage.

The test deliberately asserts rule/accounting invariants, not a rigid
rarity ranking; evolving the balance should not break the unit test.
