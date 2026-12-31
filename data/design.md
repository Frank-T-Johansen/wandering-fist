# The Wandering Fist

**Working title · Prototype v0.3.0**

A martial-arts journey deckbuilder for a solo physical card game, browser game and, eventually, tabletop RPG combat. The central mechanic is not simply finding powerful attacks: it is learning to connect techniques into efficient sequences while defending the right parts of the body.

## 1. Design pillars

- **A martial artist's repertoire is their deck.** A new technique represents something learned; an upgrade represents refining it; removing a card represents abandoning a habit or technique.
- **Technique order matters.** A defensive movement can prepare an attack, an attack can open the next defense, and a stance can support several techniques in a round.
- **Spatial combat without a movement board.** The nine body zones determine what hits, what is blocked and which transitions are efficient. No distance, facing or movement tokens are required in v0.1.
- **The journey matters.** Choose between three encounters at every travel step. A duel, a lesson, a merchant and a quiet rest can all be valuable, for different reasons.
- **Defeat changes the journey rather than ending it immediately.** Loss of money, Face and vitality can be more interesting than restarting a run.
- **One rules engine, different presentations.** The CSV files are the source of truth for physical cards, browser data and an eventual RPG adaptation.

The names draw loosely on Chinese, Japanese, Korean and Thai martial arts, plus wrestling and acrobatics. They are game abstractions, not claims about authentic technique execution or teaching lineages. Equipment is included in v0.3.0; weapons are deferred.

## 2. Prototype at a glance

| Parameter | Initial value |
|---|---:|
| Base maximum energy | 4 |
| Base energy regeneration | 3 |
| Cards drawn per round | 6 (+ equipment) |
| Starting deck size | 12 |
| Minimum deck size after removals | 8 |
| Player maximum and starting vitality | 20 |
| Starting gold | 12 |
| Starting Face | 3 (range 0–10) |
| Travel choices per step | 3 |
| Chapters | 3 + final challenge |
| Encounters resolved per chapter | 16 |
| Total encounters in a normal run | 49 |
| Technique designs | 167 |
| Travel card designs | 113 |
| Equipment designs | 32 |

These are initial tuning values, not playtested balance targets. New runs are intended to last roughly 50 encounters. Older saved journeys still follow the previous 13-encounter format. Physical play can use the same numbers as the browser prototype.

## 3. The nine-zone grid

All combat and synergy data use the same coordinates, in row-major order:

```text
       Left  Middle Right
High    TL     TM     TR
Mid     ML     MM     MR
Low     BL     BM     BR
```

The attack grid is interpreted in the **defender's own reference frame**. Defense uses the defending character's own grid. TL always matches TL when comparing an attack against a defense; do not mirror columns. This prevents a physical layout ambiguity. These are broad abstract lines of attack, rather than literal injury locations or a footwork map.

A technique can attack several squares, defend several squares, both attack and defend, or neither. A synergy symbol represents a transition into a line of technique, not necessarily the location attacked. For example, Jump has affinity BM but prepares all three top zones; Low Block has affinity BM but prepares TM. This separation creates combinations beyond merely repeating attacks at the same location.

## 4. Anatomy of a technique card

Each card has a name, base energy cost, category, rarity, affinity mask, attack grid, defense grid, immediate synergy mask, persistent synergy mask, one upgrade and optional target-selection rule. Affinity is the card's incoming synergy requirement; its output masks are what it offers to following techniques. A mask can contain more than one zone.

Suggested physical layout (monospace mock-up, not final artwork):

```text
+-------------------------------------------+
| JUMP                             3 ENERGY |
| Movement                       Starter    |
|                                           |
| ATTACK    DEFENSE   AFFINITY    SYNERGY   |
| . . .     . . .     . . .       ● ● ●    |
| . . .     . . .     . . .       . . .    |
| . . .     3 3 3     . ● .       . . .    |
|                                           |
| Lift clear of low attacks.                |
| Upgrade: base energy cost becomes 2.      |
+-------------------------------------------+
```

Suggested symbol language: attack = red numbers, defense = blue numbers, affinity = hollow circle, immediate output = solid circle, persistent output = underlined solid circle. Always retain labels and symbol distinctions; color is supplementary. If both output kinds occur on one cell, show two symbols or an explicit combined icon. A card's right edge contains the outgoing synergy grid. On a physical table, use one reusable nine-zone tracking strip for immediate synergy, another for persistent synergy and, when needed, one for synergy history. A browser can show these as overlays and calculate the cost of each card in hand.

## 5. Combat round

### 5.1 Setup and draw

1. At the start of an encounter, shuffle the player's current deck (including upgrades). Initialize the encounter opponent with its listed vitality. The player's current vitality persists from travel.
2. At combat start, regenerate energy (base 3) from zero, capped at the energy reserve (base maximum 4). At later rounds, add regenerated energy to unspent energy, capped at maximum. Reset attack, defense and round masks; reapply the current stance and active gear armor. First-round equipment synergy seeds persistent synergy and history only in round one.
3. Draw six cards plus any equipped hand-size bonuses. In the first round of each fight, put every stance card from the shuffled deck into the opening hand, including upgraded and duplicate copies, then fill any remaining slots from the draw pile. If there are more stances than the equipped hand-size limit, take all of them; later rounds use the equipped limit. If the draw pile runs out, shuffle the discard pile and continue drawing. Cards in the current hand or already played this round do not enter that reshuffle.
4. For solo prototype play, reveal the opponent's scripted attack and defense intent for this round (see §8).
5. Play cards from hand in any order, as long as the effective cost is affordable and any target rule is satisfied. Each card is played once; there are no interrupts or card-draw effects in v0.1. Choose a target at play time if required.
   In the browser, Undo reverses the last played card and restores the previous combat state; repeat until no cards have been played. Once the round is resolved, its choices cannot be undone.
6. When done, resolve both combatants' total attack and defense grids simultaneously. Then place all played and unplayed cards in the discard pile, except played stances, which remain outside the draw cycle for the rest of combat (only the latest stance is active). Repeat if the fight is not over.

You may voluntarily stop even with energy remaining. Unused energy carries into the next round up to the reserve limit after regeneration. Zero-cost cards remain playable at zero energy.

### 5.2 Synergy: the signature mechanic

Every technique belongs to one or more cells in the affinity grid. There are three types of output:

