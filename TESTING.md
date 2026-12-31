# Testing The Wandering Fist

## Running the current tests

From the repository root, run the Go unit and HTTP integration tests and the
embedded catalogue validation:

```bash
go test -count=1 ./...
go vet ./...
go build -trimpath -o wandering-fist .
./wandering-fist -check
```

Ansible runs the Go suite and catalogue check before replacing the deployed
application, and checks the served release afterward. See [INSTALL.md](INSTALL.md)
for deployment verification.

Optional developer-side JavaScript regression checks use Node.js 18+; no
JavaScript tooling is needed to run the game server:

```bash
node --check web/app.js
node tests/frontend-unit.js
node tests/tutorial-unit.js
node tests/music-unit.js
node tests/mobile-unit.js
node tests/i18n-unit.js
node tests/changelog-unit.js
```

The cross-language parity regression runs automatically with `go test ./...`
if a compatible Node.js is available. Run it explicitly with
`go test -count=1 -run '^TestFrontendParity$' -v`. It compares browser
predictions with the current Go engine and catalogue without a running server.

For the HTTP/rendering smoke test, start a **disposable** local server using
a dedicated save directory (not your deployed instance):

```bash
./wandering-fist -listen 127.0.0.1:8080 -data-dir ./smoke-saves
```

In a second terminal:

```bash
node tests/frontend-smoke.js http://127.0.0.1:8080
```

The smoke test exercises actual HTTP requests and frontend rendering in a mock
DOM. It is not a real browser layout test. For the optional real-browser
tutorial/mobile regression, install Playwright and its Chromium browser in
a separate development environment and run `node tests/tutorial-browser.js`.
Set `CHROMIUM_PATH` to use an existing Chromium executable.

Additional data and deployment configuration checks:

```bash
python3 tests/locale-catalog.py
python3 tests/gear-catalog.py
python3 tests/catalog_balance.py
python3 tests/deploy-config.py
```

The deployment check needs PyYAML and Jinja2; it does not provision a server.
The balance report inspects the catalogue, not the quality of human play.

### Manual acceptance checklist

1. Start a regular journey and inspect the 12-card starter deck and three
   travel choices. Start Learn the Way separately and confirm returning to
   the regular journey preserves it.
2. Enter combat. Verify the hand, enemy intent, energy costs and projected
   damage; play and repeatedly undo cards, replay them, then end the round.
   Confirm Undo cannot cross a round boundary.
3. Reload mid-round and restart the local service to verify persistence.
4. Finish a fight and inspect the combat summary and rewards. Verify
   purchasing, equipping and upgrading gear, learning and refining techniques,
   and the handling of cursed equipment.
5. Complete a regular run and inspect final progress, result and score
   details. Verify tutorial or custom-seed runs cannot submit ranked scores.
6. Check portrait and desktop layouts, touch and keyboard interactions,
   tooltips, language switching and music controls.

## Historical verification log

The following entries document checks performed at the time of each release.
They are not a claim that every historical result has been rerun against the
current version. Run the current checks above to verify your checkout.

### Prototype v0.2 verification

Verification was performed against the packaged source using Go 1.23.2 and Node.js 22.16.0 in the build environment. No external Go modules are required.

| Check | Result |
|---|---|
| Offline-dependency Go build (`CGO_ENABLED=0 GOPROXY=off GOSUMDB=off GOTOOLCHAIN=local go build -trimpath -buildvcs=false`) | Passed |
| Catalog startup validation | 114 abilities, 69 encounters, all scripted opponent turns and effect references validated |
| `go test -race ./...` | Passed |
| `go vet ./...` | Passed |
| Exact Jump → High Chop → Somersault Kick example | Passed: 5 energy, correct attack and defense grids |
| Persistent synergy, distinct overlap, history targeting and damage calculation | Passed |
| Individual upgrades, deck minimum, shop price/stock and healing | Passed |
| Simultaneous knockout/draw and recovery | Passed |
| All 69 encounters and their available options exercised | Passed |
| 100 seeded complete automated journeys, each with 13 encounters | Passed |
| HTTP integration: saved state survives server-object recreation; separate sessions; invalid actions and stale revisions rejected; cross-origin action rejected | Passed |
| JavaScript syntax (`node --check web/app.js`) | Passed |
| Real local HTTP server + Node frontend rendering smoke test | Passed: travel, combat, reward, aftermath, shop, finished; completed run and reload of saved state via HTTP |
| Ansible YAML parsed; source file references checked | Passed |
| systemd Jinja template rendered with IPv4, IPv6 and both secure-cookie settings | Passed |

### Limitations of the v0.2 verification

- Chromium was installed in the build environment, but navigation to the local HTTP test server was blocked by an administrator policy (`ERR_BLOCKED_BY_ADMINISTRATOR`). The frontend smoke test therefore exercises the actual API and the same rendering and card calculations in a mocked DOM, not browser click handling, layout, focus, CSS or screenshots. A real browser acceptance test remains necessary.
- Ansible was not installed in the build environment and no Fedora, Debian or Ubuntu VM was available for provisioning. The YAML and unit template were checked, but `ansible-playbook --syntax-check`, a live deployment, systemd execution under its sandbox, SELinux behavior and OS-specific package installation were not tested. The playbook runs engine and HTTP tests on the target before replacing the executable, then checks service health.
- Automated journeys are functional checks, not a balance simulation or a human playtest. There is no benchmark, load test, independent security audit or multiplayer test.

See the current test commands and manual acceptance checklist above for repeatable checks.


## v0.2.2 — seven-card hand and combat undo

Added regression tests for seven-card draws and reshuffling, exact repeated undo across ordinary, discounted, upgraded and targeted cards, save/reload of undo history, legacy saves, replaying an undone sequence, and rejecting undo outside the current round. The HTTP/frontend smoke test now verifies seven-card hands, enabled/disabled Undo rendering, and round-state restoration through the API.

The JavaScript syntax and patch were checked in the update environment. The Go compiler was not available there, so the new Go tests and live HTTP smoke test must still be run (the Ansible installer runs the Go tests before installing the replacement binary).


## v0.2.3 — Face acquisition, travel healing, and extended journey

Regression tests cover inclusive/blank/zero bounds, invalid ranges, rejected encounter choices and purchases without side effects, acquiring a technique then using it at a different Face, travel recovery and caps, legacy campaign length, and 100 seeded 49-encounter journeys with unique completed encounters and no duplicate current offers. The frontend smoke test now follows legal Face options and checks the longer run. JavaScript syntax and offline mock rendering were checked; the Go compiler is unavailable in the update environment, so the backend tests and live HTTP smoke test must be executed on the target. Game balance over 49 encounters has not been playtested.

## v0.2.4 — Stances, encounter decks and difficulty

New regression tests cover combat-long attack and defense masks, conditional attack bonuses, overlapping synergy and bonuses, stance upgrades, undo before and after committing a stance, just-in-time draw recycling and reset for the next fight. Forced challenges are checked at both inclusive Face thresholds, including multiple simultaneous forced roads, rejected bypass attempts, and normal choices at neutral Face. Fixed enemy openings and (at that version) final knockout-only victory are also checked; see v0.4.6 for revised final-duel rules. The 100 seeded journey test now selects only legal roads, including forced challenges.

Independent CSV checks validated all 127 abilities, 91 encounters and 144 opponent patterns, including energy and dynamic targeting, and JavaScript syntax and offline frontend-unit checks passed. The Go compiler is not available in this update environment; run `go test ./...` and the optional live frontend smoke test on the deployment host. Long-run difficulty and stance balance are not yet playtested.

## v0.2.5 — Automated HTTPS and remote deployment

The game rules and save schema are unchanged. The deployment configuration supports remote installation and TLS through Nginx, with Certbot HTTP-01 challenge handling and automatic renewal. Validate the playbook on the Ansible controller with `ansible-playbook ansible/install.yml --syntax-check` and `ansible wandering_fist -m ping`. On the target, the playbook runs `go test ./...`, the catalog check, `nginx -t`, an HTTPS health probe that validates the hostname and public CA chain, and the HTTP redirect check. After installation run `sudo certbot renew --cert-name game.example.org --dry-run` and verify TCP 8080 is loopback-only. The offline deployment check (`python3 tests/deploy-config.py`, requires PyYAML and Jinja2) passed for YAML, inventory, IPv4/IPv6 bootstrap and TLS templates, secure-cookie unit settings and the renewal hook shell syntax. It does not request live certificates or modify a machine. Ansible and Nginx are not installed in the update environment, so execute the actual playbook on your controller.


## v0.3.0 equipment and energy regression checks

New Go tests in `gear_test.go` cover fixed gift acquisition, duplicated/invalid
purchases, slot replacement, combat-time equip rejection, armor exhaustion per
damaged zone, renewing armor, new-combat refresh, energy carry and cap,
first-round-only synergy, undo with equipment, stance replacement across rounds,
and migration of v1 saves. Existing journey and stance tests were revised for
the new rules. The Ansible installer includes the new source, tests and item CSV
and runs the Go suite before deploying the binary.

Validated independently: 127 ability designs, 25 equipment designs, 110
encounters (19 costly fixed equipment gifts), 55 fights and 168 legal opponent
patterns. JavaScript syntax and offline frontend tests passed. The Python
balance reference now defaults to three energy and single active stances and
passed its self-tests and a 1,000-match smoke run. The native Go compiler and
headless browser executable were unavailable in this development environment;
run `go test ./...` and the optional live frontend smoke test on your machine
before deployment. The boss and early-campaign difficulty under the new energy
rules are intentionally not claimed to have been balanced yet.

