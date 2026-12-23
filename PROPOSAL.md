# Architected Systems website: design proposal (v2, 23 December 2026)

This replaces the 21 December page designs. The pages now use the current ClinicOps pages as their pattern:
- the navy hero;
- Sora headings, Manrope text and mono eyebrows;
- the same cards, steps, answers and dark band before the footer;
- the same pop-ups and the same footer layout.

Architected Systems gets its own copper accent, and ClinicOps keeps its teal wherever it appears. The site is built,
tested and ready to deploy. `README.md` has the setup steps.

## 1. The pages (17, plus a not-found page)

| Page | What it's for | Main action |
| --- | --- | --- |
| `/` | Positioning: compliant, automated front offices for regulated professions; ClinicOps first | Book a call |
| `/products` | ClinicOps (live) and three pilots, and the five jobs every product shares | Book, or join a pilot |
| `/healthcare` | ClinicOps and Architected Systems: who does what, matching the ClinicOps supplier notice | Visit ClinicOps |
| `/advisers`, `/attorneys`, `/vets` | The rules each profession works under, how the product meets them, and how a pilot runs | Join the pilot list |
| `/how-it-works` | One call from start to finish, what always goes to a person, and the recommended onboarding | Book a call |
| `/build` | Build with us: discovery call → blueprint → build and pilot → run | Book a discovery call |
| `/trust` | Six commitments, and POPIA condition by condition. The technical detail is "on request, under NDA". | Ask for the compliance pack |
| `/partners` | Bureaus, IT providers, consultants, associations | Book a partner briefing |
| `/about` | What we believe, company details, ClinicOps | Book a call |
| `/contact` | Four ways to reach us, nine topics, two role addresses | Any |
| `/privacy`, `/paia`, `/terms`, `/cookies`, `/opt-out` | Compliance pages (section 3) | — |

**No names for products that don't exist yet.** The pilots are "Financial advisers", "Attorneys" and "Veterinary
practices" until CIPC and trade-mark searches clear a name. Their prices aren't published.

## 2. Getting meetings: pop-ups and onboarding

**Pop-ups (on every page except the legal pages and opt-out, as on ClinicOps):**

| Pop-up | When it shows | What it does |
| --- | --- | --- |
| Phone bar | after the first screen | "A real person, 15 minutes" → booking |
| Not convinced yet? | at 33%, 60% and 85% of the page | Four questions for that page. Each opens a booking with the question as its topic. |
| Is your profession next? | after 40 seconds, or at 60% of the page | Profession chips → the pilot form |

Once closed, a pop-up stays closed on that page.

**Four ways in, each in its own window:**
1. **Book a 15-minute call.** The visitor picks a day and time from the open slots (working days, SAST, public holidays
   skipped, no double-booking), then adds their details. They get a reference and an "Add to my calendar" file.
2. **Call me back.** Phone number and a good time.
3. **Write to us.** Nine topics, each with its own subject tag. A privacy request shows the 30-day rule.
4. **Join a pilot.** Profession, firm and size. One email when the pilot opens.

**Recommended onboarding (from `/how-it-works`):**
1. 15-minute call (free).
2. Audit in week 1.
3. Set up and approve in week 2.
4. Live from week 3.

## 3. Compliance built in

| What | How |
| --- | --- |
| ECTA s43 | Terms page has name, status, registration 2026/210118/07, CIPC, director, address, email and website |
| Phone (ECTA asks for one) | "On request to accounts@" until you add a number to `site.json`; then it shows everywhere |
| PAIA s51 manual | Its own page: Information Officer, records, how to request, Form 2, 30 days |
| POPIA | Privacy policy covering purposes and lawful basis, kinds of provider by country (no names), s72 transfers, retention, s22 breaches, rights, Regulator details |
| s69 direct marketing | A separate, unticked "news" box. The opt-out page keeps only a code of the address. Ticking "news" later is fresh consent. |
| No sensitive numbers | Forms say so. The Worker refuses a message containing an ID or card number. |
| Abuse | Bot check, a hidden field, 6 forms an hour per address (kept as a salted code for 24 hours) |
| Retention | Hourly job deletes what the policy says isn't kept |
| Your legal name | Only on terms, PAIA and privacy (as the law asks). The build checks this. |
| No stack or supplier names | Checked on every build: no supplier, tool or channel name on any page |
| Cookies | None for tracking, so no banner. The cookie page lists what is stored. |
| Security headers | CSP, HSTS, no framing, no referrer leaks |

## 4. All of it free on Cloudflare

Pages, forms, booking, database, bot check, accounts@ and privacy@ forwarding and the topic emails all run on the free
plan: **R0 a month**.

The free plan can't do two things:
- send a confirmation email to the visitor (they get the on-screen confirmation and calendar file instead);
- let you reply *as* accounts@ (you reply from your own inbox).

Both arrive with Workers Paid at US$5 a month (about R90). It's one setting, `VISITOR_EMAILS=on`, plus a Gmail "send as"
(README step 8). I recommend switching when the first real enquiries arrive.

**Where form data sits:** in the site's database on Cloudflare, outside South Africa. The privacy policy says so
(s72). Our products' client records stay in South Africa. This changes the 21 December plan, which relayed forms to
the South African server. That plan tied the website to the ClinicOps server, and this one keeps the two independent at
no cost.

## 5. The footer, aligned with ClinicOps

- **Architected Systems footer:** "© 2026 Architected Systems (Pty) Ltd · Reg. 2026/210118/07 · Makers of ClinicOps",
  with ClinicOps linked, and the first product link "ClinicOps, for medical practices ↗".
- **ClinicOps footer (small ClinicOps build, once this site is live):** "Built and powered by Architected Systems"
  becomes a link to architectedsystems.co.za.

## 6. Decisions

**Approved 23 December 2026: all as recommended**, with the copper "A" mark as logo and favicon (AS6). AS5 is a
small ClinicOps build, done once this site is live on the domain.

| # | Decision | Recommended |
| --- | --- | --- |
| **AS1** | Positioning and the 17 pages as designed | Yes |
| **AS2** | Offer "Build with us" now | Yes (it can be hidden by removing one page and two links) |
| **AS3** | Form data in Cloudflare's database (disclosed), not relayed to the SA server | Yes |
| **AS4** | Start on the free plan; Workers Paid when enquiries start | Yes |
| **AS5** | ClinicOps footer links to architectedsystems.co.za once this site is live | Yes |
| **AS6** | The new "A" mark as logo and favicon | Yes, unless you send the current favicon file. I couldn't fetch it: the GitHub repo is empty and the live site can't be reached from here. Send it and I will switch the logo and favicon to it. |
| **AS7** | Replace the live site on the domain (old `/compliance.html` redirects to `/trust`) | Yes |

## 7. What's checked

- `python3 build.py --check` passes. It checks every page for links and files, company facts, no supplier or stack
  names, unfilled values, and the owner's name only where the law asks.
- `npm test` passes 13 tests against the Worker run locally (local database, stand-in bot check):
  - holidays;
  - ID and card numbers;
  - slots in SAST;
  - pages and 404;
  - booking once and never twice;
  - topics;
  - call-back and pilot rules;
  - consent;
  - bot check;
  - hidden field;
  - the hourly limit;
  - opt-out keeps only a code;
  - every owner email sent with its topic.
- Screenshots (`docs/screens/`) in light and dark, desktop and phone. Every page fits a 390px phone.