- **Immediate (non-underlined):** available only to the very next card played by that combatant, whether that card uses the bonus or not. Playing any card replaces the immediate mask with that card's immediate output. A card without such output clears it.
- **Persistent (underlined):** available to every subsequent card played by that combatant in the same round. Persistent masks accumulate as a union until the round ends.
- **Combat-long (stance):** the current stance offers one synergy square until replaced or the fight ends.

For a card with base cost `C`, affinity mask `F`, immediate mask `I` and persistent mask `P`:

```text
active = I ∪ P ∪ S  (S = combat-long stance synergy)
matched = F ∩ active
cost = max(0, C − count(matched))
```

One point of energy is saved for **each distinct overlapping square**, not simply one per matching card. If the same square is in immediate, persistent or combat-long masks, it still saves only one energy. A card cannot discount itself with its own output. Only stance synergy persists into the next round.

Examples:

- Jump prepares TL, TM and TR. High Chop has TM affinity, so its cost drops from 2 to 1.
- With active TL and TR, Crescent Kick (affinity TL TR, base cost 2) costs zero.
- Horse Form gives persistent ML and MR. A following Wide Attack costs zero; later lateral techniques in the same round also receive their applicable discounts.

Zero cost is deliberately allowed to reward fluent combinations. The normal six-card hand (plus equipped bonuses) provides a natural limit on the number of cards per round, even if all become free (an opening hand with more stances than the hand limit is the exception). If later expansions add drawing, card recovery or replay effects, infinite-loop prevention must be designed before adding those effects.

### 5.3 Synergy history (special targeting only)

The proposed kick example requires a way to refer to an earlier synergy even after its immediate discount has expired. For this purpose maintain a third mask, **synergy history H**, initially containing the active stance synergy, if any, and gear opening synergy in the first round. After each card resolves, add its immediate and persistent output squares to H; it records all output offered earlier in the current round, not just discounts actually taken. H never contributes to a cost discount. It is reset at round end, seeded by the committed stance synergy.

Cards with `target_rule=synergy_history` must choose one square already in H **before** playing the card. They cannot select a square from their own new output. If H is empty, they cannot be played. Their normal affinity is still used for cost calculation, independently of the target selected. This is a deliberate interpretation of the original example; another viable version would track only squares that were actually used for a discount.

Cards with `target_rule=choose_mask` choose exactly one square from their listed target mask. Ordinary fixed-grid cards do not choose a target. No other target-selection mechanics are necessary for v0.1.

### 5.4 Resolution order for a single card

```text
1. Check target availability, choose target if required.
2. Calculate effective cost from incoming affinity and active masks.
3. Verify energy and deduct effective cost.
4. Add the card's fixed attack and defense values to your round grids.
5. If it has a target rule, add its target amount to the chosen attack square.
6. Replace I with the card's immediate mask.
7. Union the card's persistent mask into P.
8. Union both output masks into H.
9. If a stance, activate its combat-long masks and add its synergy to H.
```

Grid values add normally across played cards, including multiple strikes or blocks in the same square. A successful defense does not consume energy or get individually assigned to attacks; it is a total per-zone value for the round. All attack and defense values reset next round. Parry is initially a proactive defensive card, not an interrupt or a separate opposed check.

### 5.5 Combat-long stances and damage

Former stance cards are now **forms**: they still offer round-long transitions but are ordinary recyclable cards. Eleven stance designs establish a sustained position. Each grants exactly one combat-long synergy square and marked +1 attack and/or +1 defense locations. Four hybrid stances cover the four corners. Add +1 defense to each marked defense square only if at least one technique provides positive base defense there. Armor alone never activates this bonus. Add +1 attack to a marked attack square only if its base cumulative attack is already positive; the stance itself cannot hit. A bonus is applied once per zone per round, not once per technique. Only one stance can be active. A new stance immediately replaces all previous stance bonuses and synergy. Earlier synergy remains in history for this round. Replaced cards remain exhausted until the next combat. All effects begin in the round the stance is played. Undo removes that stance's effects until the play is committed at End round. All stance cards are guaranteed in the opening hand. Played stance cards are removed from the combat draw/discard cycle, while unplayed stance cards recycle normally. At the next fight the full deck is shuffled again, and all stance effects reset. A stance upgrade extends its bonus mask.

For each side, compute effective attack and defense totals with these bonuses before calculating damage:

For each cell `s`:

```text
incoming_to_player[s] = max(0, enemy_attack[s] − player_defense[s])
incoming_to_enemy[s]  = max(0, player_attack[s] − enemy_defense[s])
```

Sum the nine cell results separately for each side. Both lose the resulting vitality simultaneously. Excess defense in a cell does not protect another cell, carry over to next round or generate healing. A player who attacks the wrong line may inflict no damage despite having spent energy.

## 6. Worked example: Jump → High Chop → Somersault Kick

This sequence now works with a four-energy reserve. Somersault Kick is a learnable common card, not part of the starting deck.

| Card | Base cost | Active matches | Paid | Energy left | Result |
|---|---:|---|---:|---:|---|
| Jump | 3 | none | 3 | 1 | Defense 3 in BL/BM/BR; immediate TL/TM/TR |
| High Chop | 2 | TM | 1 | 0 | Attack 4 in TM; immediate BM |
| Somersault Kick | 1 | BM | 0 | 0 | Choose TM from history, attack 1 there; defense 1 everywhere |

High Chop now gives BM, making Somersault Kick free. The kick still targets TM because Jump previously put TM into synergy history. Jump’s immediate synergy does not carry through High Chop.

Final round grids:

```text
Player attack     Player defense
 0  5  0           1  1  1
 0  0  0           1  1  1
 0  0  0           4  4  4
```

Suppose the opponent attacks TM for 3, MR for 4 and BM for 5, and has defense 2 in TM only. The player suffers `(3−1) + (4−1) + (5−4) = 6` damage. The opponent suffers `5−2 = 3` damage. The two outcomes are simultaneous.

Persistent example with a five-energy reserve: Horse Form (2 energy) produces persistent ML/MR. Wide Attack (base 2) then costs 0 because both cells overlap. Double Palm (base 2) also costs 0: Wide Attack's immediate BM output did not erase Horse Form's persistent effect. There are still 3 energy, but at most three cards remain in the base six-card hand. This is the kind of sequence worth building a deck around.

## 7. Technique catalog and progression

