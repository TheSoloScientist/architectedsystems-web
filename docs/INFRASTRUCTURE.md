# Architected Systems: infrastructure, operations and growth plan

What runs `architectedsystems.co.za`, what it can do today, how each project on the site is (or will be) hosted, what
it costs, and when to change it. The setup steps are in `README.md`. The market and page design are in
`docs/MARKET-AND-WEBSITE.md`.

## 1. The projects on the site, and where each one runs

| Project (page) | What it is today | Where it runs | Holds client or patient data? |
| --- | --- | --- | --- |
| The company site (all pages) | 17 pages, five forms, the owner's lists | Cloudflare: Workers static assets, one Worker, D1, Email Sending and Routing, Turnstile, Access | contact details of people who wrote in; no patient or client-of-client data |
| ClinicOps (`/healthcare`, `/products`) | the live product for medical practices | its own VPS and suppliers (ClinicOps `docs/INFRASTRUCTURE.md`); `clinicops.co.za` | yes, in ClinicOps only |
| Financial advisers and brokers (`/advisers`) | a pilot list: no product yet | the site's pilot list (D1) | name, firm, contact, size |
| Attorneys (`/attorneys`) | a pilot list | the same | the same |
| Veterinary practices (`/vets`) | a pilot list | the same | the same |
| Build with us (`/build`) | consulting enquiries | the site's messages (D1) and your inbox | what the visitor writes |
| Partners (`/partners`) | partner enquiries | the same | the same |

**Rule:** nothing is shared between the company site and ClinicOps. No server, database, key or account login. If the site
is attacked or down, ClinicOps is untouched, and the reverse.

## 2. The company site in one picture

```
visitor ──HTTPS──▶ Cloudflare edge
                    ├─ /, /advisers, … (static pages, fonts, icons)   ──▶ Workers static assets (free, unlimited)
                    ├─ /api/slots, /api/enquiry, /api/opt-out        ──▶ Worker ──▶ D1 (enquiries, opt-outs, abuse limit)
                    │                                                         ├─▶ Turnstile check (bot filter)
                    │                                                         ├─▶ booking calendar (optional: times, bookings)
                    │                                                         └─▶ Email Sending ──▶ your inbox ([Meeting], [Pilot] …)
                    └─ /admin, /api/admin/*   ──▶ Access (your email + code) ──▶ Worker (checks Access's signed token) ──▶ D1
accounts@ / privacy@ ──▶ Email Routing ──▶ your inbox
hourly ──▶ Worker cron: retries failed emails, deletes what the privacy policy no longer keeps
```

| Part | If it is down |
| --- | --- |
| Static pages | served from Cloudflare's cache worldwide; practically never down |
| Worker or D1 | forms say "The form couldn't be sent. Please email accounts@…"; pages still load |
| Email Sending | the enquiry is saved; the hourly job retries the email; `/admin` shows it at once |
| Booking calendar | the site offers `MEETING_TIMES` and keeps the booking; your email carries the invitation file and says why |
| Turnstile | forms refuse until it is back (fails closed, so no spam floods in) |
| Access | `/admin` can't be opened; nothing else is affected |

## 3. What the site can do now

| Visitors can | How it reaches you | Where you act |
| --- | --- | --- |
| **Book a 15-minute call**: pick a weekday and time (SAST, holidays and your closed days skipped), then name and email | `[Meeting] Tue 5 Jan at 10:00 · Name, Company`; with a booking calendar set, the booking is already in your calendar and the visitor has its invitation; without one, open the attached `invite.ics`, add a video link and save | `/admin` → Meetings (Cancel frees the time) |
| **Ask for a call-back**: morning, afternoon or as soon as possible | `[Call-back] Morning · Name · 082 …` | `/admin` → Call-backs → Mark answered |
| **Write to us**, with a topic (Products, ClinicOps, Pilot, Build, Partner, Accounts, Media, General) | `[Topic] Name, Company`; **Reply** goes to the visitor | `/admin` → Messages |
| **Make a privacy or PAIA request** | `[Privacy] Reply by <date> · Name` (30 days worked out) | `/admin` → Messages (shows the reply-by date) |
| **Join a pilot** (advisers, attorneys, vets, another profession) | `[Pilot] Attorneys · Name, Firm` | `/admin` → Pilot list: CSV per profession, Mark told |
| **Stop marketing contact** | `[Opt-out] address · ref` | remove them from any list you keep elsewhere; only a one-way code is stored |

What it does **not** do, on purpose:

- **No chat or voice assistant.** A company site for regulated professionals converts on a short call; an assistant
  adds cost, a supplier and a privacy notice for little gain at this stage. ClinicOps shows the assistant where it
  matters.
- **No outside booking link on the pages.** The booking calendar's link would name a supplier on a public page and
  send visitors away from the site. Its username and event go in `wrangler.jsonc` (README step 10) instead, and the
  site's own picker shows your free times. You can still use the public link in your email signature or LinkedIn.
- **No visitor confirmation emails on the free plan.** The on-screen confirmation shows the reference and time; with a
  booking calendar set, the calendar sends the invitation. Workers Paid (US$5 a month) turns on `VISITOR_EMAILS`.

## 4. The lists: how they work

Every form writes one row in `enquiries` (D1) with a reference like `AS-7KQ2MX`, then emails you. `/admin` reads the
same rows.

