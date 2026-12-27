"""Verify file naming and cache invalidation without modifying the checkout."""
import hashlib
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

root = Path(__file__).resolve().parents[1]


def package(src, out):
    subprocess.run(["sh", str(root / "deploy/package.sh"), str(out)], cwd=src, check=True)
    html = (out / "index.html").read_text()
    assert re.search(r"Build [0-9a-f]{12}", html)
    urls = {}
    for file in [*src.glob("*.css"), *src.glob("*.js")]:
        digest = hashlib.sha256(file.read_bytes()).hexdigest()[:20]
        url = f"assets/{file.stem}.{digest}{file.suffix}"
        assert f'="{url}?rev=2"' in html and (out / url).read_bytes() == file.read_bytes()
        urls[file.name] = url
    return urls


with tempfile.TemporaryDirectory() as folder:
    tmp = Path(folder)
    src = tmp / "src"
    src.mkdir()
    for name in ["index.html", "style.css", "*.js"]:
        for path in root.glob(name):
            shutil.copy(path, src)
    old = package(src, tmp / "old")
    for name in ["app.js", "style.css"]:
        with (src / name).open("a") as f:
            f.write("\n/* changed */\n")
    new = package(src, tmp / "new")
    assert {name for name in old if old[name] != new[name]} == {"app.js", "style.css"}
