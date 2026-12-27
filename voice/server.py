"""Accounts, home address checks and constituent answers for Georgia Record.

Everything is served under /voice/ so the public site can pass that one path through.
See README.md in this folder for the rules, the setup and what is stored.
"""

import base64
import hashlib
import hmac
import json
import os
import re
import secrets
import sqlite3
import sys
import threading
import time
import urllib.error
import urllib.parse
import urllib.request
from collections import defaultdict, deque
from datetime import date, datetime, timedelta, timezone
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

DATA = Path(os.environ.get("VOICE_DATA", "/data"))
SECRET = os.environ.get("VOICE_SECRET", "")
ADMIN_PASSWORD = os.environ.get("VOICE_ADMIN_PASSWORD", "")
IP_HEADER = os.environ.get("VOICE_IP_HEADER", "X-Forwarded-For")
ADMIN_PAGE = Path(__file__).with_name("admin.html")
GEOCODER = "https://geocoding.geo.census.gov/geocoder/geographies/address"

MINIMUM = 10  # answers needed before a count is published
PER_HOME = 4  # accounts allowed at one home
VERIFIED_DAYS = 365  # then the address has to be confirmed again
CODE_DAYS = 30  # a mailed code works this long, and an unmailed request is kept this long
LETTER_GAP_DAYS = 14  # wait between letters to one account
CODE_TRIES = 8
SESSION_DAYS = 30
ABANDONED_DAYS = 90  # accounts that never confirm an address are erased
MAX_LETTERS_WAITING = 200
MAX_ANSWERS = 3000

SCHEMA = """
create table if not exists accounts (
  id integer primary key, name text not null unique collate nocase, password text not null,
  created text not null, verified text, areas text not null default '[]',
  home text, building text
);
create table if not exists sessions (
  token text primary key, account integer not null references accounts(id) on delete cascade, expires text not null
);
create table if not exists letters (
  id integer primary key, account integer not null references accounts(id) on delete cascade,
  purpose text not null, code text, code_hash text not null, address text,
  areas text not null, home text not null, building text not null,
  created text not null, mailed text, tries integer not null default 0
);
create table if not exists positions (
  account integer not null references accounts(id) on delete cascade,
  measure text not null, value text not null, primary key (account, measure)
);
create table if not exists ratings (
  account integer not null references accounts(id) on delete cascade,
  official text not null, area text not null, issue text not null, value text not null,
  primary key (account, official, issue)
);
create table if not exists published (day text primary key, body text not null);
"""

lock = threading.RLock()  # one change at a time, so limits can't be passed by racing
hashing = threading.Semaphore(4)
attempts = defaultdict(deque)


class Refused(Exception):
    def __init__(self, status, message):
        super().__init__(message)
        self.status = status


def today():
    return datetime.now(timezone.utc).date()


def days_ago(n):
    return (today() - timedelta(days=n)).isoformat()


def connect():
    db = sqlite3.connect(DATA / "voice.db", timeout=30)
    db.row_factory = sqlite3.Row
    db.execute("pragma foreign_keys=on")
    db.execute("pragma secure_delete=on")  # erased addresses are overwritten on disk
    return db


def query(sql, *values):
    db = connect()
    try:
        with db:
            return [dict(row) for row in db.execute(sql, values)]
    finally:
        db.close()


def one(sql, *values):
    rows = query(sql, *values)
    return rows[0] if rows else None


def prepare():
    DATA.mkdir(parents=True, exist_ok=True)
    db = connect()
    db.executescript(SCHEMA)
    db.close()


def keyed(kind, text):
    """A fingerprint that can't be reversed or recomputed without VOICE_SECRET."""
    return hmac.new(SECRET.encode(), f"{kind}:{text}".encode(), hashlib.sha256).hexdigest()