| List | Lifecycle | Kept |
| --- | --- | --- |
| Meetings | `booked` → held (time passed) or `cancelled` (on `/admin`; frees the time; cancels in the calendar with `CAL_API_KEY`) | 12 months |
| Call-backs | `new` → `answered` | 12 months |
| Messages (incl. privacy) | `new` → `answered`; privacy rows show the reply-by date | 12 months |
| Pilot list | joined → **Mark told** when you email them that their pilot opens (sets `notified_at`) | until told, then 12 months |
| Opt-outs | a SHA-256 code of the address; checked before anything is sent | until you delete it |

**Running a pilot from the list:** download the profession's CSV, email those who ticked "news" (column `news`) with
the pilot's start and a booking link, press **Mark told** on each, and book their calls through the site so they land in
Meetings.

The tiles at the top count what needs you: meetings coming up, call-backs to make, messages and privacy requests open,
pilot sign-ups and opt-outs.

## 5. Security

| Risk | Control |
| --- | --- |
| Someone opens your lists | Access in front of `/admin*` and `/api/admin/*` (only your email gets a code), and the Worker checks Access's signed token itself: signature against your team's keys, expiry, issuer and audience. Without the two settings the lists stay closed (503). |
| Spam or programs sending forms | Turnstile; a hidden field; 6 forms an hour per address (only a salted code of the address is kept) |
| Visitors pasting ID or card numbers | refused before saving: any run of 13 to 19 digits that passes the Luhn check (SA ID and card numbers both do) |
| Script injection | strict Content-Security-Policy (`self` and the bot check only); no third-party scripts, fonts or trackers |
| Search engines indexing the lists | `noindex` header and meta tag, `Disallow: /admin` in robots.txt |
| A spreadsheet formula in a name (CSV injection) | cells starting with `= + - @` are prefixed with `'` in the pilot CSV |
| Secrets in the repository | none: `OWNER_INBOX`, `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET`, `RATE_SALT`, `CAL_API_KEY` are Worker secrets |

## 6. Deploying (pushing it up)

Two ways; use one.

1. **From your computer:** `npm install`, `npx wrangler login`, then `npm run deploy` (runs `build.py --check`, then
   `wrangler deploy`). First time only: the D1 schema and the four secrets (README step 5).
2. **On every merge to `main`:** **Workers & Pages → architectedsystems-web → Settings → Builds → Connect** the GitHub
   repository; build command `python3 build.py --check`, deploy command `npx wrangler deploy`. Work on a branch and
   merge the pull request; Cloudflare builds and deploys within a minute or two.

**A schema change on a live site** (this release adds `cal_uid`): run once after merging:

```bash
npx wrangler d1 execute architectedsystems-web --remote --command "alter table enquiries add column cal_uid text"
```

On a first deploy, `worker/schema.sql` already has it; skip this.

**Roll back:** **Workers & Pages → architectedsystems-web → Deployments → (previous) → Rollback**, or
`npx wrangler rollback`.

## 7. Costs and stages

| Stage | When | What | Per month |
| --- | --- | --- | --- |
| 1. Now | up to about 3,000 visitors a day | Workers free (100,000 `/api` requests a day), D1 free (5 GB), Email Sending to your own address, Email Routing, Turnstile, Access (up to 50 people) | **R0** (domain about R20) |
| 2. Visitors get emails | when you want visitor confirmations or to reply as accounts@ from Gmail | Workers Paid: 3,000 emails included, higher limits | about R90 (US$5) |
| 3. A pilot starts | the first pilot profession has 5 or more firms ready | the pilot product gets its own home, as in section 8 | per section 8 |

The booking calendar's free plan covers one person's calls; a paid plan matters only to hide its branding in the
invitation emails or to add a team.

## 8. When a pilot becomes a product

Each profession on the site gets its own system, built from the ClinicOps pattern, never inside the company site and
never in the ClinicOps database.

| Decision | Recommendation | Reason |
| --- | --- | --- |
| Hosting | its own server and database, from ClinicOps's install (`infra/adopt`), on the same kind of South African VPS | data stays in South Africa; one profession's incident can't reach another's records |
| Domain | its own product domain, linked from the company site's profession page | the regulator and the client see one product with its own terms |
| Shared parts | the code (forked per profession), the voice and messaging suppliers under separate accounts | separate accounts keep billing, keys and data processing agreements apart |
| Regulator-specific rules | advisers: FAIS record-keeping (FSCA); attorneys: client confidentiality and trust-account separation (Legal Practice Council); vets: SAVC rules on records | each changes what is recorded and for how long, so it is decided before the first pilot firm signs |
| Cost at pilot start | about R700 a month fixed, the same as ClinicOps stage 1 | the same server size and numbers carry the first 20 firms |

Until then, the pilot list is the whole system for those pages: no data about the firms' own clients is collected.

## 9. Where to change things

| To change | Edit | Then |
| --- | --- | --- |
| Page words | `src/pages/*.html` | `npm run deploy` (or merge) |
| Company facts (phone, address, reg. number) | `site.json` | the same |
| Call times, days, closed dates, notice, how far ahead | `wrangler.jsonc` vars | the same |
| Use your booking calendar's availability | `CAL_USERNAME`, `CAL_EVENT_SLUG` in `wrangler.jsonc`; optional `CAL_API_KEY` secret | the same |
| Who can open `/admin` | Zero Trust → Access → Applications → Owner's lists → Policies | nothing to deploy |
| The owner's inbox | `npx wrangler secret put OWNER_INBOX`, and Email Routing's destination | nothing to deploy |
| Words that must never appear on public pages | `BANNED` in `build.py` | `python3 build.py --check` |
