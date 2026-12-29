# Installing and operating The Wandering Fist

The public game can be played without installing anything. Use this guide to
host your own instance. The server is a standalone Go executable containing
the frontend and game data; no database or Node.js runtime is required.

## 1. Requirements

**Controller:** a Linux machine with Ansible, SSH, Python and GNU tar. Use
your distribution's Ansible package (or a maintained Ansible installation
following the [official installation guide](https://docs.ansible.com/ansible/latest/installation_guide/intro_installation.html)).
For example, with an appropriate package repository enabled:

| Controller distribution | Example command |
| --- | --- |
| Debian / Ubuntu | `sudo apt install ansible` |
| Fedora / RHEL-compatible | `sudo dnf install ansible-core` |
| Other Linux distributions | Install a maintained Ansible release using your distribution's package manager or the official guide. |

Go is not required on the controller. The playbook transfers the source
and assets using SSH and compiles on the target.

**Target:** a maintained systemd-based Debian (12+), Ubuntu (24.04+), Fedora
or RHEL-compatible host (RHEL, Rocky Linux, AlmaLinux or CentOS Stream).
It needs SSH, Python 3, a sudo-capable login and enabled distribution repositories
providing Go 1.19 or newer. Debian/Ubuntu use APT; Fedora and the RHEL family
use DNF. For public HTTPS on an Enterprise Linux host, enable the repositories
needed for Certbot (normally [EPEL](https://docs.fedoraproject.org/en-US/epel/))
before running the playbook. Repository registration, subscriptions and firewall
policy remain the administrator's responsibility. The playbook does not enable
third-party package repositories automatically.

The expanded RHEL-family path has offline configuration coverage but still
needs a live installation test on each supported distribution.

For public HTTPS:

- A DNS hostname pointing to the server's public address, for example
  `game.example.org` (replace it throughout this guide). Configure AAAA only
  if public IPv6 connectivity works. If CAA records restrict issuance, they
  must allow Let's Encrypt.
- Allow inbound TCP 80 (ACME HTTP-01 and redirect), 443 (HTTPS), and your
  configured SSH port. The Go backend port 8080 should not be publicly exposed.
- Allow DNS and package/ACME HTTPS egress. Ports 80 and 443 must be available
  to Nginx. Existing unrelated virtual hosts are not removed by the installer.

## 2. Configure the host and deploy

Clone the repository or extract a complete source release. From its root:

```bash
cp ansible/inventory.ini.example ansible/inventory.ini
```

Edit **`ansible/inventory.ini`** and enter your own host, SSH user and HTTPS
domain. The following is an example, not a real deployment:

```ini
[wandering_fist]
game01 ansible_host=game.example.org ansible_user=your_ssh_user

[wandering_fist:vars]
wf_https_domain=game.example.org
```

The SSH hostname may differ from the public HTTPS domain. Use your regular
SSH configuration, keys or agent; host key verification remains enabled.
Do not commit the private inventory, credentials, or keys. The local inventory
is ignored by Git and is selected by `ansible.cfg`. You can instead use
`-i /path/to/your/inventory.ini` to select a different inventory. The public
domain must be provided in the inventory or with `-e wf_https_domain=game.example.org`.
For a host-specific domain, put `wf_https_domain=game.example.org` **on the
same line** as that host. A standalone variable assignment must be under
`[wandering_fist:vars]` (as above). Otherwise Ansible treats the assignment
as another host, not a variable.

Ansible normally discovers the managed host's Python interpreter. To avoid
its interpreter-discovery warning, optionally add
`ansible_python_interpreter=/usr/bin/python3` to the host line if that
system Python path exists and is supported on the managed host (for example,
on Debian or Ubuntu). On other distributions, use the appropriate supported
interpreter path or leave automatic discovery enabled. The playbooks use
namespaced `ansible_facts` and do not depend on deprecated top-level fact
injection.

If upgrading from a release that used a committed `ansible/inventory.remote.ini`,
copy its host and user to the new ignored inventory **before applying the update**,
and add the `[wandering_fist:vars]` section shown above (with your own public hostname). This keeps your original
deployment settings while removing site-specific configuration from the repository.

Verify SSH access and inventory before deployment:

```bash
ansible-inventory --graph
ansible wandering_fist -m ping
ansible-playbook ansible/install.yml --syntax-check
ansible-playbook ansible/install.yml
```

Check that only the intended host names appear in the graph (no names
containing `=`). The playbook also checks the hostname variable before
connecting to the targets. Normal output shows successful tasks, changes
and failures without dumping successful assertion data or routine skipped
tasks. For more detail use `-v`; to show skipped tasks as well, set
`ANSIBLE_DISPLAY_SKIPPED_HOSTS=true` before the playbook command.

Use `-K` if sudo needs a password, or `-k` if SSH password authentication
is necessary. A contact email for the initial ACME registration is recommended
and can be supplied as an extra variable:

```bash
ansible-playbook ansible/install.yml -e wf_acme_email=admin@example.org
```

Without an email, the installer uses Certbot's no-email registration option.
The target does not need GitHub access or your GitHub credentials. The playbook
transfers source, music and artwork as separate cached archives, runs Go unit and HTTP integration
tests plus the embedded catalog check, and builds on the target before replacing
the application. It creates an unprivileged non-login service account and
configures systemd, Nginx, Certbot and a public certificate. Reruns preserve
the saved journeys and reuse existing certificates.

### Deployment speed

Run the playbook from the repository root to use the supplied `ansible.cfg`.
OpenSSH connection multiplexing is enabled with a five-minute idle lifetime,
and SSH pipelining reduces module-transfer overhead. If a particular host
requires a TTY for sudo, set `ansible_pipelining=false` for that host in the
inventory (or pass `-e ansible_pipelining=false` for a single run).

The three deterministic tar archives are cached in
`/opt/wandering-fist/deploy-cache/` (test: `/opt/wandering-fist-test/deploy-cache/`).
Ansible checks their content checksums before transferring them, so unchanged
music and illustrations do not need to cross the network again. Cached files
are still checked byte-for-byte against the deployed source on every deployment. Changed files are atomically replaced with fresh timestamps; unchanged files retain their original timestamps. The cache
is disposable; deleting it only causes those archives to be uploaded again.
All Go tests, the build and deployment health checks still run normally. The playbook also checks the running executable fingerprint and served HTML/JavaScript/changelog against the checkout. An old running release now fails deployment verification. The health response includes SHA-256 fingerprints for the three embedded CSV files and primary browser scripts, as well as the equipment count. These fingerprints are compared with the controller's files; the HTTPS proxy must return the same health response as the local backend. For v0.4.59 and later releases including the five cursed items, expect at least 32 equipment designs. No manual cache clearing is required.

To check the active settings and time a test deployment:

```bash
ansible-config view
time ansible-playbook ansible/install.yml -e wf_test=true
```


The Go service listens on `127.0.0.1:8080` by default. Nginx listens on
80/443, exposes ACME challenge files over HTTP, redirects ordinary HTTP to
HTTPS after issuance, and returns 503 before the certificate is ready.
HTTPS mode uses Secure, HttpOnly and SameSite cookies, HSTS, TLS 1.2/1.3
and basic proxy request limits. On supported SELinux-enabled RPM-based hosts
the installer enables the web-server network-connect boolean and restores
standard webroot labels rather than disabling SELinux.

Open your configured HTTPS URL in a browser. Verify health from another machine:

```bash
curl -fsS https://game.example.org/healthz
```

## 3. Certificates and renewal

Certbot creates the private key on the target under `/etc/letsencrypt`.
It is never copied to the controller. The installed distribution renewal timer
(or the playbook's twice-daily fallback) renews certificates automatically.
A deployment hook validates and reloads Nginx after renewal.

On the server:

```bash
sudo certbot certificates
sudo certbot renew --cert-name game.example.org --dry-run
systemctl list-timers --all | grep certbot
```

Keep port 80 available for HTTP-01 renewals. If issuance fails, check DNS,
CAA, host/cloud firewalls, Nginx logs, package repositories and port conflicts.
Correct the cause before retrying; repeated failures may trigger ACME rate limits.

## 4. Local-only deployment or an existing reverse proxy

For a separate, fresh systemd test host, run locally with HTTPS disabled:

```bash
ansible-playbook -i ansible/inventory.local.ini ansible/install.yml -e wf_https=false
```

Open `http://127.0.0.1:8080/` on the host. For a trusted LAN test only,
explicitly add `-e wf_listen_host=0.0.0.0 -e wf_allow_remote_http=true`.
Do not use public cleartext hosting. For an independently managed HTTPS
reverse proxy, use `-e wf_https=false -e wf_secure_cookie=true` and keep the
backend loopback-only. Disabling automatic HTTPS does not remove an existing
Nginx site or renewal timers; this mode is intended for fresh test
environments or separately managed proxies.

For a lightweight local developer run without systemd or Ansible, follow
the build commands in [README.md](README.md#developer-workflow-and-testing).

## 5. Optional HTTPS test instance on the same server

After the production HTTPS site is installed and serving a valid certificate,
you can deploy another version of the game on the same machine without
replacing production's application, saves or leaderboard. Run from the
checkout containing the version you want to test:

```bash
ansible-playbook ansible/install.yml -e wf_test=true
```

Open **https://game.example.org:8443/** (replace the hostname with yours).
Allow inbound TCP 8443 in the host and provider firewalls for the testers who
need access. Do not expose the separate Go backend port 8081 to the internet.
The existing certificate and renewal schedule are reused; no new certificate,
DNS record or port-80 listener is needed. Nginx is checked and gracefully
reloaded if the test virtual host changes; the production systemd unit is
not restarted. The host-wide automatic OS update role is skipped during
test deployment. For other ports, for example:

```bash
ansible-playbook ansible/install.yml -e wf_test=true -e wf_test_https_port=9443 -e wf_port=8082
```

The test mode requires HTTPS and an existing Nginx instance and TLS files.
It checks that new listeners use distinct, unused loopback ports before installing. On a server enforcing
SELinux, a nonstandard HTTPS port may need the administrator to configure
the appropriate HTTP port label. The test listener uses separate rate-limit
zones and the same security settings as the production proxy.

| | Production (default) | Test |
|---|---|---|
| Public HTTPS | 443 | 8443 |
| Loopback backend | 8080 | 8081 |
| Service and account | `wandering-fist` | `wandering-fist-test` |
| Application/source | `/opt/wandering-fist` | `/opt/wandering-fist-test` |
| Saves/high scores | `/var/lib/wandering-fist` | `/var/lib/wandering-fist-test` |
| Nginx configuration | `wandering-fist.conf` | `wandering-fist-test.conf` |
| Regular session cookie | `wandering_fist` | `wandering_fist_test` |
| Guided tutorial cookie | `wandering_fist_tutorial` | `wandering_fist_test_tutorial` |

The test UI is labeled **Test instance** and asks search engines not to index
it. Existing production browser sessions remain intact because the two
instances use different session and tutorial cookies (cookies are otherwise
shared across ports). The test proxy forwards only the two test session cookies (regular and guided tutorial).
This is operational isolation, not a security boundary for untrusted code:
use a separate hostname/machine if running code you do not trust. The test
URL is reachable by anyone who can reach its port; it is not password-protected.

Nginx writes test requests to `/var/log/nginx/wandering-fist-test-access.log`
and errors to `/var/log/nginx/wandering-fist-test-error.log`, so testing does
not pollute the usual production access log. Check logs and health separately:

```bash
sudo systemctl status wandering-fist-test
sudo journalctl -u wandering-fist-test -f
curl -fsS https://game.example.org:8443/healthz
```

The health response should be `{"instance":"test","status":"ok"}`.
To take the test site offline while preserving its data, on the server:

```bash
sudo systemctl disable --now wandering-fist-test
sudo rm /etc/nginx/conf.d/wandering-fist-test.conf
sudo nginx -t && sudo systemctl reload nginx
```

Rerun the test deployment command to bring it back. To deploy a tested
release to production, run the normal playbook **without**
`-e wf_test=true`. Keep production and test saves independent.

## 6. Operating, updating and backing up the service

Run on the server:

```bash
sudo systemctl status wandering-fist
sudo journalctl -u wandering-fist -n 100 --no-pager
sudo journalctl -u wandering-fist -f
curl -fsS http://127.0.0.1:8080/healthz
```

| Path | Purpose |
|---|---|
| `/opt/wandering-fist/wandering-fist` | Standalone executable |
| `/opt/wandering-fist/src/` | Deployed source and embedded inputs |
| `/var/lib/wandering-fist/` | Private JSON saves and high scores |
| `/etc/systemd/system/wandering-fist.service` | systemd service |
| `/etc/nginx/conf.d/wandering-fist.conf` | HTTPS virtual host, when enabled |

Back up the state directory securely, including `highscores.json`. Save
filenames contain sensitive session identifiers; do not publish them. The
application replaces saves atomically. For a consistent point-in-time backup
of all files, stop the service briefly. The source is root-owned and the
service account can write only to its private state and temporary storage.

To upgrade, update the source on the controller and rerun the same playbook
with your private inventory. Catalog changes require a rebuild. Existing saves
reference stable technique and encounter IDs: avoid removing or renaming those
IDs mid-journey. Back up before gameplay data changes or a version upgrade,
especially if you might need to roll back. Refresh open browser tabs after
deployment, but **do not delete session cookies**. Use Reload saved journey if
a saved action succeeded but the page could not load its result.

To stop the service without removing saves:

```bash
sudo systemctl disable --now wandering-fist
```

Session cookies expire after 90 days of inactivity; successful actions refresh
them. Old files are not automatically cleaned up. Define a retention policy
and monitor disk and journal space. There is no login or cross-device save
recovery, and multiple application replicas sharing a save directory are not
supported.

## Investigate game actions

The service logs structured audit records with the marker `WF_AUDIT`.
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

## Optional: backfill final resource bonuses

Version 0.4.77 adds ending-resource victory points without resetting the ranked
leaderboard. The score records from older releases omit ending Face, but
accepted score submissions in the service journal record both ending resources.
The optional playbook checks those exact, score-ID-matched audit entries:

```bash
# Preview only (the running game stays online).
ansible-playbook ansible/backfill-score-bonus.yml
# Apply after reviewing the preview: the game stops briefly and resumes.
ansible-playbook ansible/backfill-score-bonus.yml -e wf_apply_score_bonus=true
# Add -e wf_test=true to either command for the isolated test instance.
```

Only current-ranked scores with a matching accepted submission and unambiguous
ending resources are adjusted. Missing or uncertain records and scores already
carrying the bonus remain unchanged. The migration saves a backup of the
original highscores.json in the instance's private state directory before
writing the updated file. It is safe to preview or apply again without
awarding the bonus twice. Upgrade to 0.4.77 before applying.

## 7. Security and independent public instances

The application is an anonymous single-player prototype. Baseline controls
include server-authoritative actions, request limits, strict cookies,
same-origin checks, revision checks, input validation, private saves and
systemd restrictions. The public installer additionally sets up HTTPS and
proxy rate limiting. These measures are not an independent security audit
or a guarantee against abuse. Keep packages patched and monitor requests,
resource usage and backups. Use a trusted proxy authentication mechanism or
a VPN for a restricted playtest.

For an independent public fork, update the absolute Open Graph and social
image URLs in `web/index.html` to your own public domain before deploying,
and update the associated sharing metadata tests. The upstream public game
URL is intentionally retained in the project's public-facing metadata.
