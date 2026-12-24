# The Wandering Fist — browser prototype v0.4.23

A playable, single-player implementation of the martial-arts deckbuilder in `data/design.md`. It contains 157 ability designs, 116 encounters and 27 equipment designs, including seven combat-long stances and eight reputation-triggered challenges. The UI is designed to make the nine-zone combat and ordered card synergies inspectable during playtests. Cards combine compact mechanical diagrams with monochrome ink-wash illustrations.

## Title screen

The title screen provides Begin or Continue, with a confirmation before
replacing any saved journey. Home and Continue are view-only navigation,
including during combat. Custom practice seeds are under Advanced options.
Language, theme, reference pages and scores remain available from the header.
The tutorial begins with the first travel screen, not the title screen.
Light mode is the default on all devices. The selected palette also declares
its browser color scheme, opting out of automatic webpage darkening where
supported. If a browser forcibly darkens websites despite that opt-out, turn
off its website-darkening or night-mode setting for the game.

## Phone portrait layout

Choose **Layout: Auto / Portrait / Standard** in the header (inside Menu on
a phone). Auto selects Portrait for portrait-shaped viewports no wider than
600 CSS pixels and returns to Standard when the viewport becomes wider or
landscape. Manual selections persist in this browser and override Auto.
Standard retains the earlier responsive desktop layout. The portrait mode can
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

## Guided tutorial

First-time players receive contextual, one-at-a-time hints pointing to the relevant controls. **OK** remembers that topic and advances to the next relevant hint; **Skip tutorial** dismisses the entire tour. The About page has **Reset tutorial**, which restarts the hints without altering the saved journey. Progress is stored in a separate, one-year first-party cookie, not in the game save; when cookies are disabled, hints are remembered for the current page only.

## Architecture

- **Go HTTP server**, standard library only. Server-side rules and validation, no third-party runtime packages, no Node.js in production.
- **HTML/CSS/vanilla JavaScript**, embedded into the executable alongside the CSV files. No external fonts, libraries, CDNs or telemetry.
- **JSON save files**, one per anonymous browser session, atomically replaced after each successful action. Session cookies are opaque random 256-bit identifiers; no accounts or database server are required.
- **systemd** service under a non-login, unprivileged account; Ansible installs and builds on the target (no precompiled binary or architecture dependency).
- The API is deliberately small: `GET /api/catalog`, `GET /api/state`, `POST /api/action`, `GET /healthz`. The backend validates legal moves and costs; the browser calculates previews only. Revision checks reject actions from stale tabs.

## 1. Deploy using Ansible

### Default: deploy from WSL to wander.ymera.com

The bundled inventory in `ansible/inventory.remote.ini` targets `ftj@wander.ymera.com` over normal OpenSSH. No key filename, passwords or GitHub credentials are embedded; use your existing WSL SSH configuration/agent. Host key verification remains enabled.

Prerequisites:

