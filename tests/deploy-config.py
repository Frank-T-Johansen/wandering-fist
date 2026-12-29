#!/usr/bin/env python3
"""Offline configuration checks; requires PyYAML and Jinja2 (included with Ansible)."""
from pathlib import Path
import configparser
import hashlib
import json
import os
import shutil
import tarfile
import tempfile
import io
import sys
import re
import subprocess
import yaml
from jinja2 import Environment, FileSystemLoader, StrictUndefined

root = Path(__file__).resolve().parents[1]
ansible = root / "ansible"
play = yaml.safe_load((ansible / "install.yml").read_text())[0]
defaults = play["vars"]
for path in (ansible / "tasks").glob("*.yml"):
    assert isinstance(yaml.safe_load(path.read_text()), list), path
cfg = configparser.ConfigParser()
cfg.read(root / "ansible.cfg")
assert cfg["defaults"]["inventory"] == "ansible/inventory.ini"
assert cfg["defaults"].getboolean("host_key_checking")
assert not cfg["defaults"].getboolean("inject_facts_as_vars")
# No project playbook, role, or template may depend on injected facts.
for file in ansible.rglob("*"):
    if file.suffix in (".yml", ".j2"):
        assert not re.search(r"\bansible_(distribution|os_family|service_mgr|all_ipv6_addresses|selinux|python)\b", file.read_text()), file
assert cfg["ssh_connection"].getboolean("pipelining")
assert {"ControlMaster=auto", "ControlPersist=300s"} <= set(cfg["ssh_connection"]["ssh_args"].split())
example = (ansible / "inventory.ini.example").read_text()
assert "ansible_host=game.example.org ansible_user=your_ssh_user" in example
assert "[wandering_fist:vars]\nwf_https_domain=game.example.org" in example
assert not cfg["defaults"].getboolean("display_skipped_hosts")
assert "/ansible/inventory.ini" in (root / ".gitignore").read_text()
assert "/ansible/inventory.remote.ini" in (root / ".gitignore").read_text()
assert "wf_https_domain" not in defaults, "The operator must supply a hostname"
assert "wf_https_domain | default('')" in (ansible / "install.yml").read_text()
assert "['Debian', 'Ubuntu', 'Fedora', 'RedHat', 'Rocky', 'AlmaLinux', 'CentOS']" in (ansible / "install.yml").read_text()
assert "ansible_facts['os_family'] == 'Debian'" in (ansible / "install.yml").read_text()
assert "ansible_facts['os_family'] == 'RedHat'" in (ansible / "install.yml").read_text()
https_tasks = (ansible / "tasks/https.yml").read_text()
assert "ansible_facts['os_family'] == 'RedHat'" in https_tasks and "ansible_facts['os_family'] == 'Debian'" in https_tasks
assert "ansible_facts['distribution'] == 'Fedora'" not in https_tasks
# Use a reserved example domain when rendering templates, not a real host.
defaults = {**defaults, "wf_https_domain": "game.example.org"}
assert {"web/favicon.ico", "web/apple-touch-icon.png", "web/changelog.js"}.issubset(defaults["wf_source_files"])
assert (root / "web/changelog.js").is_file()
fixture = "tests/fixtures/proud_apprentice_softlock.json"
assert fixture in defaults["wf_source_files"] and (root / fixture).is_file()
for parity_file in ("frontend_parity_test.go", "tests/frontend-parity.js"):
    assert parity_file in defaults["wf_source_files"] and (root / parity_file).is_file()
assert any("{{ wf_root }}/src/tests/fixtures" in t.get("loop", [])
           for t in play["tasks"] if isinstance(t.get("loop"), list))

