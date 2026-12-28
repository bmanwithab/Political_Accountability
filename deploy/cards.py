"""Link previews. Writes a small page and a picture for every official, in English and Spanish.

Usage: python cards.py SOURCE_DIR OUTPUT_DIR

Facebook, X, iMessage and others read the page at /s/ID before they show a link. They ignore
everything after a #, so without these pages every dashboard would share the same plain preview.
People who open the page go straight to the dashboard. Votes and money are left out, because
they change daily and these files change only when the site is built.
"""

import base64
import gzip
import html
import io
import json
import re
import sys
from pathlib import Path

from roster import supplement
from PIL import Image, ImageDraw, ImageFont

source, out = Path(sys.argv[1]), Path(sys.argv[2])
here = Path(__file__).resolve().parent
fonts = here / "fonts" if (here / "fonts").exists() else here
PINE, GOLD, PALE, INK, SOFT = "#0f4a3e", "#f0b23e", "#dde7e2", "#16211e", "#52605b"
TEXT = {
    "en": {
        "title": "{name} · Georgia Record",
        "about": "{seat}. See the votes, bills, money and election results on record, with a source for every one. Nonpartisan.",
        "line": "Votes, bills, money and elections",
        "note": "Public records with sources. Nonpartisan.",
        "open": "Open the dashboard",
    },
    "es": {
        "title": "{name} · Georgia Record",
        "about": "{seat}. Vea los votos, proyectos de ley, dinero y resultados electorales registrados, cada uno con su fuente. Sin partido.",
        "line": "Votos, leyes, dinero y elecciones",
        "note": "Registros públicos con fuentes. Sin partido.",
        "open": "Abrir el panel",
    },
}
OFFICES = {
    "US Senate": ("U.S. Senate", "Senado de EE. UU."),
    "US House": ("U.S. House", "Cámara de EE. UU."),
    "GA Senate": ("Georgia Senate", "Senado de Georgia"),
    "GA House": ("Georgia House", "Cámara de Georgia"),
}
PARTIES = {"Democratic": "Demócrata", "Republican": "Republicano", "Independent": "Independiente", "Nonpartisan": "Sin partido"}


def font(size, bold=False):
    name = "DejaVuSans-Bold.ttf" if bold else "DejaVuSans.ttf"
    return ImageFont.truetype(str(fonts / name), size)


FONTS = {(s, b): font(s, b) for s, b in [(30, False), (32, True), (34, False), (76, True)]}


def fitted(draw, text, width, size, bold):
    """The largest font that keeps the text on two lines, and those lines."""
    while True:
        f = FONTS.setdefault((size, bold), None) or font(size, bold)
        FONTS[size, bold] = f
        lines = [""]
        for word in text.split():
            longer = (lines[-1] + " " + word).strip()
            if draw.textlength(longer, f) <= width or not lines[-1]:
                lines[-1] = longer
            else:
                lines.append(word)
        if size <= 26 or (len(lines) <= 2 and all(draw.textlength(x, f) <= width for x in lines)):
            return f, lines, size
        size -= 4


def seat(p, spanish):
    d = p["d"].strip()
    if p["b"] in OFFICES:
        return OFFICES[p["b"]][spanish] + (f", {'Distrito' if spanish else 'District'} {d}" if d else "")
    # Statewide and local titles stay as the source words them.
    return d.replace("Commission - District", "Commission, District").replace(" · ", ", ", 1)


def initials(name):
    parts = re.sub(r"[^\w\s]|\d", "", name).split()
    return "".join(x[0] for x in (parts[:1] + parts[1:][-1:]))


