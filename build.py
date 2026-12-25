#!/usr/bin/env python3
"""Builds the Architected Systems website into public/: each page in src/pages is wrapped in the shared header, hero,
footer, pop-ups and forms, with the company's facts from site.json. Standard library only.

    python3 build.py            # build public/
    python3 build.py --check    # build, then check links, facts and wording (exit 1 on a problem)
"""
import html
import json
import re
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
SRC, OUT = ROOT / "src", ROOT / "public"
SITE = json.loads((ROOT / "site.json").read_text())
C = SITE["company"]
ICONS = json.loads((SRC / "icons.json").read_text())
ORIGIN = f"https://{C['website']}"

NAV = [("/products", "Products"), ("/how-it-works", "How it works"), ("/build", "Build with us"), ("/trust", "Trust"),
       ("/about", "About"), ("/contact", "Contact")]
FOOTER = [
    ("Products", [(C["clinicops"], "ClinicOps, for medical practices ↗"), ("/healthcare", "ClinicOps and Architected Systems"),
                  ("/advisers", "Financial advisers"), ("/attorneys", "Attorneys"), ("/vets", "Veterinary practices"), ("/products", "All products")]),
    ("Company", [("/how-it-works", "How it works"), ("/build", "Build with us"), ("/partners", "Partners"), ("/about", "About"), ("/contact", "Contact")]),
    ("Trust", [("/trust", "Security and compliance"), ("/privacy", "Privacy policy"), ("/paia", "PAIA manual"), ("/cookies", "Cookies")]),
    ("Legal", [("/terms", "Terms and supplier information"), ("/opt-out", "Stop marketing contact"),
               (f"mailto:{C['accounts']}", C["accounts"]), (f"mailto:{C['privacy']}", C["privacy"])]),
]
TOPICS = [("meeting", "A meeting", "Meeting"), ("products", "Our products", "Products"), ("clinicops", "ClinicOps for my practice", "ClinicOps"),
          ("pilot", "A pilot for my profession", "Pilot"), ("build", "Build with us", "Build"), ("partners", "Partnerships", "Partner"),
          ("accounts", "Accounts and invoices", "Accounts"), ("privacy", "A privacy or PAIA request", "Privacy"), ("media", "Media", "Media"),
          ("other", "Something else", "General")]
PROFESSIONS = [("advisers", "Financial advice or broking"), ("attorneys", "An attorneys' firm"), ("vets", "A veterinary practice"),
               ("other", "Another regulated profession")]


def icon(name, cls="icon"):
    return f'<svg class="{cls}" viewBox="0 0 24 24" aria-hidden="true">{ICONS[name]}</svg>'


def phone_line():
    if C["phone"]:
        tel = re.sub(r"[^\d+]", "", C["phone"])
        tel = "+27" + tel[1:] if tel.startswith("0") else tel
        return f'<a href="tel:{tel}">{html.escape(C["phone"])}</a>'
    return f'On request to <a href="mailto:{C["accounts"]}">{C["accounts"]}</a>'


def fill(text):
    def rep(m):
        k = m.group(1).strip()
        if k.startswith("icon:"):
            return icon(k[5:])
        if k == "phoneLine":
            return phone_line()
        obj = SITE
        for part in k.split("."):
            obj = obj[part]
        return html.escape(str(obj))
    return re.sub(r"\{\{([^}]+)\}\}", rep, text)


def href(h):
    return h


BRAND = (f'<svg class="brand-mark" viewBox="0 0 64 64" aria-hidden="true"><defs><linearGradient id="bm" x1="0" y1="0" x2="1" y2="1">'
         '<stop offset="0" stop-color="#EBA984"/><stop offset="1" stop-color="#C0653A"/></linearGradient></defs>'
         '<rect width="64" height="64" rx="14" fill="#0F172A"/><rect x="1" y="1" width="62" height="62" rx="13" fill="none" stroke="#fff" stroke-opacity=".16" stroke-width="2"/>'
         '<path d="M18 48 32 15l14 33" fill="none" stroke="url(#bm)" stroke-width="6.5" stroke-linecap="round" stroke-linejoin="round"/>'
         '<path d="M23.5 36.5h17" stroke="#F8FAFC" stroke-width="5" stroke-linecap="round"/></svg>')


