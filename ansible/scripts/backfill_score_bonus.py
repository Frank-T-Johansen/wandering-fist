#!/usr/bin/env python3
"""Recover final resource bonuses from matching accepted score audit entries.

Dry-run by default. Apply only while the corresponding service is stopped.
No player resources are inferred from partial statistics or current saves.
"""
import argparse
from datetime import datetime, timezone
import json
import os
from pathlib import Path
import subprocess
import tempfile

MARKER = "WF_AUDIT "
CURRENT_RULES = 2


def backfill(scores, lines):
    """Return adjusted copies and counts, leaving unmatched scores unchanged."""
    pending = {
        score["id"]: score for score in scores
        if score.get("ranked") is True and score.get("rulesVersion") == CURRENT_RULES
        and "id" in score and score.get("endBonus") is None
    }
    evidence = {}
    for line in lines:
        if not line.startswith(MARKER):
            continue
        try:
            event = json.loads(line[len(MARKER):])
            if not isinstance(event, dict) or event.get("action") != "submit_score":
                continue
            if event.get("status") != 200 or event.get("reason") != "accepted":
                continue
            entry = pending.get(event.get("scoreId"))
            if entry is None:
                continue
            before, after = event["before"], event["after"]
            gold, face = after["gold"], after["face"]
            if (type(gold) is not int or type(face) is not int
                    or gold < 0 or not 0 <= face <= 10
                    or before.get("gold") != gold or before.get("face") != face
                    or after.get("phase") != "finished" or before.get("phase") != "finished"
                    or after.get("mode") != "ranked" or before.get("mode") != "ranked"
                    or after.get("rulesVersion") != CURRENT_RULES
                    or after.get("score") != entry["score"] or before.get("score") != entry["score"]
                    or event["selection"]["initials"] != entry["initials"]
                    or event["visible"]["outcome"] != entry["outcome"]):
                continue
            evidence.setdefault(entry["id"], set()).add((gold, face))
        except (ValueError, TypeError, KeyError, AttributeError):
            continue  # Missing/truncated audit records are not evidence.

    result = []
    updated = 0
    for score in scores:
        matches = evidence.get(score.get("id"), set())
        if score.get("id") in pending and len(matches) == 1:
            gold, face = next(iter(matches))
            bonus = {"gold": gold, "face": face, "goldPoints": gold // 3, "facePoints": face // 2}
            score = {**score, "endBonus": bonus, "score": score["score"] + bonus["goldPoints"] + bonus["facePoints"]}
            updated += 1
        result.append(score)
    if updated:
        result.sort(key=lambda score: score["score"], reverse=True)
    return result, updated, len(pending) - updated


def save(path, original, scores):
    """Back up original bytes and atomically replace the JSON, preserving owner."""
    stat = path.stat()
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%S%fZ")
    backup = path.with_name(f"{path.name}.pre-resource-bonus.{stamp}.bak")
    with os.fdopen(os.open(backup, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600), "wb") as f:
        os.fchmod(f.fileno(), stat.st_mode & 0o777)
        os.fchown(f.fileno(), stat.st_uid, stat.st_gid)
        f.write(original)
        f.flush()
        os.fsync(f.fileno())
    temp = None
    try:
        with tempfile.NamedTemporaryFile(dir=path.parent, prefix=".score-bonus-", delete=False) as f:
            temp = Path(f.name)
            os.fchmod(f.fileno(), stat.st_mode & 0o777)
            os.fchown(f.fileno(), stat.st_uid, stat.st_gid)
            f.write((json.dumps(scores, ensure_ascii=False, separators=(",", ":")) + "\n").encode())
            f.flush()
            os.fsync(f.fileno())
        if path.read_bytes() != original:
            raise RuntimeError("High scores changed during backfill; not replacing them")
        os.replace(temp, path)
        temp = None
    finally:
        if temp is not None:
            try:
                temp.unlink()
            except FileNotFoundError:
                pass
    return backup


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--unit", choices=["wandering-fist.service", "wandering-fist-test.service"], required=True)
    parser.add_argument("--state-dir", type=Path, required=True)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    path = args.state_dir / "highscores.json"
    if path.is_symlink():
        raise SystemExit("Refusing a symlinked high score file")
    if not path.exists():
        print("No high score file yet.")
        return
    if args.apply:
        state = subprocess.check_output(["systemctl", "show", "--property=ActiveState", "--value", args.unit], text=True).strip()
        if state not in ("inactive", "failed"):
            raise SystemExit("Stop the corresponding game service before applying the backfill.")
    original = path.read_bytes()
    scores = json.loads(original)
    if not isinstance(scores, list) or any(not isinstance(score, dict) for score in scores):
        raise SystemExit("Unexpected high score file format; nothing changed")
    with subprocess.Popen(["journalctl", "-u", args.unit, "--no-pager", "-o", "cat"], stdout=subprocess.PIPE,
                          text=True, errors="replace") as journal:
        adjusted, updated, unmatched = backfill(scores, journal.stdout)
        if journal.wait() != 0:
            raise SystemExit("Could not read audit journal; nothing changed")
    print(f"{'Apply' if args.apply else 'Preview'}: {updated} score(s) with exact ending resources; {unmatched} eligible score(s) without reliable matching evidence.")
    if args.apply and updated:
        backup = save(path, original, adjusted)
        print(f"Updated {updated} score(s). Backup: {backup}")
    else:
        print("No scores changed.")


if __name__ == "__main__":
    main()
