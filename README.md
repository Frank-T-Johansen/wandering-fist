# The Wandering Fist — browser prototype v0.2.4

A playable, single-player implementation of the martial-arts deckbuilder in `data/design.md`. It contains 127 ability designs and 91 encounters, including seven combat-long stances and eight reputation-triggered challenges. The UI is designed to make the nine-zone combat and ordered card synergies inspectable during playtests. All art is deliberately represented by clean card diagrams; the focus is the mechanics, not final artwork.

## Architecture

- **Go HTTP server**, standard library only. Server-side rules and validation, no third-party runtime packages, no Node.js in production.
- **HTML/CSS/vanilla JavaScript**, embedded into the executable alongside the CSV files. No external fonts, libraries, CDNs or telemetry.
- **JSON save files**, one per anonymous browser session, atomically replaced after each successful action. Session cookies are opaque random 256-bit identifiers; no accounts or database server are required.
- **systemd** service under a non-login, unprivileged account; Ansible installs and builds on the target (no precompiled binary or architecture dependency).
- The API is deliberately small: `GET /api/catalog`, `GET /api/state`, `POST /api/action`, `GET /healthz`. The backend validates legal moves and costs; the browser calculates previews only. Revision checks reject actions from stale tabs.

## 1. Deploy using Ansible

### Local VM installation

Keep the original directory structure intact. From the project root (the directory containing `go.mod` and `ansible.cfg`), run:

```bash
ansible-playbook ansible/install.yml
```

The bundled inventory defaults to localhost. Add `-K` if sudo needs a password. To deploy remotely, use the explicit inventory below. The installer checks the source tree before installing packages, and on Debian/Ubuntu skips recommended compiler packages because the game builds with CGO disabled.

### Remote installation

Use a currently maintained systemd-based VM: Debian 12 or newer, Ubuntu 24.04 LTS or newer, or a supported Fedora release. The playbook requires Go 1.19+ from the distribution's package repository, not a particular Go release. Prefer an OS with ongoing security support and apply package updates. A VM with 1–2 vCPU, 1–2 GB RAM and a few GB free for the compiler/build cache should be adequate for initial testing (not a measured capacity requirement). The runtime has a 256 MB systemd memory limit.

On the **Ansible control machine** (Linux/WSL is suitable), install Ansible. Use a recent maintained ansible-core release; for modern Fedora, select one with DNF5 support. The remote VM needs SSH, Python 3 and a user with sudo privileges. No Python or Node application dependencies are installed by the playbook.

From the extracted archive:

```bash
cd wandering-fist
cp ansible/inventory.ini.example ansible/inventory.ini
# Edit ansible_host and ansible_user to match your VM.
$EDITOR ansible/inventory.ini
ansible -i ansible/inventory.ini wandering_fist -m ping
ansible-playbook -i ansible/inventory.ini ansible/install.yml
```

If sudo requires a password, add `--ask-become-pass` (`-K`) to the last command. The playbook installs the distribution's Go compiler, copies source/data, runs the Go tests, builds with network dependency fetching disabled, validates the embedded catalog, installs the executable and systemd unit, enables the service, and checks `/healthz`. Re-running it preserves saves; it restarts the service if the executable or unit changes. Go caches unchanged compilation work. A fresh deployment can require substantial compiler disk space, even though the executable itself is small.

### Access the game (secure default)

By default the service binds to **127.0.0.1:8080 on the VM**, not a public interface. On your desktop (OpenSSH in Windows PowerShell works too):

```bash
ssh -N -L 8080:127.0.0.1:8080 your_ssh_user@192.168.1.50
```

Keep the SSH session open and browse to **http://127.0.0.1:8080/** on your desktop. If your local port is already used, map e.g. `-L 18080:127.0.0.1:8080` and open `http://127.0.0.1:18080/` instead. Use the same browser profile, host and port to resume normally (cookies are scoped to the host, not the port, so avoid serving multiple independent game instances on the same host).

### Optional: direct LAN access

For a trusted private LAN only, explicitly opt in to cleartext HTTP outside loopback:

```bash
ansible-playbook -i ansible/inventory.ini ansible/install.yml \
  -e wf_listen_host=0.0.0.0 -e wf_allow_remote_http=true
```

Then open `http://VM-IP:8080/`. The playbook intentionally does **not** modify firewalld/UFW, SELinux policy or external firewalls. Allow port 8080 only from your testing network if required. Do not expose this anonymous prototype directly to the internet. It does not authenticate users, encrypt direct HTTP, impose per-user quotas or rate-limit new sessions.

### Optional: HTTPS reverse proxy

For sharing the game, prefer an existing authenticated HTTPS reverse proxy or a VPN. Keep the Go service bound to loopback, run the playbook with `-e wf_secure_cookie=true`, and configure TLS and authentication at the proxy. Example location block for an **already configured** Nginx HTTPS virtual host (certificate and access controls are not provided by the playbook):

```nginx
location / {
    proxy_pass http://127.0.0.1:8080;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_http_version 1.1;
    client_max_body_size 8k;
}
```

Preserve the original host including the port so origin validation works. Configure SELinux policy as appropriate for your existing reverse proxy; do not disable SELinux. Enable `wf_secure_cookie` only for HTTPS access; a browser on ordinary remote HTTP will not retain the session cookie. The service emits HSTS when this flag is enabled. Proxy-based authentication, rate limiting, certificate lifecycle and public hosting are outside this prototype.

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

