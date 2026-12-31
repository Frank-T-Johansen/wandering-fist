# Release notes

Complete version history, newest first. Detailed release notes are retained
from the original README where available; other entries use the English
summaries from [web/changelog.js](web/changelog.js). The notes describe
changes as they were released, not necessarily the current rules or behavior.

The game also presents this version history in all supported languages when
you click the version number in the footer.

Keep the README focused on current features. For every new release, add a
heading here and a matching summary to the in-game changelog. The changelog
regression checks that both lists contain the same versions in the same order.

## v0.4.94 — Equipped badge in reward previews

The currently worn item in an equipment reward comparison now shows the same Equipped badge as the equipment page, including refined gear.

## v0.4.93 — Cursed looting warnings

The Lonely Grave is described as seemingly unguarded; cursed looting rewards explicitly warn of the risk of discovery. All nine languages are updated.

## v0.4.92 — Risks of cursed relic looting

Looting a grave, forsaken shrine or forgotten battlefield now has mutually exclusive chances of 20% discovery by officials, 10% attack by a restless ghost, and 70% no ambush. Both fights are lethal, scale with the chapter and occupy the original encounter; ghosts use only attacks. The existing Face cost remains, the fixed vitality loss is removed, and the relic is awarded only if undisturbed or victorious. Risk text is shown on the travel and reference cards.

## v0.4.91 — Compact combat round icons

Cards drawn, vitality actually restored this round and energy regeneration now appear as localized equipment-style glyphs alongside the energy pips. The regeneration tooltip includes the projected next-round energy. Portrait view shows the same compact row even with combat details collapsed.

## v0.4.90 — Compact equipment overview headings

The equipped-gear summary grids are titled Armor, Synergies and Vulnerability, with concise localized hover and tap descriptions identifying the combined equipment totals.

## v0.4.89 — Uncommon stance balance

Willow Root gains BM defense (four defensive bonus zones), and Bow and Arrow gains MR attack (three offensive bonus zones). Their costs, synergies and existing TM upgrades remain unchanged. Uncommon hybrid stances retain four combined bonus zones; common and rare stances are unchanged.

## v0.4.88 — Dantian equipment symbol

The maximum-energy bonus uses a monochrome dantian circle with a central dot instead of a battery. The signed value, localized help and energy regeneration icon are unchanged.

## v0.4.87 — Equipped armor and synergy overview

The Equipment page shows combined starting armor and opening synergy as separate 3×3 grids, accounting for armor refinements and equipped gear only. Empty grids are omitted; any curse vulnerability remains visible separately.

## v0.4.86 — Compact equipment bonus icons

Equipment cards show signed bonuses and armor durability as compact symbols, with full localized hover and tap explanations. The opening-synergy grid replaces the redundant bonus line.

## v0.4.85 — Equipment terminology help

Hover or tap equipment terms to see short, localized explanations of armor, synergies, bonuses and curses. Keyboard activation is supported.

## v0.4.84 — Uncommon equipment expansion

Five uncommon items fill armor, healing, hand-size and opening synergy gaps. Each of the nine zones now has ordinary equipment granting opening synergy and equipment providing 2 base armor.

## v0.4.83 — Shop entrance bell

A single natural bronze bell rings shortly after entering a shop, independently of the looping soundtrack.

## v0.4.82 — Smoother soundtrack transitions

Four-second theme crossfades, more natural layered title-screen wind, and a dedicated market theme for shops.

## v0.4.81 — Ansible compatibility

Deployment uses namespaced Ansible facts instead of deprecated top-level fact injection; documented optional Python interpreter pinning.

## v0.4.80 — More natural travel ambience

Replaced the added travel wind with independently swelling grass, leaves and tree-canopy sounds mixed beneath the original melody. A longer seamless loop reduces repetition.

## v0.4.79 — Rain robber targets wealth

Rain on the Stone Road is forced when offered if the player has 11 gold or more.

## v0.4.78 — Compact language menu

The selected language is shown as a flag only; open the menu to see flags and native language names.

## v0.4.77 — Language flags and final resource bonuses

The language selector displays a flag and remains visible on mobile Home. Translated the legacy scores explanation. Ending gold (1 VP per 3) and Face (1 VP per 2) grant bonus points; existing ranked scores are retained. New scores record the ending resources.

## v0.4.76 — Unique cursed discoveries

Each cursed item can be found only once per journey, even after selling it. Reward previews exclude discovered items.

## v0.4.75 — Reputation portraits

Face now has a distinct ink-wash portrait for each value from 0 to 10, and the resource tooltip and tutorial clarify that Face measures honor and reputation.

## v0.4.74 — Duck upgrade

Duck upgrades from 3 to 2 base energy, like Jump, instead of adding an immediate synergy.

## v0.4.73 — tooltip reset and tutorial entry

