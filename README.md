# The Wandering Fist — browser prototype v0.4.73

A playable, single-player implementation of the martial-arts deckbuilder in `data/design.md`. It contains 167 technique designs, 122 encounters and 32 equipment designs, including eleven combat-long stances and eight reputation-triggered challenges. The UI is designed to make the nine-zone combat and ordered card synergies inspectable during playtests. Cards combine compact mechanical diagrams with monochrome ink-wash illustrations.

**[Play online](https://wander.ymera.com/)** · **[Self-hosting and installation](INSTALL.md)** · **[Testing](TESTING.md)** · **[Asset credits](ASSETS.md)**

Code: GNU GPL-3.0 (see `LICENSE`). The original AI-generated visual and audio assets are offered under CC0 1.0 to the extent of rights held; see [ASSETS.md](ASSETS.md) for scope and credits.

## Title screen

The title screen provides Begin or Continue, with a confirmation before
replacing any saved journey. Home and Continue are view-only navigation,
including during combat. Custom practice seeds are under Advanced options.
Language, theme, reference pages and scores remain available from the header.
A one-time hint points to Learn the Way on the regular title screen, including
for players with an existing journey. Other contextual hints begin on the
first regular travel screen. **Learn the Way** on the title screen opens an optional, separately
saved tutorial. Its eight authored lessons use fixed encounters, hands, rewards
and shop stock, not a randomly generated practice seed. You can return to your
regular journey at any time. Tutorial scores are never ranked.
Light mode is the default on all devices. The selected palette also declares
its browser color scheme, opting out of automatic webpage darkening where
supported. If a browser forcibly darkens websites despite that opt-out, turn
off its website-darkening or night-mode setting for the game.

## Phone portrait layout

Choose **Layout: Auto / Portrait / Standard** in the header (inside Menu on
a phone). Auto selects Portrait for portrait-shaped viewports no wider than
600 CSS pixels and returns to Standard when the viewport becomes wider or
landscape. Manual selections persist in this browser and override Auto.
Standard retains the earlier responsive desktop layout. Journey, Equipment and My deck are visible even when the portrait Menu is closed. In compact portrait combat, Equipment remains visible and My deck is in Menu. The portrait mode can
also be previewed on a desktop without changing your journey.

Portrait combat uses a sticky, compact planning board above the horizontally
scrolling hand, with four readable 3×3 grids: enemy attack, enemy defense,
incoming damage after your current defense, and active synergy (immediate or
round/combat-long; history is not an energy discount). The current health of
both fighters stays visible. Details expands the complete fighter panels,
sequences, individual synergy/stance/armor grids and regeneration/draw details
without permanently occupying space by default. A shortened sticky round
toolbar keeps energy, live damage totals, Undo and End round accessible; Give
up retains its original availability. Playing or undoing a card preserves the
hand's vertical position when possible, and the original same-round horizontal
scroll behavior is unchanged. Both sticky bars become static at very short
viewport heights. The Info button still opens the full-size card. The game menu keeps Journey and My deck visible;
encounter choices stack vertically and collections use two columns. Tap a
resource icon, fight type or underlined zone abbreviation to see its meaning,
or use a keyboard to activate the same hint. No game data or API action changes.

## Music

The game's six original AI-generated instrumental themes use Japanese-inspired
shakuhachi, shamisen and taiko sounds. Music is **off by default**. The header
button enables or mutes it; About contains the volume slider (default 35%).
These browser-only preferences do not affect the journey or ranking. On a
reload, browsers require a player gesture before playback resumes.
Music pauses when the browser reports that the page is hidden, unfocused
or frozen, and resumes from its existing loop position when active again.
A lightweight focus check runs only while music is enabled to catch missed
events. Browsers that report no change of state cannot reliably be detected.
In About → Music, supported
browsers offer an optional **Enable screen-lock detection** button using
the Idle Detection API. The browser must grant permission; if unsupported
or denied, visibility and focus detection remain available. Inactivity alone does not
pause the soundtrack. The preference is local; no activity data is sent
to the server. Browser policies may require another click to resume.

The title, travel, practice, duel, lethal and final-master themes are selected
from the active journey phase and existing combat category. Opening a reference
view or playing a card does not restart the track. The same-origin MP3 files
are decoded on demand (no preloading when music is off), looped and crossfaded
over 0.8 seconds between scenes. They are embedded by Go, with no external
music service or runtime dependency, and total about 5.6 MiB. See
`data/music.md` for the soundtrack credits and preparation details.

## Sharing the game

The landing page provides Open Graph and large-image card metadata in its
initial HTML, with the dedicated 1200 × 630 JPEG cover at
`/art/ui/social-preview.jpg`. It is publicly readable without a game session
and can also be reused as a GitHub repository social image. Metadata uses the
public English game title and canonical URL `https://wander.ymera.com/`;
if you deploy an independent public fork, update the absolute sharing URLs in
`web/index.html` to point to your own domain. Preview caches and presentation
are controlled by the messaging/social platform, not the game.

## Languages

Choose a language from the header: English, Simplified Chinese, Japanese, Korean,
Spanish, German, Italian, Norwegian Bokmål or French. The first visit uses the first
supported browser language; English is the fallback. An explicit selection is
stored locally in your browser and can be changed during a journey without
changing the save, scoring, rules or card identifiers.

The game title, interface, card names and flavour text, equipment and encounter
descriptions, choices, reward and combat labels, tutorial, full Rules and About
pages are translated. Zone abbreviations are localized, with their full names
shown on hover; internal zone IDs remain unchanged. All nine locales use the
standard digits 0–9 for gameplay values. The original English title also appears
on About. Unrecognized or less-common runtime messages can still fall back to
English. Translations have not yet been reviewed by native speakers.

Translations live in `web/locale-data.js`; each row consists of the stable
English source and eight translations in the order specified in that file.
Keep numeric placeholders (such as `{0}`) intact. No new runtime dependencies
or server-side translation service are required. Translation checks:
`node tests/i18n-unit.js` and `python3 tests/locale-catalog.py`.

## Tooltips

First-time players receive contextual, one-at-a-time hints pointing to the relevant controls. **OK** remembers that topic and advances to the next relevant hint; **Skip tooltips** dismisses the regular hints. The About page has **Reset tooltips**, which clears both sets of tooltip acknowledgments and stays on About without altering either saved journey. The guided lesson hints have their own cookie and restart with the lesson. Progress is stored in separate, one-year first-party cookies, not in the game save; when cookies are disabled, hints are remembered for the current page only. The shop tour points to Leave shop and introduces armor upgrades when you have equipment that can be improved at the current shop. If new gear stays unequipped because its slot is occupied or it is cursed, a one-time hint points directly to Equipment; another points to the Equip button for an unequipped piece on the equipment page. A separate hint points to the Equip button for cursed equipment, even when its slot is empty.

## Architecture

- **Go HTTP server**, standard library only. Server-side rules and validation, no third-party runtime packages, no Node.js in production.
- **HTML/CSS/vanilla JavaScript**, embedded into the executable alongside the CSV files. No external fonts, libraries, CDNs or telemetry.
- **JSON save files**, one per anonymous browser session, atomically replaced after each successful action. Session cookies are opaque random 256-bit identifiers; no accounts or database server are required.
- **systemd** service under a non-login, unprivileged account; Ansible installs and builds on the target (no precompiled binary or architecture dependency).
- The API is deliberately small: `GET /api/catalog`, `GET /api/state`, `POST /api/action`, `GET /healthz`. The backend validates legal moves and costs; the browser calculates previews only. Revision checks reject actions from stale tabs.

## Self-hosting

See [INSTALL.md](INSTALL.md) for instructions for deploying on Linux with
Ansible, setting up HTTPS, configuring your own host and account, and operating
or updating the service. The installer builds and tests Go on the target;
there is no Go or Node.js requirement on the Ansible controller.

## Playing the prototype

- Start a journey with an optional numeric seed. Travel presents three choices. Sixteen encounters are resolved per chapter, then one final challenge (49 total). Three chapter-specific decks contain 30, 31 and 33 encounters; a shared 19-card deck supplies one road on approximately 35% of draws. Unchosen roads are recycled only when their source pile empties; completed encounters never repeat. Three final challenges are offered separately. Existing pre-v0.2.3 saves retain the original four encounters per chapter.
- In combat, the enemy's scripted sequence, total attack and defense are visible. Select cards from your normally six-card hand (plus equipped hand-size bonuses). All stance copies appear in the opening hand, occupying ordinary hand slots; if there are more stances than the normal hand size, take all of them. Later rounds draw normally. The green cost circle indicates a discounted card, and an outlined affinity cell identifies each matching zone. A zero-cost card can still be played with no energy left.
- The compact combat screen places the fighter panels beside the synergy/armor grids on wider displays. The hand stays on one row and scrolls horizontally when necessary. Each card’s Info button opens the full card (including flavor, learning conditions and upgrades), even if it cannot currently be played. Shops and collections retain full-size cards.
- Separate tracking grids show immediate, round-long and combat-long synergy and history-only target eligibility. Click the draw or discard count below the hand to inspect pile contents; the draw display is shuffled independently of the hidden draw order. Flexible attack cards open a target chooser. The cumulative combat grids and live damage preview update after every action.
- Undo the last played card any number of times before ending the round. Undo restores its hand position, energy, attack, defense, and all synergy masks. It also survives a reload. Beginning with v0.3.0, a legacy unresolved combat round is restored to its starting hand and energy under the new rules. Older played cards without a stored hand position return at the end of the hand.
- Play stances for a single combat-long synergy zone and conditional +1 defense and/or attack bonuses in marked zones, applied once per zone per round only when a technique supplies positive defense or attack there (armor alone does not trigger it). Played stances leave the draw cycle until combat ends; only the latest stance is active; replaced stances remain exhausted until the next fight. Undo restores stance effects before commitment. End the round when ready; damage is simultaneous. If both fighters survive, the next round begins. Practice restores at least entry vitality, preserving net round healing; duels allow survival after defeats; a lethal knockout ends the journey. The fight type, objective and point reward are shown before accepting. Opponents consistently begin with the first of their fixed cyclic patterns. Final challenges have 40–44 vitality, eight enemy energy and eight rounds. As in other duels, a knockout wins and, if both fighters survive the time limit, the greater proportional damage dealt wins.
- Face limits are inclusive. Authorities can force a fight at Face 0–3, Roadside Bounty Hunters at Face 7–10, and Red Lantern Ambush, Black Banner Gang and Wayside Robbers at 8 or more gold; when multiple forced encounters appear, only those cards are selectable. The four authority encounters allow a bribe (3 gold, -1 Face, minimum 0; +1 vitality; 2 victory points) at Face 0–3. The four conditional bandit encounters offer a free shared meal (+2 vitality, capped at maximum; 1 victory point) at Face 0–6 and 0–2 gold, except Red Lantern Ambush, which allows Face 0–5 and 0–5 gold. County Patrol and Provincial Guard are lethal; Village Watch and the shared checkpoint remain duels. These alternatives resolve without combat. Other forced encounters still take priority. Some encounter options require a minimum or maximum Face; locked options are shown but cannot be selected. Six techniques require Face only when learning or purchasing; once owned, they can always be played, upgraded or removed regardless of Face. The regular one-gold discount at Face 6+ remains.
- Energy starts at the equipped regeneration amount (3 unarmored), capped at maximum (4 unarmored); each subsequent round adds regenerated energy to unspent energy, capped at maximum. Energy equipment can increase either value. Chapter 2 opponents now use seven energy and Chapter 3 opponents eight, with stronger fixed sequences containing respectively one and two upgraded attacking techniques per round. Chapter 1, shared encounters and final boss scripts are unchanged.
- Equip up to one item per slot: boots, pants, gloves, chest and helmet. Non-cursed equipment acquired with no item in that slot auto-equips; other gear remains in inventory until equipped between combats. Armor adds defense by zone. If damage gets through that zone, its ordinary armor wears out for the remainder of combat; renewing rare armor does not. All armor refreshes at the next combat.
- Five items, including common Cloth Hand Wraps and Woven Headband, each add one card to every draw, instead of an energy bonus. Some items restore vitality while travelling (no bare-character regeneration) or at the start of every combat round, or grant a round-long synergy square in the opening round. The existing four-point chapter recovery remains.
- Each shop has a random unowned item in addition to its techniques. Nineteen new encounters offer a specified item after victory, paying gold or sacrificing Face; the reward is visible before accepting the task. Duplicate items do not stack.
- Learning, refinement, forgetting, recovery and shop stock follow the CSV data. A three-choice rare learning reward offers one rare, one uncommon and one common technique; an uncommon reward offers one uncommon and two common techniques. Common rewards and shop rarity distributions are unchanged. Rewards may be declined. My deck and the Techniques catalogue under About allow inspection and filtering without altering combat. Their synergy grids count each card’s affinity and union of outgoing synergy zones, including stance synergy; deck counts include copies and upgrades, while the catalogue counts base designs. Run `python3 tests/catalog_balance.py` for catalogue-wide incidence and enemy pattern statistics. The v0.3.8 additions (17 common, 10 uncommon, 3 rare) bring each of the nine zones to equal base-card affinity and outgoing-synergy counts without altering earlier techniques, equipment or enemy scripts.
- The game adds an explicit aftermath screen to allow reading consequences before the next road. The original game design does not require that extra screen; it is a browser UX choice. Face is the only reputation track. Honor, multiplayer, account management and RPG-specific rules are not included yet.

Basic Guard, Parry and Straight Punch now cost two energy and have stronger effects. Duck mirrors Jump, defending the upper row and preparing the lower row. A fresh journey is recommended for v0.3.0 playtesting, to experience all new roads and gear opportunities from the beginning. Existing saves are migrated, but retain their already dealt roads.

See `data/design.md` for the detailed rules, data format and balance questions. It is the original design document, not an updated deployment manual. The prototype implements the documented zero-cost rule, distinct-square discount, same-cell defense, synergy history, simultaneous combat, non-win effects and chapter recovery.

## Developer workflow and testing

### Git and source ZIP releases

Commit individual project files, not generated ZIPs, binaries or save data. After committing changes, run `./build.sh` to archive HEAD or `./build.sh v0.2.1` to archive an existing release tag. The ZIP and SHA-256 checksum are written to `dist/`. The archive includes committed files only (never uncommitted changes), and preserves the top-level `wandering-fist/` directory. On GitHub, upload the generated ZIP as a release asset if desired. Review staged files for credentials before committing.


You can also run the game on a machine with Go installed without Ansible:

```bash
go test ./...
go vet ./...
CGO_ENABLED=0 GOPROXY=off GOSUMDB=off go build -trimpath -o wandering-fist .
./wandering-fist -check
./wandering-fist -listen 127.0.0.1:8080 -data-dir ./saves
```

Optional Node.js 18+ development check against a **disposable** local server (it creates a separate anonymous save, does not use your browser cookie):

```bash
node --check web/app.js
node tests/frontend-unit.js
node tests/tutorial-unit.js
node tests/music-unit.js
node tests/mobile-unit.js
node tests/i18n-unit.js
node tests/changelog-unit.js
node tests/frontend-smoke.js http://127.0.0.1:8080
```

The cross-language regression runs automatically with `go test ./...` if Node.js 18+ is available. Run it explicitly on a development machine with Go and Node.js: `go test -count=1 -run '^TestFrontendParity$' -v`. It checks client predictions against the current Go engine and catalog, with no running server or save data. On a host without compatible Node.js this one test is skipped; deployment does not require Node.js.

For an optional real-browser tutorial regression, install Playwright and its Chromium browser in a separate test environment and run `node tests/tutorial-browser.js`. Set `CHROMIUM_PATH` to use an existing Chromium executable instead. These optional browser tools are not needed for deployment.

This smoke test uses actual HTTP requests and the frontend rendering functions in a mock DOM context, rather than a real browser. See `TESTING.md` for verification results and limitations. For a manual acceptance test after deploying:

1. Open the browser and start a new journey. Confirm all 3 roads and the 12-card deck.
2. Enter a combat encounter. Verify six cards plus equipment bonuses (or all stances if more than the hand-size limit), enemy intent, energy reduction, and damage preview; play a few cards, undo each in reverse order, replay them and end the round. Confirm Undo cannot cross a round boundary.
3. Reload mid-round; verify the hand, energy, played sequence and vitality are preserved. Restart the service and reload again.
4. Finish a multi-round fight. The full combat summary on reward and resolution screens reports starting and ending vitality, actual vitality lost, and any excess damage past zero; healing after combat is listed separately. Expand Final round details to inspect the last exchange. Verify a shop or learning reward, prices, deck contents and independent upgrades.
5. Complete a run through all 49 encounters. Verify the final summary and start another run.
6. Test a mobile-width browser and any accessibility requirements before wider release.

## Security and production boundary

The service uses HTTP request/body limits and timeouts, same-origin action checks with a custom request header, no CORS, strict session cookies, a Content Security Policy, output escaping, an unprivileged service account, root-owned code, private save storage and systemd restrictions. It never executes card text as code. These are baseline security measures, not an independent security audit. Keep the OS/compiler patched and redeploy after toolchain security updates. The runtime is single-instance; running multiple replicas against one save directory is not supported. The default installer now uses an HTTPS reverse proxy and loopback-only Go listener. For restricted playtests, add proxy authentication or put the site behind a VPN. The default public site remains anonymous. The browser has access to the public card catalog and current visible solo-run state, but not the order of future draws or roads. This is not a comprehensive competitive or multiplayer anti-cheat design.

The author has playtested the game on desktop and mobile; independent playtesting and broader balance feedback are still welcome. The automated journeys check mechanics and state transitions, not whether the game is fun or fair. Treat this as a playable testbed for iterating on your card combinations, not a finished game.

### Light and dark mode

Use the **Light mode / Dark mode** button in the navigation bar to switch
between the two themes at any time, including during combat. Light is the
default. The chosen theme is remembered in this browser independently of
the saved game, including when starting a new journey. If browser storage
is unavailable, theme switching still works until the page is reloaded.

All techniques, equipment and encounter cards share the same surface:
warm parchment in light mode and charcoal in dark mode. CSS applies
`filter: invert(1)` to the existing transparent ink illustrations only in
dark mode; the source images and card layout are unchanged. Attack,
defense and synergy retain their red, blue and green semantic colors,
using a contrast-appropriate palette in each theme.

### Optional card artwork (preview)

Original ink-wash illustrations are stored as transparent, compressed WebP images in
`web/art/abilities/<id>.webp`, `web/art/items/<id>.webp` and
`web/art/encounters/<id>.webp`, using the existing CSV card IDs. Use unframed
artwork with transparent edges. Technique illustrations are muted backgrounds
with no added card height; equipment and road cards reserve a separate area.
The same image is reused for an upgraded technique. Cards without an image
retain their existing layout. In v0.3.15 all nine starter technique designs
(12 starting copies), including High Chop, have individual ink illustrations.
In v0.3.16 all 27 equipment designs are illustrated, including the original
Springstep Boots artwork. In v0.3.18 all 110 encounter designs, throughout the three chapters,
shared deck and final challenges, have their own ink-wash illustration.
In v0.3.20 all 56 strike designs are illustrated, bringing the total to 61
illustrated techniques (including the five non-strike starter techniques).
In v0.3.21 all 27 guard and all 18 movement designs are illustrated,
bringing the technique total to 101 of 157. In v0.3.22 the remaining 56
technique designs are illustrated, completing all 157 techniques, 110 encounters
and 27 equipment cards. Four additional transparent status symbols show
Face, gold, vitality and victory points.

Add future WebP files under the appropriate directory and rebuild/deploy;
the server discovers them from the catalogue, embeds them in the binary,
and uses content-versioned URLs for caching. Ansible copies the artwork and
removes stale WebP files from its managed source directory. No external image
hosting is used. Keep high-resolution originals separately for eventual print art.

The About page also contains read-only, searchable catalogues of every encounter and equipment item, independent of the current journey. The main Equipment tab continues to manage only owned items.


### v0.3.22 — equipment vitality and high scores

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

### v0.3.23 — ranked journeys and audit logging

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

### v0.4.0 — choices and consequences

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

### v0.4.1 — deployment test and artwork hotfix

- The all-encounter test now accepts a finished journey only when a lethal
  fight has correctly ended in death, with a complete zero-point result.
- The six encounters added in v0.4.0 have their own illustrations.
- No combat, progression or scoring balance changes.


### v0.4.2 — reputation encounter alternatives

- Low-reputation, poor travellers may share a meal with the bandits.
- A bribe can resolve an authority challenge without fighting. Forced-road
  selection still applies and the final challenges remain combat-only.
- Choice requirements, costs and effects are checked on the server and shown
  on the encounter cards and in the reference catalogue.
- Both alternatives are recorded in the journey log with their own points,
  without increasing combat statistics. Existing ranked scores and saved
  journeys remain compatible.


### v0.4.3 — global flawless victories and wealth-driven robberies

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


### v0.4.4 — encounter tuning, round healing and stance defense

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

### v0.4.5 — knockout timeout clarification

- Knockout-only encounters explicitly state that a damage lead cannot win.
- Both resolved combat and journey summaries explain defeat by timeout.
- Encounter points are labelled neutrally, including zero points on defeat.
- No change to combat outcomes, saved scores or boss rules.


### v0.4.6 — final challenges use normal duel rules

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

### v0.4.7 — armor refinement preview

Town and capital shops show the exact armor zone and its before/after value
next to the refinement button. Refined armor displays its existing upgrade
and is marked as already refined. The refinement rule and price are unchanged.


### v0.4.8 — Roadside Cutpurse can surrender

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


### v0.4.9 — current encounter messages

Reward and resolved-encounter screens display only messages from the active
encounter. The recent-events section of the journey log keeps its rolling
history. The current scope is saved, reset when leaving or selecting a new
road, and restored on older saves if their exact opening message is still
in the history. If the boundary cannot be established, no earlier messages
are shown in the encounter panel. Gameplay, scoring and ranking are unchanged.

### v0.4.10 — Feint High balance

Feint High gains 1 defense in each of the three high zones. Its energy,
synergies and upgrade are unchanged. Opponents using it gain the same bonus.


### v0.4.11 — Technique tags and themed lessons

All 157 technique designs have descriptive tags, independent of their existing
mechanical category and rarity. Full-size cards display their tags, and My deck
and the Techniques catalogue can filter or search by them. Combat hand layout is
unchanged. Stone Steps offers only footwork, kicks/knees or sweeps. Selected
schools, specialist opponents and guards offer related techniques instead of
unrestricted rewards; the existing category-based lessons remain supported.
A tagged lesson chooses distinct non-starter techniques using the existing
rarity mixture, and every offer satisfies current Face. Existing offered
rewards, known techniques, named rewards and shop stock rules are unchanged.

### v0.4.28 — encounter and wording polish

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


### v0.4.29 — a varied, connected starter deck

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


### v0.4.30 — unequipped equipment tutorial

Two new one-time tutorial topics explain why equipment received into an
occupied slot remains unworn, then highlight the Equip button for the
newest unequipped item. They work with existing journeys and adjust the
first pointer for portrait navigation. Gear changes still require an
explicit player action between fights; scoring and save formats are
unchanged. Both topics support the existing nine languages and tutorial
skip/reset cookie.


### v0.4.31 — background music pausing and cleaner encounter cards

- Suspend and resume the soundtrack on page visibility changes, preserving
  track position when the scene has not changed. Optional, permission-based
  screen-lock detection also pauses on a locked screen. The player must
  explicitly enable it in About → Music; audio opt-in remains unchanged.
- Lethal cards put the shared knockout and fatality rules in the fight badge
  tooltip (tap on mobile). The Roadside Cutpurse still displays its exceptional
  surrender rule. Mercy appears only in the post-victory decision; regular
  rewards and penalties remain visible on the encounter cards.
- No changes to combat, scoring, reward mechanics or saves.


### v0.4.32 — mobile background music fallback

Window blur/focus and page freeze/resume supplement visibility and screen-lock
pausing. A once-per-second local focus check while music is enabled can catch
missed events. Music also pauses while the browser address bar or another
window has focus. No permissions beyond optional screen-lock detection,
server changes, or journey changes. Detection remains browser-dependent.


### v0.4.33 — risk-based encounter scoring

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

### v0.4.34 — readable synergy previews

- Hover over a playable combat card (or tap its body on a phone) to preview the matching affinity squares and other cards' next energy costs. Dashed outlines distinguish hypothetical changes from active discounts. Playing, undoing or leaving the hand clears the preview.
- Split synergy tutorial explanations into short, contextual topics; advanced round-long and history-based techniques are explained when relevant cards appear.
- Encounter penalties are labeled **Loss or draw** instead of **Non-win**. All nine supported languages are updated. Combat and ranking rules are unchanged.

### v0.4.35 — optional isolated test deployment

Deploy a test version alongside an existing production HTTPS instance with
`ansible-playbook ansible/install.yml -e wf_test=true`. Test HTTPS uses port
8443 (loopback Go port 8081) and reuses the existing certificate. Test files,
systemd service, account, saves, scores and session/tutorial cookies are
separate. See [INSTALL.md](INSTALL.md#5-optional-https-test-instance-on-the-same-server).
The standard production command and combat/ranking rules are unchanged.


### v0.4.36 — contextual combat grid help and pile inspection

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

### v0.4.37 — progressively reveal combat mechanics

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

### v0.4.38 — Learn the Way and detailed shop card selection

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

### v0.4.39 — visible upgrade differences and equipment navigation

- Hover over Preview upgrade (or the Upgrade this card action) to see the exact new numbers, energy cost, target bonus or synergy/stance cells highlighted on the card. On touch screens, tap the preview label to turn it on or off. Keyboard users can activate the same button. On an upgraded card, its improved values are highlighted without applying the upgrade again.
- Full technique cards share the preview in the deck, shop, reward, reference and card-details views; the compact combat hand still shows actual playable values only. A preview never spends gold, changes a card or sends a server action.
- Equipment is a visible top-level mobile tab between Journey and My deck; the compact combat header prioritizes Equipment over My deck. No game balance or ranking rules change.


### v0.4.40 — guided tutorial on the test instance

- Fix the test HTTPS proxy to forward the guided tutorial save cookie as well as the regular test save cookie. Both production save cookies remain excluded. Existing tutorial saves resume without being reset.
- Add regression coverage for the test proxy's complete cookie allowlist and starting the tutorial's first practice bout with a new browser session.
- No game, save-format or ranking rules change.


### v0.4.41 — combat recovery and reported-save regression

- A failed contextual tutorial popup releases its temporary action lock.
- API requests time out after 20 seconds instead of leaving controls blocked
  indefinitely. An uncertain action response offers a read-only reload of the
  saved journey, never an automatic repeat of the previous action.
- The sanitized Proud Apprentice round-two save is now a regression fixture.
  The original failure was not reproduced by offline rendering tests.
- No changes to combat, scoring, save format or ranked eligibility.

### v0.4.42 — clearer, adaptive guided lessons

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

### v0.4.43 — final equipment in high scores

- Newly submitted scores record the final equipped and unequipped gear, armor
  upgrades, total effective stats, starting armor, renewing armor and opening
  synergy. The score detail uses the same item cards as the Equipment page.
- Equipment values are saved at submission, so later balance changes do not
  alter a recorded loadout. Older scores remain intact and indicate that
  equipment was not recorded. Ranking rules are unchanged.

### v0.4.44 — four corner stances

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

### v0.4.45 — stance opening-hand test fix

- The opening-hand regression derives its all-stance and duplicate-copy
  cases from the current catalogue instead of expecting seven designs.
  It also tests the current hand-size limit. No gameplay, saved data or
  high-score rules change.

### v0.4.46 — deck and reward inspection

- Click the Deck counter to open your deck. The existing navigation remains.
- A nine-zone filter shows cards with affinity or outgoing synergy in the selected zone. Counts are deck-wide and count each copy once.
- Deck-wide attack and defense totals include upgraded copies, but exclude equipment and conditional stance bonuses. Selectable attack damage is totaled separately.
- Fixed technique and equipment rewards can be previewed before making an encounter choice, including in the encounter catalogue.
- The shop upgrade/forget dialog uses a responsive multi-column card grid and a persistent cancel action.
- Corrected eight equipment-challenge opponent names without changing their patterns, stats, rewards or ranking rules.

### v0.4.47 — desktop deck summary layout

- The synergy overview and deck combat totals appear next to each other in standard layout on wide screens. Portrait mode retains the stacked summaries. No gameplay or ranking changes.

### v0.4.48 — leaderboard alignment

- Align leaderboard result text and initials with their column headings in ranked and legacy tables. Right-align both the Points heading and its numeric values in journey details. Presentation only.

### v0.4.49 — equipment reward comparison

- Inspect a fixed equipment reward alongside the item currently equipped in the matching slot (including its armor upgrade). If the slot is empty, show that explicitly.
- The chapter and progress statistics now have localized desktop hover, keyboard and touch help. Chapter remains the current story chapter, while progress tracks completed encounters as you continue.
- No changes to scoring, equipment effects or saved journeys.

### v0.4.50 — equipment upgrade highlighting

- In town and capital shops, hover the armor upgrade description or enabled purchase button to preview the increased value in the exact armor-grid cell. Tap the separate preview description on touchscreens to toggle the same highlight.
- Previewing is free and does not change the item, inventory or score. Refined items display their actual upgraded armor without suggesting a second upgrade.

### v0.4.51 — technique terminology

- Rename the equipment exchange to "Exchange for a technique upgrade"; explicitly explain the permanent loss of the item and the free upgrade at confirmation. Update the resulting message, preserving translations of earlier saved messages.
- Use technique for a learned action/design and card for an individual copy in the public documentation. Keep technical identifiers (including ability.csv and API fields) unchanged.
- No mechanics, score, ranked eligibility or save format changes.

### v0.4.52 — clearer previews

- Defense and armor upgrades use a contrasting blue highlight in both themes; other upgrade previews retain their gold highlight.
- Fixed equipment rewards show the item currently worn in the same slot on the right, only if that slot is occupied. Empty slots retain the single-card preview.
- No gameplay, score or saved-journey changes.

### v0.4.53 — version history

Click the footer version number to open the concise, localized changelog without leaving the current journey. Add new release summaries to the top of [web/changelog.js](web/changelog.js). The game rules, saves and rankings are unchanged.

### v0.4.54 — fixed reward previews

Named technique and equipment rewards have explicit, named preview buttons with larger touch targets. Every encounter option and post-victory loot choice uses the same preview renderer. No reward, balance, ranking or save changes.

### v0.4.55 — victory reputation

Ordinary duel and lethal victories grant +1 Face. Final victories retain +3, and official patrols/checkpoints retain the existing mercy reward instead of awarding Face for loot. Practice rewards, victory points, score eligibility and save format are unchanged.

### v0.4.56 — common strike balance

Improve twenty low-scoring common strikes with one more attack point; the weakest also gain an affinity or immediate opening. Starter cards and higher rarities are unchanged. Opponents use the same improved techniques. No ranking rules, victory points or save format changes.

### v0.4.57 — tutorial test correction

Update the reduced-energy tutorial regression to expect the extra incoming damage from the v0.4.56 Needle Fist balance change. No gameplay, ranking or save changes.

### v0.4.58 — faster Ansible deployment

Reuse SSH connections for longer, enable pipelining, and transfer source, music and artwork as three checksum-cached archives. Unchanged archives are not uploaded again; extraction checks and all build/test gates remain in place. No gameplay, ranking or save changes.

### v0.4.59 — cursed equipment

Five cursed pieces combine stronger bonuses with vitality, energy, draw or zone-specific vulnerability penalties. Three optional forbidden locations award one random unowned cursed piece at a genuine Face cost; respectful alternatives grant Face. Curses are never stocked by shops or automatically equipped, and can be removed between combats. The combat projection, equipment comparisons, score snapshots, artwork and all language catalogues include curses. Existing techniques, ranking rules and save schema remain compatible.

### v0.4.60 — deployment verification

Synchronize cached archives by actual content with fresh timestamps for changed files, verify the running executable and browser assets, and remove the trailing dot from the version link. No gameplay or ranking changes.

### v0.4.61 — deployment and score test correction

Check score equipment JSON keys independently of member order. Verify live embedded catalogue and browser source fingerprints against the controller, including through the HTTPS proxy. Existing gameplay, saves and rankings are unchanged.

### v0.4.62 — cursed equipment polish

Hollow Cuirass grants top-left opening synergy instead of middle centre. The equipment reference catalogue can filter cursed and non-cursed designs, independently of rarity and slot. No ranking or save-format changes.

### v0.4.63 — cursed encounter costs

Forbidden-site looting no longer requires minimum Face. It still deducts 2–3 Face, clamped at zero, and now costs 1 vitality, clamped at one. Respectful alternatives are unchanged. Scores and saved journeys remain compatible.

### v0.4.64 — shop heading

Roadside merchants label the equipment section Sell equipment. Town and capital merchants retain Sell or improve equipment. Selling and trading remain unchanged.

### v0.4.65 — simpler equipment transactions

Removed direct equipment-to-equipment trades. Sell unwanted items and buy the desired item separately. Town and capital merchants still offer technique upgrades in exchange for unequipped equipment, and paid armor upgrades.

### v0.4.66 — cursed equipment hint

A separate one-time tooltip points to the newest unequipped cursed item on the Equipment page, even if its slot is empty. It explains the manual equip choice and replaces redundant card text; normal auto-equipping guidance now explicitly excludes cursed equipment.

### v0.4.67 — meaningful combat objectives

The no-rare bonus requires an actual rare technique in the player’s deck. Otherwise, that encounter offers the three-round victory bonus. Both choices and combat show the same effective objective; the reference catalogue explains the conditional rule. Base rewards and the existing ranking version are unchanged.

### v0.4.68 — stance encounters

Three chapter-specific roads offer exclusively stances: the cave hermit (two common), the Still Water Master (uncommon and common), and the Bamboo Dancer duel (rare and uncommon). Learn one or decline both. The Nine Directions technique joins the Eight Trigrams themed pool via its precision tag. The chapter lengths, scoring rules version and existing saved journeys remain compatible.

### v0.4.69 — current encounter progress

The regular journey header now shows the current encounter rather than the number already completed: 1/49 at the beginning, 49/49 when the final challenge is offered. The timeline and journey log keep their existing completion semantics; a finished or fatal journey retains its actual last encounter number. The separate tutorial progress display is unchanged.

### v0.4.70 — discover the tutorial

A one-time Home screen hint explains Learn the Way to new and returning players. It points to the tutorial button, explains the eight guided lessons and confirms that the tutorial is separate from the regular journey. Existing skip preferences are respected.

### v0.4.71 — guided grid basics

The first combat of Learn the Way introduces the four technique grids with short, individually highlighted explanations before the recommended sequence. These hints have independent acknowledgment and skip preferences, and the recommended action is brought back into view afterward.

### v0.4.72 — guided combat feedback

Learn the Way highlights the opponent’s attack and defense, the projected damage before playing, and the player's own attack and defense as techniques contribute to them. On portrait screens the enemy hints use the compact planning board, the damage hint uses the readout above Undo, and the player hints temporarily reveal Details. Reset tutorial returns to the most recent Home or Journey screen.

### v0.4.73 — tooltip reset and tutorial entry

Restarting a lesson resets its associated tooltips; a new guided tutorial resets all guided tooltips independently of the regular journey hints. About → Reset tooltips stays on About, resets both sets of hints, and gives local confirmation. Reloading with a stale tutorial-mode selection but no tutorial save returns to the ordinary Home screen without creating a new journey.