`ability.csv` contains 167 designs: 12 starter designs, 70 common, 55 uncommon and 30 rare. The starter deck contains one copy of each of these techniques:

| Card | Base energy |
|---|---:|
| Left Gate Guard | 1 |
| Right Gate Guard | 1 |
| Centerline Guard | 2 |
| Checking Palm | 1 |
| Left Cross Punch | 2 |
| Right Cross Punch | 2 |
| Low Block | 1 |
| High Block | 1 |
| High Chop | 2 |
| Wide Attack | 2 |
| Low Sweep | 2 |
| Jump | 3 |

Every starter gives synergy that another starter can use. When a starter gives multiple zones, each can feed a distinct follow-up card; all nine zones occur in both affinities and outgoing synergy, and all starters are connected through chains. For example, Checking Palm → Centerline Guard → High Chop costs 1 + 1 + 1 energy. Basic Guard, Parry and Straight Punch are now common cards; existing saved decks retain them. Duck (3 energy, TM affinity) mirrors Jump: defense 3 in TL/TM/TR and immediate synergy BL/BM/BR.

The other 155 techniques are learnable through travel or shops. Categories are descriptive except for combat-long stances. They support future design and browser filtering.

| Category | Purpose | Example |
|---|---|---|
| Strike | Convert energy or setup into damage | One-Inch Punch, Sweeping Dragon Tail |
| Guard | Block a narrow or wide set of zones | Iron Gate, Diamond Guard |
| Movement | Avoid one attack line, prepare another | Duck, Circle Step |
| Form | Create round-long transitions, usually with modest defense | Horse Form, Still Water |
| Stance | Establish combat-long synergy and grid bonuses | Rooted Horse Stance, Tiger Prowl Stance |
| Setup | Sacrifice immediate damage for future efficiency | Feint High, Open the Gate |
| Hybrid | Combine offense and defense | Brush Knee, Returning Tide |

Potential builds emerge from affinities rather than fixed character classes:

- **Crane / aerial:** Jump, Crane Form, Crane Beak, High Chop, White Crane Spreads Wings, Phoenix Descends. Upper-line transitions and protection from low strikes.
- **Tiger / lateral pressure:** Horse Form, Tiger Crouch, Wide Attack, Double Palm, Tiger Claw, Twin Dragons. Multi-affinity cards exploit two simultaneous discounts.
- **Dragon / centerline:** Dragon Coils, Straight Punch, Dragon Palm, One-Inch Punch, Nine Gates Palm. Central and vertical chains, concentrated damage.
- **Water / counter:** Water Flow, Cloud Hands, Returning Tide, Seamless Counter. Defense and flexible counterpressure in the same round.
- **Footwork / sweeping:** Cat Form, Lotus Step, Low Sweep, Low Round Kick, Scissor Sweep. Low-line control and transitions.

These names are suggested archetypes, not card restrictions. Any learned technique can be mixed into the deck. Common and uncommon cards should remain desirable even after rare cards become available.

### Learning, upgrading and forgetting

- `learn:rarity:3` means offer three distinct randomly selected designs: rare = one rare, one uncommon, one common; uncommon = one uncommon, two common; common = three common. Choose one to add, or decline all. A shorter offer fills the highest tier first, then lower tiers. Return unchosen designs to the pool. Starter designs are not offered unless a future event explicitly names one. The pool is a catalog, not a depleted run-wide deck.
- `learn_named:id` offers the specified card, which may be accepted or declined. Multiple copies of a technique are legal. Physical games need duplicate copies, sleeves with paper inserts, or a technique reference card plus numbered proxy tokens. Each copy is independently upgradeable.
- `upgrade:1` lets the player select one not-yet-upgraded card instance in their deck. Apply its listed upgrade once; the original card ID and rarity stay unchanged. Upgrades can be declined and never stack on the same copy.
- `remove:1` lets the player permanently remove one owned card instance, as long as the deck remains at least eight cards. This includes starter cards. Removal is optional.
- Acquired, removed and upgraded cards take effect before the next fight. There is no mid-combat deck editing.

The CSV encodes only one upgrade per design to limit printed rules overhead. An upgraded attack or defense may exceed 9 in a cell; base grid digits are single-digit values, not a cap on runtime or upgraded values.

## 8. Opponents and fight outcomes

All 55 combat encounters contain scripted sequences using actual technique IDs, including the same energy and synergy rules as the player. This avoids needing a separate enemy rules system or a full second deck in the first prototype.

At combat start, begin with the first listed pattern from the encounter's `opponent_patterns`. Advance cyclically through its listed patterns each round, wrapping to the start. A pattern is the complete enemy turn. The enemy has its own listed energy budget: five for Chapter 1, seven for Chapter 2, eight for Chapter 3 and eight for final bosses; shared encounters retain their listed budgets. It plays its listed techniques in order, without drawing a hand. All listed patterns are legal and fit the energy budget. Chapter 2 patterns include one upgraded attacking technique; Chapter 3 patterns include two. They also use longer sequences, spending at least five and six energy respectively. A trailing + on a card ID applies its normal refinement before calculating its cost and effects. Early, shared and final patterns remain unchanged. Patterns do not use combat-long stances.

**Default solo intent:** reveal the chosen pattern and compute its final attack and defense totals before the player's turn. This deliberately resembles telegraphed intent in a deckbuilder, avoids hidden bookkeeping in a physical game and is suitable for testing combat arithmetic. A future difficulty mode could reveal only the dominant attack row, only the opening technique, or hide the entire pattern. The browser can support these modes without changing the technique data.

For a target-selecting scripted card, `@TM` (for example) names its chosen attack square. Where the suffix is omitted, select the first legal square in TL-to-BR order. The selection never changes the card's affinity. In multiplayer or RPG play, a human opponent chooses their own cards and targets instead.

### Victory, defeat and ties