Restarting a lesson resets its associated tooltips; a new guided tutorial resets all guided tooltips independently of the regular journey hints. About → Reset tooltips stays on About, resets both sets of hints, and gives local confirmation. Reloading with a stale tutorial-mode selection but no tutorial save returns to the ordinary Home screen without creating a new journey.

## v0.4.72 — guided combat feedback

Learn the Way highlights the opponent’s attack and defense, the projected damage before playing, and the player's own attack and defense as techniques contribute to them. On portrait screens the enemy hints use the compact planning board, the damage hint uses the readout above Undo, and the player hints temporarily reveal Details. Reset tutorial returns to the most recent Home or Journey screen.

## v0.4.71 — guided grid basics

The first combat of Learn the Way introduces the four technique grids with short, individually highlighted explanations before the recommended sequence. These hints have independent acknowledgment and skip preferences, and the recommended action is brought back into view afterward.

## v0.4.70 — discover the tutorial

A one-time Home screen hint explains Learn the Way to new and returning players. It points to the tutorial button, explains the eight guided lessons and confirms that the tutorial is separate from the regular journey. Existing skip preferences are respected.

## v0.4.69 — current encounter progress

The regular journey header now shows the current encounter rather than the number already completed: 1/49 at the beginning, 49/49 when the final challenge is offered. The timeline and journey log keep their existing completion semantics; a finished or fatal journey retains its actual last encounter number. The separate tutorial progress display is unchanged.

## v0.4.68 — stance encounters

Three chapter-specific roads offer exclusively stances: the cave hermit (two common), the Still Water Master (uncommon and common), and the Bamboo Dancer duel (rare and uncommon). Learn one or decline both. The Nine Directions technique joins the Eight Trigrams themed pool via its precision tag. The chapter lengths, scoring rules version and existing saved journeys remain compatible.

## v0.4.67 — meaningful combat objectives

The no-rare bonus requires an actual rare technique in the player’s deck. Otherwise, that encounter offers the three-round victory bonus. Both choices and combat show the same effective objective; the reference catalogue explains the conditional rule. Base rewards and the existing ranking version are unchanged.

## v0.4.66 — cursed equipment hint

A separate one-time tooltip points to the newest unequipped cursed item on the Equipment page, even if its slot is empty. It explains the manual equip choice and replaces redundant card text; normal auto-equipping guidance now explicitly excludes cursed equipment.

## v0.4.65 — simpler equipment transactions

Removed direct equipment-to-equipment trades. Sell unwanted items and buy the desired item separately. Town and capital merchants still offer technique upgrades in exchange for unequipped equipment, and paid armor upgrades.

## v0.4.64 — shop heading

Roadside merchants label the equipment section Sell equipment. Town and capital merchants retain Sell or improve equipment. Selling and trading remain unchanged.

## v0.4.63 — cursed encounter costs

Forbidden-site looting no longer requires minimum Face. It still deducts 2–3 Face, clamped at zero, and now costs 1 vitality, clamped at one. Respectful alternatives are unchanged. Scores and saved journeys remain compatible.

## v0.4.62 — cursed equipment polish

Hollow Cuirass grants top-left opening synergy instead of middle centre. The equipment reference catalogue can filter cursed and non-cursed designs, independently of rarity and slot. No ranking or save-format changes.

## v0.4.61 — deployment and score test correction

Check score equipment JSON keys independently of member order. Verify live embedded catalogue and browser source fingerprints against the controller, including through the HTTPS proxy. Existing gameplay, saves and rankings are unchanged.

## v0.4.60 — deployment verification

Synchronize cached archives by actual content with fresh timestamps for changed files, verify the running executable and browser assets, and remove the trailing dot from the version link. No gameplay or ranking changes.

## v0.4.59 — cursed equipment

Five cursed pieces combine stronger bonuses with vitality, energy, draw or zone-specific vulnerability penalties. Three optional forbidden locations award one random unowned cursed piece at a genuine Face cost; respectful alternatives grant Face. Curses are never stocked by shops or automatically equipped, and can be removed between combats. The combat projection, equipment comparisons, score snapshots, artwork and all language catalogues include curses. Existing techniques, ranking rules and save schema remain compatible.

## v0.4.58 — faster Ansible deployment

Reuse SSH connections for longer, enable pipelining, and transfer source, music and artwork as three checksum-cached archives. Unchanged archives are not uploaded again; extraction checks and all build/test gates remain in place. No gameplay, ranking or save changes.

## v0.4.57 — tutorial test correction

Update the reduced-energy tutorial regression to expect the extra incoming damage from the v0.4.56 Needle Fist balance change. No gameplay, ranking or save changes.

## v0.4.56 — common strike balance

Improve twenty low-scoring common strikes with one more attack point; the weakest also gain an affinity or immediate opening. Starter cards and higher rarities are unchanged. Opponents use the same improved techniques. No ranking rules, victory points or save format changes.

