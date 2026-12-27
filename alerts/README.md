# Email alerts service

Sends people a weekly email about the Georgia offices they follow: how each official voted, the governor's new executive orders, and what is coming up when the site has that data.

Python and SQLite, with no other packages. It runs as its own container and reads the records that the public site already updates each day. The site passes `/alerts/` through to it, so it needs no domain. Until `ALERTS_URL` is set on the public site, sign-up stays closed and nothing is collected.

## Set it up

### 1. Mail provider

Any provider that offers SMTP works. Verify your domain there by adding the SPF, DKIM and DMARC records it shows you to your DNS. Turn **off** open and click tracking for the domain, because the site promises not to track readers and rewritten links can break the private ones.

### 2. The service in Coolify

Add an application from this repository, next to the public site and on the same network.

| Setting | Value |
| --- | --- |
| Build pack | Dockerfile |
| Base directory | `/alerts` |
| Port | 8092 |
| Health check path | `/health` |
| Persistent storage | A volume mounted at `/data` |
| Domain | None |

| Variable | Value |
| --- | --- |
| `ALERTS_SECRET` | At least 32 random characters. If you change it, every link in past emails stops working, including unsubscribe |
| `ALERTS_SITE` | The public address, such as `https://example.org` |
| `ALERTS_FROM` | `Georgia Record <alerts@example.org>`, on the domain you verified |
| `ALERTS_POSTAL_ADDRESS` | A mailing address shown at the bottom of each weekly email. A PO box is fine |
| `SMTP_HOST`, `SMTP_USER`, `SMTP_PASSWORD` | From the provider. For Resend these are `smtp.resend.com`, `resend` and an API key |
| `SMTP_PORT` | 465 by default. Other ports use STARTTLS. Without encryption nothing is sent |
| `ALERTS_DAILY_LIMIT` | The most emails your plan allows in a day. 100 by default |
| `ALERTS_WEEKDAY`, `ALERTS_HOUR` | Optional. 0 is Monday, and the hour is Georgia time. Monday at 7 by default |
| `ALERTS_IP_HEADER` | `CF-Connecting-IP` if Cloudflare proxies the site. Leave it out otherwise |
| `ALERTS_RECORDS_URL` | Optional. The site's address inside the network, if the public one is blocked |

### 3. Try it, then open sign-up

In the service's terminal in Coolify, send yourself a real one:

```sh
python server.py --test you@example.com "US Senate" "US House 3" "GA Senate 29" "GA House 72" "Governor"
```

Then set `ALERTS_URL` on the **public site** to the address of this service inside the network, such as `http://alerts:8092`, and redeploy the site. Remove it and redeploy to close sign-up. Weekly emails continue while the service runs, but their unsubscribe links need `ALERTS_URL`, so stop the service too.

## How it behaves

- Nobody gets weekly emails until they open the link in the confirmation email and select Confirm.
- People follow an office, so a new officeholder replaces the old one by themselves.
- Final votes come first, with those decided 60 to 40 or closer at the top, then the newest. Eight are listed for each official and the rest are counted. The rules are the same for everyone and match the site.
- Votes our source publishes late go in the next email. Each vote is reported once.
- A week with nothing new sends nothing.
- If the site's votes are more than three days old, the email waits. After five days it waits for the next week.
- Weekly emails use up to 80% of the daily limit and carry on the next day. A limit of 100 reaches about 400 people a week.
- After an address is refused three weeks in a row, it gets no more. Bounces that arrive later are handled by the provider.
- Problems appear in the service's log.

## What is stored

| Data | Kept |
| --- | --- |
| Email address, chosen offices and dates | Until the person unsubscribes, or 7 days if they never confirm |
| Internet address | In memory only, to limit repeated tries |

There are no names, ZIP codes, opens or clicks, and no access log. The mail provider, Coolify's proxy and Cloudflare may keep their own records. Links in emails carry a private code after the `#`, which browsers do not send to servers. The mail app's own unsubscribe button uses a normal address instead.

This service has its own database and shares nothing with constituent voting. Don't join the two lists. Protect backups of the volume, and delete old ones.

## Tests

```sh
python alerts/test_alerts.py
python alerts/test_browser.py
```

The second needs Playwright. It also checks that the email and the site sort every vote in the snapshot the same way.