- If only the opponent reaches zero vitality, the player wins.
- If only the player reaches zero, the player loses.
- If both reach zero in the same round, this is a draw, resolved using the encounter's non-win/loss effects in v0.1.
- In nonlethal combat (including final challenges), if neither reaches zero by the listed round limit, compare vitality damage received as a proportion of each character's maximum vitality during that encounter (do not include vitality already missing before the fight, but do count actual damage later healed by gear). The side that inflicted the larger proportion wins; an exact tie is a non-win for the player. This keeps sparring bounded and discourages endless blocking.
- Apply `win_or_a_effects` after a win; otherwise apply `loss_effects`. Gold is never negative. Face is clamped to 0–10. If a loss leaves the player at zero vitality, restore them to 6 vitality before applying encounter effects: they were defeated, not killed. If they survived a timed defeat, keep their actual remaining vitality. Do not grant automatic healing for victory.
- The final challenge ends the run whether won or lost. All three final masters have 40–44 vitality and eight rounds; victory is by knockout with the player still standing, or by the ordinary duel proportional-damage comparison if both survive the round limit. Lethal fights are normally knockout-only; a surviving timeout is a defeat unless the encounter is marked `opponent_yields` and the player inflicted strictly greater proportional damage. This counts as a full victory by enemy surrender. The player still dies at zero vitality. A regular defeat does not end the journey. A harsh optional mode may later add permadeath or injuries.

The base player maximum vitality is 20, increased by equipped gear; each opponent uses its own listed vitality as its maximum. Damage comparison at the round limit uses actual cumulative vitality lost (clamped to the amount available), not overkill or net vitality after gear healing. All combatants begin with no existing attack, defense, synergy or energy carryover.

## 9. The road and the encounter deck

The travel deck is completely separate from the player's technique deck. There are four independent travel decks, plus a separate final challenge selection.

| Deck | Encounters | Fights |
|---|---:|---:|
| Chapter 1 | 23 | 12 |
| Chapter 2 | 24 | 14 |
| Chapter 3 | 26 | 16 |
| Shared (any regular chapter) | 15 | 2 |
| Final challengers | 3 | 3 |

1. Shuffle Chapter 1 and shared decks independently. For each regular travel step, draw three chapter cards with 65% probability, or two chapter cards and one shared card with 35% probability (e.g. use a d20: 1–7 means the latter). If a source exhausts its draw pile, shuffle only its unchosen discard pile and continue. If both are exhausted, draw from the other source. Reveal all three choices, then choose and resolve one. Retire the chosen encounter; return unchosen cards to their own discard piles.
2. After sixteen encounters, advance to the next chapter. Discard the old chapter deck, keep the shared deck and its discard pile, and shuffle the next chapter deck. Completed shared encounters never return. Recover vitality between encounters only from equipped travel-healing items; recover 4 at chapter transitions, capped at 20.
3. After Chapter 3, reveal the three final masters and choose one. They are free, unrestricted eight-round duels. The journey has 49 resolved steps.

**Forced challenges.** When an offered card has a forced Face or gold requirement that matches the player's current resources, it becomes mandatory. Watch or patrol challenges trigger at Face 0–3; Roadside Bounty Hunters challenge famous fighters at Face 7–10; Red Lantern Ambush, Black Banner Gang and Wayside Robbers trigger at 8 or more gold; Rain on the Stone Road triggers at 11 or more gold. If more than one offered card is forced, choose only between those. Other roads and passing are disabled. Outside the forced resource thresholds these fights may be selected normally. The primary fight is always free. At Face 0–3, the four authority challenges also offer a 3-gold bribe which costs 1 Face (clamped at 0), restores 1 vitality, earns 2 victory points and skips combat. At Face 0–6 with 0–2 gold, the four conditional bandit encounters offer a free meal which heals 2 vitality up to the current maximum and earns 1 victory point. Both alternatives resolve the encounter immediately and do not grant combat rewards or count as fights. A meal is not available when another offered encounter is forced. A balanced reputation and spending excess gold reduce the risk without preventing voluntary fights.

For training, events and rest encounters choose action A or B on the card; for combat choose to enter and pay the fee if listed, then win or lose. Shops use the shop procedure below, or their listed alternative action. Entry fees must be affordable and are paid upfront, not returned on loss. If no revealed destination has an affordable legal action satisfying Face requirements, take a free uneventful travel step, recycle the unchosen offers and count it as one encounter resolved. This is a safety valve against a stalled journey.

Examples:

| Encounter | Choice / situation | Consequence |
|---|---|---|
| Village Sparring Ring | Win a friendly duel | +1 Face; offer three common techniques |
| Roadside Cutpurse | Confront a thief | Win +7 gold and heal 1; lose up to 6 gold |
| A Quiet Dojo | Pay 3 gold | Upgrade a technique; free alternative earns Face |
| An Overgrown Shrine | Clear the shrine or reflect | +2 Face or remove a technique |
| The Wandering Performer | Learn the flourish or perform | Somersault Kick or +3 gold and +1 Face |
| The Forgotten Master | Pay 7 gold or demonstrate basics | Offer three rare techniques or upgrade a card |
| The Keeper of Still Water | Choose a final challenge | Fight a master of yielding defense and counters |

### Face, honor and money

Start with a single **Face** track: public reputation, credibility and recognition by other martial artists. It is not a moral alignment score. Losing a friendly duel may cost Face without making the character dishonorable. Returning a lost purse can improve reputation, while keeping it earns gold and may harm Face.

Ordinary duel and lethal victories award +1 Face, including victories over bandits and voluntary gear wagers. The three final masters award +3 Face. In the four official authority challenges, taking loot does not award base Face; sparing the guards grants +1 Face instead. Practice retains its individual rewards. Victory Face is applied before optional technique rewards; existing bonus objectives may grant additional Face.

Face is capped at 10 and cannot be spent. At Face 6 or higher, receive a one-gold discount on each shop purchase or service (minimum price 1). Low Face has no extra shop surcharge. Face 0 does not end the run. This makes sparring and social events useful without imposing another resource economy.

**Face requirements (v0.2.3).** Individual A and B options may require an inclusive minimum and/or maximum Face. Show locked options and their requirements rather than hiding them. The player may pick another legal option or road; if none are legal and affordable, continue uneventfully. Some techniques have Face requirements at acquisition (reward or purchase), including named offers. Once a technique is owned, it remains playable, upgradeable and removable at any Face. Do not check these requirements during combat or undo. Technique offers may include locked cards so players can inspect what different reputations unlock; learning is optional. Six of 163 techniques have such requirements:

| Technique | Face to learn |
|---|---:|
| Poised Salute | 5+ |
| Presence of the Master | 7+ |
| Imperial Dragon Palm | 9+ |
| Desperate Counter | 0–3 |
| Fallen Phoenix | 0–2 |
| Beggar’s Last Stand | 0–1 |

