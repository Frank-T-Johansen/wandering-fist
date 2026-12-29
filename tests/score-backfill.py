#!/usr/bin/env python3
"""Test the optional historical score migration without server access."""
import copy
import importlib.util
import json
from pathlib import Path
import tempfile

root = Path(__file__).resolve().parents[1]
spec = importlib.util.spec_from_file_location("score_backfill", root / "ansible/scripts/backfill_score_bonus.py")
mod = importlib.util.module_from_spec(spec)
spec.loader.exec_module(mod)

def score(id, points=20, ranked=True, rules=2, **kw):
    return dict(id=id, score=points, ranked=ranked, rulesVersion=rules,
                initials="ABC", outcome="Victory", **kw)

def event(id, points=20, gold=17, face=7, **kw):
    snapshot = dict(phase="finished", mode="ranked", gold=gold, face=face, score=points, rulesVersion=2)
    action = dict(action="submit_score", status=200, reason="accepted", scoreId=id,
                  before=dict(snapshot), after=dict(snapshot), selection=dict(initials="ABC"),
                  visible=dict(outcome="Victory"))
    action.update(kw)
    return "WF_AUDIT " + json.dumps(action)

scores = [score("match"), score("missing"), score("conflict"), score("old", rules=1),
          score("unranked", ranked=False), score("wrong-points"), score("bad-face"),
          score("failed"), score("zero"), score("already", 28, endBonus=dict(gold=17,face=7,goldPoints=5,facePoints=3))]
original = copy.deepcopy(scores)
lines = [event("match"), event("match"), event("conflict"), event("conflict", face=8),
         event("old"), event("unranked"), event("wrong-points", points=99),
         event("bad-face", face=11), event("failed", status=400),
         event("zero", gold=2, face=1), event("already", points=28),
         "WF_AUDIT invalid JSON", "not an audit record"]
adjusted, updated, unmatched = mod.backfill(scores, lines)
assert scores == original
assert updated == 2 and unmatched == 5, (updated, unmatched)
by_id = {s["id"]: s for s in adjusted}
assert by_id["match"]["score"] == 28
assert by_id["match"]["endBonus"] == dict(gold=17, face=7, goldPoints=5, facePoints=3)
assert by_id["zero"]["score"] == 20 and by_id["zero"]["endBonus"] == dict(gold=2, face=1, goldPoints=0, facePoints=0)
assert all(by_id[s["id"]] == s for s in scores if s["id"] not in ("match", "zero"))
assert [s["score"] for s in adjusted] == sorted([s["score"] for s in adjusted], reverse=True)
assert mod.backfill(adjusted, lines)[0] == adjusted
assert mod.backfill(adjusted, lines)[1] == 0
with tempfile.TemporaryDirectory() as tmp:
    path = Path(tmp) / "highscores.json"
    data = json.dumps(original).encode()
    path.write_bytes(data)
    path.chmod(0o600)
    backup = mod.save(path, data, adjusted)
    assert backup.read_bytes() == data and json.loads(path.read_text()) == adjusted
    assert (path.stat().st_mode & 0o777) == (backup.stat().st_mode & 0o777) == 0o600
print("Historical score backfill: exact matches, conflicts, missing records, zero bonuses, idempotence and secure backup passed.")