## v0.3.1 opening energy

Base maximum is four and base regeneration is three, including in the opening round. Added opening-budget combinations (no gear, regeneration only, maximum only, both), carry-over and saved-combat capacity/undo regressions. The frontend test and Python reference/catalog checks passed; run the Go suite on the deployment host.

## v0.3.2 compact combat screen

Offline frontend regressions cover the compact layout markup, all stance and gear labels, accessible card details (including disabled plays), dynamic targeting descriptions, full-size reference cards, previous-round summary and unchanged combat actions. Run `node tests/frontend-unit.js`. For visual checks, enter combat at 1366×768 and 1280×720 (and a narrow phone viewport). Verify the fighter and status panels, readability of all nine-zone grids, single-row horizontal hand scrolling, Info modal, Undo/End round, and pile counts. No combat rules or saved-game schema changed.

## v0.3.3 encounter-completion hotfix

Restored the shared `lastRound` renderer inadvertently removed in v0.3.2. The offline frontend regression reproduces the original error with a mocked successful Hermit’s Breathing Lesson action, then checks the resolved encounter, deck navigation, saved-aftermath rendering and continuation to encounter two. It also exercises reward and aftermath rendering with and without a fight summary. No server or save-format changes.

## v0.3.4 About page

Offline frontend tests verify the rightmost About navigation button, game description, GPL v3.0 notice, GitHub link, AI acknowledgment, and navigation back to an existing journey or the initial screen with no save changes.

## v0.3.5 opening stances and contributions

All stance copies are included in the first hand, with ordinary cards filling to seven; if more than seven stances are owned, all are included. Added Go regression cases for zero, one, three, seven and nine stances across twelve seeds, duplicate and upgraded copies, card conservation, no automatic activation and normal subsequent draws. The live frontend smoke test checks the opening-hand rule. Offline frontend checks verify the card labels, rules and About contribution links. The Go compiler is unavailable in this development environment; run `go test ./...` on the deployment host.

## v0.3.6 rules reference

Reorganized the in-game Rules page to match the existing journey, combat, opening-hand stance, equipment, targeting and reward mechanics. Added navigation and content checks for all eight reference sections, including rules accessible before a journey and return to an unchanged save. No backend, balance, card catalog or save-format changes.


## v0.3.7 — middle/late combat, hand size, rewards and synergy analysis

Chapter 2 regular opponents have 7 energy, Chapter 3 opponents 8. Every
Chapter 2 pattern now includes an upgraded attacking technique, and every
Chapter 3 pattern includes two. Final bosses, early opponents and shared
encounters retain their scripts. Independent CSV evaluation compared the old
and new patterns (means; raw attack/defense before opposing defense):

| Chapter | Patterns | Energy spent old → new | Attack old → new | Defense old → new |
|---|---:|---:|---:|---:|
| 2 | 48 | 3.56 → 5.77 | 7.67 → 11.85 | 7.63 → 11.50 |
| 3 | 57 | 3.77 → 6.91 | 8.98 → 16.30 | 10.12 → 15.51 |

Base draw falls from seven to six. Two hand-size items add one card each
without energy bonuses. The opening stance rule still applies even if the
stances exceed the equipped limit. Existing already-dealt hands are preserved;
legacy saves use the new limit on their next draw. Learning rewards now mix
rarities while preserving exactly one top-tier offer; shop profiles are unchanged.

Added Go regression tests for upgraded fixed and targeted enemy moves, pattern
budgets, mixed-rarity rewards, draws with equipment, legacy hand size, and
the stance opening-hand boundary. Offline frontend checks cover the new
synergy counts, duplicate/refined copies, reward preview text, gear bonuses,
and rules. The independent CSV validator verifies all 127 abilities, 27 items,
110 encounters and 168 enemy patterns, and `python3 tests/catalog_balance.py`
reproduces the full synergy analysis. The Go compiler is unavailable in this
development environment; run `go test ./...` before deploying. Difficulty
changes have not yet been validated by a complete human playthrough.


## v0.3.8 — targeted synergy catalogue expansion

Thirty new learnable ability designs make the nine-zone base affinity and
outgoing-synergy incidence equal in every zone. Previous 127 rows are unchanged.
The Go catalogue and smoke-test counts are now 157. Added Go and independent
Python checks for equal per-zone incidence and three new multi-card sequences,
plus a refined dynamic-target technique.

A two-pass 100,000-match random, one-round reference simulation was used to
identify underpowered narrow defensive designs and tune their defense grids.
Final run: seed 20261221, seven-card hands, five energy, skip unaffordable
cards, uniformly drawn base designs. Mean per-card drawn score percentages
(win plus half a draw, conditional on appearing in the hand):

| Rarity | Existing designs | New designs |
|---|---:|---:|
| Common | 48.98 | 48.59 |
| Uncommon | 51.02 | 50.16 |
| Rare | 51.33 | 53.96 |

This experiment preserves the historical seven-card simulator methodology;
the actual game has six base cards and three opening energy. The simulated
score is not an estimate of human win rate or of a card's independent effect.
Defensive decisions in real combat can be based on telegraphed enemies, unlike
the random simulator. Run the same comparison with
`python3 tests/card_balance.py --rounds 100000 --energy 5 --seed 20261221 --policy skip --out balance-results`.
The independent catalogue validator, simulator self-tests and offline frontend
tests passed. Full Go and browser integration tests require a Go-enabled
environment; the new cards need human playtesting.


## Weighted energy progression tournament

The default balance tournament allocates 2/8 of matches each to 3, 4 and 5
energy and 1/8 each to 6 and 7 energy. For nonmultiples of eight, whole-match
counts use largest-remainder allocation. Both players have the same budget
within a match. Each band uses the base seed plus its energy budget modulo
2^64; combined rates use exact summed raw counts. Fixed-energy mode remains
available through `--energy` or `WF_BALANCE_ENERGY`. See
`tests/CARD_BALANCE.md` for command lines and report schemas.

The independent Python simulator completed 1,000,000 progression matches
with 157 ability designs, seed 20261217, seven-card hands and skip policy.
Available energy summed to 9,250,000 across both players; paid energy was
8,990,765, with 5,812,975 successful plays. There were 173,894 ties. The
combined raw counts equal the sum of all five bands. The pooled drawn-score
percentages by rarity were starter 48.53, common 49.02, uncommon 50.91 and rare
51.12. Four-cost cards rise from 48.75 at 3 energy to 54.40 at 7 energy.

New Go and Python regression tests cover exact allocation, uneven match
counts, wrapped band seeds, deterministic results, and raw aggregation.
The Python tests and report verification passed. Go tests require a real Go
compiler, unavailable in this environment.


## v0.3.19 — light/dark theme

Run `node tests/frontend-unit.js` for the theme regression checks:
default light mode, light/dark switching, persisted preference, invalid or
unavailable browser storage, switching during a busy/recovering game,
and shared CSS ink filters and card surfaces.

Manual browser acceptance after deployment:

- Switch themes on Journey, My deck, Equipment, Rules and all three About catalogues.
- During combat, switch themes with a partly played hand; verify energy, damage,
  the active stance, Undo availability and hand scroll position do not change.
- Open the technique Info and target-selection dialogs in both themes.
- Verify readability of attack, defense, synergy, rarity, locked choices and
  all artwork, including cards without illustrations.
- Reload, start another journey, and verify the selected theme remains.


### v0.3.22 tests

* Verify maximum vitality increases without instant healing, healing is capped,
  equipping lower-cap gear clamps health, and draw gear stacks.
* Complete the journey, check that each victory/draw/defeat has the correct
  points, and submit initials. Check rejection of non-ASCII, punctuation,
  stale revisions, cross-origin requests, duplicate and unfinished submissions,
  and client-supplied score fields. Restart the service and verify persistence.
* Light mode is the default without stored preference; existing Dark mode
  choices survive refresh. All four status icons have hover text.


## v0.3.23 — ranked/practice isolation and audit trail

The Go suite adds HTTP regression coverage for ranked and explicit-zero-seed
practice journeys, private pile and seed redaction, persistence and reproducible
practice roads, legacy-save rejection, separate legacy and ranked score limits,
and structured audit records with no raw cookies or ignored client input.
The earlier TestJourneys resource check uses the equipment-adjusted maximum
vitality rather than a hard-coded 20. The frontend unit tests verify the
public pile-count projection, ranked and legacy score tables, and the absence
of a score submission form in practice/legacy mode.

On the deployment host, run the playbook; it executes
`go test -count=1 ./...` before installing the new binary. Then verify that
a blank-seed journey is ranked and a numeric-seed journey is practice,
inspect the browser's API response for draw counts but no future pile order,
and check the `WF_AUDIT` entries with journalctl. Existing saves must
remain available and old scores must be labelled legacy.


## v0.4.0 — campaign consequences

Added Go regressions for the three fight types, lethal timeout and double
knockout, surrender Face threshold and one-time resolution, guard mercy
selection, per-encounter points and objective bonuses, gear sales/exchanges/
refinement, return to shop after trading for training, replacement and
specialist learning, committed-round statistics, old rules-version handling,
and ranked score submission after death. The automated 100-journey test
retains 50 full-length journeys with lethal fights disabled in the fixture
and exercises actual lethal rules in the remaining 50.