**Open decision:** if roleplaying and ethical consequences become central, split Face (what others think of you) from Honor (integrity, obligations and personal conduct). A dishonorable victor and an honorable defeated student should then be mechanically distinguishable. Do not split these tracks until there are enough encounters where their difference matters.

Gold buys learning, upgrades, deck thinning and recovery. It is gained from encounters or performances and lost through theft, fees and purchases. Gold never falls below zero. All gold values are abstract; no historical currency is implied.

### Shops

A shop action opens a menu. Draw three distinct technique offers according to its profile; offers are sampled from the technique catalog with the specified rarity counts. Each named offer is purchasable once per visit. Each listed service is also usable at most once per visit. A player can buy multiple items if affordable, or leave without buying. No stock rerolls in v0.1.

| Profile | Technique offers | Available services |
|---|---|---|
| `roadside` | 2 common, 1 uncommon | Upgrade, remove, heal |
| `town` | 1 common, 2 uncommon | Upgrade, remove, heal |
| `capital` | 1 uncommon, 2 rare | Upgrade, remove, heal |

| Purchase | Gold |
|---|---:|
| Common technique | 4 |
| Uncommon technique | 7 |
| Rare technique | 10 |
| Upgrade one card | 5 |
| Remove one card (min deck 8) | 5 |
| Heal 6 vitality | 4 |

Face discount applies to the purchase prices, not non-shop fees. Do not charge for unavailable services (no eligible upgrades/removals, or already at full vitality). Named alternative actions on a shop encounter replace the whole visit and cannot be taken after shopping.

## 10. File formats and engine contract

The files are UTF-8, comma-separated, with a single header line. Use a proper CSV parser rather than splitting on commas; descriptive text may contain commas and is quoted as needed. Empty fields mean not applicable. All IDs use stable lower-case snake_case. No external dependencies are required to read the files. A browser importer should convert numeric fields to integers and retain blank fields as null or empty strings.

### `ability.csv` (167 rows of card designs)

| Column | Meaning |
|---|---|
| `id`, `name` | Stable key and display name |
| `category` | `strike`, `guard`, `movement`, `form`, `stance`, `setup`, `hybrid` |
| `tags` | One or more unique space-separated thematic tags: `aerial arm balance body counter evasion feint fist flow footwork grapple guard hand-form kick palm power precision sweep`. Kick includes knee strikes; hand-form includes claws, chops and other shaped-hand techniques. Tags are independent of category. |
| `rarity` | `starter`, `common`, `uncommon`, `rare` |
| `starter_copies` | Number of copies initially in player deck (zero otherwise) |
| `cost` | Base energy (1–5) |
| `affinity` | Nonempty space-separated zone codes |
| `next_synergy` | Immediate output mask; blank if none |
| `round_synergy` | Persistent/underlined output mask; blank if none |
| `attack_grid`, `defense_grid` | Three slash-separated strings of three digits; e.g. `030/000/000` = 3 in TM only |
| `target_rule` | `fixed`, `choose_mask`, or `synergy_history` |
| `target_mask` | Allowed squares for `choose_mask`; blank otherwise |
| `target_amount` | Additional attack placed on selected square; 0 for fixed |
| `upgrade_kind` | `attack`, `defense`, `cost`, `target_amount`, `next`, `round`, `stance_attack`, or `stance_defense` |
| `upgrade_cell` | Square for attack/defense upgrade |
| `upgrade_amount` | Signed integer delta for attack, defense, cost, or target_amount |
| `upgrade_mask` | Zone mask to union into the specified synergy output on upgrade |
| `inspiration`, `flavor` | Thematic labels and descriptive copy; not mechanical instructions |
| `stance_synergy`, `stance_attack`, `stance_defense` | Combat-long masks for stances only; one synergy zone and attack and/or defense bonus masks |
| `min_face`, `max_face` | Optional inclusive Face bounds for acquisition only; blank = unrestricted |

For `fixed`, all attack values come from `attack_grid`. For other target rules the current dataset has an all-zero fixed attack grid and the dynamic amount supplies the attack. The target amount adds to the chosen zone; it is not spread across the eligible mask. To apply an upgrade, copy the base record into a card instance, modify the appropriate field and mark the instance as upgraded. `upgrade_cell` and `upgrade_mask` are blank when irrelevant. Display synergy from data, not by interpreting the flavor text.

### Equipment — `item.csv`

Five equipment slots are available, each with one active item. Boots protect BM;
pants BL/BR; gloves ML/MR; chest MM and optionally TL/TR; helmet TM.
Ordinary armor adds its printed defense while intact. On resolution, if actual
damage remains in a covered square after subtracting all defense (including armor),
mark that square spent. It grants no armor in subsequent rounds of this combat.
The other square(s) on that item remain intact. Rare renewing armor ignores wear.
All armor refreshes at the start of a new combat. Armor never generates attack.

Equipment is unique by ID. Acquiring an item fills an empty slot automatically;
otherwise it joins the owned inventory. Equipment can be replaced between
combats only. A spent stance or armor cannot be restored by changing equipment
during combat. Shop stock has exactly one random unowned item unless the player
owns every design. More advanced shops are biased toward higher rarities.
Gift events specify their reward via `item:id` and require a victory or a real
gold/Face cost; Face-cost choices require enough Face to pay the full cost.

| Field | Meaning |
|---|---|
| `id, name, slot, rarity, price` | Stable ID, label, allowed slot, rarity, base gold price |
| `armor_grid` | Defense contribution, using the familiar 3×3 grid |
| `armor_mode` | `wear` (per-zone exhaustion after damage), `renew` (no exhaustion) |
| `max_energy` | Additional energy reserve (+0 or +1) |
| `regen_energy` | Additional energy regenerated each round (+0 or +1) |
| `hand_size` | Additional cards drawn each round (+0 or +1); cannot be combined with energy modifiers on the same item |
| `travel_heal` | Vitality restored on travel, capped at equipped maximum |
| `round_heal` | Vitality restored at the start of every combat round, including round one, capped at equipped maximum |
| `opening_synergy` | Up to one zone of persistent first-round synergy; maximum five distinct zones across all slots |
| `description` | Player-facing description |

