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
    assert len(translations) == 8 and all(translations), source
    assert source not in rows, source
    rows[source] = translations
    for translation in translations:
        assert Counter(re.findall(r"\{\d+\}", source)) == Counter(
            re.findall(r"\{\d+\}", translation)), (source, translation)

for filename, fields in (
    ("ability.csv", ("name", "flavor")),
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
# Generated tutorial grid topics share their text with permanent hover help.
grid_help = app.split("const combatGridHelp={", 1)[1].split("};", 1)[0]
grids = {key:(title,message) for key,title,message in re.findall(
    r"  '([^']+)':\['([^']+)','([^']+)'\]", grid_help)}
grid_keys = re.search(r"\.\.\.\[(.*?)\]\.map\(key=>", steps).group(1)
pairs += [grids[key] for key in re.findall(r"'([^']+)'", grid_keys)]
pairs += [grids["history"]] # Separate history-grid topic, including when empty.
assert len(pairs) == 36
guided_steps = app.split("const guidedGridSteps=[", 1)[1].split("const guidedGridIDs=", 1)[0]
guided_pairs = re.findall(r"title:'([^']+)',text:'([^']+)'", guided_steps)
assert len(guided_pairs) == 9
affinity = next(message for title,message in guided_pairs if title == "Affinity")
assert "<b>next</b>" in affinity
assert all(value.count("<b>") == value.count("</b>") == 1 for value in rows[affinity])
assert all(label in rows for label in ("Skip tooltips", "Skip lesson tooltips", "Reset tooltips", "Tooltips reset."))
pairs += guided_pairs
assert len(grids) == 15
for title, message in grids.values():
    assert title in rows and message in rows, title
for title, message in pairs:
    assert title in rows and message in rows, title
print(f"{len(rows)} translation keys with eight translations and all {len(pairs)} tutorial topics covered")
gear_help = app.split("const gearHelp={", 1)[1].split("};", 1)[0]
gear_messages = re.findall(r"  [a-z]+:'([^']+)'", gear_help)
assert len(gear_messages) == 17
for message in gear_messages:
    assert message in rows and all(t != message for t in rows[message]), message
print("All equipment mechanic explanations covered in nine languages.")
assert all(label in rows for label in ("Armor", "Synergies", "Vulnerability", "Armor grid", "Synergies grid", "Vulnerability grid"))


# Every static text node in the full Rules and About reference must have a
# dictionary row, even if split around links, emphasis or other markup.
from html.parser import HTMLParser

class ReferenceText(HTMLParser):
    def handle_data(self, data):
        data = data.strip()
        if not data or data.startswith("${") or data in {".", "·", "—", "●", "○"} or re.fullmatch(
                r"(TL|TM|TR|ML|MM|MR|BL|BM|BR)", data):
            return
        assert data.casefold() in folded_rows, ("Untranslated reference text", data)

folded_rows = {key.casefold() for key in rows}
for start, end in (("function about(){", "function rules(){"),
                   ("function rules(){", "// A browser-only tour.")):
    raw = app.split(start, 1)[1].split(end, 1)[0]
    raw = re.sub(r"\$\{[^{}]*\}", "", raw)
    ReferenceText().feed(raw[raw.index("<section"):raw.rindex("</section>")+10])
print("Full Rules and About static text covered")

# The authored Learn the Way route introduces additional translated hints.
guide = (root / "tutorial.go").read_text()
guide_keys = [m[0] or m[1] for m in re.findall(
    r'(?:Title:\s*|Introduce:\s*|Text:\s*|hint\(|text\s*:?=\s*|errors.New\()"([^"]+)"|\{"[a-z_]+",\s*"[A-Z]*",\s*"([^"]+)"\}', guide)]
assert len(guide_keys) >= 50
for key in guide_keys + ["Learn the Way", "Lesson {0} of {1}", "Return to regular journey",
                         "Restart lesson", "Restart tutorial", "Continue lessons →",
                         "Recommended", "Show recommended action", "Tutorial journeys are not ranked.",
                         "Energy cost: {0}", "Synergy saves {0} energy"]:
    assert key in rows, ("Untranslated guide", key)
print(f"{len(guide_keys)} authored guided lesson strings covered in all nine languages")