assert defaults["wf_listen_host"] == "127.0.0.1"
assert defaults["wf_https"] is True
assert defaults["wf_allow_remote_http"] is False
env = Environment(loader=FileSystemLoader(ansible / "templates"), undefined=StrictUndefined, trim_blocks=True)
env.filters["bool"] = lambda value: str(value).lower() in ("true", "yes", "1", "on")
env.filters["difference"] = lambda a, b: list(set(a) - set(b))
env.filters["regex_replace"] = lambda value, pattern, replacement: re.sub(pattern, replacement, value)
env.tests["match"] = lambda value, pattern: bool(re.match(pattern, value))
# Resolve the profile-derived play variables as Ansible does for normal
# booleans and command-line string values. Extra vars take precedence.
raw_defaults = defaults.copy()
expr = lambda template: env.compile_expression(template.strip()[2:-2].strip())
def profile(test=False, **overrides):
    ctx = {**raw_defaults, "wf_test": test, **overrides}
    for key in ("wf_instance", "wf_user", "wf_root", "wf_state", "wf_port"):
        value = ctx[key]
        if isinstance(value, str) and "{{" in value:
            if value.startswith("{{") and value.endswith("}}"):
                ctx[key] = expr(value)(**ctx)
            else:
                ctx[key] = env.from_string(value).render(ctx)
    return ctx

defaults = profile()
test_defaults = profile("true")
assert (defaults["wf_instance"], defaults["wf_user"], defaults["wf_root"], defaults["wf_state"], defaults["wf_port"]) == (
    "wandering-fist", "wandering-fist", "/opt/wandering-fist", "/var/lib/wandering-fist", 8080)
assert (test_defaults["wf_instance"], test_defaults["wf_user"], test_defaults["wf_root"], test_defaults["wf_state"], test_defaults["wf_port"], test_defaults["wf_test_https_port"]) == (
    "wandering-fist-test", "wandering-fist-test", "/opt/wandering-fist-test", "/var/lib/wandering-fist-test", 8081, 8443)
# Verify the actual pack command and allowlist as well as the deployment
# wiring. Archives must be deterministic across checkouts and independent
# so a source change cannot cause the music/art to be sent again.
cache = next(t for t in play["tasks"] if t["name"] == "Create instance-specific deployment cache")
assert cache["ansible.builtin.file"]["mode"] == "0700"
deploy = next(t for t in play["tasks"] if t["name"] == "Deploy source, data and browser assets as cached bundles")
allocate, pack, transfer, extract = deploy["block"]
for t in (allocate, pack, deploy["always"][0]):
    assert t["delegate_to"] == "localhost" and not t["become"] and t["run_once"]
for t in (pack, transfer):
    assert t["loop"] == "{{ wf_deploy_bundles }}"
assert transfer["ansible.builtin.copy"]["mode"] == "0600"
assert extract["ansible.builtin.script"]["executable"] == "{{ ansible_facts.python.executable }}"
assert "sync_bundles.py" in extract["ansible.builtin.script"]["cmd"]
assert "updated=0" in extract["changed_when"]
assert "when" not in extract, "Recovery must not depend on whether the archive was uploaded"
for ctx in (defaults, test_defaults):
    cache_path = env.from_string(cache["ansible.builtin.file"]["path"]).render(ctx)
    for name in ("source", "music", "artwork"):
        item_ctx = {**ctx, "item": {"name": name}}
        dest = env.from_string(transfer["ansible.builtin.copy"]["dest"]).render(item_ctx)
        assert dest == cache_path + "/" + name + ".tar"
    assert "wf_root ~ '/src'" in extract["ansible.builtin.script"]["cmd"]
    assert "wf_root ~ '/deploy-cache'" in extract["ansible.builtin.script"]["cmd"]

bundles = [{**b, "paths": expr(b["paths"])(**defaults) if isinstance(b["paths"], str) else b["paths"]}
           for b in defaults["wf_deploy_bundles"]]