Energy equation: every round starts at min(maximum energy, previously
unspent energy + regeneration). The previously unspent value is zero in
the opening round.
Equipment energy and hand-size modifiers remain active even after the item's armor wears out. Traveller's Satchel Boots, Practice Trousers and Flowing Form Wraps each provide +1 hand size; with all three equipped, draw nine cards.
The catalogue contains 37 designs (10 common, 11 uncommon, 11 rare ordinary and 5 cursed). Each of the nine zones has a regular opening-synergy option and can individually reach 2 base armor without curses.
Opening synergy does not persist into round two. At Face 6+ the normal shop
discount applies to items as well. No item changes the enemy's energy budget.

### `travel.csv` (122 rows of encounters)

| Column | Meaning |
|---|---|
| `id`, `chapter`, `name` | Stable key; `1`, `2`, `3`, `common` or `final`; display name |
| `kind` | `combat`, `training`, `event`, `rest`, `shop` |
| `description` | Narrative premise |
| `option_a_label`, `option_a_cost` | Primary action and upfront gold cost |
| `opponent`, `vitality`, `round_limit` | Combatant name, maximum/starting vitality, round cap |
| `enemy_energy`, `knockout_only` | Independent energy budget, default 5; true requires a knockout for victory |
| `opponent_yields` | Optional true for a lethal encounter (without explicit knockout-only flag): if both fighters survive the round limit and the player leads on proportional damage, the opponent surrenders; normal victory rewards apply. |
| `forced_min_face`, `forced_max_face` | Optional inclusive Face bounds that make an offered combat card mandatory |
| `forced_min_gold` | Optional inclusive minimum gold that makes the offered combat card mandatory, independent of Face |
| `opponent_patterns` | Semicolon-delimited alternative turns; `>` separates ordered card IDs; optional `+` refines a card; optional `@ZONE` supplies target |
| `win_or_a_effects` | Effects on combat victory, or primary action effects for noncombat |
| `loss_effects` | Combat non-win effects, blank for noncombat |
| `option_b_label`, `option_b_cost`, `option_b_effects` | Alternative noncombat action (blank label means no B option) |
| `option_b_description` | Optional narrative for the second choice, displayed on the card and in the outcome |
| `option_a_min_face`, `option_a_max_face`, `option_b_min_face`, `option_b_max_face` | Optional inclusive Face bounds for each choice; blank = unrestricted |
| `option_b_max_gold` | Optional inclusive maximum gold before selecting option B (in addition to its upfront cost); blank = unrestricted |

Example pattern: `jump+>high_chop+>somersault_kick+@TM`.

Effects are semicolon-separated and applied in listed order. Each token has colon-separated fields:

| Token | Behavior |
|---|---|
| `gold:5` / `gold:-4` | Add or subtract gold; floor at zero |
| `face:2` / `face:-1` | Adjust Face, clamp 0–10 |
| `heal:6` | Restore up to 6 vitality, capped at maximum |
| `injury:1` | Lose up to 1 vitality outside combat, never below 1 for a living player |
| `learn:common:3` | Choose up to one card from three distinct common offers |
| `learn:common:3:footwork\|kick\|sweep` | Only offer designs with **any** of the listed tags (OR), preserving the standard rarity mix and current Face eligibility |
| `learn:common:2:stance` | Choose one of two common stances; the stance tag is reserved for the stance category |
| `learn:uncommon:2:stance` / `learn:rare:2:stance` | One uncommon and one common / one rare and one uncommon stance |
| `replace:uncommon:3:counter` | Themed learning plus the usual optional removal after accepting a new technique |
| `learn_named:somersault_kick` | Offer the exact design ID |
| `upgrade:1` | Offer one eligible card upgrade |
| `remove:1` | Offer one card removal, respecting minimum deck size |
| `shop:roadside` | Open the shop menu for that profile, including one random item |
| `item:focus_wraps` | Receive the specified unique equipment design |

Tagged learning effects require sufficient matching, Face-eligible designs in each requested rarity at every Face value (0–10). Catalogue startup rejects unknown/duplicate tags and undersized pools, rather than substituting unrelated techniques or inflating rarity. Untagged, named and existing category-specific rewards continue to work. Tags never change combat rules, energy or synergy.

Empty effect string = no effect. Learning, upgrading and removal are optional; gold, Face and vitality adjustments apply automatically. The current file only uses one upgrade/removal per effect, but the numeric field allows extension. If an upgrade or removal is impossible, skip that effect without compensation (except shops, which never charge for unavailable services). The travel fee and effects are separate; do not deduct an entry cost twice.

### Minimal state model

```text
RunState:
  chapter, travel_step, gold, face, vitality, max_vitality
  deck: list of {instance_id, ability_id, upgraded}
  chapter_length, chapter_draw_pile, chapter_discard_pile, shared_draw_pile, shared_discard_pile, encounter_log

CombatantState:
  vitality, max_vitality, energy
  attack[9], defense[9]
  immediate_mask, persistent_mask, history_mask, stance_synergy_mask
  stance_attack_mask, stance_defense_mask, committed_stance_cards
  draw_pile, hand, played_this_round, discard_pile

CombatState:
  round, encounter_id, current_enemy_pattern_index
  player, opponent, start_vitalities
```

Masks can be stored as nine-bit integers in a browser, with bit 0 = TL and bit 8 = BR. Use integer arrays for grid values; never concatenate digits to compute damage. The opponent does not need the player's draw-pile fields in solo scripted mode. Track separate card instance IDs so two copies of one design can have different upgrade states. A deterministic random seed is useful for browser tests, reproducible journeys and encounter offers.

## 11. Physical, browser and RPG versions

### Physical prototype

Print the 12 starter card instances, or sleeve paper proxies. Make a common, uncommon and rare reference/offer deck, plus separate travel decks for each chapter and a shared travel deck. To own duplicate techniques, use additional printed copies or proxy cards. Use small tokens or pencil marks for energy, Face, gold and vitality. Print reusable attack and defense grids for both sides and synergy trackers for the player. Nine-cell masks can be recorded with transparent counters or dry-erase marks. Opponent pattern lists can be printed on travel card backs or a lookup sheet. Always start with the first listed enemy pattern. Use five equipment slots and a wear-out marker per armor zone if playing with gear; no miniatures or movement board is required.

### Browser version

Display hand, draw/discard counts, health, energy, enemy intent, both cumulative combat grids and the three synergy masks. Before card play, calculate effective cost and highlight matched squares. Clearly distinguish history-only target eligibility from active cost discounts. Let users inspect cumulative attack/defense and prospective damage. Provide an explicit End Round button, a repeatable Undo button for uncommitted plays, and select a target for dynamic techniques. A local single-player implementation can start with plain JavaScript/TypeScript and CSV parsing; multiplayer can come later. Do not use the user's current browser as the only source of saved progress if persistence is added.