def header(path):
    nav = "".join(f'<a href="{h}"{" aria-current=page" if path == h else ""}>{l}</a>' for h, l in NAV)
    mob = "".join(f'<a href="{h}">{l}</a>' for h, l in NAV)
    return f"""<header class="site-header"><div class="wrap bar">
<a class="brand" href="/" aria-label="{C['short']}, home">{BRAND}<span>{C['short']}</span></a>
<nav class="nav" aria-label="Main">{nav}</nav>
<div class="header-actions">
<button type="button" class="icon-btn" data-theme-toggle aria-label="Switch to dark theme">{icon('moon', 'icon theme-moon')}{icon('sun', 'icon theme-sun')}</button>
<button type="button" class="btn btn-primary header-cta" data-book>{icon('calendar')} Book a 15-minute call</button>
<button type="button" class="icon-btn menu-btn" data-menu aria-expanded="false" aria-controls="mobile-nav" aria-label="Menu">{icon('menu')}</button>
</div></div>
<nav id="mobile-nav" class="mobile-nav" aria-label="Main">{mob}<button type="button" class="btn btn-primary" data-book>{icon('calendar')} Book a 15-minute call</button></nav>
</header>"""


def hero(m, path):
    crumb = "" if path == "/" else f'<nav class="crumb" aria-label="Breadcrumb"><a href="/">Home</a>{icon("chevron")}<span aria-current="page">{m["crumb"]}</span></nav>'
    actions = f'<div class="actions">{fill(m["actions"])}</div>' if m.get("actions") else ""
    fine = ('<p class="fine">' + "".join(f"<span>{icon('check')}{html.escape(x)}</span>" for x in m["fine"]) + "</p>") if m.get("fine") else ""
    meta = f'<p class="meta-line">{fill(m["metaLine"])}</p>' if m.get("metaLine") else ""
    aside = f'<div class="fade-up delay">{fill(m["aside"])}</div>' if m.get("aside") else ""
    return f"""<section class="hero">{header(path)}
<div class="wrap hero-inner{' has-aside' if aside else ''}"><div class="fade-up">{crumb}
<span class="pill">{icon(m.get('icon', 'layers'))} {m['eyebrow']}</span>
<h1>{m['h1']}</h1><p class="lead">{fill(m['lead'])}</p>{actions}{fine}{meta}</div>{aside}</div></section>"""


def cta(m):
    c = m.get("cta", {})
    if c is False:
        return ""
    title = c.get("title", "Fifteen minutes, and you'll know if this fits.")
    body = c.get("body", "A real person, by video or phone. Tell us how your office runs today; we'll tell you plainly what we would automate and what we wouldn't.")
    second = c.get("second", f'<button type="button" class="btn btn-glass btn-lg" data-ways>{icon("message")} Other ways to reach us</button>')
    return f"""<section class="cta-band"><div class="wrap"><div class="inner"><div><h2>{title}</h2><p>{fill(body)}</p></div>
<div class="actions"><button type="button" class="btn btn-primary btn-lg" data-book="{html.escape(m.get('reason', ''))}">{icon('calendar')} Book a 15-minute call</button>{fill(second)}</div></div></div></section>"""


def footer():
    cols = "".join(f'<div><h2>{t}</h2><ul>' + "".join(
        f'<li><a href="{h}"{" rel=noopener" if h.startswith("http") else ""}>{html.escape(l)}</a></li>' for h, l in links) + "</ul></div>" for t, links in FOOTER)
    return f"""<footer class="site-footer"><div class="wrap">
<nav aria-label="Website"><div class="about"><a class="brand" href="/">{BRAND}<span>{C['short']}</span></a>
<p>Compliant, automated front offices for South Africa's regulated professions. Makers of ClinicOps.</p></div>{cols}</nav>
<div class="legal-line"><p>© 2026 {C['name']} · Reg. {C['regNo']} · Makers of <a href="{C['clinicops']}" rel="noopener">ClinicOps</a></p>
<p class="made">Built in South Africa, for South Africa</p></div></div></footer>"""


def field(name, label, kind="text", req=True, auto="", hint="", extra=""):
    r = " required" if req else ""
    a = f' autocomplete="{auto}"' if auto else ""
    h = f" <small>{hint}</small>" if hint else ""
    if kind == "textarea":
        return f'<label class="f">{label}{h}<textarea class="in" name="{name}" maxlength="2000"{r}{extra}></textarea></label>'
    return f'<label class="f">{label}{h}<input class="in" name="{name}" type="{kind}" maxlength="200"{a}{r}{extra}></label>'