assert [b["name"] for b in bundles] == ["source", "music", "artwork"]
assert bundles[0]["paths"] == [p for p in defaults["wf_source_files"] if not p.startswith("web/music/")]
assert bundles[1]["paths"] == [p for p in defaults["wf_source_files"] if p.startswith("web/music/")]
assert set(bundles[1]["paths"]) == {f"web/music/{name}.mp3" for name in ("title", "travel", "shop", "practice", "duel", "lethal", "master", "shop-bell")}
assert bundles[2]["paths"] == ["web/art"]
pack_args = expr(pack["ansible.builtin.command"]["argv"])
with tempfile.TemporaryDirectory() as tmp:
    tmp = Path(tmp)
    repo = tmp / "project"
    repo.mkdir()
    (repo / "ansible").mkdir()
    out = tmp / "archives"
    out.mkdir()
    for path in defaults["wf_source_files"]:
        (repo / path).parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(root / path, repo / path)
    shutil.copytree(root / "web/art", repo / "web/art")
    # Exercise the real playbook's argv on a scratch source tree. Never
    # change files or their timestamps in the working tree.
    def bundle_hashes():
        hashes = {}
        for bundle in bundles:
            args = pack_args(wf_bundle_dir={"path": str(out)}, playbook_dir=str(repo / "ansible"), item=bundle)
            subprocess.run(args, check=True)
            archive = out / (bundle["name"] + ".tar")
            hashes[bundle["name"]] = hashlib.sha256(archive.read_bytes()).hexdigest()
            with tarfile.open(archive) as tar:
                entries = tar.getmembers()
                files = {m.name for m in entries if m.isfile()}
                expected = {p.relative_to(repo).as_posix()
                            for p in (repo / "web/art").rglob("*") if p.is_file()} if bundle["name"] == "artwork" else set(bundle["paths"])
                assert files == expected
                assert all(m.uid == m.gid == m.mtime == 0 for m in entries)
                assert all(m.mode == 0o644 for m in entries if m.isfile())
                for m in entries:
                    if m.isfile():
                        assert tar.extractfile(m).read() == (repo / m.name).read_bytes()
        return hashes
    first = bundle_hashes()
    for path in repo.rglob("*"):
        os.utime(path, (1234567890, 1234567890))
    assert bundle_hashes() == first, "File and directory mtimes must not affect checksums"
    with (repo / "web/app.js").open("ab") as f:
        f.write(b"\n// deployment test")
    second = bundle_hashes()
    assert second["source"] != first["source"]
    assert second["music"] == first["music"] and second["artwork"] == first["artwork"]
    # The previously extracted tree has epoch timestamps. Exercise the
    # same sync script used on the server and ensure they are repaired once.
    extracted = tmp / "extracted"
    extracted.mkdir()
    for bundle in bundles:
        subprocess.run(["tar", "--extract", "--no-same-owner", "--file",
                        str(out / (bundle["name"] + ".tar")), "--directory", str(extracted)], check=True)
    def synchronize():
        return subprocess.check_output([sys.executable, str(ansible / "scripts/sync_bundles.py"),
                                        str(extracted), str(out)], text=True).strip()
    assert (extracted / "web/index.html").stat().st_mtime_ns == 0
    assert synchronize() != "updated=0"
    for path in defaults["wf_source_files"]:
        assert (extracted / path).read_bytes() == (repo / path).read_bytes()
        assert (extracted / path).stat().st_mtime_ns > 0
    for path in (repo / "web/art").rglob("*"):
        if path.is_file():
            assert (extracted / path.relative_to(repo)).read_bytes() == path.read_bytes()
    unchanged = (extracted / "web/music/title.mp3").stat().st_mtime_ns
    index = extracted / "web/index.html"
    index_mtime = index.stat().st_mtime_ns
    assert synchronize() == "updated=0"
    # Same-size edit, same normalized archive timestamp. It must not be skipped.
    page = repo / "web/index.html"
    raw = page.read_bytes()
    changed = raw.replace(b"Prototype", b"PrototypX", 1)
    assert changed != raw and len(changed) == len(raw)
    page.write_bytes(changed)
    bundle_hashes()
    assert synchronize() != "updated=0"
    assert index.read_bytes() == changed and index.stat().st_mtime_ns != index_mtime
    assert (extracted / "web/music/title.mp3").stat().st_mtime_ns == unchanged
    # Repair a missing file even if no bundle was uploaded this run.
    index.unlink()
    assert synchronize() != "updated=0" and index.read_bytes() == changed
    assert synchronize() == "updated=0"
    # A trusted tar must not be able to escape the managed root or follow links.
    with tarfile.open(out / "source.tar", "w") as bad:
        info = tarfile.TarInfo("../escape"); info.size = 1
        bad.addfile(info, io.BytesIO(b"x"))
    result = subprocess.run([sys.executable, str(ansible / "scripts/sync_bundles.py"),
                             str(extracted), str(out)], capture_output=True)
    assert result.returncode and not (tmp / "escape").exists()