## v0.4.55 — victory reputation

Ordinary duel and lethal victories grant +1 Face. Final victories retain +3, and official patrols/checkpoints retain the existing mercy reward instead of awarding Face for loot. Practice rewards, victory points, score eligibility and save format are unchanged.

## v0.4.54 — fixed reward previews

Named technique and equipment rewards have explicit, named preview buttons with larger touch targets. Every encounter option and post-victory loot choice uses the same preview renderer. No reward, balance, ranking or save changes.

## v0.4.53 — version history

Click the footer version number to open the concise, localized changelog without leaving the current journey. Add new release summaries to the top of [web/changelog.js](web/changelog.js). The game rules, saves and rankings are unchanged.

## v0.4.52 — clearer previews

- Defense and armor upgrades use a contrasting blue highlight in both themes; other upgrade previews retain their gold highlight.
- Fixed equipment rewards show the item currently worn in the same slot on the right, only if that slot is occupied. Empty slots retain the single-card preview.
- No gameplay, score or saved-journey changes.

## v0.4.51 — technique terminology

- Rename the equipment exchange to "Exchange for a technique upgrade"; explicitly explain the permanent loss of the item and the free upgrade at confirmation. Update the resulting message, preserving translations of earlier saved messages.
- Use technique for a learned action/design and card for an individual copy in the public documentation. Keep technical identifiers (including ability.csv and API fields) unchanged.
- No mechanics, score, ranked eligibility or save format changes.

## v0.4.50 — equipment upgrade highlighting

- In town and capital shops, hover the armor upgrade description or enabled purchase button to preview the increased value in the exact armor-grid cell. Tap the separate preview description on touchscreens to toggle the same highlight.
- Previewing is free and does not change the item, inventory or score. Refined items display their actual upgraded armor without suggesting a second upgrade.

## v0.4.49 — equipment reward comparison

- Inspect a fixed equipment reward alongside the item currently equipped in the matching slot (including its armor upgrade). If the slot is empty, show that explicitly.
- The chapter and progress statistics now have localized desktop hover, keyboard and touch help. Chapter remains the current story chapter, while progress tracks completed encounters as you continue.
- No changes to scoring, equipment effects or saved journeys.

## v0.4.48 — leaderboard alignment

- Align leaderboard result text and initials with their column headings in ranked and legacy tables. Right-align both the Points heading and its numeric values in journey details. Presentation only.

## v0.4.47 — desktop deck summary layout

- The synergy overview and deck combat totals appear next to each other in standard layout on wide screens. Portrait mode retains the stacked summaries. No gameplay or ranking changes.

## v0.4.46 — deck and reward inspection

- Click the Deck counter to open your deck. The existing navigation remains.
- A nine-zone filter shows cards with affinity or outgoing synergy in the selected zone. Counts are deck-wide and count each copy once.
- Deck-wide attack and defense totals include upgraded copies, but exclude equipment and conditional stance bonuses. Selectable attack damage is totaled separately.
- Fixed technique and equipment rewards can be previewed before making an encounter choice, including in the encounter catalogue.
- The shop upgrade/forget dialog uses a responsive multi-column card grid and a persistent cancel action.
- Corrected eight equipment-challenge opponent names without changing their patterns, stats, rewards or ranking rules.

## v0.4.45 — stance opening-hand test fix

- The opening-hand regression derives its all-stance and duplicate-copy
  cases from the current catalogue instead of expecting seven designs.
  It also tests the current hand-size limit. No gameplay, saved data or
  high-score rules change.

## v0.4.44 — four corner stances

- Swallow Wing (common, TL), Mantis Hook (uncommon, TR), Coiled Leopard
  (uncommon, BL) and Black Tortoise (rare, BR) are new combat-long stances
  with both attack and defense bonus masks. Each has one corner synergy,
  a different corner affinity, and an upgrade that extends one bonus mask.
- Existing stance rules still apply: one active stance, bonuses only where
  techniques contribute, no bonuses from armor alone, no stacking. The
  four corners remain balanced in catalogue-wide affinity/output incidence.
- All four are learnable through normal rewards and shops. Existing card
  values, starter deck, campaign scoring rules and ranked eligibility are
  unchanged; reward offers may differ because the catalogue has grown.

## v0.4.43 — final equipment in high scores

- Newly submitted scores record the final equipped and unequipped gear, armor
  upgrades, total effective stats, starting armor, renewing armor and opening
  synergy. The score detail uses the same item cards as the Equipment page.
- Equipment values are saved at submission, so later balance changes do not
  alter a recorded loadout. Older scores remain intact and indicate that
  equipment was not recorded. Ranking rules are unchanged.

## v0.4.42 — clearer, adaptive guided lessons

