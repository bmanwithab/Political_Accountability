# Constituent voting service

Lets Georgia residents who confirm a home address say where they stand on bills and rate how their officials handle each issue. The dashboards show the counts and how often officials voted the way most answering residents wanted.

Python and SQLite, with no other packages. It runs as its own container. The public site passes `/voice/` through to it, so it needs no domain. Until `VOICE_URL` is set on the public site, voting stays closed and nothing is collected.

## How a resident is confirmed

1. They join with a made-up sign-in name and a password. There is no real name, email or phone.
2. They enter a home address. The [Census Bureau geocoder](https://geocoding.geo.census.gov/geocoder/Geocoding_Services_API.html) standardizes it and returns the districts.
3. The letter appears on the letters page. You print it, mail it and select **Mailed**.
4. They enter the code from the letter. Their answers count for 365 days, then they confirm again.

This shows that someone could open mail at that address. It does not prove citizenship, voter registration or that one person holds one account. A home can hold four accounts. The letters page shows how many other accounts share a street address, so check for made-up unit numbers before mailing.

## Set it up in Coolify

Add an application from this repository, next to the public site and on the same network.

| Setting | Value |
| --- | --- |
| Build pack | Dockerfile |
| Base directory | `/voice` |
| Port | 8091 |
| Health check path | `/health` |
| Persistent storage | A volume mounted at `/data` |
| Domain | None |

| Variable on this service | Value |
| --- | --- |
| `VOICE_SECRET` | At least 32 random characters. Never change it, or home limits, password resets and unused codes stop working |
| `VOICE_ADMIN_PASSWORD` | At least 12 characters, for the letters page. Any user name works |
| `VOICE_IP_HEADER` | `CF-Connecting-IP` if Cloudflare proxies the site. Leave it out otherwise |

Then set `VOICE_URL` on the **public site** to the address of this service inside the network, such as `http://voice:8091`, and redeploy the site. The site must use HTTPS, because sign-in cookies need it. Letters are at `/voice/admin` on the public site. Remove `VOICE_URL` and redeploy to close voting.

Back up the volume and `VOICE_SECRET` separately. Backups hold political opinions, so protect them and delete old ones.

## What is stored

| Data | Kept |
| --- | --- |
| Sign-in name, scrypt password hash, date joined | Until erased, or 90 days if no address is confirmed |
| Districts, answers and ratings | Until erased |
| Keyed fingerprints of the home and the building | Until erased or replaced by a new address |
| Typed address and readable code | Until you select Mailed, or 30 days at most |
| Code fingerprint | 30 days after mailing |
| Internet address | In memory only, to limit repeated tries |

The service writes no access log. Coolify's proxy or Cloudflare may keep their own. Whoever can open the database can link a sign-in name to its answers.

## How counts are published

- Only accounts confirmed in the last 365 days count, in the districts of their current address.
- A count needs ten answers. Smaller counts are left out of the reply, not sent as zero.
- Counts are fixed once a day, at the first request after midnight UTC.
- Alignment is worked out in `voice.js` in the main folder. It compares the side most residents chose with the official's latest final vote on the same measure, in the office they hold now. Ties are left out.
- Ratings are stored under the official's id and name, because statewide ids belong to the office.

## Tests

```sh
python voice/test_voice.py
python voice/test_browser.py
```

The second needs Playwright. Both use a stand-in for the Census Bureau. The real address lookup, the Docker builds and a real letter have not been tested.