The independent Python data checks validate all 157 techniques, 27 items,
116 encounters and 168 fixed combat patterns with the previous energy and
upgrade constraints. Offline Node tests cover new fight labels, laurel point
indicators, surrender eligibility, mercy and death-statistics rendering
alongside the previous tests. Go and live HTTP tests require the deployment
host's compiler/runtime; the installer gates binary replacement on them.

Suggested playtest: start a fresh unseeded journey, test a practice knockout,
a nonlethal defeat, surrender at Face 2, sparing a guard at low Face, a lethal
defeat and score submission. Verify each displayed laurel equals the actual
score increase, and that trading/refinement are reflected in combat armor.
Review lethal encounter frequency, point values and opponent difficulty
after several human runs.

## v0.4.1 — installation regressions

The exhaustive encounter test must accept legitimate lethal deaths (finished
phase, zero vitality, zero points, no pending combat/rewards, a death summary
and exactly one journey entry) as well as ordinary aftermath. It also
handles guard mercy decisions. The existing strict artwork-coverage test is
unchanged and covers all six additional campaign encounters. The independent
Python catalogue check now also validates every required WebP file and its
header before deployment, even on workstations without a Go compiler.


## v0.4.2 — reputation encounter alternatives

`TestReputationEncounterAlternatives` checks Face 0–10 and gold 0–4
for all eight affected encounters, including the healing cap, Face floor,
one-time points, gold spent statistics and server rejection without state
mutation. Forced-road bypass and multiple forced authority choices are
also covered. The exhaustive encounter test now respects option B's gold
ceiling when setting up a legal choice.

`node tests/frontend-unit.js` verifies the same eligibility boundaries,
forced-road precedence, disabled buttons and noncombat reward rendering.
`python3 tests/gear-catalog.py` verifies the eight data rows and their
point values, and rejects noncombat alternatives on final challenges.


## v0.4.3 — flawless victory and forced wealth thresholds

The new Go tests cover the global flawless-victory bonus below full health,
after armor/defense absorbs all damage, after damage in an earlier or final
round, in practice bouts, against lethal opponents and the final challenge,
with optional objectives and both mercy choices (including save/reload).
A damage-free draw still earns only its regular point. Lost Scroll choices
and Face/gold forcing are checked on the server, including multiple forced
cards and rejected bypass attempts. The frontend tests verify that the
global bonus is absent from encounter cards and that forced gold conditions
and actual mercy rewards are displayed correctly. The Python catalogue test
also checks a conservative upper bound for points before the final boss
(143), preserving its share of the possible total.


## v0.4.4 — conditional stance defense and round healing

Backend tests exercise stance-only, armor-only, repeated guard plays,
replacement and continued stance effects, start-of-round healing and
stacking/caps, no duplicate healing from Undo/reload or mercy, healed damage
in timeout and flawless scoring, and practice injury recovery. The browser
tests verify conditional defense totals, updated bonuses and gear labels,
bribe text without combat effects, and healed-damage summaries. The independent
random-hand simulator uses the same conditional rule and its self-test includes
repeated defenses.

## v0.4.5 — final challenge timeout

The frontend regression covers a damage lead with both fighters still standing
after eight rounds, on both the aftermath and reloaded completed journey.
The Go regression checks that the recorded final result, points, and completed
journey agree; a knockout still wins.


## v0.4.6 — final duels and ranking continuity

The Go regression checks all three final masters, including the reported
37 damage dealt vs 6 received with 7 enemy vitality remaining; proportional
damage defeat despite a raw damage lead; tied proportions; a winning
last-round knockout; simultaneous and player knockouts; flawless points;
and the unchanged lethal timeout rule. It checks the resulting summary,
journey log, final outcome and point total. A current-version ranked save
must stay ranked, while earlier ranking rules stay unranked. Frontend tests
check both result screens, the final encounter explanation and points,
historical defeats under the prior rules, and lethal timeout explanations.
The independent Python catalogue test checks all three final masters are
eight-round duels and the 150-point boss award remains more than the maximum
non-final score.

## v0.4.7 — armor refinement preview

The frontend regression covers single- and multi-zone armor, before/after
values, current card values, one refinement per visit, already refined or
unaffordable items, Face discounts, armorless items and roadside merchants.


## v0.4.8 — cutpurse surrender

Server regressions check the strict proportional lead (even with a raw
damage deficit), full rewards and flawless bonus, tie and loss penalties,
no early/duplicate surrender, and lethal player/double knockout outcomes.
Other lethal encounters retain knockout-only timeouts. The catalogue check
ensures only the Roadside Cutpurse opts into this rule. Frontend regression
checks the encounter, combat and aftermath text and previously recorded
defeats. Opponent surrender is scored as victory, not the player's surrender.


## v0.4.9 — scoped encounter messages

Regression checks the reported sequence: previous gold and Slip Left rewards,
then the Patient Fisherman offering Feint Low. The server tracks and exposes
only the active encounter's messages while retaining rolling history, including
save/load, legacy recovery when an exact boundary exists, no guessing without
a boundary, scoped reward completion, skipped roads and bounded history.
Frontend checks isolate the main reward/aftermath panels from the expandable
journey log and cover missing scoped messages on old saves.

## v0.4.10 — Feint High balance

The independent catalogue checks verify the high-row defense, unchanged cost
and synergies, and both base and upgraded enemy sequence evaluation.

## v0.4.11 — Technique tags and themed learning

The independent CSV check validates tags on all 157 designs and the exact
rarity/Face coverage of all 27 themed encounter rewards, including Stone
Steps. The offline frontend test verifies card labels, compact hand layout,
tag search/filtering, encounter descriptions and mixed rarity formatting.
Both checks and the independent synergy/enemy-pattern balance check passed.
Added Go regressions for invalid filters, all themed offers across seeds and
Face levels, actual Stone Steps choices, off-pool rejection, tagged
replacement lessons and legacy pending offers. The Go compiler is not
available here; the Ansible pre-install Go tests must pass before deployment.

## v0.4.12 — contextual tutorial

The dependency-free JavaScript tutorial regression checks all 20 topics, one
active popup, missing/conditional targets, acknowledgement, skip, reset without
changing the journey, cookie parsing and attributes, blocked cookies, existing
dialogs, busy/recovery guards, and popup coordinate clamping. The existing
offline frontend regression suite also passes. An optional Playwright browser
regression exercises rendered screens, browser reloads/tabs, keyboard dismissal,
mobile viewports and the site's CSP; the local Chromium executable is missing
its actual browser binary here, so this test could not run. Real-browser visual
and keyboard acceptance remains necessary. No game engine or server code
changed; Go tests will run in the existing Ansible deployment.

## v0.4.13 — localization

- `node tests/i18n-unit.js`: eight locales, browser language negotiation,
  saved selection, blocked browser storage, fallback, numerical reward
  formatting, upgraded card names and display-only DOM translation.
- `python3 tests/locale-catalog.py`: 1,142 unique keys with all seven
  translations and matching template placeholders; all 157 ability names,
  27 equipment names/descriptions and 116 encounter names/descriptions/choices,
  plus all 20 tutorial topics.
- Existing frontend and tutorial unit tests, gear/catalogue checks and JS
  syntax checks passed.
- The new HTTP static-script delivery test and existing Go tests are
  scheduled by the Ansible deployment. A Go compiler is not available in
  this build environment, so those tests have not been run here.
- The optional browser regression includes switches on the intro and combat
  screens, reload persistence, and no extra game actions. It has not run
  here because a functioning Chromium binary is unavailable.
- The independent deployment configuration test could not run because
  Jinja2 is not installed here. The Ansible source-file list includes both
  new JavaScript assets.

Technique flavour text and detailed reference prose retain an English fallback.
Translations should be reviewed by native speakers.

## v0.4.14 — first-round surrender restriction

Frontend regression tests confirm that surrender is hidden in round one,
regardless of Face or fight type, and visible from round two with the existing
2-Face requirement. The Go campaign test rejects a first-round surrender
without modifying the run, resolves an actual first round, and checks that
surrender thereafter retains the damage already taken and discards further
uncommitted damage. The frontend, tutorial and localization tests passed;
the Go test is included in the deployment's existing test step (a Go compiler
is not available in the current build environment).

## v0.4.15 — fuller localization and zone hints

- `node tests/i18n-unit.js`: all eight locales, compound rewards and travel
  progress, technique flavour, catalogue labels, title and unchanged numerical
  values; nine distinct short zone labels per locale, expanded accessible hover
  labels, unchanged action IDs and score initials.
- `python3 tests/locale-catalog.py`: all 157 ability names and descriptions,
  27 item designs, 116 encounter definitions, 21 tutorial topics and static
  Rules/About reference text checked for translation keys and placeholders.
- `node tests/frontend-unit.js`, `node tests/tutorial-unit.js`,
  `python3 tests/gear-catalog.py`: passed.
- The optional browser regression was updated for the new tutorial topic.
  Chromium could not launch in this environment (browser binary missing).
  Go unit/integration tests remain part of the Ansible deployment; no Go
  compiler was available here. This patch changes presentation only.
- Translations are initial AI-assisted translations, not native-speaker-reviewed;
  unrecognized runtime/server text retains its English fallback.

## v0.4.16 — French

Added French translations to all 1,465 existing dictionary keys, preserving
the other eight locales, stable English keys, and every numeric placeholder.
Includes card names and flavour text, encounter choices, equipment, dynamic
rewards, the full Rules and About reference, and all 21 tutorial topics.
French uses HG/HM/HD, MG/MM/MD, BG/BM/BD with localized accessible hover names.