CONSENT = ('<label class="check"><input type="checkbox" name="consent" required> <span>Use these details to answer me, as the '
           '<a href="/privacy" target="_blank">privacy policy</a> explains.</span></label>')
UPDATES = ('<label class="check" data-updates><input type="checkbox" name="updates"> <span>Also send me occasional news about new '
           'products. Optional; stop any time.</span></label>')
HONEYPOT = '<div class="hp" aria-hidden="true"><label>Leave this empty <input name="website" tabindex="-1" autocomplete="off"></label></div>'
TOPIC_TAG = f'<p class="topic">{icon("info")} <span data-topic-label></span></p>'
NO_ID = "We never ask for ID, account or card numbers."


def ok_step(title, body, extra=""):
    return f"""<div class="ok ok-step hidden" aria-live="polite"><span class="big">{icon('check')}</span><h3 tabindex="-1">{title}</h3><p>{body}</p>
<p>Reference <b data-ref></b></p><div class="btns">{extra}<button type="button" class="btn btn-outline" data-close>Close</button></div></div>"""


def dialogs():
    topics = "".join(f'<option value="{k}">{l}</option>' for k, l, _ in TOPICS)
    profs = "".join(f'<option value="{k}">{l}</option>' for k, l in PROFESSIONS)
    x = f'<button type="button" class="icon-x x" data-close aria-label="Close">{icon("x")}</button>'
    return f"""
<dialog id="dlg-book" aria-labelledby="book-t"><div class="dlg">{x}
<h2 id="book-t">Book a 15-minute call</h2><p class="sub">A real person, by video or phone. Pick a time that suits you.</p>
<form data-kind="meeting" data-default="A 15-minute call" novalidate>{TOPIC_TAG}
<div class="dlg-step" data-step="1"><div class="days" role="group" aria-label="Day"></div><div class="times" role="group" aria-label="Time"></div>
<p class="tz" data-slot-status aria-live="polite"></p><p class="tz">All times are South African time (SAST).</p>
<div class="form-foot"><button type="button" class="link" data-callback>Rather call me back</button><button type="button" class="btn btn-solid" data-next disabled>Next {icon('arrow')}</button></div></div>
<div class="dlg-step hidden" data-step="2"><p class="topic">{icon('clock')} <span data-when></span></p>
<div class="row two">{field('name', 'Your name', auto='name')}{field('email', 'Work email', 'email', auto='email')}</div>
<div class="row two">{field('company', 'Practice or company', auto='organization')}{field('phone', 'Phone', 'tel', req=False, auto='tel', hint='optional, for a phone call')}</div>
<div class="row">{field('message', 'What would you like to cover?', 'textarea', req=False, hint='optional')}</div>{HONEYPOT}{CONSENT}{UPDATES}
<div class="cf-turnstile"></div><p class="err hidden" role="alert"></p>
<div class="form-foot"><button type="button" class="link" data-back>← Change the time</button><button type="submit" class="btn btn-primary">{icon('calendar')} Book it</button></div></div>
</form>{ok_step('Booked', 'Your call is on <b data-ok-when></b> (SAST). The video link comes by email from ' + C['accounts'] + ' before the call.', '<a class="btn btn-solid" data-ics download="architected-systems-call.ics" href="#">' + icon('calendar') + ' Add to my calendar</a>')}
</div></dialog>

<dialog id="dlg-callback" aria-labelledby="cb-t"><div class="dlg">{x}
<h2 id="cb-t">Call me back</h2><p class="sub">Leave your number and a good time. We call on working days, 08:00 to 17:00.</p>
<form data-kind="callback" data-default="Call me back" novalidate>{TOPIC_TAG}
<div class="row two">{field('name', 'Your name', auto='name')}{field('phone', 'Phone', 'tel', auto='tel')}</div>
<div class="row two">{field('company', 'Practice or company', auto='organization')}<label class="f">When suits you<select class="in" name="when" required><option value="As soon as possible">As soon as possible</option><option value="Morning (08:00–12:00)">Morning (08:00–12:00)</option><option value="Afternoon (12:00–17:00)">Afternoon (12:00–17:00)</option></select></label></div>
<div class="row">{field('email', 'Email', 'email', req=False, auto='email', hint='optional, for a written follow-up')}</div>{HONEYPOT}{CONSENT}
<div class="cf-turnstile"></div><p class="err hidden" role="alert"></p>
<div class="form-foot"><small>{NO_ID}</small><button type="submit" class="btn btn-primary">{icon('phone')} Call me back</button></div>
</form>{ok_step('We will call you', 'Expect a call from a South African number at the time you chose, on the next working day at the latest.')}
</div></dialog>

<dialog id="dlg-contact" aria-labelledby="ct-t"><div class="dlg">{x}
<h2 id="ct-t">Write to us</h2><p class="sub">Choose a topic so your message reaches the right desk. We answer within one working day.</p>
<form data-kind="message" novalidate>
<div class="row"><label class="f">Topic<select class="in" name="topic" required>{topics}</select></label></div>
<p class="callout hidden" data-privacy-note>{icon('shield')} <span>A privacy or PAIA request is answered within 30 days, as the law requires. Say which information it's about; we may ask you to confirm who you are before we share anything.</span></p>
<div class="row two">{field('name', 'Your name', auto='name')}{field('email', 'Email', 'email', auto='email')}</div>
<div class="row">{field('company', 'Practice or company', req=False, auto='organization', hint='optional')}</div>
<div class="row">{field('message', 'Your message', 'textarea')}</div>{HONEYPOT}{CONSENT}{UPDATES}
<div class="cf-turnstile"></div><p class="err hidden" role="alert"></p>
<div class="form-foot"><small>{NO_ID}</small><button type="submit" class="btn btn-primary">{icon('mail')} Send</button></div>
</form>{ok_step('Message sent', 'It has reached our team with its topic. You will hear back by email within one working day.')}
</div></dialog>

<dialog id="dlg-pilot" aria-labelledby="pl-t"><div class="dlg">{x}
<h2 id="pl-t">Join a pilot</h2><p class="sub">Pilots start with a few firms in each profession. We tell you when yours opens, and nothing else.</p>
<form data-kind="pilot" data-default="Pilot list" novalidate>
<div class="row"><label class="f">Your profession<select class="in" name="profession" required>{profs}</select></label></div>
<div class="row two">{field('name', 'Your name', auto='name')}{field('email', 'Work email', 'email', auto='email')}</div>
<div class="row two">{field('company', 'Firm or practice', auto='organization')}{field('size', 'People in the office', 'number', req=False, hint='optional', extra=' min="1" max="5000" inputmode="numeric"')}</div>
<div class="row">{field('message', 'What takes up most of your front office?', 'textarea', req=False, hint='optional')}</div>{HONEYPOT}{CONSENT}
<div class="cf-turnstile"></div><p class="err hidden" role="alert"></p>
<div class="form-foot"><small>One email when your pilot opens.</small><button type="submit" class="btn btn-primary">{icon('sparkles')} Join the pilot list</button></div>
</form>{ok_step('You are on the list', 'We will email you once, when the pilot for your profession opens.')}
</div></dialog>

<dialog id="dlg-ways" aria-labelledby="wy-t"><div class="dlg">{x}
<h2 id="wy-t">How would you like to talk?</h2><p class="sub">Every way reaches a person at Architected Systems.</p>
<div class="ways">
<button type="button" class="way" data-book><span class="ibox">{icon('calendar')}</span><span><b>Book a 15-minute call</b><small>Pick a time; video or phone</small></span>{icon('chevron')}</button>
<button type="button" class="way" data-callback><span class="ibox">{icon('phone')}</span><span><b>Call me back</b><small>Leave a number and a good time</small></span>{icon('chevron')}</button>
<button type="button" class="way" data-contact="other"><span class="ibox">{icon('mail')}</span><span><b>Write to us</b><small>Choose a topic; answered within one working day</small></span>{icon('chevron')}</button>
<button type="button" class="way" data-pilot><span class="ibox">{icon('sparkles')}</span><span><b>Join a pilot</b><small>For advisers, attorneys and vets</small></span>{icon('chevron')}</button>
</div></div></dialog>"""