- The next recommended technique has a callout attached to the Play button,
  with its explanation, actual energy cost, synergy saving and projected damage
  before and after playing it. On phones, Locate centers the action between the
  sticky boards and follows subsequent recommendations.
- The guided mode checks whether the remaining authored combo is legal from
  the current round state. If the learner has less carryover energy than
  expected, it considers legal combinations from the current hand or suggests
  ending the round. An experimental lesson can still be restarted if needed.
- The ordinary game, tutorial checkpoints, combat rules and ranking rules
  are unchanged.

## v0.4.41 — combat recovery and reported-save regression

- A failed contextual tutorial popup releases its temporary action lock.
- API requests time out after 20 seconds instead of leaving controls blocked
  indefinitely. An uncertain action response offers a read-only reload of the
  saved journey, never an automatic repeat of the previous action.
- The sanitized Proud Apprentice round-two save is now a regression fixture.
  The original failure was not reproduced by offline rendering tests.
- No changes to combat, scoring, save format or ranked eligibility.

## v0.4.40 — guided tutorial on the test instance

- Fix the test HTTPS proxy to forward the guided tutorial save cookie as well as the regular test save cookie. Both production save cookies remain excluded. Existing tutorial saves resume without being reset.
- Add regression coverage for the test proxy's complete cookie allowlist and starting the tutorial's first practice bout with a new browser session.
- No game, save-format or ranking rules change.

## v0.4.39 — visible upgrade differences and equipment navigation

- Hover over Preview upgrade (or the Upgrade this card action) to see the exact new numbers, energy cost, target bonus or synergy/stance cells highlighted on the card. On touch screens, tap the preview label to turn it on or off. Keyboard users can activate the same button. On an upgraded card, its improved values are highlighted without applying the upgrade again.
- Full technique cards share the preview in the deck, shop, reward, reference and card-details views; the compact combat hand still shows actual playable values only. A preview never spends gold, changes a card or sends a server action.
- Equipment is a visible top-level mobile tab between Journey and My deck; the compact combat header prioritizes Equipment over My deck. No game balance or ranking rules change.

## v0.4.38 — Learn the Way and detailed shop card selection

- Eight guided lessons cover practice combat, learning a technique, a duel,
  buying equipment and a stance and forgetting a card at a shop, an honor
  choice, upgrading a technique, lethal combat, and recovery. No final boss.
- The inline guide recommends a legal action and highlights the corresponding
  control. Experiment freely; Undo or restart the current lesson if necessary.
  Restarting a lesson restores its checkpoint, not earlier completed lessons.
- The tutorial has its own versioned lesson definitions and cookie-backed save,
  independent from regular ranked or custom-seed journeys. Custom seeds remain
  under Advanced options; the same seed may change after a game update.
- Shop upgrade and forget services now use the same detailed card renderer as
  encounter rewards; prices, eligibility and upgrade rules are unchanged.
- Authored lessons and labels are localized in all supported languages.

## v0.4.37 — progressively reveal combat mechanics

- The History only grid is hidden until a history-targeting technique (such as
  Somersault Kick) is first drawn. After discovery, it remains available
  whenever the deck includes such a technique, even if it is not in hand.
  Forgetting the last such technique hides the grid again.
- The first history technique tutorial points to the card, immediately
  followed by the history grid tutorial, even if no targets are available.
  Portrait mode temporarily reveals combat details for that second topic.
- Immediate and All round remain visible. Combat synergy appears when a
  relevant technique is available in the deck or its synergy is active.
  Stance attack and defense grids appear separately when their bonuses are
  active; equipped armor remains visible even after it wears out.
- Discovery is a local browser preference independent of tutorial progress,
  and does not alter combat, save compatibility or high-score eligibility.

## v0.4.36 — contextual combat grid help and pile inspection

- Each of the seven synergy, stance and armor grids has its own one-time
  tutorial, displayed only when that grid first contains a value. On phones
  the full combat overview is opened temporarily for that topic.
- Hover or focus any combat-board grid for a permanent explanation, or tap it
  on a phone. The combined portrait planning strip has the same contextual help.
- Synergy previews retain the affected affinity highlights and now show a
  compact summary of predicted next-card energy changes. Tap the same card
  again to dismiss on a phone; previewing never changes the actual Play cost.
- Click the draw or discard pile to see grouped card copies, including upgrades,
  and expand any entry to inspect its technique. The draw display is shuffled
  independently of gameplay; the server discloses only order-independent
  technique/upgrade counts, not the actual order or card IDs.
- No combat, save, scoring or ranking rule changes.

## v0.4.35 — optional isolated test deployment