- `node tests/i18n-unit.js`: passed for all nine locales, including French
  browser language (fr-FR, fr-CA), saved language preference, localized
  title, sample text and zone labels.
- `python3 tests/locale-catalog.py`: passed, all 1,465 rows have eight
  translations, with complete catalogue, Rules, About and tutorial coverage.
- `node tests/frontend-unit.js`, `node tests/tutorial-unit.js`,
  `python3 tests/gear-catalog.py`: passed.
- JS syntax checks passed. Browser regression includes the French selector
  and title; no runnable Chromium or Go compiler was available here.
  Translations are AI-assisted and not reviewed by native speakers.

## v0.4.17 — illustrated title screen

- New self-hosted, original ink-wash landscape: 1700 × 708 WebP, content-hash
  URL; Go's existing restricted static handler serves it with immutable cache
  headers for matching hashes. Dark/light mode uses the existing ink inversion
  with screen/multiply blending.
- The title screen appears on initial load and reload, even when a run exists.
  Home and resume are local view changes; the current run and revision are
  unchanged. A completed journey can still be reviewed and submitted.
- Start without a save creates a ranked journey by default. Advanced options
  permit an optional practice seed. Existing saves require confirmation
  before replacement. Existing encounter Continue still advances the journey.
- Offline frontend tests exercise title rendering, image hash, begin/continue,
  completed result, new-game confirmation/cancel, no-POST Home navigation,
  seeded and standard starts, and existing encounter continuation.
- All nine languages include the new title-screen strings. Tutorial tests
  check that Home has no forced popup; the welcome hint now begins on the
  first travel view. Existing tutorial cookie format and topic IDs are retained.
- `node tests/frontend-unit.js`, `node tests/tutorial-unit.js`,
  `node tests/i18n-unit.js`, `python3 tests/locale-catalog.py`,
  and `python3 tests/gear-catalog.py`: passed. JS syntax checks passed.
  Catalogue check covers 1,479 keys and all nine languages; artwork check
  covers 305 WebP files.
- Added Go HTTP tests for the title image (GET, HEAD, cache hash and rejected
  POST); browser regression covers Home/resume, confirmation dialog, language,
  new tutorial timing, images and reloads. The full Go and browser suites
  could not run here: the Go compiler and Chromium executable were missing.

## v0.4.18 — social sharing and Chinese title subtitle

- Added a dedicated 1200 × 630 JPEG social cover (adapted from the title
  landscape), Open Graph metadata, large-image social card metadata and
  image alt text in the initial HTML. Metadata points to the public
  game domain, with no dependence on JavaScript, cookies or
  user-provided Host headers. English is used for the shared public preview.
- Only the explicitly embedded JPEG route is exposed; GET and HEAD are
  accepted, POST rejected. Existing hash-cached WebP artwork is unchanged.
  Ansible's artwork discovery and stale-file handling include the JPEG.
- Chinese title-screen genre label uses 肉鸽牌组构筑游戏, consistent
  with the About text. Other genre terms remain natural loanwords.
- Offline frontend, tutorial, i18n, locale/catalogue, artwork/metadata,
  deployment YAML/template and JavaScript syntax tests passed.
- Added Go HTTP regression checks for the initial metadata, no session
  cookie, GET/HEAD, JPEG dimensions, POST rejection and unlisted JPEG
  rejection. The Go compiler is unavailable here; Ansible runs these
  tests before updating the application. Actual messaging-app previews
  need to be checked after deployment.

## v0.4.19 — French terminology

- Use “Jeu de deckbuilding d’arts martiaux” in the header and
  “Un jeu de deckbuilding roguelike” on the title screen; the About
  description uses the same genre name.
- Use masculine “seed” consistently in practice journey labels, forms,
  validation, instructions, rules and score submission text. The full
  rules explain the seed as the initial value of random generation.
- Only French translations are changed, plus frontend asset/release
  version markers. No game rules, save data or score eligibility change.
- French regression tests, all nine-language coverage checks, offline
  frontend and tutorial tests, and JavaScript syntax checks passed.

## v0.4.20 — optional adaptive soundtrack

- Six original Sound-generated themes: title, travel (approved third mix),
  practice, ordinary duel, lethal (approved second take), final master.
  No external streams. 59.2 s title and 71.2 s other loop masters; stereo
  112 kb/s MP3. The approved wind layer is reused softly in the title.
  All WAVs/MP3s decode correctly, durations, levels and encoded sizes checked;
  loop preparation overlaps 0.8 s of existing material. Auditory loop quality
  and the new tracks still require listening in a real browser.
- Default music Off, saved On/Off and volume preferences (35% initial).
  No music requests until enabled and a user gesture has unlocked Web Audio.
  Content-hash URLs, at most two decoded tracks cached, 0.8 s scene crossfades.
  References retain the last primary scene. Changing combat rounds, language,
  theme or cards does not restart the music. Failure never blocks game actions.
- Header toggle, accessible volume input under About and all nine languages.
  Existing scoring, save format and tutorials unchanged.
- New Node controller regression tests exercise all six scene choices,
  on/off and gesture gating, cached tracks, rounds/ref views, volume,
  rapid scene changes and mute during pending downloads, storage failure,
  failed downloads and unavailable Web Audio. Tests also verify asset hashes.
- Go HTTP integration verifies public GET/HEAD, hash caching, byte ranges,
  correct audio MIME type and rejected POST/unlisted routes. Ansible copies
  the six compressed files explicitly before Go tests/build. An optional
  real-browser check covers playback and volume alongside tutorials. Go and
  Chromium are unavailable in this environment; run those checks on target.


## v0.4.21 — phone portrait layout

- Auto uses CSS viewport width <= 600px and portrait orientation, with explicit
  Portrait/Standard overrides persisted by localStorage. Resize, portrait
  preview, orientation changes, blocked storage and invalid stored values
  covered by dependency-free tests. No state, scoring, API or music changes.
- Shared DOM, two-up readable combatants, primary synergy grids retained,
  detail disclosure for hit/history/stance/armor grids (automatically revealed
  for the armor tutorial), two-card horizontal hand, touch-sized controls and
  sticky round toolbar in normal document flow. Keyboard and visual order agree
  when layout changes. The short-height fallback keeps controls in normal flow.
- Compact menu, full-width encounter choices with art alongside description,
  two-column deck/reward/equipment views, resource and zone tap hints, language
  coverage and dialog bounds. Existing hover titles remain available.
- `node tests/mobile-unit.js`, frontend, tutorial, localization and soundtrack
  unit tests plus catalogue coverage checks validate the local state and
  structure. Existing Go/Ansible assets and interfaces are unchanged.
- Extended `tests/tutorial-browser.js` for actual phone viewport geometry at
  320/375/390/430 CSS pixels, touch scrolling/info dialogs, no page overflow,
  portrait/landscape switching, stored manual override and all languages.
  Run with Playwright + Chromium; optional `PORTRAIT_SCREENSHOT=/tmp/portrait.png`
  saves a screenshot. Chromium binary is unavailable in the current workspace:
  real rendering, device text sizes, scrolling and sticky behavior still need
  a browser/device playtest.


## v0.4.22 — compact portrait combat planning board

- Sticky top strip in Portrait: enemy effective attack/defense, exact
  projected incoming damage by zone, active synergy (union of immediate,
  round and stance masks; persistent wins overlap; no history-only marks).
  Both vitality totals visible. Full fighter grids, card sequences and
  synergy/stance/armor information expand with Details. Tutorial targets in
  the folded overview are temporarily revealed without changing the player's
  disclosure choice.
- Less vertical space: combat-only single-row collapsed header, compressed
  journey metadata, tighter card spacing, numeric energy with preview in one
  toolbar row. Regeneration/draw details remain in expanded combat information.
  Round controls retain 44px targets; the two sticky bars become static on
  very short screens. Desktop retains the original full overview.
- Anchor the hand's viewport position across same-fight renders when it was
  visible and the page was scrolled, without changing API calls, damage,
  synergy, combat actions, saved state or scoring.
- Dependency-free tests validate the four grids with explicit stance/armor
  numbers, changing defenses and synergy masks, overlap and history rules,
  viewport anchoring, localization and temporary tutorial details. Optional
  Playwright tests cover phone widths, sticky positions, detail expansion,
  live guard/undo updates and no extra requests. Chromium is not available
  here, so the real-browser/device geometry tests remain to be run.

## v0.4.23 — browser automatic darkening and grid contrast

- Declare `only light` in the initial HTML metadata and explicitly declare
  the selected color scheme in CSS and in the metadata on theme changes.
  This opts out of Chromium's automatic webpage darkening where supported.
  Light remains the default regardless of the operating system preference;
  the player's stored theme still takes precedence. Neither layout choice
  nor theme changes the journey or its eligibility for high scores.
- Opaque colored grid cells in both palettes preserve readability over
  artwork. Automated contrast checks require at least 6:1 for attack,
  defense, synergy, damage and history marks and their colored backgrounds.
  The original parchment/charcoal surfaces and art polarity are retained.
- Frontend, tutorial, localization, music, mobile and catalog tests pass.
  Optional Playwright tests emulate a dark OS preference and request
  Chromium's automatic-darkening override where supported; they verify
  the declared theme and computed cell palette, and can save screenshots
  using LIGHT_THEME_SCREENSHOT and DARK_THEME_SCREENSHOT.
