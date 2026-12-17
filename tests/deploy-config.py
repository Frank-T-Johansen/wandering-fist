#!/usr/bin/env python3
"""Offline configuration checks; requires PyYAML and Jinja2 (included with Ansible)."""
from pathlib import Path
import configparser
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
assert cfg["defaults"]["inventory"] == "ansible/inventory.remote.ini"
assert cfg["defaults"].getboolean("host_key_checking")
assert "wander.ymera.com ansible_user=ftj ansible_connection=ssh" in (ansible / "inventory.remote.ini").read_text()
assert defaults["wf_listen_host"] == "127.0.0.1"
assert defaults["wf_https"] is True
assert defaults["wf_allow_remote_http"] is False
env = Environment(loader=FileSystemLoader(ansible / "templates"), undefined=StrictUndefined)
env.filters["bool"] = bool
assert env.from_string(defaults["wf_secure_cookie"]).render(wf_https=True) == "True"
for ipv6 in (False, True):
    for tls in (False, True):
        context = {**defaults, "wf_tls_ready": tls, "wf_nginx_ipv6": ipv6}
        conf = env.get_template("wandering-fist.nginx.conf.j2").render(context)
        assert "listen 80;" in conf and "server_name wander.ymera.com;" in conf
        assert ("listen [::]:80;" in conf) == ipv6
        assert "location ^~ /.well-known/acme-challenge/" in conf
        assert "root /var/www/html/wandering-fist-acme;" in conf
        assert "try_files $uri =404;" in conf
        assert ("listen 443 ssl;" in conf) == tls
        assert ("listen [::]:443 ssl;" in conf) == (tls and ipv6)
        assert ("return 503;" in conf) != tls
        assert ("return 301 https://wander.ymera.com$request_uri;" in conf) == tls
        assert ("proxy_pass http://127.0.0.1:8080;" in conf) == tls
        assert ("proxy_set_header Host $http_host;" in conf) == tls
        assert ("ssl_certificate_key /etc/letsencrypt/live/wander.ymera.com/privkey.pem;" in conf) == tls
        assert ("limit_req zone=wf_requests" in conf) == tls
        assert conf.count("{") == conf.count("}")
for secure in (False, True):
    service = env.get_template("wandering-fist.service.j2").render({**defaults, "wf_secure_cookie": secure})
    assert "-listen 127.0.0.1:8080" in service
    assert ("-secure-cookie" in service) == secure
hook = env.get_template("certbot-nginx-reload.sh.j2").render(defaults)
subprocess.run(["sh", "-n"], input=hook, text=True, check=True)
renewal = env.get_template("wandering-fist-certbot.service.j2").render(defaults)
assert "certbot renew --quiet --cert-name wander.ymera.com" in renewal
print("Offline deployment YAML, inventory and template checks passed.")
