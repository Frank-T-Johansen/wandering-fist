# The Wandering Fist — browser prototype v0.4.89

A free, open-source, single-player martial arts roguelike deckbuilder. Travel
through a world of rival schools, wandering masters and unexpected encounters,
build a repertoire of techniques, and test your skill in nine-zone combat.
The order of your techniques matters just as much as their strength.

**[Play online](https://wander.ymera.com/)** · **[Self-hosting and installation](INSTALL.md)** · **[Testing](TESTING.md)** · **[Changelog](CHANGELOG.md)**

## How to play

Select **Learn the Way** on the home screen for an optional guided tutorial.
Its eight lessons introduce combat, synergies, equipment, training and
other game mechanics. The tutorial is unranked and has its own save, so
it does not replace your regular journey.

- **Travel:** choose encounters such as practice bouts, duels, training,
  shops and risky challenges. A regular journey spans three chapters and
  a final challenge (49 encounters in all).
- **Combat:** plan attacks and defenses across a 3×3 grid. The opponent's
  next attack and defense are visible; damage resolves simultaneously
  when you end the round. You can undo card plays before resolving it.
- **Synergies:** play techniques in combinations. Matching an affinity
  with an active synergy reduces energy cost; certain synergies last
  the entire round or combat. A stance can grant additional long-lasting
  benefits.
- **Build your deck:** learn, upgrade or forget techniques, and collect
  equipment that changes your armor, energy, vitality and other stats.
  Cursed equipment offers powerful benefits with drawbacks, and each piece
  can be found only once per journey.
- **Choices and consequences:** balance vitality, gold and Face (reputation).
  Practice is low-risk, duels can leave lasting injuries, and lethal
  encounters can end your journey. Decisions affect your rewards and score.
- **High scores:** completed ranked journeys can be submitted to the
  leaderboard. At the end of a regular journey, each 3 remaining gold and
  each 2 remaining Face are worth 1 additional victory point. Custom-seed
  practice runs and tutorial runs are unranked.

The in-game **Rules** page explains the mechanics in detail. **My deck** and
**Equipment** show your current collection; **About** provides searchable
catalogues of all techniques, encounters and equipment. Contextual tooltips
can be reset under About without changing your saved journeys.

The game supports desktop and mobile layouts, light and dark themes, seven
optional original music themes, and nine languages: English, German, French,
Spanish, Italian, Norwegian Bokmål, Simplified Chinese, Japanese and Korean.
Translations are AI-assisted; corrections from native speakers are welcome.

No account is required. Progress is saved automatically on the server and
associated with an anonymous browser session cookie.

## Self-hosting

See [INSTALL.md](INSTALL.md) for deployment prerequisites, firewall ports,
Ansible inventory configuration, automatic HTTPS and certificate renewal,
updates, backups and the optional isolated test instance.

The application is a standalone Go HTTP server with an embedded HTML, CSS and
JavaScript frontend, game data and artwork/audio. Game rules and action
validation run on the server; the browser displays the game and calculates
previews. Saves and high scores are stored as JSON files. No database is
required.

The game is a single-instance application; multiple replicas sharing a save
directory are not supported. Public deployment uses Nginx, HTTPS, private
save storage and an unprivileged systemd service. These baseline security
measures are not a substitute for an independent audit. See the installation
guide for operational and security considerations.

## Developer workflow and testing

Clone the GitHub repository. With Go 1.19 or newer, run from the repository root:

```bash
go test ./...
go vet ./...
go build -trimpath -o wandering-fist .
./wandering-fist -check
./wandering-fist -listen 127.0.0.1:8080 -data-dir ./saves
```

Open [http://127.0.0.1:8080](http://127.0.0.1:8080) for a local game.
The data directory contains private saves; keep it and deployment credentials
out of Git.

- [TESTING.md](TESTING.md) — automated and manual verification, including
  optional frontend tests and deployment checks.
- [data/design.md](data/design.md) — original design notes and card data
  format (some historic rules differ from the current browser game).
- [CHANGELOG.md](CHANGELOG.md) — detailed historical release notes. The in-game
  footer version number opens the complete localized version history.

## Contributing

Feedback on gameplay, balance, mobile usability, translations and accessibility
is welcome. Report bugs or suggest features in
[GitHub Issues](https://github.com/Frank-T-Johansen/wandering-fist/issues).
Please include the game version, steps to reproduce, what you expected and
what actually happened. Do not publish session cookies or private save files.

To contribute changes, fork the repository and open a
[pull request](https://github.com/Frank-T-Johansen/wandering-fist/pulls).
When editing game data in `data/ability.csv`, `data/travel.csv` or
`data/item.csv`, preserve existing IDs for save compatibility and run the
relevant tests. New translations belong in `web/locale-data.js`; keep
placeholders intact. Artwork lives in `web/art/` as WebP files keyed by
catalogue ID. For a public fork, update the canonical and social-preview URLs
in `web/index.html`. Update `web/changelog.js` for new releases. Independent
playtesting and balance feedback are especially valuable.

## License and credits

The source code is licensed under GNU GPL v3.0. The project's original
AI-generated artwork and music are dedicated to the public domain under
CC0 1.0, to the extent of rights held. See [ASSETS.md](ASSETS.md) for details
and credits.

This project was created with extensive AI assistance under the author's
creative direction, including game design, programming, illustrations,
music and translations. It is an evolving playable prototype, not a
finished or comprehensively balanced game.
