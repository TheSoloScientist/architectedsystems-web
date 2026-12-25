# architectedsystems.co.za: the website, forms and email, on Cloudflare's free plan

The site is 17 pages plus a not-found page and the owner's lists at `/admin`. They are static, built from `src/` by `build.py`, with the company facts in
`site.json`. One small Worker answers the forms. Nothing runs on the ClinicOps server.

| Part | What it does | Cloudflare product (free plan) |
| --- | --- | --- |
| `public/` (built) | the pages, fonts, icons, security headers, redirects | Workers static assets: free and unlimited |
| `worker/index.js` | `/api/slots`, `/api/enquiry`, `/api/opt-out`, `/api/config`, `/api/admin/*`; hourly clean-up and email retries | Workers: 100,000 requests a day (only `/api` counts) |
| `/admin` | your lists: meetings, call-backs, messages, the pilot list (step 9) | Access: free up to 50 people |
| booking calendar (optional) | the call times come from your own booking calendar, and bookings land in it (step 10) | none: your calendar account |
| `worker/schema.sql` | enquiries, bookings, opt-outs, the abuse limit | D1: 5 GB, 100,000 writes a day |
| owner emails | each form arrives in your inbox with its topic in the subject; **Reply** goes to the visitor | Email Sending to your own verified address: free |
| accounts@ and privacy@ | forwarded to your inbox | Email Routing: free |
| bot check | stops programs sending forms; shown only when it needs the visitor | Turnstile: free |

**Monthly cost: R0.** One optional upgrade, Workers Paid (US$5 a month, about R90), adds two things:

- visitor confirmation emails (the setting `VISITOR_EMAILS=on`);
- replying from accounts@ in your mail program.

See step 8.

## Subjects you'll receive

| Form | Subject |
| --- | --- |
| Book a 15-minute call | `[Meeting] Tue 5 Jan at 10:00 · Name, Company`, with `invite.ics` attached (no file when your booking calendar took it, step 10) |
| Call me back | `[Call-back] Morning (08:00–12:00) · Name, Company · 082 …` |
| Write to us | `[Products]`, `[ClinicOps]`, `[Pilot]`, `[Build]`, `[Partner]`, `[Accounts]`, `[Media]` or `[General]`, then name and company |
| A privacy or PAIA request | `[Privacy] Reply by 22 Jan 2027 · Name`, with the 30-day deadline worked out |
| Join a pilot | `[Pilot] Financial advice or broking · Name, Firm` |
| Stop marketing contact | `[Opt-out] address · ref`. Remove the address from any list you keep elsewhere. |

You can make a Gmail or Outlook filter on each tag (for example, `[Privacy]` → starred, label "Privacy").

## Set it up (about 40 minutes, once)

