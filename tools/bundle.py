"""Build an offline HTML export using just the standard library."""

import sys, re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
s = (root / "index.html").read_text()
s = s.replace(
    '<link rel="stylesheet" href="style.css" />',
    "<style>" + (root / "style.css").read_text() + "</style>",
)
s = re.sub(
    r'<script src="([a-z0-9.-]+)"></script>',
    lambda m: "<script>"
    + (root / m[1]).read_text().replace("</script>", r"<\/script>")
    + "</script>",
    s,
)
assert "script src=" not in s and 'href="style.css"' not in s
Path(sys.argv[1]).write_text(s)