# Verify that an old process is restarted and that healthy but stale
# browser content fails the new release guard, in either instance.
tasks = {t["name"]: t for t in play["tasks"]}
restart = tasks["Restart if the running executable differs from the build"]
condition = env.compile_expression(restart["when"])
for ctx in (defaults, test_defaults):
    assert env.from_string(restart["ansible.builtin.systemd"]["name"]).render(ctx) == ctx["wf_instance"] + ".service"
    assert condition(wf_new_binary={"stat":{"checksum":"new"}}, wf_running_binary={"rc":0,"stdout":"old /proc/1/exe"})
    assert not condition(wf_new_binary={"stat":{"checksum":"new"}}, wf_running_binary={"rc":0,"stdout":"new /proc/1/exe"})
    assert condition(wf_new_binary={"stat":{"checksum":"new"}}, wf_running_binary={"rc":1})
guard=tasks["Verify the running release matches the checkout"]
env.filters["hash"] = lambda value, algorithm: hashlib.new(algorithm, value.encode()).hexdigest()
page=(root / "web/index.html").read_text()
for test in (False, True):
    expected=expr(guard["vars"]["wf_expected"])(wf_original=page, wf_test=test, item={"item":{"url":"/"}})
    assert expected == (page.replace('data-instance="production"','data-instance="test"',1) if test else page)
    match=env.compile_expression(guard["ansible.builtin.assert"]["that"][1])
    assert match(wf_expected=expected, item={"content":expected})
    stale = re.sub(r"Prototype \d+\.\d+\.\d+", "Prototype 0.0.0", expected, count=1)
    assert stale != expected and not match(wf_expected=expected, item={"content":stale})

# Live fingerprints must match all six controller files, not merely an HTTP 200.
release_guard = tasks["Verify embedded release fingerprints against controller files"]
compare = env.compile_expression(release_guard["ansible.builtin.assert"]["that"][0])
for name in defaults["wf_release_files"]:
    digest = hashlib.sha256((root / name).read_bytes()).hexdigest()
    local = {"item": name, "stat": {"checksum": digest}}
    for live in ({"sourceHashes": {name: digest}}, {"sourceHashes": {name: "old"}}, {"sourceHashes": {}}, {}):
        assert bool(compare(item=local, wf_health={"json": live})) == (live.get("sourceHashes", {}).get(name) == digest)

params = next(t["ansible.builtin.assert"]["that"] for t in play["pre_tasks"]
              if t["name"] == "Verify deployment parameters")
