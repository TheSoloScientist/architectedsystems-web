# Architected Systems: market research and website proposal

**v2 (23 Dec 2026): built, tested and approved.** The site is this repository. Read `PROPOSAL.md` first, then
`README.md` to deploy. Screenshots are in `docs/screens/`.

**Approved 23 December 2026:** the designs and the research, with every decision as recommended (AS1–AS7 below).

**Brand mark, decided 23 Dec 2026 (AS6):** the copper "A" on a navy rounded tile is the Architected Systems logo and
favicon from now on. It replaces the earlier teal corner-brackets-and-nodes mark.

Why:
- **It stays legible at 16 and 32 px.** The bracket-and-node mark's thin lines disappear at tab size, especially on dark
  tabs.
- **It can't be confused with ClinicOps.** The old mark used the same teal as ClinicOps.
- **It carries its own tile,** so it reads on light and dark.
- **It scales across products.** The same tile and letterform can become one product mark per profession, each in its
  own colour: ClinicOps teal, and later the advisers, attorneys and vets products. The copper "A" stays the parent's.
- **The node motif can live on** as a background graphic on pages and decks, not as the favicon.

The site already uses this mark (`favicon.svg`, `.ico`, `apple-touch-icon.png`, 512 px).

- **Design.** The pages follow the current ClinicOps page system:
  - navy hero;
  - Sora headings, Manrope text and mono eyebrows;
  - cards, steps, answers and a dark band before the footer;
  - the same pop-ups and footer.

  Architected Systems uses a copper accent, and ClinicOps keeps its teal.
- **Pages (17 plus a 404):** `/`, `/products`, `/healthcare`, `/advisers`, `/attorneys`, `/vets`, `/how-it-works`,
  `/build`, `/trust`, `/partners`, `/about`, `/contact`, `/privacy`, `/paia`, `/terms`, `/cookies`, `/opt-out`.
- **Pilots have no product names yet:** "Financial advisers", "Attorneys" and "Veterinary practices" until CIPC and
  trade-mark searches clear a name. No prices are published.
- **Pop-ups:**
  - a phone bar;
  - "Not convinced yet?" at 33%, 60% and 85% of the page, with four questions per page that each open a booking;
  - "Is your profession next?" after 40 seconds or at 60%, opening the pilot form.

  The legal and opt-out pages have none.
- **Onboarding.** There are four ways in:
  1. Book a 15-minute call: real open slots, SAST, working days, public holidays skipped, never double-booked, with a
     calendar file for the visitor.
  2. Call me back.
  3. Write to us: nine topics.
  4. Join a pilot.

  The recommended client onboarding: 15-minute call → audit in week 1 → set up and approve in week 2 → live from
  week 3.
- **Emails with topics.** Each form reaches the owner's inbox with a tagged subject, and Reply goes straight to the
  visitor:
  - `[Meeting]`, with an invite.ics attached;
  - `[Call-back]`;
  - `[Products]`, `[ClinicOps]`, `[Pilot]`, `[Build]`, `[Partner]`, `[Accounts]`, `[Media]` and `[General]`;
  - `[Privacy] Reply by <date>`, with the 30-day deadline;
  - `[Opt-out]`.
- **All on Cloudflare's free plan (R0 a month).** Pages are Workers static assets. One Worker answers `/api`. Forms are
  stored in D1, Turnstile checks for bots, and Email Routing forwards accounts@ and privacy@. Owner notifications go
  through Email Sending to the owner's verified address. An hourly job retries email and deletes old data.

  The free plan doesn't send confirmations to visitors or let the owner reply *as* accounts@. Both need Workers Paid
  (US$5 a month): one setting, plus Gmail "send as" through Cloudflare SMTP.
- **Compliance built in:**
  - ECTA s43 supplier information, with registration **2026/210118/07** and the same address as ClinicOps (Frieda
    Street, Centurion, Gauteng, 0157);
  - the phone shows "on request to accounts@" until one is set in `site.json`;
  - a PAIA s51 manual;
  - a POPIA privacy policy: provider types by country, s72 transfers, retention, s22, rights and the Regulator;
  - s69: a separate news consent box, and an opt-out page that keeps only a SHA-256 of the address;
  - ID and card numbers are refused in messages;
  - abuse limits, security headers, and no stack or supplier names on any page (checked on every build).

  The owner's legal name appears only on terms, PAIA and privacy.
- **Form data is outside South Africa (D1), and the privacy policy says so.** This changes the 21 December plan, which
  relayed forms to the SA server. Product records stay in South Africa.
- **Footer alignment:**
  - the Architected Systems footer reads "… Reg. 2026/210118/07 · Makers of ClinicOps", with a link to ClinicOps;
  - the ClinicOps footer's "Built and powered by Architected Systems" links to architectedsystems.co.za once this site is
    live (AS5: a small ClinicOps build).
- **Checks passed (23 Dec 2026, again before pushing):**
  - the build check (links, facts, banned names, unfilled values);
  - 13 Worker tests;
  - screenshots in light, dark, desktop and phone;
  - every page fits 390px.

**Decisions (v2), approved 23 Dec 2026:**
- **AS1:** positioning and pages, as designed.
- **AS2:** offer "Build with us" now.
- **AS3:** form data in D1 (disclosed).
- **AS4:** start on the free plan; Workers Paid when enquiries start.
- **AS5:** the ClinicOps footer link, once this site is live.
- **AS6:** the copper "A" mark (above).
- **AS7:** replace the live site (`/compliance.html` → `/trust`).

---

## v1 (21 Dec 2026)

Full write-up (editable doc): https://claude.ai/artifact/Mcd5pDQ66ZmmXJXkxC4KcG
Page designs (canvas): https://claude.ai/artifact/3AA9o5b63kHzwiu1xgjFzW

### Recommendation
- **Positioning:** "Automated front offices for South Africa's regulated professions". ClinicOps is product 1, and every
  later product reuses its engine (answer, book, confirm on WhatsApp, record, report) with an industry profile.
- **Build order:**
  1. A ClinicOps edition for vets (mostly wording).
  2. AdviserOps for FSPs and brokers, once ClinicOps reaches stage 2. There are 12,900 authorised FSPs; FAIS s18 asks
     for records kept 5 years; Joint Standard 2 of 2024 has been in force since 1 Jun 2025.
  3. CounselOps for small law firms: 6,969 sole practitioners plus 2,241 firms of 2 to 9 attorneys, all FICA
     accountable institutions.

  Estate agents, debt counsellors (1,753) and tax practitioners only on demand.
- **Pricing proposal:**
  - R1,850 7-day audit;
  - AdviserOps and CounselOps at R9,500 (600 minutes) and R16,500 (1,100 minutes) per 28 days.

  That is R1,000 above ClinicOps, covering 5-year recordings and a complaints register. Margin stays above 85%.
- Working names need a CIPC name and trade mark search first.

### South Africa lock (v1)
- Store all data on the South African server. Website forms relay through a Cloudflare Pages Function, which keeps
  nothing at the edge. *(v2 changes this for website forms: see above.)*
- Product, admin and staging sit behind Cloudflare Access plus a WAF rule allowing only `ip.src.country eq "ZA"`.
  Public pages stay open worldwide.
- Drop "all data remains on sovereign soil". Instead: "Stored in South Africa. Where a service we rely on processes
  information abroad, a written agreement protects it as POPIA requires" (s72).

### Fixes to the current live site
- Remove supplier names.
- Remove unsupported claims ("100% POPI Act-aligned", "12+ frameworks mapped").
- Publish a privacy notice, the PAIA manual, the registration number, the address and the information officer.
- Fix the mobile menu.