### Tabletop RPG version

Use the same technique and combat data as a modular martial-combat subsystem. The deck represents trained techniques from character advancement, while ordinary roleplaying controls travel and social encounters. The GM can replace scripted enemy patterns with enemy hands or a human-controlled sequence. For two human combatants, default to hidden simultaneous planning: independently commit ordered card sequences and dynamic targets, verify energy and then reveal together. No reaction interrupts are supported yet. A physical screen or a browser commit/reveal interface is sufficient. RPG initiative, multiple combatants, range, armor, injury, weapons, magical effects and how skill ranks modify techniques require further design; they are not assumed to work under the solo rules.

## 12. Balance questions and next playtest

The CSVs were structurally validated: IDs are unique, all named technique references exist, every affinity and synergy mask uses legal cells, and scripted opponent sequences fit their individual energy budgets with legal targeting. This is a design prototype, not a demonstrated balanced game. The previous one-million-hand baseline exercised the old energy and stance rules; full equipment-era journey balance still needs playtesting.

| Risk | What to test | Possible tuning lever (not yet enabled) |
|---|---|---|
| Low Sweep and other wide attacks overwhelm concentrated strikes | Damage per energy against varied guards | Reduce wide values; improve concentrated attack payoffs |
| Persistent multi-zone discounts create automatic free turns | Average effective energy cost, free cards/round | Reduce output masks or increase stance cost |
| Broad defense plus visible intent trivializes fights | Win rate and vitality lost with full information | Reduce guard values or reveal partial intent only |
| Early defense-heavy hands cannot win within round limits | Frequency of hands without adequate attack | Adjust starter copies, starting draw or round cap |
| Six-card hand plus equipment may still make stance discounts too powerful or too reliable | How often a stance has enough followers | Increase stance defense or change starting deck mix |
| Deck thinning dominates learning | Win rate at deck sizes 8–20 | Raise removal price or limit frequency |
| Too much travel avoidance leads to easy or boring progression | Fight frequency across three-choice runs | Add chapter gate challenge or reward better combat |
| Face and gold are too easy to accumulate or too punishing to lose | Gold at shops, Face at final challenge | Change fees, rewards, shop discount threshold |
| Final opponents are too predictable or overwhelming | Final-win rate and chosen opponent | Vary scripts, vitality and telegraph precision |

First playtest with the 12 starter cards against Village Sparring Ring and Bridge Toll Bully. Then add Somersault Kick, Horse Form, Double Palm and one rare technique to test persistent versus immediate transitions. Test the grid and discount arithmetic separately before tuning vitality and damage. Record round counts, energy spent, free cards played, average damage dealt/received and how often a drawn card cannot be used. After that, run complete journeys with all 110 encounters and evaluate the economy, the new energy curve and gear acquisition.

### Decisions intentionally left open

- Whether Face and Honor should eventually be separate tracks.
- Whether a persistent square can stack with an immediate symbol on the same square (currently no).
- Whether history should mean all previously offered synergy or only actually matched synergy (currently all offered).
- Whether zero-cost cards, exact public enemy intent and simultaneous resolution are the best defaults.
- Whether progress should include a compulsory chapter challenge or other form of boss gate before the final.
- Whether repeated duels should inflict injuries beyond vitality, and whether there should be a harsher defeat mode.
- Whether the starter cards should use a fixed deck or allow a choice of starting martial school.
- Weapons, distinct player characters, multiplayer, and RPG-specific mechanics are deferred.

The aim for the next revision is not more content, but finding which of these decisions make the sequencing system tactically interesting while keeping a physical turn fast and intuitive.


### Synergy incidence and balance

The collection overview counts each card once per affinity zone (Synergies used)
and once per zone in the union of its immediate, all-round and combat-long
outputs (Synergies given). History is not an independent output and equipment
is excluded. Deck counts include every copy and its refinement; the Techniques
page counts every base design once. These counts are independent of filters and
describe possible combinations, not the frequency of actual discounts in play.

Run `python3 tests/catalog_balance.py` to reproduce the catalogue analysis and
independently evaluate the strength of every enemy pattern.

The v0.3.8 expansion adds 30 designs (17 common, 10 uncommon, 3 rare).
All existing technique definitions, starter deck, gear, travel and fixed enemy
patterns remain unchanged. The additions emphasize higher and lower affinities,
middle-center outgoing synergy, and both low corners' outgoing synergy.
Most new outputs are immediate; the Left and Right Side Weave techniques
grant a single all-round middle-center zone. Rare finishers have broad
affinities but limited or no outgoing synergy. Their base energy costs remain
high enough to reward preparation rather than encouraging indiscriminate play.

| Row | Previous affinity (127 designs) | Previous outgoing | New affinity (157 designs) | New outgoing |
|---|---|---|---|---|
| High | 8 / 28 / 8 | 15 / 43 / 13 | 17 / 44 / 17 | 17 / 44 / 17 |
| Middle | 26 / 42 / 26 | 29 / 30 / 29 | 31 / 43 / 31 | 31 / 43 / 31 |
| Low | 9 / 37 / 9 | 8 / 43 / 9 | 15 / 45 / 15 | 15 / 45 / 15 |

This is unweighted catalogue incidence, not live play frequency, rarity-weighted
availability or upgraded-deck balance. In particular, old upgrades that add
outgoing synergy can still shift the distribution. The increased number of
designs changes which random techniques seed-based shop and learning offers
contain, not their rarity-slot rules.

Example: with 4 energy, Jump costs 3 and supplies TL/TM/TR. Left Ridge Hand
uses TL and TM, so it costs 0, attacks TL for 4 and offers MM. Straight Punch
then costs 1 and attacks MM for 5. Duck similarly allows Foot Hook to cost
0, opening ML for a free Reverse Punch. These give players additional
opportunities to specialize in new sequences.


## v0.3.22: Victory points and maximum vitality

A resolved travel encounter or draw earns 1 point, a victory earns 3, a defeat
earns 0, and a final victory earns 150 (at least half the maximum journey score
of 294). Card plays, Undo, and shop services earn no separate points.
The server records the encounter name, result and point value in chronological
order on the public top-100 leaderboard, once per finished journey with three
ASCII initials. No separate player identity or supplied score is trusted.

