"""Turns the site's daily records into one weekly email. No network and no database.

The motion rules repeat motionGuide, isFinal, isKey and canVote in app.js. alerts/test_browser.py
checks that both give the same answer for every vote in the snapshot. Change them together.
"""

import html
import re
from datetime import date, timedelta

OFFICES = {"US Senate": "U.S. Senate", "US House": "U.S. House", "GA Senate": "Georgia Senate", "GA House": "Georgia House"}
SEATS = {"US House": 14, "GA Senate": 56, "GA House": 180}
VOTES = {
    "Y": "Yea", "N": "Nay", "E": "Excused", "X": "Not voting", "P": "Present", "B": "Paired yea",
    "A": "Announced yea", "D": "Announced nay", "F": "Paired nay", "J": "Named choice", "L": "Named choice",
}  # fmt: skip
# Names voters see on the ballot. The same list as ballotNames in app.js.
BALLOT = {
    "F000465": "Drew Ferguson IV", "P000612": "David Perdue", "H001071": "Jody Hice", "J000288": "Hank Johnson",
    "C001103": "Buddy Carter", "M001218": "Rich McCormick", "ga-psc-4": "Lauren “Bubba” McDonald",
}  # fmt: skip
SHOWN = 8  # final votes listed for each official, and coming events for each chamber
AHEAD = 10  # days of coming events

# Reading aid based only on the motion's wording. First match wins.
GUIDE = [(re.compile(p, re.I), label, kind) for p, label, kind in [
    (r"speaker|election of|electing a", "Named election", "other"),
    (r"cloture", "End debate", "step"),
    (r"previous question", "End debate and move to a vote", "step"),
    (r"recommit", "Send back to committee", "step"),
    (r"\btable\b", "Set aside", "step"),
    (r"proceed", "Start considering it", "step"),
    (r"discharge", "Bring out of committee", "step"),
    (r"remove from", "Take off a calendar", "step"),
    (r"adjourn|journal|quorum|call of the house|attendance|instruct|appeal|decision of the chair|point of order|reconsider|refer|postpone", "Procedural motion", "step"),
    (r"nomination", "Confirm a nominee", "nominee"),
    (r"on (agreeing to )?the amendment|adopt(ion of)? (the )?(committee )?sub", "Change the measure", "step"),
    (r"veto|objections of the president", "Override a veto", "final"),
    (r"conference|\bccr\b", "Approve the House and Senate compromise", "final"),
    (r"suspend the rules and concur", "Accept the other chamber’s version by fast track, which needs two-thirds", "final"),
    (r"concur|agree to (house|senate)", "Accept the other chamber’s version", "final"),
    (r"suspend the rules", "Pass by fast track, which needs two-thirds", "final"),
    (r"constitutional amendment", "Approve a constitutional amendment", "final"),
    (r"calendar", "Pass local bills", "final"),
    (r"passage by substitute", "Pass a rewritten version", "final"),
    (r"passage|^pass", "Pass the measure", "final"),
    (r"adopt|resolution", "Adopt the measure", "final"),
]]  # fmt: skip
RULE = re.compile(r"^providing for (the )?(further )?consideration", re.I)
NAMED = re.compile(r"speaker|election of|electing a", re.I)


def guide(vote):
    motion = vote["q"] or ""
    return next(((label, kind) for rx, label, kind in GUIDE if rx.search(motion)), (motion or "Recorded motion", "other"))


def is_final(vote):
    return guide(vote)[1] == "final" and not RULE.search(vote["docs"][0][1] or "")


def is_close(vote):
    """Decided 60 to 40 or closer. The site calls these key votes."""
    yea, nay = int(vote["a"] or 0), int(vote["z"] or 0)
    return is_final(vote) and yea + nay > 0 and abs(yea - nay) / (yea + nay) <= 0.2


def can_vote(vote):
    return not (NAMED.search(vote["q"] or "") or any(x in "LJ" for x in vote["v"].values()))