Back up `/var/lib/wandering-fist` securely if you want to preserve journeys. Its filenames are bearer session identifiers; do not publish them. The game uses atomic file replacement, so an individual saved file is normally consistent; stop the service for a point-in-time backup of all saves. The source is root-owned and the service account has write access only to state and private temporary storage. No save cleanup job is installed; if many people test the game, implement a retention policy and monitor disk space. Cookies expire after 90 days of inactivity (successful actions refresh them); old files remain until manually deleted. Deleting the cookie or using another browser profile starts a different anonymous session. There is no login or cross-device recovery in v0.2.

To update the application, edit the archive's source or `data/*.csv`, then re-run the playbook. Catalog changes require rebuilding because the CSVs are embedded. Existing saves reference ability/encounter IDs, so avoid removing or renaming IDs or changing fundamental schemas mid-run. There is no automatic migration between incompatible save formats. Back up before changing data. To stop the game without removing saves, `sudo systemctl disable --now wandering-fist`.

## 3. Playing the prototype

- Start a journey with an optional numeric seed. Travel presents three choices. Sixteen encounters are resolved per chapter, then one final challenge (49 total). Three chapter-specific decks contain 23, 24 and 26 encounters; a shared 15-card deck supplies one road on approximately 35% of draws. Unchosen roads are recycled only when their source pile empties; completed encounters never repeat. Three final challenges are offered separately. Existing pre-v0.2.3 saves retain the original four encounters per chapter.
- In combat, the enemy's scripted sequence, total attack and defense are visible. Select cards from your seven-card hand. The green cost circle indicates a discounted card, and an outlined affinity cell identifies each matching zone. A zero-cost card can still be played with no energy left.
- Separate tracking grids show immediate, round-long and combat-long synergy and history-only target eligibility. Draw and discard counts appear below the hand. Flexible attack cards open a target chooser. The cumulative combat grids and live damage preview update after every action.
- Undo the last played card any number of times before ending the round. Undo restores its hand position, energy, attack, defense, and all synergy masks. It also survives a reload. Existing saves finish their current round with the old hand size; the next round draws seven. Older played cards without a stored hand position return at the end of the hand.
- Play stances for a single combat-long synergy zone and a +1 defense or conditional attack bonus in marked zones. Played stances leave the draw cycle until combat ends; overlapping bonuses never stack more than once per zone. Undo restores stance effects before commitment. End the round when ready; damage is simultaneous. If both fighters survive, the next round begins. Defeats incur encounter consequences rather than ending the journey prematurely. Opponents consistently begin with the first of their fixed cyclic patterns. Final challenges require a knockout and have 40–44 vitality, eight enemy energy and eight rounds.
- Face limits are inclusive. Authorities can force a fight at Face 0–3 and bandits at Face 7–10; when multiple forced fights appear, only those fights are selectable. Some encounter options require a minimum or maximum Face; locked options are shown but cannot be selected. Six techniques require Face only when learning or purchasing; once owned, they can always be played, upgraded or removed regardless of Face. The regular one-gold discount at Face 6+ remains.
- Travel restores one vitality between encounters (capped at 20), in addition to the existing four-point recovery when entering a new chapter or the final challenge.
- Learning, refinement, forgetting, recovery and shop stock follow the CSV data. Rewards may be declined. My deck and Techniques views allow inspection and filtering without altering combat.
- The game adds an explicit aftermath screen to allow reading consequences before the next road. The original game design does not require that extra screen; it is a browser UX choice. Face is the only reputation track. Equipment, Honor, multiplayer, account management and RPG-specific rules are not included yet.

Basic Guard, Parry and Straight Punch now cost two energy and have stronger effects. Duck mirrors Jump, defending the upper row and preparing the lower row. A fresh journey is recommended after installing v0.2.4: IDs are preserved, but existing combat may have old costs and previously shuffled encounter decks.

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
node tests/frontend-smoke.js http://127.0.0.1:8080
```

This smoke test uses actual HTTP requests and the frontend rendering functions in a mock DOM context, rather than a real browser. See `TESTING.md` for verification results and limitations. For a manual acceptance test after deploying:

1. Open the browser and start a new journey. Confirm all 3 roads and the 12-card deck.
2. Enter a combat encounter. Verify seven cards, enemy intent, energy reduction, and damage preview; play a few cards, undo each in reverse order, replay them and end the round. Confirm Undo cannot cross a round boundary.
3. Reload mid-round; verify the hand, energy, played sequence and vitality are preserved. Restart the service and reload again.
4. Visit a shop or choose a learning reward. Check price, deck contents and independent upgrades.
5. Complete a run through all 49 encounters. Verify the final summary and start another run.
6. Test a mobile-width browser and any accessibility requirements before wider release.

## 5. Security and production boundary

The service uses HTTP request/body limits and timeouts, same-origin action checks with a custom request header, no CORS, strict session cookies, a Content Security Policy, output escaping, an unprivileged service account, root-owned code, private save storage and systemd restrictions. It never executes card text as code. These are baseline security measures, not an independent security audit. Keep the OS/compiler patched and redeploy after toolchain security updates. The runtime is single-instance; running multiple replicas against one save directory is not supported. Keep it behind SSH/VPN or authenticated TLS infrastructure. The browser has access to the public card catalog and solo run state, including planned draw/travel piles; it is not an adversarial or multiplayer anti-cheat design.

No actual balance playtest has been performed. The automated journeys check mechanics and state transitions, not whether the game is fun or fair. Treat this as a playable testbed for iterating on your card combinations, not a finished game.