# Inventory mistakes must fail before any remote connection or source scan.
assert play["gather_facts"] is False
guard, gather, *rest = play["pre_tasks"]
assert guard["name"] == "Validate inventory syntax and HTTPS hostname before SSH"
assert guard["any_errors_fatal"] is True
assert "ansible.builtin.setup" in gather
assert guard["ansible.builtin.assert"]["quiet"] is True
guard_checks = guard["ansible.builtin.assert"]["that"]
host_check = env.compile_expression(guard_checks[0])
assert host_check(inventory_hostname="game01")
assert not host_check(inventory_hostname="wf_https_domain=game.example.org")
domain_check = env.compile_expression(next(p for p in guard_checks if "wf_https_domain" in p))
assert domain_check(wf_https=False)
assert not domain_check(wf_https=True)
assert not domain_check(wf_https=True, wf_https_domain="not a hostname")
assert domain_check(wf_https=True, wf_https_domain="game.example.org")
distribution_check = env.compile_expression(next(p for p in params if "ansible_facts['distribution']" in p))
compiler_tasks = [t for t in play["tasks"] if t["name"].startswith("Install compiler")]
proxy_tasks = [t for t in yaml.safe_load(https_tasks) if t["name"].startswith("Install Nginx and Certbot")]
for distribution, family in (("Debian", "Debian"), ("Ubuntu", "Debian"),
                             ("Fedora", "RedHat"), ("RedHat", "RedHat"),
                             ("Rocky", "RedHat"), ("AlmaLinux", "RedHat"),
                             ("CentOS", "RedHat")):
    facts = {"ansible_facts": {"distribution": distribution, "os_family": family}}
    assert distribution_check(**facts)
    for tasks in (compiler_tasks, proxy_tasks):
        selected = [t for t in tasks if env.compile_expression(t["when"])(**facts)]
        assert len(selected) == 1, (distribution, selected)
        module = "ansible.builtin.apt" if family == "Debian" else "ansible.builtin.dnf"
        assert module in selected[0], (distribution, selected)
assert not distribution_check(ansible_facts={"distribution": "Unknown"})
service_check = env.compile_expression(next(p for p in params if "ansible_facts['service_mgr']" in p))
assert service_check(ansible_facts={"service_mgr": "systemd"})
assert not service_check(ansible_facts={"service_mgr": "sysvinit"})
# Test IPv6 and SELinux against a minimal namespaced fact dictionary, including
# when the optional facts are unavailable.
ipv6_check = expr(raw_defaults["wf_nginx_ipv6"])
assert not ipv6_check(ansible_facts={})
assert not ipv6_check(ansible_facts={"all_ipv6_addresses": []})
assert ipv6_check(ansible_facts={"all_ipv6_addresses": ["2001:db8::1"]})
https_yaml = yaml.safe_load(https_tasks)
for task in https_yaml:
    if task["name"] in ["Allow SELinux web-server policy to connect to the upstream", "Restore default SELinux web-content labels"]:
        condition = env.compile_expression(task["when"])
        for family in ["Debian", "RedHat"]:
            for status in [None, "disabled", "enabled"]:
                facts = {"os_family": family}
                if status is not None:
                    facts["selinux"] = {"status": status}
                assert condition(ansible_facts=facts) == (family == "RedHat" and status == "enabled")
# Successful stat results are not replayed in assertion output; missing
# files and directories still fail with a concise list of filenames.
source_stat = next(t for t in rest if t["name"] == "Verify source files exist on the Ansible controller")
for flag in ("get_attributes", "get_mime"):
    assert source_stat["ansible.builtin.stat"][flag] is False
assert source_stat["ansible.builtin.stat"]["checksum_algorithm"] == "sha256"
checksum_enabled = expr(source_stat["ansible.builtin.stat"]["get_checksum"])
for name in defaults["wf_source_files"]:
    assert checksum_enabled(item=name, wf_release_files=defaults["wf_release_files"]) == (name in defaults["wf_release_files"])
check = next(t for t in rest if t["name"] == "Require complete project directory before installation")
assert "loop" not in check and check["ansible.builtin.assert"]["quiet"] is True
valid_files = expr(check["vars"]["wf_valid_files"])
missing_files = expr(check["vars"]["wf_missing_files"])
results = [{"item": "app.js", "stat": {"exists": True, "isreg": True}},
           {"item": "index.html", "stat": {"exists": False}},
           {"item": "style.css", "stat": {"exists": True, "isreg": False}}]