def title(vote):
    docs = vote["docs"]
    if len(docs) > 1:
        return f"{len(docs)} measures in one vote: " + ", ".join(d[0] for d in docs[:4]) + ("…" if len(docs) > 4 else "")
    number, name = docs[0][0], docs[0][1]
    return f"{number}: {name}" if number and name else name or number or vote["q"] or "Recorded motion"


# People follow a seat, so an election changes the name in the email and nothing else.


def valid_seat(seat):
    if seat in ("US Senate", "Governor"):
        return True
    chamber, _, number = seat.rpartition(" ")
    return bool(re.fullmatch(r"[1-9]\d{0,2}", number)) and int(number) <= SEATS.get(chamber, 0)


def seat_order(seat):
    chamber, _, number = seat.rpartition(" ")
    order = ["Governor", "US Senate", "US House", "GA Senate", "GA House"]
    return (order.index(seat), 0) if seat in order else (order.index(chamber), int(number))


def seat_name(seat):
    if seat in ("Governor", "US Senate"):
        return {"Governor": "Governor", "US Senate": "U.S. Senate"}[seat]
    chamber, _, number = seat.rpartition(" ")
    return f"{OFFICES[chamber]}, District {number}"


def holders(issue, seat):
    if seat == "Governor":
        return [issue["governor"]]
    chamber, _, number = seat.rpartition(" ")
    found = [
        {"id": p[0], "name": BALLOT.get(p[0], p[1]), "party": p[4]}
        for p in issue["people"]
        if (p[2] == "US Senate" if seat == "US Senate" else (p[2], str(p[3])) == (chamber, number))
        and p[6] in ("", None, "Suspended", "Incoming")
    ]
    return sorted(found, key=lambda p: p["name"])


def safe(url):
    """Readable public pages only. The site applies the same rule to its links."""
    url = str(url or "")
    bad = re.search(r"github\.com|githubusercontent\.com|\.(json|csv|zip)([?#]|$)", url, re.I)
    return url if re.match(r"https?://[^\s\"'<>]+$", url) and not bad else ""


def build(day, votes, records, covered, first):
    """Collect what is new since the last email. A vote that our source publishes late goes in the next one."""
    since = (day - timedelta(days=7 if first else 45)).isoformat()
    new = lambda key, when: since <= when[:10] <= day.isoformat() and key not in covered
    governor = next((x for x in records.get("statewide") or [] if x[0] == "ga-governor"), None)
    last = (day + timedelta(days=AHEAD)).isoformat()
    return {
        "day": day.isoformat(),
        "people": votes["people"],
        "votes": [v for v in votes["votes"] if new(v["id"], v["t"])],
        "governor": {"id": "ga-governor", "name": governor[1], "party": governor[3]} if governor
        else {"id": "ga-governor", "name": "Governor of Georgia", "party": None},
        "orders": [o for o in records.get("orders") or [] if new(order_id(o), o[0] or "")],
        "upcoming": [
            e for e in records.get("upcoming") or []
            if isinstance(e, dict) and e.get("title") and day.isoformat() <= str(e.get("date") or "")[:10] <= last
        ],
    }  # fmt: skip


def order_id(order):
    return "order:" + str(order[2] or order[5])


def report(issue, seat):
    """What each person in one seat did. The same rules and order apply to everyone."""
    out = []
    for person in holders(issue, seat):
        if seat == "Governor":
            orders = sorted(issue["orders"], key=lambda o: o[0], reverse=True)
            out.append({**person, "orders": orders, "count": len(orders)})
            continue
        mine = [v for v in issue["votes"] if person["id"] in v["v"]]
        final = [v for v in mine if is_final(v)]
        # Close votes first, then the newest.
        final.sort(key=lambda v: v["t"], reverse=True)
        final.sort(key=lambda v: not is_close(v))
        missed = sum(can_vote(v) and v["v"][person["id"]] == "X" for v in mine)
        out.append({**person, "final": final, "other": len(mine) - len(final), "missed": missed, "count": len(mine)})
    return out