- Chromium binaries are unavailable in this workspace. Actual paint
  behavior in Brave and other Android browsers remains to be verified.
  Some browser-specific forced-darkening features may disregard the
  page's opt-out; disable website darkening for this site if necessary.

## v0.4.24 — shop hints and portable self-hosting documentation

- Added one-time Leave shop and armor refinement tutorial topics (23 topics
  total). Refinement targets only owned, unrefined pieces with armor when the
  shop offers the service and it has not been used. A price-locked button can
  still explain what the player could improve. The hint explains the +1 armor
  preview without performing a purchase. Existing tutorial cookies, skip and
  reset remain compatible. Four new text keys cover all nine languages.
- Unit tests cover the shop-specific selectors, absent and later-available
  targets, disabled prices, used services, previous acknowledgements and
  cookie reload. Frontend, tutorial, locale, catalog, music and mobile checks
  passed. Added an optional browser test for both shop topics and an old
  cookie; Chromium is unavailable in this build environment.
- Moved deployment, renewal, maintenance and log review to INSTALL.md,
  removed personal deployment details and require an operator-provided
  inventory and HTTPS domain. The private inventory is ignored by Git.
  Public game sharing URLs are intentionally unchanged.
- APT and DNF package selection and SELinux configuration now include the
  RHEL-compatible distribution family. Offline YAML, supported distribution
  routing, explicit domain validation and TLS template checks passed.
  The new target families need live tests; HTTPS on Enterprise Linux requires
  appropriate package repositories. Ansible itself, Go and the browser
  binaries are not available here for live provisioning or full integration
  tests. No Go game logic or save schema was changed; deployment still runs
  its Go test gate before replacing the service.

## v0.4.25 — early inventory validation and quieter deployment

- The deployment checks inventory aliases for accidental variable assignments,
  and checks the required HTTPS domain, before gathering remote facts.
  A malformed inventory stops the entire play rather than attempting SSH to
  a variable name or continuing on a subset of hosts. Local-only HTTP still
  needs no domain. The inventory example uses a clearly labelled group
  variables section; host-specific inline variables are still supported.
- Source-file stat checks no longer compute unused metadata. One quiet
  assertion reports only missing/non-regular source filenames, without
  repeating each successful stat result. Other assertions are quiet on
  success; failures and Go test failures remain visible. The default
  callback hides skipped results. The stale-artwork cleanup iterates only
  over paths that actually need removal.
- Offline configuration tests pass for invalid host entries, missing and
  invalid domains, regular/missing/non-regular files, empty and non-empty
  stale artwork sets, Linux package selection and TLS templates. Frontend
  code is unchanged apart from the release version; the normal frontend
  regressions pass. Ansible is not installed here, so the new playbook was
  not executed on a live server.

## v0.4.26 — browser icons and release presentation

- Added a multi-size ICO (16, 32, 48 and 64 pixels) and 180-pixel PNG
  bookmark icon, matching the game's typographic red seal. The embedded
  server allowlists the two exact paths, MIME types and GET/HEAD methods;
  the Ansible source list includes both icons. Offline metadata and
  embedded PNG/ICO dimension checks pass.
- The About page distinguishes GPL-3.0 code from the original visual and
  audio assets, explains AI-generated artwork and soundtrack, links the
  CC0 1.0 dedication and asset credits, and briefly explains saved-game
  cookies, logs and public score submission. The repository's existing
  GPL license is not modified; the asset dedication covers rights held
  by the project author only. All new About text is covered in nine
  languages.
- Frontend, tutorial, localization, artwork, music, mobile and offline
  deployment checks pass. Added Go HTTP tests for icon delivery, header
  types, cache policy, absence of session cookies and rejection of
  unlisted paths/methods. The Go toolchain and browser binaries are
  unavailable in this workspace, so real HTTP/browser verification remains
  to be run by the deployment test gate and on a device. No gameplay or
  balance changes.

## v0.4.27 — small technique balance adjustments

- Feint Low now defends all three lower zones by 1, mirroring Feint High.
- Open the Gate now attacks the middle-center zone by 1 and defends the
  two middle-side zones by 1 each.
- Hidden Blade Hand now defends the top-center and middle-center zones
  by 1 each. Its existing choosing of a top-row target for 4 attack
  (5 when refined) is unchanged.
- Costs, affinities, synergy masks, refinements, tags, rarities and
  reward pools are unchanged. The shared technique data also applies
  when opponents play these cards.
- Catalog regression checks cover the exact grids, energy costs,
  synergies, normal and refined variants, and all three legal Hidden
  Blade Hand targets. All 168 enemy sequences remain legal; global
  synergy usage and distribution are unchanged. Frontend, tutorial,
  localization, music, mobile and offline deployment checks pass.
  The Go toolchain is unavailable here; Go tests remain part of the
  Ansible deployment gate.

## v0.4.28 — shop choices, upgrade wording, combat risk and ranking

- Removed the two redundant free-shop skip alternatives, preserving other
  shops' meaningful choices and the free Leave shop action.
- Red Lantern Ambush uses inclusive max Face 5 and max gold 5 for its
  free +2 vitality meal. Other bandits retain the prior limits.
- County Patrol and Provincial Guard are lethal; early/shared watch
  encounters remain duels. Bribes and mercy after a victory remain
  available. An already-started fight retains its saved combat type.
- Lethal timeout defeats with both combatants alive record opponent
  withdrawal without altering the result, points, rewards or penalties.
  Voluntary surrender in lethal combat explicitly says the opponent lets
  the player live. Fatal fights never get a withdrawal flag.
- Added three independent risk tutorials and badge tooltips, standardized
  upgrade terminology (old localization keys retained for historical
  logs), and displayed saved ranking mode on the home screen.
  Ranking version remains 1; old unranked saves are not reclassified.
  Audit snapshots include the ranking rules version.
- Offline frontend, tutorial, locale, gear/catalog, music, mobile and
  deployment configuration tests pass. Catalog validation covers all
  168 legal enemy sequences and all 25 tutorial topics in nine languages.
- Added Go regressions for free shop entry/exit, meal boundary conditions,
  lethal later-authority outcomes and mercy, survival messaging, and
  ranked high-score submission after a lethal defeat and server restart.
  Go and real browser tests could not be executed in this workspace;
  the Go suite runs during Ansible deployment.

## v0.4.29 — starter deck and synergy chains

- The independent catalogue test asserts exactly 12 distinct starter cards,
  the revised grids/costs/upgrades, nine-zone coverage, separate follow-ups
  for each offered zone, and reachability between all twelve techniques.
  It also checks exact equality of catalogue-wide outgoing and affinity
  incidence per zone, all 168 enemy patterns, and the three-card starter
  chain at 3 energy.
- Updated Go catalogue, combo, upgrade-copy and enemy-pattern regressions,
  reference simulator examples and HTTP frontend smoke expectations.
- Offline frontend, tutorial, localization, music, mobile, gear/catalogue,
  deployment configuration and reference-simulator self-tests passed.
  Go and live HTTP tests remain to be run by the Ansible test gate.
- An exploratory one-round comparison over 1,000 paired six-card hands
  against chapter-one enemy patterns at 3 and 4 energy motivated cheaper
  1-energy side guards. It is not a whole-journey difficulty simulation.


## v0.4.30 — equipment tutorial

- Offline tutorial and frontend tests cover empty-slot auto-equipping,
  acquisition into an occupied slot, the newest spare item, one-time
  acknowledgements across reloads, the collapsed portrait menu and
  viewport rotation, and suppression during combat.
- All 27 tutorial topics are translated in the nine supported languages.
  Offline frontend, tutorial, localization, music, mobile, catalogue and
  deployment configuration checks pass.
- Added a Playwright regression exercising purchase, both hints, rotation,
  explicit equip and reload. The Chromium executable was unavailable in
  this workspace, so the optional browser regression could not be run.


## v0.4.31 — screen-lock muting and encounter presentation

- Music controller mocks cover visibility and page lifecycle events, paused
  loop continuity, scene changes while hidden, pending downloads, rapid
  visibility changes, resume failure followed by a gesture, manual off,
  permission opt-in/denial, idle vs locked, simultaneous lock and visibility
  blocking, stale lock callbacks, and saved preferences.
- Frontend tests verify that standard lethal cards show their rules only in
  the badge tooltip, yielding encounters retain their exception, and mercy
  remains a post-victory decision. New text is covered in all nine languages.
- Offline frontend, tutorial, localization, music, mobile, catalogue,
  deployment configuration and reference simulator checks passed. Real
  Windows/Android screen locking and the optional Chromium regression were
  not tested here; the Chromium and Go executables are unavailable.


## v0.4.32 — mobile app minimization

- Music controller tests simulate blur/focus without visibility changes, a
  missed event caught by the focus check, freeze/resume, overlapping hidden
  and unfocused states, lock combined with focus, loop continuity, gesture
  recovery, and stopping the focus check when music is switched off.
- On Android with music enabled, press Home or switch to another app without
  locking the screen. Verify silence, then return and check that the same
  soundtrack resumes. Repeat with the device locked, a different browser tab,
  and music manually disabled. Browser behavior must be verified on-device.


## v0.4.33 — encounter VP rebalance

- Independent catalogue validation checks the risk/reward scoring policy
  for all 183 options, including the intentional exceptions, and proves
  that the 200-point final reward exceeds the 192-point conservative
  pre-final bound (4 points × 48 regular encounters).
- Go regressions cover actual catalogue practice/duel/lethal win points,
  flawless bonuses, free shop entry, paid/free rest, honor and avoidance,
  score submission, and archival of earlier rules version 1 scores and
  journeys without losing earned points or complete statistics.