def limit(key, most, seconds):
    """Count tries in memory only. Nothing about them is written to disk."""
    now = time.monotonic()
    with lock:
        if len(attempts) > 20_000:
            for old in [k for k, v in attempts.items() if not v or now - v[-1] > 86_400]:
                del attempts[old]
        seen = attempts[key]
        while seen and now - seen[0] > seconds:
            seen.popleft()
        if len(seen) >= most:
            raise Refused(429, "Too many tries. Wait a while and try again.")
        seen.append(now)


# Passwords


def scramble(password, salt=None):
    salt = salt or secrets.token_bytes(16)
    with hashing:
        key = hashlib.scrypt(password.encode(), salt=salt, n=2**15, r=8, p=1, maxmem=2**26)
    return salt.hex() + ":" + key.hex()


def matches(password, stored):
    return hmac.compare_digest(scramble(password, bytes.fromhex(stored.split(":")[0])), stored)


# Checked when a name doesn't exist, so the reply takes the same time either way.
NOBODY = "00" * 16 + ":" + "00" * 64


# Addresses


def squash(text):
    return re.sub(r"[^A-Z0-9]", "", text.upper())


def unit_name(text):
    """Apt 4B, #4B and Unit 4B are the same home."""
    return squash(re.sub(r"\b(apartment|apt|unit|suite|ste|number|no)\b\.?", "", text, flags=re.I))


def fetch_location(street, city, zip_code):
    params = {
        "street": street,
        "city": city,
        "state": "GA",
        "zip": zip_code,
        "benchmark": "Public_AR_Current",
        "vintage": "Current_Current",
        "format": "json",
    }
    with urllib.request.urlopen(GEOCODER + "?" + urllib.parse.urlencode(params), timeout=20) as reply:
        return json.load(reply)


def district(geographies, layer, field):
    """Layer names start with a year or Congress, such as '120th Congressional Districts'."""
    names = sorted((k for k in geographies if k.endswith(layer)), key=lambda k: int(re.match(r"\d*", k)[0] or 0))
    for name in reversed(names):
        for entry in geographies[name]:
            for key, value in entry.items():
                if re.fullmatch(field, key) and re.fullmatch(r"\d{2,3}", str(value)):
                    return str(int(value))
    return None


def locate(street, city, zip_code):
    """Return the standard address and the districts that contain it."""
    try:
        found = fetch_location(street, city, zip_code)["result"]["addressMatches"]
    except (urllib.error.URLError, OSError, ValueError, KeyError, TypeError) as error:
        print(f"Address lookup failed: {type(error).__name__}", file=sys.stderr, flush=True)
        raise Refused(503, "The Census Bureau address lookup isn't answering. Try again later.") from None
    found = [m for m in found if m.get("addressComponents", {}).get("state") == "GA"]
    if len({m["matchedAddress"] for m in found}) != 1:
        raise Refused(
            422,
            "We couldn't match that to one Georgia street address. Check the spelling and ZIP code. PO boxes don't work.",
        )
    places = found[0]["geographies"]
    seats = {
        "US House": district(places, "Congressional Districts", r"CD\d+"),
        "GA Senate": district(places, "State Legislative Districts - Upper", "SLDU"),
        "GA House": district(places, "State Legislative Districts - Lower", "SLDL"),
    }
    if not all(seats.values()):
        raise Refused(503, "The Census Bureau didn't return every district for that address. Try again later.")
    return found[0]["matchedAddress"], ["GA"] + [f"{k} {v}" for k, v in seats.items()]


def read_home(body):
    street, city = text(body, "street", 3, 100), text(body, "city", 2, 60)
    unit = re.sub(r"\s+", " ", str(body.get("unit") or "")).strip()
    zip_code = text(body, "zip", 5, 10)
    if not re.fullmatch(r"\d{5}(-\d{4})?", zip_code):
        raise Refused(400, "Enter a five-digit ZIP code.")
    if len(unit) > 20 or not re.fullmatch(r"[\w #./-]*", unit):
        raise Refused(400, "Shorten the apartment or unit.")
    address, areas = locate(street, city, zip_code[:5])
    building = squash(address)
    return {
        "address": address + (f"\n{unit}" if unit else ""),
        "areas": areas,
        "building": keyed("building", building),
        "home": keyed("home", building + "|" + unit_name(unit)),
    }