def upcoming(issue, seats):
    chambers = {s if s == "US Senate" else s.rpartition(" ")[0] for s in seats}
    out = []
    if chambers & {"GA House", "GA Senate"}:
        chambers.add("GA House and Senate")  # joint hearings
    for chamber, name in {**OFFICES, "GA House and Senate": "Georgia House and Senate"}.items():
        rows = sorted((e for e in issue["upcoming"] if e.get("chamber") == chamber), key=lambda e: (e["date"], str(e.get("time") or "")))
        if chamber in chambers and rows:
            out.append((name, rows))
    return out


def has_news(issue, seats):
    return bool(upcoming(issue, seats)) or any(p["count"] for s in seats for p in report(issue, s))


def day_name(text):
    d = date.fromisoformat(str(text)[:10])
    return f"{d:%B} {d.day}, {d.year}"


def plural(n, one):
    return f"{n:,} {one}{'' if n == 1 else 's'}"


# Every part is written once as plain blocks, then shown as HTML and as text.


def blocks(issue, seats, site):
    out = []
    for seat in sorted(seats, key=seat_order):
        people = report(issue, seat)
        if not people:
            out += [("h2", seat_name(seat)), ("p", "Our source lists no one in this seat right now.")]
        for p in people:
            out.append(("h2", p["name"]))
            out.append(("small", " · ".join(filter(None, [seat_name(seat), "Party not listed" if p["party"] == "" else p["party"]]))))
            page = f"{site}/#official?id={p['id']}"
            if seat == "Governor":
                rows = p["orders"]
                out.append(("p", f"Signed {plural(len(rows), 'executive order')}." if rows else "No new executive orders in our records."))
                for o in rows[:SHOWN]:
                    out.append(("item", "", o[3] or "Untitled order", f"Order {o[2]}, {day_name(o[0])}", [("Signed order", safe(o[5]))]))
                if len(rows) > SHOWN:
                    out.append(("p", f"{len(rows) - SHOWN} more are on the site."))
            else:
                if not p["count"]:
                    out.append(("p", "No new recorded votes in our records."))
                for v in p["final"][:SHOWN]:
                    result = {"Pass": "Passed", "Fail": "Failed"}.get(v["res"], v["res"]) if can_vote(v) else "Named election"
                    detail = f"{guide(v)[0]}. {result}, {v['a']} to {v['z']}, {day_name(v['t'])}"
                    links = [("Read the measure", safe(v["docs"][0][2])), ("Official roll call", safe(v["u"]))]
                    out.append(("item", VOTES.get(v["v"][p["id"]], "No record"), title(v), detail, links))
                rest = []
                if len(p["final"]) > SHOWN:
                    rest.append(f"{len(p['final']) - SHOWN} more final votes")
                if p["other"]:
                    rest.append(plural(p["other"], "vote") + " on amendments, nominations or procedure")
                if rest:
                    out.append(("p", "Also " + " and ".join(rest) + "."))
                if p["missed"]:
                    out.append(("p", f"Listed as not voting on {p['missed']:,} of {plural(p['count'], 'vote')}."))
            out.append(("link", f"{p['name']}’s full record", page))
    coming = upcoming(issue, seats)
    if coming:
        out.append(("h1", "Coming up"))
    for name, rows in coming:
        out.append(("h2", name))
        for e in rows[:SHOWN]:
            when = ", ".join(filter(None, [day_name(e["date"]), str(e.get("time") or "")]))
            detail = ". ".join(filter(None, [when, str(e.get("place") or "")]))
            out.append(("item", {"hearing": "Hearing", "floor": "Floor"}.get(e.get("kind"), ""), str(e["title"]), detail, [("Details", safe(e.get("url")))]))
        if len(rows) > SHOWN:
            out.append(("p", f"{len(rows) - SHOWN} more are scheduled."))
    return out


INTRO = "What our records added since the last email. Final votes on bills come first, with the closest ones at the top. Everyone’s list follows the same rules."


def as_text(parts):
    lines = []
    for kind, *x in parts:
        if kind == "h1":
            lines += ["", x[0].upper(), ""]
        elif kind == "h2":
            lines += ["", x[0], "-" * len(x[0])]
        elif kind in ("p", "small"):
            lines += [x[0], ""]
        elif kind == "link":
            lines += [f"{x[0]}: {x[1]}", ""]
        else:
            label, name, detail, links = x
            lines += [f"* {label + '. ' if label else ''}{name}", f"  {detail}"] + [f"  {t}: {u}" for t, u in links if u] + [""]
    return re.sub(r"\n{3,}", "\n\n", "\n".join(lines)).strip() + "\n"