def popups(m):
    reason = html.escape(m.get("reason", ""))
    qs = m.get("questions", [])
    chips = "".join(f'<button type="button" class="chip" data-book="{reason}: {html.escape(q)}">{html.escape(q)}</button>' for q in qs)
    prof = "" if m.get("noProfession") else f"""<aside id="prompt-prof" class="prompt" aria-label="Is your profession next?">
<button type="button" class="icon-x x" data-dismiss aria-label="Close">{icon('x')}</button><h2>Is your profession next?</h2>
<p>We are opening pilots for regulated offices that miss calls and chase paperwork.</p>
<div class="chips"><button type="button" class="chip" data-pilot="advisers">Financial advice</button><button type="button" class="chip" data-pilot="attorneys">Attorneys</button>
<button type="button" class="chip" data-pilot="vets">Veterinary</button><button type="button" class="chip" data-pilot="other">Something else</button></div></aside>"""
    return f"""<div id="sticky-bar" class="sticky-bar" role="region" aria-label="Talk to us">
<p>{m.get('sticky', 'Questions about this? <b>A real person, 15 minutes</b>, by video or phone.')}</p>
<button type="button" class="btn btn-primary btn-sm" data-book="{reason}: phone bar">{icon('calendar')} Book a 15-minute call</button>
<button type="button" class="icon-x close" data-dismiss aria-label="Hide this bar">{icon('x')}</button></div>
<aside id="prompt-nc" class="prompt" aria-label="Not convinced yet?">
<button type="button" class="icon-x x" data-dismiss aria-label="Close">{icon('x')}</button><h2>Not convinced yet?</h2>
<p>{m.get('ncBody', 'Ask the question that is holding you back. Pick one and book 15 minutes on it.')}</p><div class="chips">{chips}</div>
<button type="button" class="btn btn-outline" data-ways>{icon('message')} Other ways to reach us</button></aside>{prof}"""