# Codes. No letters or digits that look alike.
LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def clean_code(value):
    return squash(str(value or ""))[:20]


def request_letter(account, purpose, home):
    with lock:
        recent = one("select id from letters where account=? and created>?", account, days_ago(LETTER_GAP_DAYS))
        if recent:
            raise Refused(429, f"You asked for a letter recently. You can ask again {LETTER_GAP_DAYS} days after the last one.")
        others = one(
            """select count(*) n from (select id from accounts where home=? and id<>? union
               select account from letters where home=? and account<>?)""",
            home["home"], account, home["home"], account,
        )
        if purpose == "address" and others["n"] >= PER_HOME:
            raise Refused(409, f"This address already has {PER_HOME} accounts, which is the most we allow for one home.")
        if one("select count(*) n from letters where mailed is null")["n"] >= MAX_LETTERS_WAITING:
            raise Refused(503, "Too many letters are waiting to be mailed. Try again in a few days.")
        code = "".join(secrets.choice(LETTERS) for _ in range(10))
        query("delete from letters where account=?", account)
        query(
            """insert into letters (account, purpose, code, code_hash, address, areas, home, building, created)
               values (?,?,?,?,?,?,?,?,?)""",
            account, purpose, code, keyed("code", code), home["address"], json.dumps(home["areas"]),
            home["home"], home["building"], today().isoformat(),
        )


def use_code(account, purpose, code):
    """Return the letter if the code is right. A wrong code uses up one of the tries."""
    with lock:
        letter = one(
            "select * from letters where account=? and purpose=? and mailed>=?", account, purpose, days_ago(CODE_DAYS)
        )
        if letter and letter["tries"] < CODE_TRIES:
            query("update letters set tries=tries+1 where id=?", letter["id"])
            if hmac.compare_digest(letter["code_hash"], keyed("code", clean_code(code))):
                query("delete from letters where id=?", letter["id"])
                return letter
    raise Refused(403, "That code didn't work. Check each character. Codes stop working after 30 days or 8 wrong tries.")


# Published counts


def tally():
    """Count current, address-checked accounts. Small groups are left out, not shown as zero."""
    people = {
        row["id"]: set(json.loads(row["areas"]))
        for row in query("select id, areas from accounts where verified>?", days_ago(VERIFIED_DAYS))
    }
    residents, positions, ratings = defaultdict(int), {}, {}
    for areas in people.values():
        for area in areas:
            residents[area] += 1
    for row in query("select * from positions"):
        for area in people.get(row["account"], ()):
            cell = positions.setdefault(area, {}).setdefault(row["measure"], [0, 0])
            cell[row["value"] != "support"] += 1
    for row in query("select * from ratings"):
        if row["area"] in people.get(row["account"], ()):
            cell = ratings.setdefault(row["area"], {}).setdefault(row["official"], {}).setdefault(row["issue"], [0, 0])
            cell[row["value"] != "approve"] += 1

    def enough(node):
        if isinstance(node, list):
            return node if sum(node) >= MINIMUM else None
        kept = {k: enough(v) for k, v in node.items()}
        return {k: v for k, v in kept.items() if v} or None

    return {
        "residents": {k: n for k, n in residents.items() if n >= MINIMUM},
        "positions": enough(positions) or {},
        "ratings": enough(ratings) or {},
    }


def tidy():
    """Erase what is no longer needed. Runs once a day, before counting."""
    query("delete from sessions where expires<?", today().isoformat())
    query("delete from letters where coalesce(mailed, created)<?", days_ago(CODE_DAYS))
    query(
        "delete from accounts where verified is null and created<? and id not in (select account from letters)",
        days_ago(ABANDONED_DAYS),
    )