ctx = {"wf_local_files": {"results": results}}
ctx["wf_valid_files"] = valid_files(**ctx)
assert missing_files(**ctx) == ["index.html", "style.css"]
for result in results:
    result["stat"] = {"exists": True, "isreg": True}
ctx["wf_valid_files"] = valid_files(**ctx)
assert missing_files(**ctx) == []
# Iterate only over the stale files, and continue to delete only paths
# returned by the remote managed-art find task.
prune = next(t for t in play["tasks"] if t["name"] == "Remove stale illustrations from the managed artwork directory")
assert "when" not in prune
assert prune["ansible.builtin.file"]["path"] == "{{ item }}"
ctx = {"wf_root": "/opt/wandering-fist",
       "wf_local_art": {"files": [{"path": "/tmp/project/ansible/../web/art/ui/journey.webp"},
                                 {"path": "/tmp/project/web/art/ui/social-preview.jpg"}]},
       "wf_remote_art": {"files": [{"path": "/opt/wandering-fist/src/web/art/ui/journey.webp"},
                                  {"path": "/opt/wandering-fist/src/web/art/ui/social-preview.jpg"},
                                  {"path": "/opt/wandering-fist/src/web/art/ui/old.webp"}]}}
for var, template in prune["vars"].items():
    ctx[var] = expr(template)(**ctx)
assert expr(prune["loop"])(**ctx) == ["/opt/wandering-fist/src/web/art/ui/old.webp"]
ctx["wf_remote_art_paths"].pop()
assert expr(prune["loop"])(**ctx) == []
assert all(t["ansible.builtin.assert"]["quiet"] for t in play["pre_tasks"] if "ansible.builtin.assert" in t)

assert env.from_string(defaults["wf_secure_cookie"]).render(wf_https=True) == "True"
def valid(ctx):
    args = {**ctx,"ansible_facts":{"distribution":"Debian","service_mgr":"systemd"},"wf_secure_cookie":ctx["wf_https"]}
    return all(env.compile_expression(rule)(**args) for rule in params)
assert valid(defaults)
assert valid(test_defaults)
assert valid(profile("true", wf_port="8082", wf_test_https_port="9443"))
for overrides in (
    {"wf_instance":"wandering-fist"}, {"wf_root":"/opt/wandering-fist"},
    {"wf_state":"/var/lib/wandering-fist"}, {"wf_user":"wandering-fist"},
    {"wf_port":8080}, {"wf_port":8443}, {"wf_test_https_port":443},
    {"wf_test_https_port":"bad"}, {"wf_https":False},
    {"wf_listen_host":"0.0.0.0"}, {"wf_allow_remote_http":True},
    {"wf_test_https_port":65536}, {"wf_port":"8081.5"},
):
    assert not valid(profile("true", **overrides)), overrides
assert not valid(profile(False, wf_root="/opt/wandering-fist-test"))
assert not valid(profile(False, wf_user="wandering-fist-test"))
test_preflight = next(t for t in play["pre_tasks"] if t["name"] == "Check existing TLS and reserved test ports before deployment")
assert env.compile_expression(test_preflight["when"])(**test_defaults)
assert not env.compile_expression(test_preflight["when"])(**defaults)
prod_https = next(t for t in play["tasks"] if t["name"] == "Install and configure public HTTPS")
test_https = next(t for t in play["tasks"] if t["name"] == "Configure test-only HTTPS listener")
# The host-wide auto-update policy must not change during a test deployment.
os_updates = next(t for t in play["tasks"] if t["name"] == "Configure automatic OS updates")
for distribution in ("Debian", "Ubuntu", "Fedora"):
    for ctx, test in ((defaults, False), (test_defaults, True)):
        assert env.compile_expression(os_updates["when"])(**ctx, ansible_facts={"distribution": distribution}) == (distribution == "Debian" and not test)