- Frontend regressions check updated displayed base and objective points,
  the new 200-point final reward, and unchanged historical results.

## v0.4.34 — synergy preview and tutorial wording

- `node tests/frontend-unit.js`: hypothetical replacement of immediate and stance synergy, accumulated round synergy, duplicate zones, zero-cost clamping, and unchanged actual turn state.
- `node tests/tutorial-unit.js`: short contextual synergy topics; additional topics appear only when the relevant card is present, and acknowledged topics remain one-time.
- `CHROMIUM_PATH=/usr/bin/chromium node tests/tutorial-browser.js`: hover/tap preview, actual Play cost unchanged, dismissal and no API request from previews.
- `node tests/i18n-unit.js` and `python3 tests/locale-catalog.py`: all nine languages, including loss/draw and tutorial strings.

## v0.4.35 — isolated HTTPS test instance

- `python3 tests/deploy-config.py`: production defaults unchanged, test instance
  variables and separate systemd unit/state directory, invalid shared paths
  and ports rejected, independent proxy and log names, production ACME tasks
  excluded for test mode, cookie forwarding, TLS health marker, config rollback.
- `go test -count=1 ./...`: HTTP regression checks simultaneous production and
  test cookies on the same hostname, separate journey saves and high scores,
  distinct test page marker, noindex header, and health responses.
- `node tests/tutorial-unit.js`: test tutorial cookie cannot consume or replace
  the production cookie; test page title distinguishes the environment.
- Live smoke test on target after deploying with `-e wf_test=true`: check
  `systemctl status wandering-fist wandering-fist-test`, production HTTPS health
  and test HTTPS health independently, start/resume a journey in each browser
  tab, and verify distinct high-score lists. Check that only the test service
  restarts on a test-only upgrade and Nginx has distinct log files.


## v0.4.36 — combat-grid help and pile inspection

- `node tests/tutorial-unit.js`: 33 topics, separate filled-grid targets,
  one-time acknowledgment, existing cookies and temporary portrait expansion.
- `node tests/frontend-unit.js`: active-grid markup, expanded pile card
  variants, presentation-only shuffle, empty and older-server fallback,
  immutable actual energy costs and no mutation of the public pile contents.
- `node tests/mobile-unit.js`, `node tests/i18n-unit.js`,
  `python3 tests/locale-catalog.py`: responsive board and all nine languages.
- `go test -count=1 ./...`: unordered grouped HTTP projection, no draw order
  or IDs, unchanged private state and deterministic projection under reversal.
- Optional `CHROMIUM_PATH=/usr/bin/chromium node tests/tutorial-browser.js`:
  first nonempty triggers after play and undo, hover/tap help after dismissal,
  actual card details in pile dialogs, popup bounds and zero extra action
  requests. Verify on a real phone, especially when the keyboard or browser
  bars resize the viewport.

## v0.4.37 — progressive disclosure of combat grids

- `node tests/frontend-unit.js`: history stays hidden with an ordinary deck
  or before a history technique is first drawn; appears with an empty history
  mask, persists after the card leaves the hand and between fights, and is
  hidden after the last relevant technique is forgotten. Check separate
  active stance bonus grids and equipped armor.
- `node tests/tutorial-unit.js`: 34 topics, sequential history card/grid
  acknowledgment, legacy cookies and persistence across reloads. History grid
  tutorial does not depend on a filled symbol and cannot precede the card.
- `node tests/i18n-unit.js` and `python3 tests/locale-catalog.py`: both history
  explanations localized in all nine languages.
- Optional `node tests/tutorial-browser.js`: acquire then draw a history card
  in portrait layout, verify card-to-grid tutorial sequence, temporary details
  expansion and persistent grid discovery on reload.

## v0.4.38 — guided journey regression tests

- `TestTutorialReplay` follows the actual server-projected recommendations
  through all eight lessons, serializing and reloading each accepted state.
  It checks all three victories, required rewards, upgrade, equipment, final
  completion, zero campaign RNG calls and independence from catalogue order.
- `TestTutorialCheckpointAndDeviation` checks Undo, checkpoint restart,
  required shop learning outcomes and preservation of earlier lessons.
- `TestTutorialHTTPIsolation` checks independent regular/tutorial cookies,
  cross-slot rejection, no ranked submissions, revision checks and private
  checkpoint data. The deployment playbook includes these tests in its early
  `go test -count=1 ./...` gate.
- Offline frontend tests cover the dedicated save mode, resume and return,
  restart confirmation, highlighted actions and the shared detailed shop
  chooser; locale checks include all authored guide messages.
- The three recommended combat sequences were checked with a separate model
  using the current card data. Actual Go test execution and real browser
  acceptance were unavailable in this build environment; run the deployment
  gate and try Learn the Way in the test instance before deploying to production.

When changing card or encounter balance, rerun the guided replay test. If a
scripted exercise no longer works, adjust the authored hand and sequence. If
old tutorial checkpoints are no longer compatible, increment tutorialVersion
and allow learners to restart the tutorial; do not invalidate ranked saves.

## v0.4.39 — upgrade previews and equipment navigation

- The offline frontend regression covers all eight upgrade kinds, including
  discounted energy, already upgraded copies, and a local touch toggle that
  must not send any action or mutate an ability.
- Mobile tests check that Equipment is available in the collapsed menu, with
  the compact combat header prioritizing Equipment.
- Locale tests cover the new preview controls and tutorial instructions.
- The optional Playwright regression checks mouse hover, tap-to-toggle and
  the equipment tutorial's target after rotation. Chromium was unavailable
  in the patch build environment; verify these interactions on the test
  instance. No server rules or catalogue data changed.


## v0.4.40 — guided tutorial test-proxy regression

- Offline deployment checks require exactly the regular and guided tutorial test
  cookies in the test Nginx proxy's Cookie header, for IPv4 and dual-stack
  configurations. Both production cookies remain excluded.
- The HTTPS HTTP integration test uses a cookie jar to start the tutorial from
  a fresh browser, accept the first encounter, reload the combat, and switch
  to a separate regular journey. It exercises production and test cookie names.
- After deploying to the test listener, open a fresh private browser window,
  start Learn the Way, select Accept the challenge and confirm combat opens.
  Reload and confirm the tutorial combat resumes. Return to a regular journey,
  then reopen the tutorial and confirm the combat remains saved. This verifies
  the actual Nginx forwarding, which a direct Go HTTP test cannot exercise.


## v0.4.41 — combat soft-lock recovery

A reported Proud Apprentice practice fight reached round two (revision 99)
successfully in the audit log. The fixture omits all session and audit
identifiers; never import it into a live player's save directory.

- `node tests/frontend-unit.js` renders the reconstructed round-one view
  and reported round-two save with real catalogue values, checks six enabled
  Play buttons, simulates a stalled response body, and verifies recovery by
  GET, without replaying the POST. The original freeze was not reproduced.
- `node tests/tutorial-unit.js` simulates scroll and modal-opening exceptions
  and a native dialog closing unexpectedly; the action lock must clear.
- `go test -run TestReportedProudApprenticeSave -count=1` loads the sanitized
  fixture via the real save loader, plays and undoes a card, then resolves the
  fight and continues travelling. Ansible copies this fixture before running
  the regular Go test gate.
- Optional `node tests/tutorial-browser.js` exercises the reported round
  transition, reload and next Play click in desktop and portrait layouts.
  Go and real Chromium were unavailable in the patch environment: run these
  checks on a suitable machine, and deploy to the test listener first.

## v0.4.42 — guided combat carryover and mobile callouts

- `TestTutorialReducedCarryover` recreates the reported practice fight:
  High Block, Checking Palm and Right Cross Punch consume round-one energy
  and leave vitality 14/20 versus 11/12. Left Gate Guard, Wide Attack and
  Low Sweep then leave zero energy with predicted damage of 7 dealt and 5
  received in round two (4 before the v0.4.56 Needle Fist buff). The guide must recommend End round, not Left Cross
  Punch, and remain usable in the unscripted third round.
- `TestTutorialReplay` still requires the full authored sequence to succeed
  without adaptive advice, and every recommended play to have legal cost and
  an explanation. The adaptive planner is bounded, read-only and tutorial-only.
- `node tests/frontend-unit.js` checks the exact recommended card, predicted
  damage, disabled-card guard, sticky-bar positioning and target selection.
- Optional `node tests/tutorial-browser.js` checks the last card in a
  horizontal hand on desktop and phone, Locate without POST, and following
  the next recommendation after Play.
- Independent catalogue arithmetic reproduced the exact screenshot values.
  This patch environment had no Go compiler or Chromium binary; run the
  deployment's Go test gate and the optional browser regression before
  production rollout.

## v0.4.43 — archived equipment

- `TestScoreSubmissionHTTP` records refined gear, unequipped inventory,
  renewing armor, opening synergy and effective equipped totals; it then changes
  the item catalogue and verifies the original snapshot through the score API.
- `TestRankedDeathScoreAfterReload` checks that a newly submitted journey with
  no gear has an empty item list and base stats. Older scores retain a missing
  equipment field.
- `node tests/frontend-unit.js` checks detailed score rendering including
  historical armor, equipped and unequipped items, base stats for an empty
  inventory, legacy scores and escaped item names.

## v0.4.44 — hybrid corner stances

- `TestHybridCornerStances` checks all four affinities, one corner each,
  both conditional bonus masks, non-stacking, upgrades, replacement, actual
  combat play/Undo and committed round persistence.