def results():
    """Counts change at most once a day, so one new answer can't be watched as it arrives."""
    day = today().isoformat()
    with lock:
        saved = one("select body from published where day=?", day)
        if saved:
            return json.loads(saved["body"])
        tidy()
        body = {"day": day, "minimum": MINIMUM, **tally()}
        query("delete from published")
        query("insert into published values (?, ?)", day, json.dumps(body))
        return body


# Requests


def text(body, name, least, most):
    value = body.get(name)
    value = re.sub(r"\s+", " ", value).strip() if isinstance(value, str) else ""
    if not least <= len(value) <= most:
        raise Refused(400, f"Check the {name}.")
    return value


def new_password(body):
    value = body.get("password")
    if not isinstance(value, str) or not 12 <= len(value) <= 200:
        raise Refused(400, "Use a password of at least 12 characters.")
    return value


def is_current(account):
    return bool(account["verified"] and account["verified"] > days_ago(VERIFIED_DAYS))


def describe(account):
    """Everything the signed-in person's own page needs."""
    letter = one("select created, mailed, purpose from letters where account=?", account["id"])
    return {
        "name": account["name"],
        "verified": is_current(account),
        "until": (date.fromisoformat(account["verified"]) + timedelta(days=VERIFIED_DAYS)).isoformat()
        if account["verified"] else None,
        "areas": json.loads(account["areas"]),
        "letter": letter,
        "positions": {r["measure"]: r["value"] for r in query("select * from positions where account=?", account["id"])},
        "ratings": {
            f"{r['official']}|{r['issue']}": r["value"]
            for r in query("select * from ratings where account=?", account["id"])
        },
    }