def picture(p, pic, spanish):
    words = TEXT["es" if spanish else "en"]
    im = Image.new("RGB", (1200, 630), PINE)
    draw = ImageDraw.Draw(im)
    draw.rectangle((0, 500, 1200, 630), fill="#ffffff")
    draw.rectangle((0, 494, 1200, 500), fill=GOLD)
    box = (300, 366)
    if pic:
        face = Image.open(io.BytesIO(base64.b64decode(pic))).convert("RGB")
        k = max(box[0] / face.width, box[1] / face.height)
        face = face.resize((round(face.width * k), round(face.height * k)), Image.LANCZOS)
        left, top = (face.width - box[0]) // 2, int((face.height - box[1]) * 0.15)
        face = face.crop((left, top, left + box[0], top + box[1]))
    else:
        face = Image.new("RGB", box, PALE)
        ImageDraw.Draw(face).text((box[0] / 2, box[1] / 2), initials(p["n"]), PINE, font(110, True), anchor="mm")
    mask = Image.new("L", box, 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, box[0] - 1, box[1] - 1), 22, fill=255)
    im.paste(face, (64, 64), mask)
    y = 78
    f, lines, size = fitted(draw, p["n"], 730, 76, True)
    for line in lines:
        draw.text((412, y), line, "#ffffff", f)
        y += round(size * 1.2)
    y += 16
    f, lines, size = fitted(draw, seat(p, spanish), 730, 38, False)
    for line in lines:
        draw.text((412, y), line, "#ffffff", f)
        y += round(size * 1.3)
    party = p["p"] and (PARTIES.get(p["p"], p["p"]) if spanish else p["p"])
    if party:
        draw.text((412, y + 8), party, "#dbe8e3", FONTS[34, False])
    draw.text((64, 545), "Georgia Record", PINE, FONTS[32, True], anchor="lm")
    draw.text((64, 588), words["note"], SOFT, font(24), anchor="lm")
    draw.text((1136, 545), words["line"], INK, FONTS[30, False], anchor="rm")
    return im


def page(p, spanish):
    language = "es" if spanish else "en"
    words, folder = TEXT[language], "/s/es/" if spanish else "/s/"
    e = html.escape
    if p:
        title, about = words["title"].format(name=p["n"]), words["about"].format(seat=seat(p, spanish))
        image = f"__ORIGIN__/s/img/{language}/{p['id']}.jpg"
        target = f"/{'?lang=es' if spanish else ''}#official?id={p['id']}"
        extra = f"""<meta property="og:url" content="__ORIGIN__{folder}{p['id']}">
<meta property="og:image" content="{image}">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="{e(p['n'] + ', ' + seat(p, spanish))}">
<meta name="twitter:card" content="summary_large_image">
"""
    else:
        title, about, extra, target = "Georgia Record", words["note"], "", "/"
    # Officials added after the site was built use the fallback page, so the id comes from the address.
    return f"""<!doctype html>
<html lang="{language}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>{e(title)}</title>
<meta name="description" content="{e(about)}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Georgia Record">
<meta property="og:title" content="{e(title)}">
<meta property="og:description" content="{e(about)}">
{extra}<script>
const [, es, id] = /^\\/s\\/(es\\/)?([\\w-]+)/.exec(location.pathname) || [];
location.replace("/" + (es ? "?lang=es" : "") + (id ? "#official?id=" + id : ""));
</script>
</head>
<body><p><a href="{e(target)}">{e(words['open'])}</a></p></body>
</html>
"""


def load():
    parts = re.findall(r'src="(part\d+\.js)"', (source / "index.html").read_text())
    packed = "".join((source / f).read_text().split('"')[1] for f in parts)
    data = json.loads(gzip.decompress(base64.b64decode(packed)))
    supplement(source, data["people"])
    # The names voters see on the ballot are kept in app.js.
    block = re.search(r"const ballotNames = \{(.*?)\n\};", (source / "app.js").read_text(), re.S)[1]
    for key, name in re.findall(r'^\s*"?([\w-]+)"?: "(.*)",$', block, re.M):
        data["people"][key]["n"] = name
    return data


data = load()
for language in ("en", "es"):
    (out / "img" / language).mkdir(parents=True, exist_ok=True)
(out / "es").mkdir(exist_ok=True)
for spanish in (False, True):
    folder = out / "es" if spanish else out
    (folder / "index.html").write_text(page(None, spanish))
    for key, p in data["people"].items():
        assert re.fullmatch(r"[\w-]+", key), key
        p["n"] = re.sub(r"(,? Jr\.)( Jr\.)+$", r"\1", " ".join(p["n"].split()))
        (folder / f"{key}.html").write_text(page(p, spanish))
        picture(p, data["pics"].get(key), spanish).save(out / "img" / ("es" if spanish else "en") / f"{key}.jpg", quality=76)
print(f"Link previews for {len(data['people'])} officials")