### 1. The domain on Cloudflare
1. Open the [Cloudflare dashboard](https://dash.cloudflare.com) → **Add a domain** → `architectedsystems.co.za` → **Free** plan.
2. At your registrar, change the nameservers to the two Cloudflare shows.
3. Delete any existing `A`, `AAAA` or `CNAME` records for `architectedsystems.co.za` and `www`, because they point at the
   current site. Step 5 adds the new ones by itself.

### 2. Email Routing (accounts@ and privacy@)
1. **architectedsystems.co.za → Email → Email Routing → Enable.** Accept the MX and SPF records it adds.
2. **Destination addresses → Add** your own inbox, then confirm the email Cloudflare sends.
3. **Routing rules:** add `accounts@architectedsystems.co.za` → your inbox, and `privacy@architectedsystems.co.za` →
   your inbox. Set **Catch-all** to **Drop**.

### 3. Email Sending (the form notifications)
**Email → Email Sending → Onboard domain** → `architectedsystems.co.za`. Accept the DNS records it adds (DKIM and the
bounce subdomain). The sender is `accounts@architectedsystems.co.za` (`MAIL_FROM` in `wrangler.jsonc`).

### 4. Turnstile (the bot check)
**Turnstile → Add widget**:
- name `architectedsystems-web`;
- hostnames `architectedsystems.co.za` and `www.architectedsystems.co.za`;
- mode **Managed**.

Keep the **site key** and the **secret key** for step 5.

### 5. Deploy
```bash
git clone https://github.com/TheSoloScientist/architectedsystems-web && cd architectedsystems-web
# copy this package's files in, then:
npm install
npx wrangler login
npx wrangler deploy                      # builds nothing itself: run `python3 build.py --check` first (npm run deploy does both)
npx wrangler d1 execute architectedsystems-web --remote --file worker/schema.sql
npx wrangler secret put OWNER_INBOX          # your inbox, the one you verified in step 2
npx wrangler secret put TURNSTILE_SITE_KEY   # from step 4
npx wrangler secret put TURNSTILE_SECRET     # from step 4
npx wrangler secret put RATE_SALT            # paste the output of: openssl rand -hex 32
```
On the first deploy, Wrangler creates the D1 database. The `routes` in `wrangler.jsonc` attach the apex domain and `www`.

To deploy on every push instead, open **Workers & Pages → architectedsystems-web → Settings → Builds → Connect** to
the GitHub repository. Set the build command to `python3 build.py --check` and the deploy command to
`npx wrangler deploy`.

### 6. Check it works
1. Open the site and book a call for a time next week. Within a minute, a `[Meeting]` email should reach your inbox.
2. Open the attached `invite.ics` and add it to your calendar. Add a video link and save it, and the visitor gets the
   invitation.
3. Send a message with the topic "A privacy or PAIA request". The subject should show the reply-by date.

### 7. Everyday settings (in `wrangler.jsonc`, then `npx wrangler deploy`)

| Setting | Default | Change it to … |
| --- | --- | --- |
| `MEETING_TIMES` | `09:00,09:30,10:00,10:30,11:00,11:30,14:00,14:30,15:00,15:30` | the times you take calls (SAST) |
| `MEETING_DAYS` | `1,2,3,4,5` | days of the week (0 Sunday … 6 Saturday) |
| `CLOSED_DATES` | empty | leave days, e.g. `2026-12-24,2026-12-31`. South African public holidays are skipped automatically. |
| `DAYS_AHEAD`, `MIN_NOTICE_HOURS` | `14`, `18` | how far ahead people can book, and the shortest notice |
| `VISITOR_EMAILS` | `off` | `on`, only on Workers Paid (step 8) |

Cancel a booking on `/admin` → **Meetings** → **Cancel**. It frees the time on the site (and in your booking calendar,
with `CAL_API_KEY` set). Tell the visitor yourself.

Company facts (phone number, address and so on) live in `site.json`. Then run `npm run deploy`. A phone number
appears on the contact, terms and PAIA pages as soon as `company.phone` is filled in.

### 8. Optional: Workers Paid (US$5 a month)
**Workers & Pages → Plans → Workers Paid.** Then:
- set `VISITOR_EMAILS` to `on` and deploy. Visitors get a confirmation from accounts@ (bookings come with a calendar
  file). 3,000 emails a month are included.
- **Reply as accounts@ from Gmail:**
  1. In Cloudflare, go to **My Profile → API Tokens → Create token**, with **Email Sending: Send** for the domain.
  2. In Gmail, go to **Settings → Accounts → Send mail as → Add** `accounts@architectedsystems.co.za`. Use SMTP server
     `smtp.mx.cloudflare.net`, port `465` (SSL), user `api_token` and the token as the password.

### 9. The owner's page: `/admin`, behind Access (10 minutes)
`/admin` lists every meeting, call-back, message and pilot sign-up, with counts, **Mark answered**, **Cancel**, **Mark
told** and a CSV of the pilot list per profession. Two locks: Access lets only you reach it, and the Worker checks the
token Access signs on every request (signature, expiry, issuer, audience). Until both settings below are filled in, the
lists answer "not switched on yet".

1. **Zero Trust** (left menu in the dashboard). The first time, choose a team name and the **Free** plan (no card for up
   to 50 people). Your team domain is `<team>.cloudflareaccess.com` (shown in Zero Trust → **Settings**, under the team name).
2. **Access → Applications → Add an application → Self-hosted.**
   - Name `Owner's lists`; session duration `24 hours`.
   - Public hostnames, four rows: `architectedsystems.co.za` path `admin*`; `architectedsystems.co.za` path
     `api/admin/*`; the same two for `www.architectedsystems.co.za`.
   - Login method: **One-time PIN** (a code to your email) is on by default; add Google or GitHub if you like.
3. **Policies → Add a policy:** name `Owner`, action **Allow**, include **Emails** → your inbox address. Save.
4. Open the application again → **Basic information** → copy the **Application Audience (AUD) Tag**.
5. In `wrangler.jsonc`, set `"CF_ACCESS_TEAM_DOMAIN": "<team>.cloudflareaccess.com"` and `"CF_ACCESS_AUD": "<the tag>"`,
   then `npm run deploy`.
6. Open `https://architectedsystems.co.za/admin` in a private window. Access asks for your email, sends a code, and the
   lists open. Someone else's email gets no code.

### 10. Optional: show your real availability from your booking calendar
Leave the visitor on your own site: no outside link on the pages, the same time picker, and the times come from your
calendar instead of `MEETING_TIMES`.

1. In your booking calendar account, make a **15-minute** event (public, no extra required questions). Note your
   **username** and the event's **slug** (the last two parts of its public link: `…/<username>/<slug>`).
2. In `wrangler.jsonc`, set `"CAL_USERNAME"` and `"CAL_EVENT_SLUG"`, then `npm run deploy`.
3. Optional, so **Cancel** on `/admin` cancels in the calendar too: create an API key in the calendar's settings and
   `npx wrangler secret put CAL_API_KEY`.

What changes: the picker shows your calendar's free times (still within `DAYS_AHEAD`, `MIN_NOTICE_HOURS` and
`CLOSED_DATES`); a booking is made in your calendar, which sends the visitor its invitation with the video link; your
`[Meeting]` email says "Booked in your calendar" and has no file. If the calendar can't be reached, the site offers
`MEETING_TIMES`, keeps the booking, and your email carries the invitation file with the reason. The calendar's own
emails to the visitor may carry its branding unless your plan hides it.

## Develop and test
```bash
npm install
python3 build.py --check      # builds public/ and checks links, facts, and that no supplier or stack is named
npm test                      # runs the Worker locally (local D1, stand-in bot check, calendar and Access keys): forms and /admin
npm run dev                   # http://localhost:8787 (forms need .dev.vars with the four secrets; see step 5)
```

## What is kept, and for how long
- Enquiries and bookings: 12 months.
- Pilot list: until the pilot opens and the person has been told, then 12 months. Press **Mark told** on `/admin` when you email them.
- Opt-outs: as a SHA-256 code only.
- Abuse-limit codes: 24 hours.

The hourly job deletes the rest. This matches section 7 of the privacy policy.

Fonts: Manrope, Sora and JetBrains Mono (SIL Open Font License, in `src/assets/fonts`). Icons: Lucide (ISC licence).