Maximum vitality bonuses are +2 common, +4 uncommon or +6 rare. They stack
across equipped slots, increase the healing cap and do not heal by themselves.
Replacing an item clamps current vitality to the new cap. The timeout comparison
uses the equipped maximum. Five equipment items grant +1 hand size, without
an energy bonus. No changes to enemy patterns or Face effects this release.


### Ranked play and security (v0.3.23)

The regular game is ranked when the server selects randomness without a
user-specified seed. Custom seeds provide reproducible unranked practice.
Existing pre-v0.3.23 journeys and scores are labelled legacy. The rules,
scoring weights, rewards, combat decisions and Undo are unchanged. Neither
future draw order nor private random state is included in browser responses.
The server validates actions and maintains a structured journal of attempts
and visible outcomes for later score investigations. Legitimate automated
play is not prohibited or detected.


### Campaign consequences (v0.4.0)

Encounter choices now show 1–3 victory points in laurel symbols. Practice
bouts restore at least entry vitality, preserving net round healing above entry; duels retain damage with bounded knockout
recovery; lethal fights end the journey at zero vitality. Surrender is available only after the first round has been resolved, requires
and consumes 2 Face and earns zero points. Four guard fights offer a
post-victory mercy choice: spare for Face and higher points or take loot.
Optional combat objectives award one point up to the three-point cap, otherwise Face. If a no-rare objective is offered to a deck without any rare techniques, it instead requires victory within three rounds. The same effective objective is used in road previews and combat. A global flawless victory grants one additional point without that cap, including either mercy decision and the final challenge. Check cumulative damage including damage later healed; a draw, defeat, surrender or noncombat action cannot earn a flawless victory bonus. The final victory awards 150 base points (151 if flawless). Low-Face recovery roads, specialist
training from Chapters 2–3, gear selling/technique exchanges/refinement and public
end-of-journey statistics expand the campaign. Existing ranked results
are archived as legacy under the new rules version.


### v0.4.3 scoring and forced challenges

The Lost Scroll awards one point for studying it or two for returning it.
Only ordinary wealth-seeking bandits switch to gold-based forced combat;
Roadside Bounty Hunters seek fame and retain the Face-based trigger.
The three former flawless objectives are removed because the bonus is
available for every victory. A regular encounter may now earn up to four
points; the present 48-encounter maximum before the boss is at most 143,
so the final victory still supplies at least half the maximum score.


### v0.4.4 — round healing and conditional stance defense

Round healing replaces victory healing: Crane Gloves grant +1, Phoenix
Robe +2, and the two stack across slots. Start every new round by healing
up to the equipped vitality maximum; never reapply for Undo or reload.
In practice, restore at least entry vitality at the end and keep any
net healing above entry vitality without doubling recovered injuries.
Use actual cumulative damage (entry HP + actual round healing − current
HP before recovery) for the timeout comparison and flawless bonus. The
combat summary reports actual healing separately. Existing mid-combat
saves resume the dealt round without retroactive healing.

Stance bonuses both require positive technique attack/defense in a
marked zone. For example, with a low-center defense stance and two
defensive moves providing 2 plus 1 defense, effective technique defense
is 4, plus any armor. With only armor there is no stance bonus.


### v0.4.33 — scoring by risk and sacrifice

The point economy should encourage actual combat and honorable choices,
rather than maximize safe, passive progress. Rest/healing without payment,
free shops, free instruction, and other harmless free actions normally
earn 1 point. Positive Face effects or a gold cost normally earn 2.
Existing notable exceptions reward returning the purse, mediating the
dispute, unpaid village service, restitution and particularly costly
master instruction or patronage (3), or a large Face sacrifice to obtain
equipment (2). Practice victories are 2, duels and lethal victories 3,
with the authority loot/mercy choices retaining the 2/3 split. The
optional objective cap and flawless victory bonus are unchanged.

The final victory reward is now 200 base points, more than the theoretical
maximum 192 pre-final points, and stored directly in the encounter data.
Ranked score version 2 separates the old score economy from the new one
while preserving historical entries, recorded points and complete stats.

## v0.4.56: common strike balance

Using the design rubric attack + 0.5 × defense + affinity + immediate synergy + 2 × persistent synergy − 2 × base energy, twenty weak common strikes gain one damage in their attack pattern. The six weakest one-energy strikes gain an additional immediate opening, and the six weakest two-energy strikes gain an additional affinity. All nine zones retain equal unweighted affinity and output incidence; no starter or higher-rarity technique changes. Crane Beak retains its low-cost flexible attack. Opponents use the same improved techniques, and all existing patterns remain legal. This scoring rubric is for balance analysis, not gameplay or ranked scoring.

### Cursed equipment

The optional `cursed` and `vulnerability_grid` item fields identify encounter-exclusive gear. Cursed items may have signed stat modifiers and stronger bonuses. A vulnerability is a flat extra damage amount once per zone when positive damage penetrates defense and armor, not an attack or a defense reduction. It lasts the entire combat while equipped. New curses enter inventory without auto-equipping; players may remove them between combats, and increasing maximum vitality never heals. `cursed_item:1` samples uniformly from unowned curses using the journey RNG, never the shop pool. The three forbidden roads deduct 2–3 Face (clamped at zero) without requiring any minimum Face, may trigger lethal ambushes rather than a fixed vitality loss, and always offer an unrestricted respectful alternative. If all curses have already been discovered the looting choice is unavailable.

Each chapter has one dedicated stance road in its shuffled chapter pool: a free cave-hermit lesson (+1 Face, +1 vitality), a 4-gold river lesson with a free observation alternative, and a chapter-three Bamboo Dancer duel. Each lesson offers exactly two distinct stances with the chapter's rarity mix. The usual optional choice and Face eligibility apply. These roads are not forced encounters.

### Cursed relic ambushes (v0.4.92)

Looting uses one random roll: 20% officials, 10% restless ghost, 70% undisturbed. Apply the existing Face cost immediately, but only award an undiscovered cursed item if undisturbed or victorious. No fixed vitality loss. The six chapter-scaled lethal ambush definitions are marked ambush_only and are not selectable travel cards. Ghost patterns contain only attacking techniques with zero defense. The resulting fight replaces the original event in the journey log. The normal victory and flawless-victory scoring rules apply.
