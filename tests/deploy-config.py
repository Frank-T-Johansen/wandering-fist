#!/usr/bin/env python3
"""Offline configuration checks; requires PyYAML and Jinja2 (included with Ansible)."""
from pathlib import Path
import configparser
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
example = (ansible / "inventory.ini.example").read_text()
assert "ansible_host=game.example.org ansible_user=your_ssh_user" in example
assert "[wandering_fist:vars]\nwf_https_domain=game.example.org" in example
assert not cfg["defaults"].getboolean("display_skipped_hosts")
assert "/ansible/inventory.ini" in (root / ".gitignore").read_text()
assert "/ansible/inventory.remote.ini" in (root / ".gitignore").read_text()
assert "wf_https_domain" not in defaults, "The operator must supply a hostname"
assert "wf_https_domain | default('')" in (ansible / "install.yml").read_text()
assert "['Debian', 'Ubuntu', 'Fedora', 'RedHat', 'Rocky', 'AlmaLinux', 'CentOS']" in (ansible / "install.yml").read_text()
assert "ansible_os_family == 'Debian'" in (ansible / "install.yml").read_text()
assert "ansible_os_family == 'RedHat'" in (ansible / "install.yml").read_text()
https_tasks = (ansible / "tasks/https.yml").read_text()
assert "ansible_os_family == 'RedHat'" in https_tasks and "ansible_os_family == 'Debian'" in https_tasks
assert "ansible_distribution == 'Fedora'" not in https_tasks
# Use a reserved example domain when rendering templates, not a real host.
defaults = {**defaults, "wf_https_domain": "game.example.org"}
assert {"web/favicon.ico", "web/apple-touch-icon.png"}.issubset(defaults["wf_source_files"])
assert defaults["wf_listen_host"] == "127.0.0.1"
assert defaults["wf_https"] is True
assert defaults["wf_allow_remote_http"] is False
env = Environment(loader=FileSystemLoader(ansible / "templates"), undefined=StrictUndefined)
env.filters["bool"] = bool
env.filters["difference"] = lambda a, b: list(set(a) - set(b))
env.filters["regex_replace"] = lambda value, pattern, replacement: re.sub(pattern, replacement, value)
env.tests["match"] = lambda value, pattern: bool(re.match(pattern, value))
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
distribution_check = env.compile_expression(next(p for p in params if "ansible_distribution" in p))
compiler_tasks = [t for t in play["tasks"] if t["name"].startswith("Install compiler")]
proxy_tasks = [t for t in yaml.safe_load(https_tasks) if t["name"].startswith("Install Nginx and Certbot")]
for distribution, family in (("Debian", "Debian"), ("Ubuntu", "Debian"),
                             ("Fedora", "RedHat"), ("RedHat", "RedHat"),
                             ("Rocky", "RedHat"), ("AlmaLinux", "RedHat"),
                             ("CentOS", "RedHat")):
    facts = {"ansible_distribution": distribution, "ansible_os_family": family}
    assert distribution_check(**facts)
    for tasks in (compiler_tasks, proxy_tasks):
        selected = [t for t in tasks if env.compile_expression(t["when"])(**facts)]
        assert len(selected) == 1, (distribution, selected)
        module = "ansible.builtin.apt" if family == "Debian" else "ansible.builtin.dnf"
        assert module in selected[0], (distribution, selected)
assert not distribution_check(ansible_distribution="Unknown")
# Successful stat results are not replayed in assertion output; missing
# files and directories still fail with a concise list of filenames.
source_stat = next(t for t in rest if t["name"] == "Verify source files exist on the Ansible controller")
for flag in ("get_checksum", "get_attributes", "get_mime"):
    assert source_stat["ansible.builtin.stat"][flag] is False
check = next(t for t in rest if t["name"] == "Require complete project directory before installation")
assert "loop" not in check and check["ansible.builtin.assert"]["quiet"] is True
expr = lambda template: env.compile_expression(template.strip()[2:-2].strip())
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
hook = env.get_template("certbot-nginx-reload.sh.j2").render(defaults)
subprocess.run(["sh", "-n"], input=hook, text=True, check=True)
renewal = env.get_template("wandering-fist-certbot.service.j2").render(defaults)
assert "certbot renew --quiet --cert-name game.example.org" in renewal
print("Offline deployment YAML, inventory and template checks passed.")
