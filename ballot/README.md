# Ballot desk

Where the site owner lists the candidates in a race, sends everyone the same questions and publishes the answers. It runs inside the public site's container, so there is nothing extra to deploy.

## Turn it on in Coolify

On the public site:

1. Add a storage volume mounted at `/data`. Without it, every race, link and answer is lost at the next deployment. The desk warns you if it is missing.
2. Set `BALLOT_PASSWORD` to at least 12 characters and redeploy.
3. Open `/ballot/desk` on the site. Any user name works with that password.

The site must use HTTPS, because the password travels with each request. Remove `BALLOT_PASSWORD` and redeploy to turn the desk off. The guide then shows the built-in list in `seed.json`, so published answers disappear until it is on again.

## Run a race

1. Read the questions, change what you like and approve them. The ones supplied are a draft.
2. Add every candidate from the official sign-up list. Leave out people who have only announced.
3. Set the due date, at least seven days away.
4. Make each private link, copy the message and send it yourself to the contact on the sign-up form. Select **Mark as sent**.
5. Read what comes back and publish it. Answers can't be edited.

## Rules the desk enforces

- The first link in a race freezes its questions, so nobody gets a different set.
- Nothing is public until the due date has passed and every candidate has been marked as asked. Then the whole race appears at once.
- The due date can be extended but not shortened, and it is fixed once answers are public.
- Candidates can change answers until the due date. A change needs a new approval. After that, a first answer is still accepted and marked as late.
- An answer you hold back is shown as held, with your reason.
- A candidate who withdraws stays on the page, marked as withdrawn.

Only a fingerprint of each link is stored, so a lost link has to be replaced. Where you sent it is stored but never published. The desk shows whether an answer came through the link. It can't prove who typed it, which is why the contact on the sign-up form matters.

## Data

`seed.json` holds the 2027 election dates, the confirmed special elections and the draft questions. New races in it are added to the desk at the next deployment. Races the desk already has are not changed. After editing it, run `python tools/ballot.py RACES_DIR MEMBERS_JSON`. The top of that script names both inputs.

## Test

```sh
python ballot/test_ballot.py
```

It needs Playwright and stands in for nginx. The Docker image has not been built or run.