for ctx, test in ((defaults, False), (test_defaults, True)):
    assert env.compile_expression(prod_https["when"])(**ctx) == (not test)
    assert env.compile_expression(test_https["when"])(**ctx) == test
    unit = next(t for t in play["tasks"] if t["name"] == "Install systemd unit")
    assert env.from_string(unit["ansible.builtin.template"]["dest"]).render(ctx) == "/etc/systemd/system/"+ctx["wf_instance"]+".service"
    handler = play["handlers"][0]["ansible.builtin.systemd"]["name"]
    assert env.from_string(handler).render(ctx) == ctx["wf_instance"]+".service"
    health = next(t for t in play["tasks"] if t["name"] == "Confirm HTTP health endpoint")
    check = env.compile_expression(health["until"])
    assert check(**ctx,wf_health={"status":200,"json":{"status":"ok","instance":"test"}}) == test
    assert check(**ctx,wf_health={"status":200,"json":{"status":"ok"}}) == (not test)
    assert not check(**ctx,wf_health={"status":200,"json":{"status":"error"}})
    assert not check(**ctx,wf_health={"status":503})

for ipv6 in (False, True):
    for tls in (False, True):
        context = {**defaults, "wf_tls_ready": tls, "wf_nginx_ipv6": ipv6}
        conf = env.get_template("wandering-fist.nginx.conf.j2").render(context)
        assert "listen 80;" in conf and "server_name game.example.org;" in conf
        assert ("listen [::]:80;" in conf) == ipv6
        assert "location ^~ /.well-known/acme-challenge/" in conf
        assert "root /var/www/html/wandering-fist-acme;" in conf
        assert "try_files $uri =404;" in conf
        assert ("listen 443 ssl;" in conf) == tls
        assert ("listen [::]:443 ssl;" in conf) == (tls and ipv6)
        assert ("return 503;" in conf) != tls
        assert ("return 301 https://game.example.org$request_uri;" in conf) == tls
        assert ("proxy_pass http://127.0.0.1:8080;" in conf) == tls
        assert ("proxy_set_header Host $http_host;" in conf) == tls
        assert ("ssl_certificate_key /etc/letsencrypt/live/game.example.org/privkey.pem;" in conf) == tls
        assert ("limit_req zone=wf_requests" in conf) == tls
        assert conf.count("{") == conf.count("}")
for secure in (False, True):
    service = env.get_template("wandering-fist.service.j2").render({**defaults, "wf_secure_cookie": secure})
    assert "-listen 127.0.0.1:8080" in service
    assert ("-secure-cookie" in service) == secure
    assert "-test-instance" not in service
    assert "StateDirectory=wandering-fist\n" in service
    assert "Description=The Wandering Fist browser card game\nAfter=network.target" in service