Deploy a test version alongside an existing production HTTPS instance with
`ansible-playbook ansible/install.yml -e wf_test=true`. Test HTTPS uses port
8443 (loopback Go port 8081) and reuses the existing certificate. Test files,
systemd service, account, saves, scores and session/tutorial cookies are
separate. See [INSTALL.md](INSTALL.md#5-optional-https-test-instance-on-the-same-server).
The standard production command and combat/ranking rules are unchanged.

## v0.4.34 — readable synergy previews

- Hover over a playable combat card (or tap its body on a phone) to preview the matching affinity squares and other cards' next energy costs. Dashed outlines distinguish hypothetical changes from active discounts. Playing, undoing or leaving the hand clears the preview.
- Split synergy tutorial explanations into short, contextual topics; advanced round-long and history-based techniques are explained when relevant cards appear.
- Encounter penalties are labeled **Loss or draw** instead of **Non-win**. All nine supported languages are updated. Combat and ranking rules are unchanged.

## v0.4.33 — risk-based encounter scoring

All 116 encounters and 183 selectable options were reviewed. Free rest,
shop entry, learning, upgrades, forgetting a technique, work for wages and
declining an offer normally score 1. Choices granting Face or spending
gold normally score 2 (including paid treatment and bribes). Exceptional
choices already rewarding altruism or costly patronage keep 3; public
humiliation or disgrace in exchange for equipment earns 2, as a substantial
Face sacrifice rather than an ordinary safe action. Practice combat wins
earn 2; duel and lethal wins earn 3, except the four guard encounters,
where the loot choice remains 2 and mercy remains 3.

A surviving draw still earns 1, defeat/death/surrender 0, optional combat
objectives award +1 point up to 3 or +1 Face, and the global flawless
victory bonus remains an additional point. The three final challenges
now award 200 base points (201 if flawless), preserving their share of
the maximum total score: at most 48 × 4 = 192 points before the finale.
The catalogue stores the actual final reward so the card and server agree.

Rules version 2 starts a new ranked scoring era. Previous saved journeys
remain playable as legacy journeys; previously earned points and all
published scores are preserved. Previous ranked scores are moved to
the legacy section of the high-score table. New random journeys qualify
for the updated rankings. No changes to encounter rewards, combat difficulty,
availability requirements, or journey length.

## v0.4.32 — mobile background music fallback

Window blur/focus and page freeze/resume supplement visibility and screen-lock
pausing. A once-per-second local focus check while music is enabled can catch
missed events. Music also pauses while the browser address bar or another
window has focus. No permissions beyond optional screen-lock detection,
server changes, or journey changes. Detection remains browser-dependent.

## v0.4.31 — background music pausing and cleaner encounter cards

- Suspend and resume the soundtrack on page visibility changes, preserving
  track position when the scene has not changed. Optional, permission-based
  screen-lock detection also pauses on a locked screen. The player must
  explicitly enable it in About → Music; audio opt-in remains unchanged.
- Lethal cards put the shared knockout and fatality rules in the fight badge
  tooltip (tap on mobile). The Roadside Cutpurse still displays its exceptional
  surrender rule. Mercy appears only in the post-victory decision; regular
  rewards and penalties remain visible on the encounter cards.
- No changes to combat, scoring, reward mechanics or saves.

## v0.4.30 — unequipped equipment tutorial

Two new one-time tutorial topics explain why equipment received into an
occupied slot remains unworn, then highlight the Equip button for the
newest unequipped item. They work with existing journeys and adjust the
first pointer for portrait navigation. Gear changes still require an
explicit player action between fights; scoring and save formats are
unchanged. Both topics support the existing nine languages and tutorial
skip/reset cookie.

## v0.4.29 — a varied, connected starter deck

- Twelve different starter techniques replace the former duplicated cards.
  Left Gate Guard and Right Gate Guard cost 1 energy; Centerline Guard costs
  2. Checking Palm is a weak 1-energy hybrid. Left Cross Punch and Right
  Cross Punch cost 2 and attack the center and corresponding side.
- High Chop now deals 4 damage in TM and gives BM immediate synergy.
- Each starter's outgoing zones can feed distinct other starters; every
  starter can reach every other through follow-up chains. All nine zones
  are represented; catalogue-wide affinity and outgoing counts remain equal
  in every zone.
- Basic Guard, Parry and Straight Punch remain available as common techniques
  and keep their existing IDs. Active and saved decks are not rewritten.
  Enemy patterns remain intact; High Chop is improved wherever it is used.
- New cards use existing ink-wash illustrations and have names and
  descriptions in all nine supported languages.

## v0.4.28 — encounter and wording polish

- The Traveling Merchant and Covered Bazaar no longer have redundant skip
  options. Entering remains free and Leave shop does not require a purchase.
  Shop alternatives with distinct effects are retained.
- Upgrade is the consistent player-facing term for improving a technique
  or armor. The internal action and save identifiers are unchanged.
- Practice, duel and lethal encounters have independent contextual tutorials
  and tooltip text. Surviving a lethal timeout without a victory still
  incurs the usual defeat effects, with an explanation that the opponent
  withdraws and leaves you alive.
- County Patrol (Chapter 2) and Provincial Guard (Chapter 3) are now lethal;
  their bribe and knockout-victory mercy options remain available.
- The home page identifies the saved journey's ranked, practice or legacy
  status. Ranking rules version 1 is unchanged. A ranked journey ending in
  death can submit the points earned; legacy and custom-seed practice
  journeys cannot be promoted retroactively.

## v0.4.27

Boosted three underpowered setup techniques.

## v0.4.26

Browser icons, AI asset credits and release polish.

## v0.4.25

Quieter Ansible output and earlier inventory validation.

## v0.4.24

Shop tutorials and portable installation documentation.

## v0.4.23

Fixed browser-forced darkening and grid contrast.

## v0.4.22

Sticky compact combat planning on phones.

## v0.4.21

Automatic and selectable phone portrait layout.

## v0.4.20

Optional adaptive Japanese-inspired soundtrack.

## v0.4.19

Improved French technical terminology.

## v0.4.18

Social sharing preview and localized Chinese genre label.

## v0.4.17

Illustrated home page with begin or continue.

## v0.4.16

French language support.

## v0.4.15

More complete translations and zone-name tooltips.

## v0.4.14

Surrender available only after the first round.

## v0.4.13

Multilingual game interface.

## v0.4.12

One-time contextual tutorial popups.

## v0.4.11 — Technique tags and themed lessons

All 157 technique designs have descriptive tags, independent of their existing
mechanical category and rarity. Full-size cards display their tags, and My deck
and the Techniques catalogue can filter or search by them. Combat hand layout is
unchanged. Stone Steps offers only footwork, kicks/knees or sweeps. Selected
schools, specialist opponents and guards offer related techniques instead of
unrestricted rewards; the existing category-based lessons remain supported.
A tagged lesson chooses distinct non-starter techniques using the existing
rarity mixture, and every offer satisfies current Face. Existing offered
rewards, known techniques, named rewards and shop stock rules are unchanged.

## v0.4.10 — Feint High balance

Feint High gains 1 defense in each of the three high zones. Its energy,
synergies and upgrade are unchanged. Opponents using it gain the same bonus.

## v0.4.9 — current encounter messages

Reward and resolved-encounter screens display only messages from the active
encounter. The recent-events section of the journey log keeps its rolling
history. The current scope is saved, reset when leaving or selecting a new
road, and restored on older saves if their exact opening message is still
in the history. If the boundary cannot be established, no earlier messages
are shown in the encounter panel. Gameplay, scoring and ranking are unchanged.

## v0.4.8 — Roadside Cutpurse can surrender

- After three rounds, if both combatants survive and the player inflicted
  a strictly greater proportion of the opponent's maximum vitality as
  damage, the cutpurse surrenders. This is a normal victory: +7 gold,
  +1 vitality, 3 points (4 if flawless), and no defeat penalty.
- Tied or smaller proportional damage still causes defeat. There is no
  surrender before the round limit, and zero player vitality is still
  fatal, including a simultaneous knockout.
- The new optional travel CSV column `opponent_yields` enables the rule
  for a lethal opponent. Only the cutpurse is marked for now; other lethal
  fights, previous results, and the ranking version are unchanged.
- Encounter and result screens, journey entries and scoring notes explain
  whether the opponent surrendered.

## v0.4.7 — armor refinement preview

Town and capital shops show the exact armor zone and its before/after value
next to the refinement button. Refined armor displays its existing upgrade
and is marked as already refined. The refinement rule and price are unchanged.

## v0.4.6 — final challenges use normal duel rules

- All three final masters retain their eight-round limit, enemy energy,
  vitality and scripted techniques. A surviving player wins by knockout
  or by inflicting the larger share of maximum vitality as damage.
  Equal proportions or a simultaneous nonlethal knockout are draws.
- A victory still awards 150 points (151 for a flawless win). Defeat
  awards zero and a draw awards one. Lethal encounters remain knockout-only.
- Combat summaries record whether an exchange ended by the points rule or
  knockout-only timeout. Completed old results and earned points are not
  recalculated. Unresolved final fights use the updated rules.
- The ranking rules version remains unchanged for this balance adjustment.
  Previously ranked journeys remain eligible; earlier legacy and custom-seed
  journeys remain unranked. Old scores are retained as achieved, including
  those earned under the stricter final knockout rule.

## v0.4.5 — knockout timeout clarification

- Knockout-only encounters explicitly state that a damage lead cannot win.
- Both resolved combat and journey summaries explain defeat by timeout.
- Encounter points are labelled neutrally, including zero points on defeat.
- No change to combat outcomes, saved scores or boss rules.

## v0.4.4 — encounter tuning, round healing and stance defense

- The Disputed Challenge: mediation awards 3 VP, leaving awards 1 VP.
- The Artisans’ Debt: declining awards 1 VP and restores 1 vitality.
- All four bribe choices resolve peacefully, restore 1 vitality and display
  their own narrative and effects (no combat win/loss or guard-mercy text).
- Optional combat objectives are labelled “Bonus”.
- Crane Gloves heal 1 and Phoenix Robe heals 2 at the start of every
  combat round, including round one, capped at equipped maximum vitality.
  Bonuses stack; no separate victory healing. Undo and reload never heal
  again. Existing fights begin using the new effect at the next round.
  Actual damage received, rather than net vitality loss, determines timed
  combat results and flawless scoring; the result screen reports healing.
- Stance defense is conditional on positive technique defense, once per
  marked zone per round, exactly like stance attack. Armor is separate.
- Existing saves and high scores remain compatible; earned points are
  unchanged. The browser script URL is versioned to help old tabs reload.

## v0.4.3 — global flawless victories and wealth-driven robberies

- All combat victories that incur no damage award +1 additional victory
  point, independent of optional objectives, even above the regular cap.
  The old encounter-specific flawless objective has been removed.
- Returning the Lost Scroll earns 2 points; studying it earns 1.
- Red Lantern Ambush, Black Banner Gang and Wayside Robbers force combat
  at 8 or more gold regardless of Face. Roadside Bounty Hunters still
  challenge famed martial artists at Face 7 or more. The existing
  low-Face authority, meal and bribe requirements are unchanged.
- Existing saves and score entries remain compatible. Future encounters use
  the new rules; previously earned points are not recalculated.

## v0.4.2 — reputation encounter alternatives

- Low-reputation, poor travellers may share a meal with the bandits.
- A bribe can resolve an authority challenge without fighting. Forced-road
  selection still applies and the final challenges remain combat-only.
- Choice requirements, costs and effects are checked on the server and shown
  on the encounter cards and in the reference catalogue.
- Both alternatives are recorded in the journey log with their own points,
  without increasing combat statistics. Existing ranked scores and saved
  journeys remain compatible.

## v0.4.1 — deployment test and artwork hotfix

- The all-encounter test now accepts a finished journey only when a lethal
  fight has correctly ended in death, with a complete zero-point result.
- The six encounters added in v0.4.0 have their own illustrations.
- No combat, progression or scoring balance changes.

## v0.4.0 — choices and consequences

The 55 combat encounters are now divided into 10 practice bouts, 40 duels
(including the three final challenges), and 5 lethal encounters. Practice
restores entry vitality after resolution and never grants healing above it.
Duel knockout recovery is min(6, entry vitality); normal damage persists.
Lethal encounters are normally knockout-only: at zero vitality the journey ends, even
on a simultaneous knockout. Surviving the round limit without a knockout is
a defeat, not death, except for opponents marked as capable of surrender (see v0.4.8). A player with at least 2 Face may surrender any fight
after completing the first round, before committing another round; surrender costs 2 Face, forfeits rewards
and earns zero points. There is no additional loss penalty. Death and
surrender are recorded explicitly in the journey.

Encounter CSV columns fight_type, style, option_a_points, option_b_points,
mercy and objective specify risk, fighting style and the point rewards. A
regular resolved encounter yields at most three base points, plus the global flawless-victory bonus. Options that give up
resources or more lucrative rewards tend to score higher. Combat victory
awards the displayed points; a successful optional objective grants +1
point up to the cap, otherwise +1 Face. Every victory without taking damage during the entire fight grants an independent +1 point beyond that cap, including mercy decisions and the final challenge. Objectives never grant bonus gold.
Surviving draws give one, defeats/surrenders/death zero, and final victory
150 base points (151 for a flawless victory). With the present catalogue, even the highest-scoring 48 non-final encounters combined cannot exceed 143 points. The four reputation-triggered watch encounters offer
a post-victory fork: spare the guards for +1 Face and 3 base points, or finish
them for the listed loot and fewer points; the flawless bonus applies to either choice. These remain nonlethal to
the player, avoiding a forced-death spiral at low Face.

Six additional travel cards introduce redemption, service, low-Face
training and specialized schools. Later lessons may allow forgetting one
card after learning. Five named opponents have more differentiated fixed
patterns, including a defensive turtle opening. Enemy energy and upgrade
constraints remain unchanged; the pattern validator checks all 168 scripts.

Shops buy equipment for half its listed base price, rounded down (minimum
1); selling equipped gear removes it from its slot and clamps vitality to
the new maximum. Buy desired equipment separately using gold. Town and
capital merchants can exchange spare gear
for one technique refinement, or refine owned armor once per item for 6
gold (5 at high Face). Refinement strengthens the first existing armor zone
by one, retaining its wear-out/renewing behavior. Selling or exchanging the item for training
removes the refinement. Consumables are intentionally not included.

Journey results and ranked score details include per-encounter points and
notes, wins/draws/losses/surrenders, vitality damage dealt/received, committed
technique play counts, energy saved through synergies, damage prevented by
armor, highest Face, gold earned/spent, and cause of death. Undo does not
count uncommitted actions. Damage totals include practice damage. The new
ranked scoring rules use a new rules-version marker: previous scores remain
in the legacy table, old saves can continue but are unranked (statistics
are partial), and an already-started old fight keeps its nonlethal rules.
Start a new random journey for a comparable ranked score.

Existing artwork, light/dark modes and all previously released
techniques/items are preserved. The six new encounter illustrations were
completed in v0.4.1.

## v0.3.23 — ranked journeys and audit logging

- Leave the seed field blank for a ranked journey. The server uses system-backed
  cryptographic randomness for its shuffles, offers and other random choices.
  A supplied seed (even zero) creates a reproducible, unranked practice journey.
- Existing saves are still playable as legacy journeys; their seed and game
  progress are preserved, but they cannot submit new scores. Existing high scores
  remain visible in a separate legacy table. The ranked table has its own top 100.
- Both state and action responses are built from an explicit allowlist.
  Future technique/road order, private random state, and pending internal effects
  remain on the server. Current hands, enemy intent, available choices, deck
  composition and pile counts are still visible as before.
- The server remains authoritative for actions and score calculations. No new
  account, CAPTCHA, bot detection or gameplay restriction has been introduced.

The systemd service writes one JSON audit record prefixed with `WF_AUDIT ` per
action attempt, including rejected attempts. The records contain a timestamp,
hashed session correlation ID, private per-journey correlation ID, revision,
action type, status, rejection category, and for legal moves the selected
options and visible result (including played cards, enemy intent, damage,
equipment, deck changes and scores as relevant). Score submissions include
the public leaderboard entry ID. They do not record the raw session cookie,
IP address, seed, raw request body or future draws.

See [INSTALL.md](INSTALL.md#investigate-game-actions) for audit log commands,
retention and access considerations.

## v0.3.22 — equipment vitality and high scores

Light is the initial theme. Previously saved theme choices are retained. Five existing
items now increase maximum vitality (common +2, uncommon +4, rare +6); equipping
them raises the healing cap without healing. Replacing gear clamps vitality to the
new cap. Cloth Hand Wraps, Woven Headband and Iron Thread Trousers also grant
one additional card per round, alongside Practice Trousers and Flowing Form Wraps.

Each completed noncombat encounter or draw earns 1 victory point, each ordinary
victory earns 3, and each defeat earns 0. Final victory earns 150 (more than the
maximum 144 points from the preceding 48 encounters). Card plays, Undo and
individual shop services are not separate scoring opportunities. Completed journeys
may be submitted once with three ASCII letters; the server computes the total and
stores the top 100 entries with their public encounter logs in highscores.json in the
private saves directory. Back up this file along with save files. No IP address,
session identifier, or seed is published. As of v0.3.23, custom-seed journeys are practice only and new ranked journeys are required for score submission. Equal scores are ordered by submission time.
This protects against client-submitted scores and malformed initials, but it
is not a competitive anti-cheat system: browser clients can inspect solo-run
state and scripts can play the game through legitimate actions.

The installer runs the Go tests before replacing the live application. See
[INSTALL.md](INSTALL.md) for setup and upgrade instructions.

## v0.3.21

Guard and movement technique illustrations.

## v0.3.20

Strike technique illustrations.

## v0.3.19

Light and dark themes.

## v0.3.18

Illustrations for all encounters.

## v0.3.17

Early encounter illustrations.

## v0.3.16

Equipment illustrations.

## v0.3.15

Starter technique illustrations.

## v0.3.14

Public technique, encounter and equipment catalogues.

## v0.3.13

Optional ink-wash card artwork.

## v0.3.12

More consistent card widths.

## v0.3.11

Improved display of spare equipment.

## v0.3.10

Combat completion summaries.

## v0.3.9

Automatic catalog refresh and stale-state recovery.

## v0.3.8

Thirty new techniques and balanced zone synergies.

## v0.3.7

Combat difficulty, hand size, rewards and synergy analysis.

## v0.3.6

Expanded game rules reference.

## v0.3.5

Stances in the opening hand; contribution links.

## v0.3.4

About page and project information.

## v0.3.3

Fixed encounter-completion bugs.

## v0.3.2

More compact combat layout.

## v0.3.1

Rebalanced opening energy and card simulations.

## v0.3.0

Equipment, armor, energy regeneration and one active stance.

## v0.2.5

Automated remote HTTPS installation.

## v0.2.4

Stances, separate travel decks and forced challenges.

## v0.2.3

Longer journeys, Face requirements and travel healing.

## v0.2.2

Seven-card hands and repeatable combat undo.

## v0.2

First documented playable browser prototype.