- The catalogue incidence gate requires equal used/given counts in every
  zone: 19/45/19, 32/44/32, 17/46/17.
- `tests/gear-catalog.py` independently checks the four designs, upgrades,
  artwork, enemy legality and themed reward pools.
- `tests/frontend-unit.js` verifies both grids, corner synergy and the
  upgrade highlight without changing the played values.

## v0.4.45 — stance catalogue growth regression

The v0.4.44 deployment log reported only `TestStancesInOpeningHand`
failing because it still expected seven stance designs. The revised test
covers the normal hand-size limit, one beyond it, the full current stance
catalogue and the full catalogue plus two duplicate instances, for twelve
seeds in each case. The rest of the checks are unchanged.

## v0.4.46 — deck and reward inspection

- `node tests/frontend-unit.js`: deck shortcut, zone filter matches either affinity or any outgoing synergy duration, upgraded copy counts, combinations with search, unfiltered combat/synergy totals, and read-only previews for exact rewards (including locked choices and the catalogue).
- `python3 tests/gear-catalog.py` and `python3 tests/locale-catalog.py`: validate encounter definitions and all new opponent labels in all supported languages.
- In a browser, click the Deck stat, toggle each zone and combine it with a search. Verify the card count changes but the deck-wide totals do not. On a shop visit, inspect and cancel the technique upgrade chooser at desktop and portrait phone widths; confirm that it wraps into columns and the cancel button remains visible. Preview a fixed technique and a fixed equipment reward before accepting an encounter.

## v0.4.47 — desktop deck summary layout

The frontend test checks that the two summaries share a container only on My deck. The mobile layout test checks that the two-column rule is restricted to standard layout at 800px or wider. In a browser, verify the two summaries sit side by side at desktop width and remain stacked in portrait mode and narrow windows.

## v0.4.48 — leaderboard alignment

The layout regression checks left alignment of the ranked and legacy result cells, no extra left inset on initials buttons, and consistent right alignment of the journey-detail points column. Verify both ranked and legacy rows in standard and portrait layouts.

## v0.4.49 — reward comparison and chapter help

The frontend regression checks the offered base item against a refined item in the matching slot, empty slots, already-owned rewards and catalogue previews without a save. It verifies neither inventory nor item definitions change. The current chapter and completed-encounter progress are checked independently, including the final chapter at 48/49. Mobile and localization tests cover the responsive comparison and explanatory hints. In a browser, verify both side-by-side cards, keyboard/touch tooltips, and that the dialog returns to normal width after dismissal.

## v0.4.50 — armor upgrade highlighting

The frontend regression verifies the single highlighted armor zone, before/after values, unchanged other cells, read-only touch preview, insufficient gold, already upgraded items and roadside shop restrictions. The preview shares the technique upgrade grid and hover CSS. In a town or capital shop, hover the armor upgrade description and the purchase control; tap the description in portrait mode to toggle the preview without spending gold.

## v0.4.51 — equipment exchange terminology

The frontend test verifies the new action label and confirmation without changing the save. The Go equipment-service regression checks the new success message while retaining the existing upgrade transaction. The localization test checks the current action, confirmation, success message and older saved message in every supported language.

## v0.4.52 — clearer previews

The frontend tests check contrast for the blue defense/armor upgrade palette, and compare the offered base item with actual worn gear only in an occupied matching slot. Empty slots and catalogue previews without a journey use one card. The comparison heading is checked in every language. In a browser, hover or tap an upgrade in each theme and compare an occupied versus empty equipment slot.

## Frontend/engine parity regression (v0.4.52 test-only update)

Run `go test -count=1 -run '^TestFrontendParity$' -v` on a machine with Go and Node.js. The Go test derives expectations using the actual engine and catalog and passes a temporary JSON fixture to the Node verifier. It compares all base/upgraded techniques in several turn states, rendered play legality, discounted next-technique costs, target masks, damage grids, every encounter option across Face/gold boundaries (including competing forced roads), shop prices, armor upgrades and equipment totals. This requires no server, saves, score files or external dependencies. Ansible copies both new test files; Node.js 18+ remains optional on the target and the parity test reports a skip if unavailable.

## v0.4.53 — version history

Run `node tests/changelog-unit.js` to verify the chronological order, current version, nine-language coverage, local-only open and close, and scrollable modal layout. The Go static asset test checks that the changelog script is delivered and rejects non-read methods. On a phone or desktop, click the footer version during combat, scroll to older releases, close, and confirm the original combat remains unchanged.

## v0.4.54 — fixed reward preview coverage

The frontend parity test now verifies each concrete technique/equipment reward in every encounter against the playable and reference-card preview buttons, including alternatives and loss effects. The frontend unit tests check explicit names, locked-option previews, guided lesson substitutions, mixed outcomes and post-victory loot. Random rewards must not reveal a particular card. The localization test checks named preview labels in all nine languages. In a browser, inspect The Patient Fisherman's Feint Low reward before accepting the lesson; the preview is read-only.

## v0.4.55 — victory reputation

The catalogue check in `tests/gear-catalog.py` verifies all duel and lethal base Face rewards. `TestDuelAndLethalVictoryFace` in the Go suite wins each such fight at Face 3, 9 and 10 with combat objectives disabled to isolate base rewards. It checks the cap, highest-Face statistic, officials' loot choice, optional reward skipping and lack of a victory bonus on non-wins. The Roadside Cutpurse outcome test also verifies +1 Face for both knockout and opponent surrender. Ansible runs the Go regression with the regular suite.

## v0.4.56 — common strike balance

`TestCommonStrikeBalance` validates that common fixed strikes achieve a nominal score of at least 4 using half-weight defense, and average common strikes exceed starters. Both the Go and Python catalogue checks validate equal incoming/outgoing synergy incidence and the strengthened attack-chain expectations. The existing full catalogue validation checks all enemy patterns' energy legality and later-chapter upgrades; the authored tutorial replay checks the guided journey against the updated opponent techniques. Ansible executes the Go regressions.

## v0.4.57 — reduced-carryover regression

The exact damage projection in `TestTutorialReducedCarryover` is 7 dealt and 5 received with the strengthened common strikes. The test still requires End round rather than an unaffordable punch and legal advice through the subsequent round.

## v0.4.58 — faster deployment

The offline `tests/deploy-config.py` checks SSH multiplexing and pipelining, isolated root-owned archive caches, and unconditional remote extraction checks. It runs the same tar packing command on scratch copies of the actual deployment files, verifies archive content and modes, checks that changed checkout timestamps do not change the archive hashes, and verifies that an application-code edit does not change the music or artwork archive. It also extracts the bundles and verifies the resulting files. Use `ansible-playbook ansible/install.yml --syntax-check` and a test-instance deployment to validate SSH and sudo behaviour on the actual controller and target. The Go tests and health checks remain mandatory.

## v0.4.59 — cursed equipment

Go regressions exercise the random unowned pool, Face costs, safe alternative, shop exclusion, opt-in equipping, combat locking, maximum-vitality clamping without free healing, vulnerability damage after defense, and final gear snapshot. The independent catalogue checker validates all five cursed items and three forbidden roads alongside normal-item constraints. Frontend tests cover signed values, curse reward previews, unavailable exhausted rewards, and projected damage; all nine languages and eight new WebP illustrations are checked by the catalogue tests. No ranking-version migration is required.

## v0.4.60 — deployment verification

Deployment tests exercise same-size changes, first migration from zero timestamps, missing files, unchanged second runs and unsafe tar paths. Go tests compare all embedded files against the deployed source tree; Ansible verifies the running executable and the HTML, JavaScript and changelog against the controller before reporting success.

## v0.4.61 — order-independent score JSON and release identity

The HTTP score regression checks the actual equipment keys rather than assuming a particular JSON field order, including vulnerability. The synthetic player audit logger is quiet during tests; the dedicated audit regression still exercises the audit output. Tests check fingerprints of embedded CSV, HTML and JavaScript, and require HTTPS health to match the verified backend.

## v0.4.62 — cursed equipment filter and corner opening

Check the Hollow Cuirass opening synergy in the first combat round and its expiry, and the unique top-left equipment opening. Catalogue tests cover all, cursed and non-cursed equipment, combined filters, empty results, read-only behaviour without a save, and translations.

## v0.4.63 — non-lethal encounter injury

Go regressions test cursed-loot availability for every Face value and vitality of 1, 2 or 20, the Face and vitality floors, one random non-equipped cursed item, harmless respectful alternatives and no costs when the cursed pool is exhausted. Frontend and localization checks cover the injury preview and no minimum Face requirement.

## v0.4.64 — shop headings

Frontend checks distinguish roadside, town and capital equipment service headings while retaining selling and trading and the existing upgrade restrictions. The new label is translated in every supported language.

## v0.4.65 — remove direct equipment trades

Frontend tests verify that no merchant profile renders direct equipment trade controls, while sales, purchases, technique exchanges and armor upgrades retain their restrictions. The Go test verifies stale direct trade requests are rejected without mutation and separate sale and purchase use the usual prices. All live Rules translations describe the remaining services.

## v0.4.66 — cursed equipment tutorial

Tests verify the cursed Equip target for occupied and empty slots, newest eligible curse only, independent ordinary-equipment hint, already-equipped and combat-lock exclusions, acknowledgment across reload, and removal of redundant card text while retaining the catalogue badge. All 35 contextual topics have complete translations.