- A maintained systemd-based Fedora, Debian 12+ or Ubuntu 24.04+ VM with SSH, Python 3 and a user with sudo privileges.
- DNS for `wander.ymera.com` must resolve to the VM's public IP. If an AAAA record exists, it must resolve to working public IPv6 on this VM.
- Allow inbound TCP ports 80 (Let's Encrypt HTTP-01 challenge and HTTPS redirect) and 443 (HTTPS). Close the old public port 8080 rule; it is no longer needed. SSH access must remain available.
- Egress HTTPS and DNS must work for package installation and ACME.
- Ports 80/443 must be available to Nginx. The installer does not provision your DNS or modify host/cloud firewall rules; it does not replace existing unrelated virtual hosts.

Keep the project in your WSL Linux home directory and install Ansible there if not already present. From the repository root:

```bash
ssh ftj@wander.ymera.com
# Exit the SSH session; continue on WSL:
ansible wandering_fist -m ping
ansible-playbook ansible/install.yml
```

Use `-K` if remote sudo requires a password or `-k` if SSH actually requires a login password. There is no need to manually copy the source tree or use GitHub from the target server. The playbook transfers source files, runs Go tests, validates the embedded catalog, builds and starts the service, installs Nginx and Certbot, requests/reuses a public Let's Encrypt certificate, and verifies the HTTPS endpoint locally with full certificate/hostname validation. Re-running preserves saves and avoids unnecessary issuance.

Open **https://wander.ymera.com/** from a browser. The Go application listens exclusively on 127.0.0.1:8080; the Nginx virtual host listens on 80/443. The HTTP virtual host exposes only ACME challenge files and an HTTPS redirect; before the certificate exists, ordinary HTTP requests receive 503. The application sets Secure, HttpOnly and SameSite cookies and HSTS in HTTPS mode. Nginx uses TLS 1.2/1.3, per-IP rate and concurrent-request limits, size and timeout limits. On Fedora with SELinux enabled, the playbook enables the documented web-server network-connect boolean for proxying and restores the webroot's standard labels; it does not disable SELinux.

Certbot generates and stores the private key on the VM under `/etc/letsencrypt`; it never transfers the key to your workstation. By default registration uses Certbot's no-email option because no contact address is specified. To register with a contact email on initial issuance, supply:

```bash
ansible-playbook ansible/install.yml -e wf_acme_email=YOUR_EMAIL
```

The renewer uses the installed distribution Certbot systemd timer, or a dedicated twice-daily timer if no packaged timer exists. An executable deploy hook validates and reloads Nginx after this site's certificate renews. Keep port 80 open and verify renewal after initial deployment:

```bash
ssh ftj@wander.ymera.com
sudo certbot certificates
sudo certbot renew --cert-name wander.ymera.com --dry-run
systemctl list-timers --all | grep certbot
```

Check the external service from WSL with `curl -fsS https://wander.ymera.com/healthz`. If the initial issuance fails, check DNS, the cloud and host firewalls, Nginx logs and any existing port-80 service. Correct the issue before rerunning; repeated failed requests can hit ACME rate limits.

### Optional: install on another remote host

Copy `ansible/inventory.ini.example` to `ansible/inventory.ini`, edit host/user, and run with an explicit inventory and the desired public DNS name:

```bash
ansible-playbook -i ansible/inventory.ini ansible/install.yml \
  -e wf_https_domain=game.example.org -e wf_acme_email=YOUR_EMAIL
```

### Optional: local-only test deployment

For a **separate, fresh test VM**, explicitly select the original localhost inventory and disable automated HTTPS:

```bash
ansible-playbook -i ansible/inventory.local.ini ansible/install.yml \
  -e wf_https=false
```

This reverts to loopback cleartext HTTP for local testing. A trusted LAN test can additionally use `-e wf_listen_host=0.0.0.0 -e wf_allow_remote_http=true`. Do not use cleartext public hosting. Disabling HTTPS on a previously deployed public server will not uninstall its existing Nginx configuration or renewal timer; this option is for fresh test environments or separately managed proxies. An existing HTTPS proxy can use `-e wf_https=false -e wf_secure_cookie=true` with the loopback backend.

**Security boundary:** the game is still an anonymous prototype, without user authentication or saved-game quotas. HTTPS protects traffic; it does not constitute an application security audit. Rate limiting helps against basic abuse but does not guarantee availability. Monitor disk use, keep packages patched and back up saves.

## 2. Operating the service

```bash
sudo systemctl status wandering-fist
sudo journalctl -u wandering-fist -n 100 --no-pager
sudo journalctl -u wandering-fist -f
curl -fsS http://127.0.0.1:8080/healthz
```

| Path | Purpose |
|---|---|
| `/opt/wandering-fist/wandering-fist` | Standalone executable |
| `/opt/wandering-fist/src/` | Deployed source and embedded data inputs |
| `/var/lib/wandering-fist/` | Private server-side JSON saves |
| `/etc/systemd/system/wandering-fist.service` | Service configuration |

Back up `/var/lib/wandering-fist` securely if you want to preserve journeys. Its filenames are bearer session identifiers; do not publish them. The game uses atomic file replacement, so an individual saved file is normally consistent; stop the service for a point-in-time backup of all saves. The source is root-owned and the service account has write access only to state and private temporary storage. No save cleanup job is installed; if many people test the game, implement a retention policy and monitor disk space. Cookies expire after 90 days of inactivity (successful actions refresh them); old files remain until manually deleted. Deleting the cookie or using another browser profile starts a different anonymous session. There is no login or cross-device recovery in this prototype. After deploying v0.3.9, refresh previously open browser tabs once (Ctrl+F5) to load the new client; do not delete session cookies. The client then checks the catalogue fingerprint on API responses and reloads updated content when necessary. If loading fails after a saved action, use Reload saved journey to recover with read-only requests, without replaying the action.

To update the application, edit the archive's source or `data/*.csv`, then re-run the playbook. Catalog changes require rebuilding because the CSVs are embedded. Existing saves reference ability/encounter IDs, so avoid removing or renaming IDs or changing fundamental schemas mid-run. Version 0.3.0 migrates v1 saves to the new equipment format, preserving the journey and completed rounds. Any unresolved combat round is reset (played cards return to the hand). A backup is required if you want to roll back to an earlier binary. Back up before changing data. To stop the game without removing saves, `sudo systemctl disable --now wandering-fist`.

## 3. Playing the prototype

- Start a journey with an optional numeric seed. Travel presents three choices. Sixteen encounters are resolved per chapter, then one final challenge (49 total). Three chapter-specific decks contain 30, 31 and 33 encounters; a shared 19-card deck supplies one road on approximately 35% of draws. Unchosen roads are recycled only when their source pile empties; completed encounters never repeat. Three final challenges are offered separately. Existing pre-v0.2.3 saves retain the original four encounters per chapter.
- In combat, the enemy's scripted sequence, total attack and defense are visible. Select cards from your normally six-card hand (plus equipped hand-size bonuses). All stance copies appear in the opening hand, occupying ordinary hand slots; if there are more stances than the normal hand size, take all of them. Later rounds draw normally. The green cost circle indicates a discounted card, and an outlined affinity cell identifies each matching zone. A zero-cost card can still be played with no energy left.
- The compact combat screen places the fighter panels beside the synergy/armor grids on wider displays. The hand stays on one row and scrolls horizontally when necessary. Each card’s Info button opens the full card (including flavor, learning conditions and upgrades), even if it cannot currently be played. Shops and collections retain full-size cards.
- Separate tracking grids show immediate, round-long and combat-long synergy and history-only target eligibility. Draw and discard counts appear below the hand. Flexible attack cards open a target chooser. The cumulative combat grids and live damage preview update after every action.
- Undo the last played card any number of times before ending the round. Undo restores its hand position, energy, attack, defense, and all synergy masks. It also survives a reload. Beginning with v0.3.0, a legacy unresolved combat round is restored to its starting hand and energy under the new rules. Older played cards without a stored hand position return at the end of the hand.
- Play stances for a single combat-long synergy zone and a conditional +1 defense or attack bonus in marked zones, applied once per zone per round only when a technique supplies positive defense or attack there (armor alone does not trigger it). Played stances leave the draw cycle until combat ends; only the latest stance is active; replaced stances remain exhausted until the next fight. Undo restores stance effects before commitment. End the round when ready; damage is simultaneous. If both fighters survive, the next round begins. Practice restores at least entry vitality, preserving net round healing; duels allow survival after defeats; a lethal knockout ends the journey. The fight type, objective and point reward are shown before accepting. Opponents consistently begin with the first of their fixed cyclic patterns. Final challenges have 40–44 vitality, eight enemy energy and eight rounds. As in other duels, a knockout wins and, if both fighters survive the time limit, the greater proportional damage dealt wins.
- Face limits are inclusive. Authorities can force a fight at Face 0–3, Roadside Bounty Hunters at Face 7–10, and Red Lantern Ambush, Black Banner Gang and Wayside Robbers at 8 or more gold; when multiple forced encounters appear, only those cards are selectable. The four authority encounters allow a bribe (3 gold, -1 Face, minimum 0; +1 vitality; 2 victory points) at Face 0–3. The four conditional bandit encounters offer a free shared meal (+2 vitality, capped at maximum; 1 victory point) at Face 0–6 and 0–2 gold. These alternatives resolve without combat. Other forced encounters still take priority. Some encounter options require a minimum or maximum Face; locked options are shown but cannot be selected. Six techniques require Face only when learning or purchasing; once owned, they can always be played, upgraded or removed regardless of Face. The regular one-gold discount at Face 6+ remains.
- Energy starts at the equipped regeneration amount (3 unarmored), capped at maximum (4 unarmored); each subsequent round adds regenerated energy to unspent energy, capped at maximum. Energy equipment can increase either value. Chapter 2 opponents now use seven energy and Chapter 3 opponents eight, with stronger fixed sequences containing respectively one and two upgraded attacking techniques per round. Chapter 1, shared encounters and final boss scripts are unchanged.
- Equip up to one item per slot: boots, pants, gloves, chest and helmet. Equipment acquired with no item in that slot auto-equips; other gear remains in inventory until equipped between combats. Armor adds defense by zone. If damage gets through that zone, its ordinary armor wears out for the remainder of combat; renewing rare armor does not. All armor refreshes at the next combat.
- Five items, including common Cloth Hand Wraps and Woven Headband, each add one card to every draw, instead of an energy bonus. Some items restore vitality while travelling (no bare-character regeneration) or at the start of every combat round, or grant a round-long synergy square in the opening round. The existing four-point chapter recovery remains.
- Each shop has a random unowned item in addition to its techniques. Nineteen new encounters offer a specified item after victory, paying gold or sacrificing Face; the reward is visible before accepting the task. Duplicate items do not stack.
- Learning, refinement, forgetting, recovery and shop stock follow the CSV data. A three-choice rare learning reward offers one rare, one uncommon and one common technique; an uncommon reward offers one uncommon and two common techniques. Common rewards and shop rarity distributions are unchanged. Rewards may be declined. My deck and the Techniques catalogue under About allow inspection and filtering without altering combat. Their synergy grids count each card’s affinity and union of outgoing synergy zones, including stance synergy; deck counts include copies and upgrades, while the catalogue counts base designs. Run `python3 tests/catalog_balance.py` for catalogue-wide incidence and enemy pattern statistics. The v0.3.8 additions (17 common, 10 uncommon, 3 rare) bring each of the nine zones to equal base-card affinity and outgoing-synergy counts without altering earlier techniques, equipment or enemy scripts.
- The game adds an explicit aftermath screen to allow reading consequences before the next road. The original game design does not require that extra screen; it is a browser UX choice. Face is the only reputation track. Honor, multiplayer, account management and RPG-specific rules are not included yet.

Basic Guard, Parry and Straight Punch now cost two energy and have stronger effects. Duck mirrors Jump, defending the upper row and preparing the lower row. A fresh journey is recommended for v0.3.0 playtesting, to experience all new roads and gear opportunities from the beginning. Existing saves are migrated, but retain their already dealt roads.

See `data/design.md` for the detailed rules, data format and balance questions. It is the original design document, not an updated deployment manual. The prototype implements the documented zero-cost rule, distinct-square discount, same-cell defense, synergy history, simultaneous combat, non-win effects and chapter recovery.

## 4. Developer workflow and testing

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
node tests/frontend-smoke.js http://127.0.0.1:8080
```

For an optional real-browser tutorial regression, install Playwright and its Chromium browser in a separate test environment and run `node tests/tutorial-browser.js`. Set `CHROMIUM_PATH` to use an existing Chromium executable instead. These optional browser tools are not needed for deployment.

This smoke test uses actual HTTP requests and the frontend rendering functions in a mock DOM context, rather than a real browser. See `TESTING.md` for verification results and limitations. For a manual acceptance test after deploying:

1. Open the browser and start a new journey. Confirm all 3 roads and the 12-card deck.
2. Enter a combat encounter. Verify six cards plus equipment bonuses (or all stances if more than the hand-size limit), enemy intent, energy reduction, and damage preview; play a few cards, undo each in reverse order, replay them and end the round. Confirm Undo cannot cross a round boundary.
3. Reload mid-round; verify the hand, energy, played sequence and vitality are preserved. Restart the service and reload again.
4. Finish a multi-round fight. The full combat summary on reward and resolution screens reports starting and ending vitality, actual vitality lost, and any excess damage past zero; healing after combat is listed separately. Expand Final round details to inspect the last exchange. Verify a shop or learning reward, prices, deck contents and independent upgrades.
5. Complete a run through all 49 encounters. Verify the final summary and start another run.
6. Test a mobile-width browser and any accessibility requirements before wider release.

## 5. Security and production boundary

The service uses HTTP request/body limits and timeouts, same-origin action checks with a custom request header, no CORS, strict session cookies, a Content Security Policy, output escaping, an unprivileged service account, root-owned code, private save storage and systemd restrictions. It never executes card text as code. These are baseline security measures, not an independent security audit. Keep the OS/compiler patched and redeploy after toolchain security updates. The runtime is single-instance; running multiple replicas against one save directory is not supported. The default installer now uses an HTTPS reverse proxy and loopback-only Go listener. For restricted playtests, add proxy authentication or put the site behind a VPN. The default public site remains anonymous. The browser has access to the public card catalog and current visible solo-run state, but not the order of future draws or roads. This is not a comprehensive competitive or multiplayer anti-cheat design.

No actual balance playtest has been performed. The automated journeys check mechanics and state transitions, not whether the game is fun or fair. Treat this as a playable testbed for iterating on your card combinations, not a finished game.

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
technique designs are illustrated, completing all 157 abilities, 110 encounters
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

Run `ansible-playbook ansible/install.yml` from WSL; the installer copies the
sources and runs `go test -count=1 ./...` on the target before replacing the
live application. Go is not needed on the controller. Artwork is transferred
in one tar archive rather than hundreds of individual file-copy operations.


### v0.3.23 — ranked journeys and audit logging

- Leave the seed field blank for a ranked journey. The server uses system-backed
  cryptographic randomness for its shuffles, offers and other random choices.
  A supplied seed (even zero) creates a reproducible, unranked practice journey.
- Existing saves are still playable as legacy journeys; their seed and game
  progress are preserved, but they cannot submit new scores. Existing high scores
  remain visible in a separate legacy table. The ranked table has its own top 100.
- Both state and action responses are built from an explicit allowlist.
  Future ability/road order, private random state, and pending internal effects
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

On the server:

```bash
# Follow the application's log.
sudo journalctl -u wandering-fist -f -o cat

# Only game action audit records, as newline-delimited JSON.
sudo journalctl -u wandering-fist --since today -o cat | sed -n 's/^WF_AUDIT //p'

# If jq is installed, inspect rejected actions or submitted scores.
sudo journalctl -u wandering-fist --since today -o cat |
  sed -n 's/^WF_AUDIT //p' | jq -c 'select(.status >= 400 or .action == "submit_score")'

# Check journal size and retained boots.
sudo journalctl --disk-usage
sudo journalctl --list-boots
```

This is a best-effort investigation trail, not an immutable audit store or
proof of human play. Journal retention, persistence across reboots and rate
limits follow the server's existing journald configuration. Review those
settings and disk space as traffic grows. Nginx access logs remain separate
and can be used for connection/IP investigations. Keep the journal and private
save backups restricted to administrators.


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
the new maximum. Spare equipment can be exchanged toward the item in stock
using this same credit. Town and capital merchants can exchange spare gear
for one technique refinement, or refine owned armor once per item for 6
gold (5 at high Face). Refinement strengthens the first existing armor zone
by one, retaining its wear-out/renewing behavior. Selling/trading the item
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
