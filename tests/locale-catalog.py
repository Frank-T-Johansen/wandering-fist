#!/usr/bin/env python3
"""Verify catalogue coverage and translation placeholder consistency."""
import csv
import re
from collections import Counter
from pathlib import Path

root = Path(__file__).resolve().parents[1]
lines = (root / "web/locale-data.js").read_text().splitlines()
rows = {}
for line in lines:
    if line.startswith(("//", "#")) or "|" not in line:
        continue
    source, *translations = line.split("|")
    assert len(translations) == 7 and all(translations), source
    assert source not in rows, source
    rows[source] = translations
    for translation in translations:
        assert Counter(re.findall(r"\{\d+\}", source)) == Counter(
            re.findall(r"\{\d+\}", translation)), (source, translation)

for filename, fields in (
    ("ability.csv", ("name",)),
    ("item.csv", ("name", "description")),
    ("travel.csv", ("name", "description", "option_a_label", "option_b_label",
                    "opponent", "style", "option_b_description")),
):
    with (root / "data" / filename).open() as f:
        entries = list(csv.DictReader(f))
    for entry in entries:
        for field in fields:
            value = entry[field]
            if value:
                assert value in rows, (filename, entry["id"], field, value)
    print(f"{filename}: {len(entries)} entries covered")

app = (root / "web/app.js").read_text()
steps = app.split("const tutorialSteps=[", 1)[1].split("const tutorialIDs=", 1)[0]
pairs = re.findall(r"title:'([^']+)',text:'([^']+)'", steps)
assert len(pairs) == 20
for title, message in pairs:
    assert title in rows and message in rows, title
print(f"{len(rows)} translation keys with seven translations and all 20 tutorial topics covered")