def legal_body(body):
    secs = re.findall(r'<section id="([^"]+)" data-title="([^"]+)"', body)
    toc = "".join(f'<li><a href="#{i}">{html.escape(t)}</a></li>' for i, t in secs)
    body = re.sub(r'(<section id="[^"]+") data-title="([^"]+)">', lambda mm: f'{mm.group(1)}><h2>{mm.group(2)}</h2>', body)
    return f'<div class="wrap legal"><aside class="toc" aria-label="Contents"><b>Contents</b><ol>{toc}</ol></aside><article class="doc">{body}</article></div>'


THEME = "<script>try{var t=localStorage.getItem('as-theme');if(t==='dark'||(!t&&matchMedia('(prefers-color-scheme: dark)').matches))document.documentElement.classList.add('dark')}catch(e){}</script>"


def render(m, body):
    path = m["path"]
    pops = m.get("popups", True)
    legal = m.get("layout") == "legal"
    canonical = ORIGIN + ("" if path == "/" else path)
    title = m["title"] if path == "/" else f'{m["title"]} · {C["short"]}'
    data = json.dumps({"reason": m.get("reason", ""), "popups": pops, "accounts": C["accounts"]})
    main = legal_body(fill(body)) if legal else fill(body)
    ld = ""
    if path == "/":
        ld = '<script type="application/ld+json">' + json.dumps({"@context": "https://schema.org", "@type": "Organization", "name": C["name"],
              "url": ORIGIN, "logo": ORIGIN + "/assets/icon-512.png", "email": C["accounts"], "address": {"@type": "PostalAddress",
              "streetAddress": "Frieda Street", "addressLocality": "Centurion", "addressRegion": "Gauteng", "postalCode": "0157", "addressCountry": "ZA"}}) + "</script>"
    return f"""<!doctype html>
<html lang="en-ZA"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>{html.escape(title)}</title><meta name="description" content="{html.escape(m['description'])}">
<link rel="canonical" href="{canonical}"><meta property="og:title" content="{html.escape(title)}"><meta property="og:description" content="{html.escape(m['description'])}">
<meta property="og:url" content="{canonical}"><meta property="og:type" content="website"><meta property="og:image" content="{ORIGIN}/assets/icon-512.png">
<meta name="theme-color" content="#0F172A"><link rel="icon" href="/favicon.ico" sizes="any"><link rel="icon" href="/assets/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/assets/apple-touch-icon.png">
<link rel="preload" href="/assets/fonts/sora-latin-800-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="preload" href="/assets/fonts/manrope-latin-400-normal.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/assets/site.css?v={VERSION}">{THEME}{ld}</head>
<body><a class="skip" href="#main">Skip to the content</a>
{hero(m, path)}
<main id="main">{main}</main>
{cta(m) if not legal else ''}
{footer()}
{popups(m) if pops else ''}
{dialogs() if m.get('dialogs', True) else ''}
<script type="application/json" id="page-data">{data}</script>
<script src="/assets/site.js?v={VERSION}" defer></script>
</body></html>
"""


