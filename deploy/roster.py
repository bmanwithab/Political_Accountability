"""Read the same supplemental roster as the browser, without executing JavaScript."""
import json


def supplement(root, people):
    text = (root / "archive.js").read_text(encoding="utf-8")
    archive = json.loads(text.split("const archive = ", 1)[1].strip().removesuffix(";"))
    for key, row in archive["people"].items():
        if key in people:
            assert people[key]["n"] == row["n"], key
        people.setdefault(key, {"id": key}).update(row)
    return archive