class Handler(BaseHTTPRequestHandler):
    timeout = 30

    def log_message(self, *args):
        """Keep no access log, because it would tie addresses on the internet to answers."""

    def reply(self, status, body, kind="application/json", **headers):
        data = body if isinstance(body, bytes) else json.dumps(body).encode()
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Robots-Tag", "noindex")
        for name, value in headers.items():
            self.send_header(name.replace("_", "-"), value)
        self.end_headers()
        self.wfile.write(data)

    def visitor(self):
        given = self.headers.get(IP_HEADER, "").split(",")[-1].strip()
        return given or self.client_address[0]

    def token(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get("voice")
        except CookieError:
            return ""
        return hashlib.sha256(cookie.value.encode()).hexdigest() if cookie else ""

    def account(self, needed=True):
        found = one(
            """select a.* from sessions s join accounts a on a.id=s.account where s.token=? and s.expires>=?""",
            self.token(), today().isoformat(),
        )
        if needed and not found:
            raise Refused(401, "Sign in first.")
        return found

    def voter(self):
        account = self.account()
        if not is_current(account):
            raise Refused(403, "Confirm your home address first.")
        return account

    def start_session(self, account):
        token = secrets.token_urlsafe(32)
        query(
            "insert into sessions values (?,?,?)",
            hashlib.sha256(token.encode()).hexdigest(), account, (today() + timedelta(days=SESSION_DAYS)).isoformat(),
        )
        return self.cookie(token, SESSION_DAYS * 86_400)

    def cookie(self, value, age):
        return {"Set_Cookie": f"voice={value}; Path=/voice/; Max-Age={age}; HttpOnly; Secure; SameSite=Strict"}

    def admin(self):
        scheme, _, token = self.headers.get("Authorization", "").partition(" ")
        try:
            given = base64.b64decode(token).partition(b":")[2]
        except ValueError:
            given = b""
        if scheme.lower() == "basic" and given:
            limit(("admin", self.visitor()), 300, 900)
            if hmac.compare_digest(given, ADMIN_PASSWORD.encode()):
                return True
        self.reply(401, {"error": "Password needed."}, WWW_Authenticate='Basic realm="Georgia Record letters"')
        return False

    def do_GET(self):
        path = self.path.split("?")[0]
        try:
            if path in ("/health", "/voice/health"):
                return self.reply(200, {"ok": True})
            if path == "/voice/status":
                account = self.account(needed=False)
                return self.reply(200, {"open": True, "me": describe(account) if account else None})
            if path == "/voice/results":
                return self.reply(200, results())
            if path == "/voice/admin":
                return self.admin() and self.reply(200, ADMIN_PAGE.read_bytes(), "text/html; charset=utf-8")
            if path == "/voice/admin/letters":
                return self.admin() and self.reply(200, waiting_letters())
            return self.reply(404, {"error": "Not found."})
        except Refused as error:
            return self.reply(error.status, {"error": str(error)})

    def do_POST(self):
        action = ACTIONS.get(self.path)
        try:
            if self.path == "/voice/admin/letters":
                if not self.admin():
                    return None
                action = admin_letter
            if not action:
                raise Refused(404, "Not found.")
            # Another site cannot send this type without permission, so it can't act for a signed-in person.
            if self.headers.get_content_type() != "application/json":
                raise Refused(415, "Send JSON.")
            try:
                size = int(self.headers.get("Content-Length", ""))
                body = json.loads(self.rfile.read(size)) if 0 < size <= 4000 else None
            except ValueError:
                body = None
            if not isinstance(body, dict):
                raise Refused(400, "Send a JSON object.")
            answer, headers = action(self, body)
            return self.reply(200, answer, **headers)
        except Refused as error:
            return self.reply(error.status, {"error": str(error)})


def join(web, body):
    name = text(body, "name", 3, 30)
    if not re.fullmatch(r"[A-Za-z0-9_-]+", name):
        raise Refused(400, "Use letters, numbers, dashes and underscores in the sign-in name.")
    password = new_password(body)
    limit(("join", web.visitor()), 5, 86_400)
    stored = scramble(password)
    with lock:
        if one("select id from accounts where name=?", name):
            raise Refused(409, "That sign-in name is taken.")
        account = one(
            "insert into accounts (name, password, created) values (?,?,?) returning *", name, stored, today().isoformat()
        )
    return {"me": describe(account)}, web.start_session(account["id"])


def sign_in(web, body):
    name, password = text(body, "name", 1, 30), body.get("password")
    limit(("signin", web.visitor()), 30, 900)
    limit(("signin-name", name.lower()), 10, 900)
    account = one("select * from accounts where name=?", name)
    if not isinstance(password, str) or len(password) > 200 or not matches(password, account["password"] if account else NOBODY):
        raise Refused(403, "That name and password don't match.")
    return {"me": describe(account)}, web.start_session(account["id"])


def sign_out(web, body):
    query("delete from sessions where token=?", web.token())
    return {"me": None}, web.cookie("", 0)


def set_address(web, body):
    account = web.account()
    limit(("address", account["id"]), 10, 86_400)
    limit(("address-ip", web.visitor()), 20, 86_400)
    home = read_home(body)
    request_letter(account["id"], "address", home)
    return {"me": describe(account), "address": home["address"]}, {}


def confirm_address(web, body):
    account = web.account()
    with lock:
        letter = use_code(account["id"], "address", body.get("code"))
        query(
            "update accounts set verified=?, areas=?, home=?, building=? where id=?",
            today().isoformat(), letter["areas"], letter["home"], letter["building"], account["id"],
        )
    return {"me": describe(web.account())}, {}


def set_position(web, body):
    account = web.voter()
    measure, value = text(body, "measure", 3, 60), body.get("value")
    if not re.fullmatch(r"[A-Za-z0-9 -]{1,30}:[a-z0-9]{1,24}", measure) or value not in ("support", "oppose", ""):
        raise Refused(400, "That answer isn't valid.")
    save_answer("positions", account["id"], {"measure": measure}, value)
    return {"me": describe(account)}, {}


def set_rating(web, body):
    account = web.voter()
    official, area, issue = text(body, "official", 3, 120), text(body, "area", 2, 20), text(body, "issue", 2, 20)
    value = body.get("value")
    if (
        not re.fullmatch(r"[A-Za-z0-9-]{1,40}:[a-z0-9]{1,80}", official)
        or not re.fullmatch(r"[a-z]+", issue)
        or value not in ("approve", "disapprove", "")
    ):
        raise Refused(400, "That answer isn't valid.")
    if area not in json.loads(account["areas"]):
        raise Refused(403, "You can only rate officials who represent your address.")
    save_answer("ratings", account["id"], {"official": official, "issue": issue}, value, area=area)
    return {"me": describe(account)}, {}


def save_answer(table, account, key, value, **extra):
    """Each account holds one answer per question. A new answer replaces it and an empty one removes it."""
    with lock:
        where = " and ".join(f"{name}=?" for name in key)
        query(f"delete from {table} where account=? and {where}", account, *key.values())
        if not value:
            return
        if one(f"select count(*) n from {table} where account=?", account)["n"] >= MAX_ANSWERS:
            raise Refused(409, "You've reached the most answers one account can hold.")
        row = {"account": account, **key, **extra, "value": value}
        query(f"insert into {table} ({', '.join(row)}) values ({', '.join('?' * len(row))})", *row.values())


def ask_reset(web, body):
    """The reply is the same whether or not the name and address match an account."""
    name = text(body, "name", 1, 30)
    limit(("recover", web.visitor()), 5, 86_400)
    limit(("recover-name", name.lower()), 5, 86_400)
    home = read_home(body)
    account = one("select id from accounts where name=? and home=?", name, home["home"])
    if account:
        try:
            request_letter(account["id"], "password", home)
        except Refused:
            pass
    return {"ok": True}, {}


def finish_reset(web, body):
    name, password = text(body, "name", 1, 30), new_password(body)
    limit(("reset", web.visitor()), 20, 86_400)
    account = one("select * from accounts where name=?", name)
    stored = scramble(password)
    with lock:
        use_code(account["id"] if account else 0, "password", body.get("code"))
        query("update accounts set password=? where id=?", stored, account["id"])
        query("delete from sessions where account=?", account["id"])
    return {"me": describe(account)}, web.start_session(account["id"])


def erase(web, body):
    account = web.account()
    limit(("erase", account["id"]), 10, 900)
    password = body.get("password")
    if not isinstance(password, str) or len(password) > 200 or not matches(password, account["password"]):
        raise Refused(403, "That password isn't right.")
    query("delete from accounts where id=?", account["id"])
    return {"me": None}, web.cookie("", 0)


ACTIONS = {
    "/voice/join": join,
    "/voice/signin": sign_in,
    "/voice/signout": sign_out,
    "/voice/address": set_address,
    "/voice/confirm": confirm_address,
    "/voice/position": set_position,
    "/voice/rating": set_rating,
    "/voice/recover": ask_reset,
    "/voice/reset": finish_reset,
    "/voice/erase": erase,
}


def waiting_letters():
    """Letters to print. Shows how many other accounts share the building, to help spot abuse."""
    letters = query(
        """select id, purpose, code, address, created,
           (select count(*) from accounts a where a.building=l.building and a.id<>l.account) +
           (select count(*) from letters o where o.building=l.building and o.account<>l.account) nearby
           from letters l where mailed is null order by id"""
    )
    return {"letters": letters, "days": CODE_DAYS}


def admin_letter(web, body):
    if body.get("action") == "mailed":  # the address and the readable code are erased here
        query("update letters set mailed=?, address=null, code=null where id=? and mailed is null", today().isoformat(), body.get("id"))
    elif body.get("action") == "refuse":
        query("delete from letters where id=? and mailed is null", body.get("id"))
    else:
        raise Refused(400, "Unknown action.")
    return waiting_letters(), {}


def main():
    if len(SECRET) < 32 or len(ADMIN_PASSWORD) < 12:
        sys.exit("Set VOICE_SECRET (32 characters or more) and VOICE_ADMIN_PASSWORD (12 or more) before starting.")
    prepare()
    port = int(os.environ.get("PORT", "8091"))
    print(f"Constituent voting service on port {port}", flush=True)
    ThreadingHTTPServer(("", port), Handler).serve_forever()


if __name__ == "__main__":
    main()