def as_html(parts, heading, foot):
    e = lambda s: html.escape(str(s))
    a = lambda t, u, style="": f'<a href="{e(u)}" style="color:#1b6f5d;{style}">{e(t)}</a>'
    # Yea is pine and nay is gold for everyone, as on the site.
    colors = {"Yea": "background:#0f4a3e;color:#ffffff", "Nay": "background:#f0b23e;color:#16211e"}
    out = [f'<h1 style="font-size:26px;line-height:1.2;margin:0 0 12px">{e(heading)}</h1>']
    for kind, *x in parts:
        if kind == "h1":
            out.append(f'<h1 style="font-size:23px;margin:36px 0 0;padding-top:20px;border-top:3px solid #0f4a3e">{e(x[0])}</h1>')
        elif kind == "h2":
            out.append(f'<h2 style="font-size:20px;line-height:1.25;margin:28px 0 2px">{e(x[0])}</h2>')
        elif kind == "small":
            out.append(f'<p style="margin:0 0 10px;color:#52605b;font-size:14px">{e(x[0])}</p>')
        elif kind == "p":
            out.append(f'<p style="margin:10px 0">{e(x[0])}</p>')
        elif kind == "link":
            out.append(f'<p style="margin:10px 0">{a(x[0], x[1], "font-weight:600")}</p>')
        else:
            label, name, detail, links = x
            tag = f'<span style="display:inline-block;border-radius:5px;padding:1px 8px;font-size:14px;font-weight:700;{colors.get(label, "background:#e6ebe8;color:#16211e")}">{e(label)}</span> ' if label else ""
            shown = " &nbsp; ".join(a(t, u) for t, u in links if u)
            out.append(
                f'<div style="border-top:1px solid #d9e0dc;padding:12px 0">{tag}<b>{e(name)}</b>'
                f'<div style="color:#52605b;font-size:14px;margin-top:3px">{e(detail)}</div>'
                + (f'<div style="font-size:14px;margin-top:3px">{shown}</div>' if shown else "") + "</div>"
            )  # fmt: skip
    small = "".join(f'<p style="margin:0 0 10px">{a(x[1], x[2]) if x[0] == "link" else e(x[1])}</p>' for x in foot)
    return (
        '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"></head>'
        '<body style="margin:0;background:#f2f5f3;color:#16211e;font:16px/1.5 \'Segoe UI\',Roboto,Helvetica,Arial,sans-serif">'
        '<div style="max-width:600px;margin:0 auto;background:#ffffff">'
        '<div style="background:#0f4a3e;color:#ffffff;padding:16px 24px;font-size:18px;font-weight:700">Georgia Record</div>'
        f'<div style="padding:24px">{"".join(out)}</div>'
        f'<div style="padding:20px 24px;border-top:1px solid #d9e0dc;color:#52605b;font-size:14px">{small}</div></div></body></html>'
    )


def weekly(issue, seats, site, manage, postal=""):
    """Subject, text and HTML of one person's weekly email."""
    heading = f"Your officials: weekly update, {day_name(issue['day'])}"
    parts = [("p", INTRO)] + blocks(issue, seats, site)
    foot = [
        ("p", "Votes come from the Georgia General Assembly and Congress, and orders from the Governor’s office, via VoteGA (CC BY-SA 4.0). Records can arrive late or contain errors, so check the official source before relying on one."),
        ("p", "Georgia Record is independent and nonpartisan. You get this because you asked for it and confirmed your address."),
        ("link", "Change who you follow, or unsubscribe", manage),
    ] + ([("p", "Georgia Record, " + postal)] if postal else [])  # fmt: skip
    return heading, heading + "\n\n" + as_text(parts) + "\n--\n" + as_text(foot), as_html(parts, heading, foot)