def parse(p):
    raw = p.read_text()
    m = re.match(r"---\n(.*?)\n---\n(.*)", raw, re.S)
    if not m:
        raise SystemExit(f"{p.name}: no front matter")
    return json.loads(m.group(1)), m.group(2)


def build():
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "assets").mkdir(parents=True)
    shutil.copytree(SRC / "assets" / "fonts", OUT / "assets" / "fonts")
    for f in ("site.css", "site.js", "favicon.svg", "apple-touch-icon.png", "icon-512.png"):
        shutil.copy(SRC / "assets" / f, OUT / "assets" / f)
    shutil.copy(SRC / "assets" / "favicon.ico", OUT / "favicon.ico")
    shutil.copy(SRC / "admin.html", OUT / "admin.html")      # the owner's lists: behind the sign-in, never indexed
    pages = []
    for p in sorted((SRC / "pages").glob("*.html")):
        m, body = parse(p)
        out = OUT / ("index.html" if m["path"] == "/" else m["path"].strip("/") + ".html")
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(render(m, body))
        pages.append(m)
    urls = "".join(f"<url><loc>{ORIGIN}{'' if m['path'] == '/' else m['path']}</loc></url>" for m in pages if m["path"] != "/404" and not m.get("noindex"))
    (OUT / "sitemap.xml").write_text(f'<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">{urls}</urlset>\n')
    (OUT / "robots.txt").write_text(f"User-agent: *\nDisallow: /api/\nDisallow: /admin\nSitemap: {ORIGIN}/sitemap.xml\n")
    (OUT / "_headers").write_text(HEADERS)
    (OUT / "_redirects").write_text(REDIRECTS)
    return pages


HEADERS = """/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), interest-cohort=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  X-Frame-Options: DENY
  Content-Security-Policy: default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; connect-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'
/assets/*
  Cache-Control: public, max-age=86400
/assets/fonts/*
  Cache-Control: public, max-age=31536000, immutable
/admin
  X-Robots-Tag: noindex, nofollow
  Cache-Control: no-store
"""

# the current live site's pages, so old links and search results land on the new ones
REDIRECTS = """/compliance.html /trust 301
/compliance /trust 301
"""

VERSION = "1"
BANNED = ["cloudflare", "turnstile", "retell", "cal.com", "paystack", "brevo", "zoho", "n8n", "supabase", "railway", "hostafrica", "switchtel",
          "evolution api", "openai", "anthropic", "claude", "google", "microsoft", "whatsapp", "lovable", "todo", "lorem", "placeholder", "tbd", "xxx"]


def check(pages):
    problems = []
    paths = {m["path"] for m in pages}
    for f in OUT.rglob("*.html"):
        s = f.read_text()
        visible = re.sub(r"<script.*?</script>|<link[^>]*>|<meta[^>]*>", "", s, flags=re.S)
        low = re.sub(r"<[^>]+>", " ", visible).lower()
        for w in BANNED:
            if re.search(rf"\b{re.escape(w)}\b", low):
                problems.append(f"{f.name}: names '{w}'")
        private = f.name == "admin.html"     # the owner's lists: banned words and links still checked; no public footer
        for h in re.findall(r'href="(/[^"#?]*)', s):
            if private and h.startswith("/api/admin/"):
                continue
            if h.startswith("/assets/") or h in ("/favicon.ico",):
                if not (OUT / h.lstrip("/")).exists():
                    problems.append(f"{f.name}: missing file {h}")
            elif h not in paths:
                problems.append(f"{f.name}: broken link {h}")
        for need in (C["regNo"], "site-footer", C["accounts"]):
            if need not in s and not private:
                problems.append(f"{f.name}: lacks {need}")
        if re.search(r"\{\{|\}\}", visible):
            problems.append(f"{f.name}: an unfilled value")
        if "Masekela" in s and f.name not in ("terms.html", "paia.html", "privacy.html"):
            problems.append(f"{f.name}: the owner's legal name outside the pages the law asks for it")
    if not C["regNo"] or not C["address"]:
        problems.append("site.json: the registration number and address are required (ECTA s43)")
    return problems


if __name__ == "__main__":
    built = build()
    print(f"built {len(built)} pages into public/")
    if "--check" in sys.argv:
        found = check(built)
        for p in found:
            print("  " + p)
        print("check: " + ("ok" if not found else f"{len(found)} problem(s)"))
        sys.exit(1 if found else 0)