## v0.4.67 — adaptive combat objective

Regressions cover the three no-rare encounters with and without rare techniques, victories on rounds three and four, rare techniques played, reward caps, and frontend road/combat/reference text. The existing scoring version is unchanged.

## v0.4.68 — stance lessons and reward coverage

The catalogue check audits all non-starter designs for at least one tagged, category-specific or named encounter reward path. Stance tags must match the stance category exactly. Three exclusive lessons have two distinct, Face-eligible stance choices in their specified chapter rarity mix. Go regressions exercise actual selections, payment and free fallback, duel win/loss, and learning one stance; the existing full themed-reward test covers every Face and multiple seeds. Frontend tests verify the two-choice stance summaries and localization, and the independent enemy evaluator validates the new duel sequences.

## v0.4.69 — current encounter progress

The frontend progression regression checks the opening, chapter boundaries, final challenge selection, combat and aftermath, final result, fatal encounters, legacy journey length and the tutorial. The timeline must still show 48 completed segments and the 49th current on the final road screen.

## v0.4.70 — Learn the Way discovery

The contextual hint tests verify the Home screen tutorial button for new and existing journeys, old acknowledgment cookies, persistence after acknowledgment, existing skip preferences, and the absence of the hint inside Learn the Way. The browser regression also checks the target and mobile popup placement.

## v0.4.71 — guided grid basics

The guided first-combat grid regression checks four ordered hints, actual card-grid targets, independent persistence and skip behavior, returning to the recommendation, desktop/mobile geometry, and separation from regular contextual hints. The original authored lessons and scoring rules are unchanged.

## v0.4.72 — guided combat feedback and reset navigation

Regression tests check opponent and damage hints before play, independent first defense and attack triggers after accepted techniques (including a hybrid), portrait targets and temporary detail expansion, no interruptions from automatic recommendation scrolling, bold localized affinity wording, and reset navigation from Home with a saved journey.

## v0.4.73 — tooltip lifecycle

Tests cover cookie deletion with a retained per-tab tutorial selection, fallback to an existing or absent regular journey without a POST, explicit new tutorial and accepted lesson restart resetting the appropriate guided hints, rejected restarts retaining acknowledgments, and About reset clearing both tooltip sets without navigating or mutating game state.

## v0.4.74 — movement upgrade

The Go regression checks Jump and Duck: each costs 3 energy normally and 2 when upgraded, preserves its attack, defense and synergy grids, and still applies a matching affinity discount.


## v0.4.75 — reputation portraits

Frontend tests check all eleven Face values (0–10), distinct WebP artwork, the numeric score and accessible reputation label, mobile tap help and localized tutorial wording. The Go HTTP regression verifies that all eleven portraits are embedded and served as WebP from the artwork allowlist. No game rules or scoring change.

## v0.4.76 — persistent cursed discoveries

Go regressions exercise discovery, sale, save/reload, exhaustion without charging costs, the safe alternative, fresh journeys, and best-effort migration of old saves. Frontend regressions verify eligibility and preview filtering for owned and previously discovered cursed gear, with the About catalogue remaining complete.

## v0.4.77 — language flags, legacy scores and final resource bonuses

Tests cover matching locale flags, embedded WebP delivery, native selector accessibility, portrait Home visibility with a closed menu, language persistence, and the legacy-score explanation in every language.

Go regressions check integer rounding, the final bonus for every regular outcome, no bonus during play or in the tutorial, the persisted score breakdown, and preservation of previously submitted ranked scores. Frontend checks verify the server-provided bonus on results and archived scores in all languages.

The optional audit backfill has independent offline Python regression tests (`python3 tests/score-backfill.py`): exact matching, missing or conflicting evidence, old ranking rule isolation, idempotence and safe backup.


## v0.4.78 — compact language menu

Localization and mobile regressions exercise the compact flag button, all nine flag-and-name options, current selection, local preference changes, keyboard navigation, dismissal, and responsive visibility. The native select is retained as a fallback. Browser checks cover actual image decoding, the flag-only trigger, reload persistence, and portrait viewport overflow.


## v0.4.79 — Rain robber wealth threshold

The catalogue, Go and frontend regressions check the inclusive 11-gold threshold, all Face levels, free entry, and that unrelated roads remain available when Rain is not offered.


## v0.4.80 — natural travel ambience

The music regression checks the new travel MP3 content hash with the existing five other tracks, scene routing and audio lifecycle. The 142.4-second mix was decoded and checked for headroom and smooth loop boundaries; all three ambience layers use independent gradual envelopes.


## v0.4.81 — Ansible fact compatibility

Offline deployment tests verify namespaced facts without top-level injection, package-manager selection, systemd validation, optional IPv6 and SELinux facts, and production/test isolation.


## v0.4.82 — Soundtrack transitions and shop theme

- Music controller regression tests cover all seven content hashes and scene
  choices, four-second overlapping ramps after download, early exit from a
  shop during a fade (including the fallback without cancelAndHoldAtTime),
  manual-off silencing every outgoing source, and retaining the prior theme
  on a failed download. Purchases and reference views do not restart music.
- Go HTTP tests cover the seventh allowlisted MP3; deployment checks require
  all seven files in the separate content-addressed music bundle.
- The new title and market loops use original music; title wind reuses the
  three approved natural wind recordings with independent slower envelopes.
  Validate decoded duration, peak and loop continuity before packaging.
- No gameplay, high-score or saved-journey changes.


## v0.4.83 — Merchant entrance cue

- Audio tests check a single non-looping bell scheduled one second after
  entry, independent of the track download, shared master volume, no repeats
  on purchases or reference/Home navigation and a new cue on the next visit.
- A disabled, hidden, departed, failed or excessively delayed cue does not
  play or interrupt the score. Turning music off cancels an active cue.
- The HTTP delivery test and Ansible bundle checks include the content-hashed
  shop-bell MP3 alongside the seven unchanged themes. No game-state changes.

## v0.4.84 — Uncommon equipment expansion

- Catalogue checks cover all five new designs, their artwork and nine-language
  names and descriptions, ordinary rarity counts, an opening-synergy option
  for every zone and 2 base armor available in each individual zone.
- Go regression tests check normal shop availability, empty-slot equipping,
  combined equipment totals, first-round-only synergy, hand size and round
  healing. Ansible continues to run these tests before deployment.
- Existing items, curses and scoring rules are unchanged.

## v0.4.85 — Equipment terminology help

- Shared equipment cards and totals expose beginner-friendly native hover
  titles, including in shop, reward preview, catalogue and score views.
- Frontend regressions verify each term, signed curse penalties and both
  armor modes. Touch and keyboard activation reuse the read-only hint dialog,
  including when another dialog is open. No gameplay API is called.
- Catalogue translation checks cover every explanation in all nine languages.

## v0.4.86 — Compact equipment bonus icons

- Frontend tests verify all six numeric bonus icons, signed curse penalties,
  both armor durability symbols, suppression of zero bonuses and preservation
  of the opening-synergy grid and its help without a duplicate text line.
- Localization tests verify the composed tooltip contains both the old label
  and the previous explanation, correctly localized in all nine languages.
- Mobile tests verify atomic flex items, wrap only between bonuses, and the
  existing tap/keyboard help behavior without gameplay API calls. The optional
  browser regression checks tap help and actual grouping at a 320px viewport.
- No changes to item data, rules, saves or scoring.


## v0.4.87 — Equipped armor and synergy overview

- Frontend tests check that each summary grid is omitted when empty, armor
  is summed per zone including refinements, shared opening synergy zones
  are marked only once, spare equipment is excluded, and vulnerability
  is shown separately. The summary remains starting armor during combat.
- No game rules, saves, item data or scoring changes.


## v0.4.88 — Dantian equipment symbol

- Equipment-card regression checks the circle-and-dot glyph for maximum
  energy, the unchanged regeneration lightning bolt, and the signed
  value and localized help for both. No game-rule changes.


## v0.4.89 — Uncommon stance balance

- Catalogue regression checks common and uncommon pure and hybrid stance
  coverage, the new Willow Root and Bow and Arrow zones, unchanged energy
  costs and synergy zones, and the existing TM upgrades. No scoring or
  ranked-rules-version change.


## v0.4.90 — Compact equipment overview headings

- Equipment summary regression checks the three short headings and exact
  contextual hover/tap titles, with individual equipment card help unchanged.
- Localization checks cover the headings, accessible grid labels and tooltips
  in all nine languages. No changes to totals, rules, saves or scoring.


## v0.4.91 — Compact combat round icons

- Frontend checks the signed hand-size, actual healing and energy regeneration
  glyphs, zero healing omission, and capped next-round energy tooltip.
- Localization and mobile checks cover read-only touch/keyboard help, wrapped
  number/icon pairs, and a single visible readout outside the detail panel.
  Optional browser tests check 320–430px portrait layouts and tap help.
- No changes to combat calculations, save format or scoring.

## v0.4.92 — Cursed relic ambushes

- The Go tests cover the exact 20/10/70 roll partition at every chapter, peaceful alternatives, trigger-only road exclusion, chapter-scaled combat, lethal outcomes, surrender, timeout and loot awarded only on victory.
- The catalog and frontend tests verify attack-only ghosts, localized risk text, removal of the fixed vitality cost and visibility in the encounter reference.
- Manual check: loot each of the three cursed sites repeatedly in fresh practice journeys. Verify that undisturbed choices cost Face but not vitality, ghost defense stays empty, and the encounter progresses only once when ambushed.