test_unit = env.get_template("wandering-fist.service.j2").render({**test_defaults, "wf_secure_cookie": True})
assert "User=wandering-fist-test\nGroup=wandering-fist-test" in test_unit
assert "StateDirectory=wandering-fist-test\n" in test_unit
assert "SyslogIdentifier=wandering-fist-test\n" in test_unit
assert "Description=The Wandering Fist browser card game (TEST)\nAfter=network.target" in test_unit
assert "ExecStart=/opt/wandering-fist-test/wandering-fist -listen 127.0.0.1:8081 -data-dir /var/lib/wandering-fist-test -secure-cookie -test-instance\n" in test_unit
for ipv6 in (False, True):
    conf = env.get_template("wandering-fist-test.nginx.conf.j2").render({**test_defaults,"wf_nginx_ipv6":ipv6})
    assert "listen 8443 ssl;" in conf and "listen 443" not in conf and "listen 80;" not in conf
    assert ("listen [::]:8443 ssl;" in conf) == ipv6
    assert "proxy_pass http://127.0.0.1:8081;" in conf
    assert "proxy_set_header Host $http_host;" in conf
    # Creating a tutorial succeeds even without forwarding its incoming
    # cookie; the next action must also receive that cookie. Check the exact
    # allowlist rather than merely testing that the regular test slot exists.
    cookie_header = re.findall(r'proxy_set_header Cookie "([^"]*)";', conf)
    assert len(cookie_header) == 1
    cookie_slots = dict(part.strip().split("=", 1) for part in cookie_header[0].split(";"))
    assert cookie_slots == {
        "wandering_fist_test": "$cookie_wandering_fist_test",
        "wandering_fist_test_tutorial": "$cookie_wandering_fist_test_tutorial",
    }, "Both test slots must be forwarded, and neither production slot"
    # Ensure expansion is correct for a tutorial-only browser and for a
    # browser with all four session cookies on the same hostname.
    for regular in ("", "a" * 64):
        incoming = {
            "wandering_fist": "b" * 64,
            "wandering_fist_tutorial": "c" * 64,
            "wandering_fist_test": regular,
            "wandering_fist_test_tutorial": "d" * 64,
        }
        forwarded = {name: incoming[var[len("$cookie_"):]]
                     for name, var in cookie_slots.items()}
        assert forwarded == {"wandering_fist_test": regular,
                             "wandering_fist_test_tutorial": "d" * 64}
    assert "zone=wf_test_requests" in conf and "zone=wf_requests" not in conf
    assert "/etc/letsencrypt/live/game.example.org/fullchain.pem" in conf
    assert "ssl_session_cache shared:wf_test_tls" in conf
    assert "access_log /var/log/nginx/wandering-fist-test-access.log;" in conf
    assert "error_log /var/log/nginx/wandering-fist-test-error.log;" in conf
test_tasks = (ansible/"tasks/test-https.yml").read_text()
assert "/etc/nginx/conf.d/wandering-fist.conf" not in test_tasks
assert "certbot" not in test_tasks and "state: restarted" not in test_tasks
assert "/etc/nginx/conf.d/wandering-fist-test.conf" in test_tasks and "backup: true" in test_tasks
assert '"https://{{ wf_https_domain }}:{{ wf_test_https_port }}/healthz"' in test_tasks
env.filters["from_json"] = json.loads
test_health = next(t for t in yaml.safe_load(test_tasks)[0]["block"] if "until" in t)
prod_health = next(t for t in yaml.safe_load(https_tasks) if t.get("register") == "wf_https_health")
same_test = env.compile_expression(test_health["until"])
different_prod = env.compile_expression(prod_health["failed_when"])
backend = {"status":"ok","instance":"test","sourceHashes":{"data/item.csv":"new"},"equipmentCount":32}
old = {"status":"ok","instance":"test","sourceHashes":{"data/item.csv":"old"},"equipmentCount":27}
assert same_test(wf_test_health={"rc":0,"stdout":json.dumps(backend)}, wf_health={"json":backend})
assert not same_test(wf_test_health={"rc":0,"stdout":json.dumps(old)}, wf_health={"json":backend})
assert different_prod(wf_https_health={"rc":0,"stdout":json.dumps(old)}, wf_health={"json":backend})
assert not different_prod(wf_https_health={"rc":0,"stdout":json.dumps(backend)}, wf_health={"json":backend})
preflight = (ansible/"tasks/test-preflight.yml").read_text()
assert preflight.count("state: stopped") == 2 and "systemctl is-active nginx.service" in preflight

hook = env.get_template("certbot-nginx-reload.sh.j2").render(defaults)
subprocess.run(["sh", "-n"], input=hook, text=True, check=True)
renewal = env.get_template("wandering-fist-certbot.service.j2").render(defaults)
assert "certbot renew --quiet --cert-name game.example.org" in renewal
print("Offline deployment YAML, inventory and template checks passed.")
