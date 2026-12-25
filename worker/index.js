// Architected Systems website: the static pages are served as assets; this Worker answers /api/* only.
//   GET  /api/config    the bot-check site key
//   GET  /api/slots     open 15-minute call times for the next two weeks (SAST, working days, no public holidays)
//   POST /api/enquiry   a booking, call-back, message or pilot sign-up: checked, kept in D1, emailed to the owner with
//                       its topic in the subject (Reply goes straight to the visitor)
//   POST /api/opt-out   stop marketing contact: only a one-way code of the address is kept
//   /api/admin/*        the owner's lists (meetings, call-backs, messages, the pilot list): only with a valid sign-in
//                       token from the Access application in front of /admin and /api/admin (checked here as well)
// With CAL_USERNAME and CAL_EVENT_SLUG set, call times come from the owner's booking calendar and a booking is made there
// too (the visitor gets the calendar's invitation with its video link); without them, the times in MEETING_TIMES.
// Every hour it retries emails that failed and deletes what the privacy policy says it no longer keeps.

const SAST = 2 * 60;                     // South Africa has no daylight saving: UTC+2 all year
const CALL_MINUTES = 15;
const KINDS = {
  meeting: { tag: "Meeting", label: "15-minute call" },
  callback: { tag: "Call-back", label: "Call me back" },
  message: { tag: "", label: "Message" },
  pilot: { tag: "Pilot", label: "Pilot list" },
};
const TOPICS = {
  meeting: "Meeting", products: "Products", clinicops: "ClinicOps", pilot: "Pilot", build: "Build", partners: "Partner",
  accounts: "Accounts", privacy: "Privacy", media: "Media", other: "General",
};
const TOPIC_LABELS = {
  meeting: "A meeting", products: "Our products", clinicops: "ClinicOps for my practice", pilot: "A pilot for my profession",
  build: "Build with us", partners: "Partnerships", accounts: "Accounts and invoices", privacy: "A privacy or PAIA request",
  media: "Media", other: "Something else",
};
const PROFESSIONS = { advisers: "Financial advice or broking", attorneys: "Attorneys", vets: "Veterinary", other: "Another regulated profession" };
const WHEN = ["As soon as possible", "Morning (08:00–12:00)", "Afternoon (12:00–17:00)"];
const MAX_BODY = 12_000;
const HOURLY_LIMIT = 6;

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) return env.ASSETS.fetch(request);
    try {
      if (url.pathname === "/api/config" && request.method === "GET") return json({ ok: true, turnstileSiteKey: need(env, "TURNSTILE_SITE_KEY") }, 200, "public, max-age=300");
      if (url.pathname === "/api/slots" && request.method === "GET") return json({ ok: true, tz: "Africa/Johannesburg", days: await openDays(env) }, 200, "no-store");
      if (url.pathname === "/api/enquiry" && request.method === "POST") return await enquiry(request, env, ctx);
      if (url.pathname === "/api/opt-out" && request.method === "POST") return await optOut(request, env, ctx);
      if (url.pathname.startsWith("/api/admin/")) return await admin(request, env, url);
      return json({ ok: false, error: "Not found." }, 404);
    } catch (e) {
      if (e instanceof Refusal) return json({ ok: false, error: e.message }, e.status);
      console.error("api error", e && e.stack || e);
      return json({ ok: false, error: `Something went wrong on our side. Please email ${env.MAIL_FROM || "us"}.` }, 500);
    }
  },

  async scheduled(_event, env, ctx) {
    ctx.waitUntil(housekeeping(env));
  },
};

class Refusal extends Error { constructor(message, status = 400) { super(message); this.status = status; } }
const json = (body, status = 200, cache = "no-store") => new Response(JSON.stringify(body), {
  status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, "x-content-type-options": "nosniff" } });
function need(env, k) { const v = env[k]; if (!v) throw new Error(`setting ${k} is missing`); return v; }

// ---- times ---------------------------------------------------------------------------------------------------------------
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** South African public holidays for a year (Public Holidays Act 36 of 1994: a holiday on a Sunday moves to Monday). */
export function holidays(year) {
  const fixed = [[1, 1], [3, 21], [4, 27], [5, 1], [6, 16], [8, 9], [9, 24], [12, 16], [12, 25], [12, 26]];
  const out = new Set();
  for (const [m, d] of fixed) {
    const t = new Date(Date.UTC(year, m - 1, d));
    out.add(ymd(t));
    if (t.getUTCDay() === 0) out.add(ymd(new Date(Date.UTC(year, m - 1, d + 1))));
  }
  // Easter Sunday (anonymous Gregorian algorithm): Good Friday is two days before, Family Day the day after
  const a = year % 19, b = Math.floor(year / 100), c = year % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  out.add(ymd(new Date(Date.UTC(year, month - 1, day - 2))));
  out.add(ymd(new Date(Date.UTC(year, month - 1, day + 1))));
  return out;
}

function settings(env) {
  const days = String(env.MEETING_DAYS || "1,2,3,4,5").split(",").map((x) => Number(x.trim())).filter((x) => x >= 0 && x <= 6);
  const times = String(env.MEETING_TIMES || "09:00,09:30,10:00,10:30,11:00,11:30,14:00,14:30,15:00,15:30")
    .split(",").map((x) => x.trim()).filter((x) => /^([01]\d|2[0-3]):[0-5]\d$/.test(x)).sort();
  const closed = new Set(String(env.CLOSED_DATES || "").split(",").map((x) => x.trim()).filter((x) => /^\d{4}-\d{2}-\d{2}$/.test(x)));
  return { days, times, closed, ahead: Math.min(30, Math.max(1, Number(env.DAYS_AHEAD || 14))), notice: Math.max(0, Number(env.MIN_NOTICE_HOURS || 18)) };
}

/** The UTC instant of a SAST date and time. */
const sastToUtc = (date, time) => new Date(Date.parse(`${date}T${time}:00Z`) - SAST * 60_000);

// ---- the booking calendar (optional) -------------------------------------------------------------------------------------
export const calOn = (env) => !!(env.CAL_USERNAME && env.CAL_EVENT_SLUG);
const calBase = (env) => String(env.CAL_API_URL || "https://api.cal.com").replace(/\/$/, "");
const calHeaders = (env, version) => ({ "cal-api-version": version, "content-type": "application/json",
  ...(env.CAL_API_KEY ? { authorization: `Bearer ${env.CAL_API_KEY}` } : {}) });

/** Free starts (UTC ISO) on the calendar's event between two instants, or null when the calendar can't be reached. */
async function calSlots(env, from, to) {
  const u = new URL(`${calBase(env)}/v2/slots`);
  for (const [k, v] of Object.entries({ username: env.CAL_USERNAME, eventTypeSlug: env.CAL_EVENT_SLUG, start: from.toISOString(),
    end: to.toISOString(), timeZone: "Africa/Johannesburg" })) u.searchParams.set(k, v);
  try {
    const r = await fetch(u, { headers: calHeaders(env, "2024-09-04"), signal: AbortSignal.timeout(8000) });
    if (!r.ok) { console.error("calendar slots", r.status, (await r.text()).slice(0, 200)); return null; }
    const data = (await r.json())?.data || {};
    const out = [];
    for (const day of Object.values(data)) for (const slot of day || []) {
      const t = Date.parse(typeof slot === "string" ? slot : slot.start || slot.time);
      if (!Number.isNaN(t)) out.push(new Date(t).toISOString());
    }
    return out.sort();
  } catch (err) { console.error("calendar slots unreachable", err && err.message || err); return null; }
}

/** Books the time on the calendar. Returns its uid, or throws a 409 Refusal when the time was taken there. */
async function calBook(env, e) {
  const body = { start: e.slotStart, eventTypeSlug: env.CAL_EVENT_SLUG, username: env.CAL_USERNAME,
    attendee: { name: e.name, email: e.email, timeZone: "Africa/Johannesburg", language: "en" },
    metadata: { ref: e.ref, company: e.company.slice(0, 200), topic: e.topic.slice(0, 200) } };
  const r = await fetch(`${calBase(env)}/v2/bookings`, { method: "POST", headers: calHeaders(env, env.CAL_BOOKING_API_VERSION || "2024-08-13"),
    body: JSON.stringify(body), signal: AbortSignal.timeout(15000) });
  const text = await r.text();
  if (r.status === 409 || /not available|already has booking/i.test(text)) throw new Refusal("That time was just taken. Please pick another.", 409);
  if (!r.ok) throw new Error(`calendar booking ${r.status}: ${text.slice(0, 200)}`);
  let d = {}; try { d = JSON.parse(text).data || {}; } catch { /* keep {} */ }
  if (Array.isArray(d)) d = d[0] || {};
  return String(d.uid || "");
}

export async function openDays(env, now = new Date()) {
  const s = settings(env);
  const first = new Date(now.getTime() + SAST * 60_000);           // today, in SAST
  const earliest = now.getTime() + s.notice * 3600_000;
  const end = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate() + s.ahead));
  const taken = new Set();
  const rows = await env.DB.prepare("select slot_start from enquiries where kind = 'meeting' and status = 'booked' and slot_start >= ?")
    .bind(now.toISOString()).all();
  for (const r of rows.results || []) taken.add(r.slot_start);
  const hol = new Map();
  const out = [];
  if (calOn(env)) {
    // The calendar knows the owner's real availability (and holidays they've blocked); keep the notice, the window and
    // CLOSED_DATES on top. If it can't be reached, the times below are offered and the owner is told in the email.
    const starts = await calSlots(env, new Date(earliest), new Date(end.getTime() - SAST * 60_000));
    if (starts) {
      const byDate = new Map();
      for (const iso of starts) {
        const at = Date.parse(iso);
        if (at < earliest || taken.has(iso)) continue;
        const local = new Date(at + SAST * 60_000), date = ymd(local);
        if (s.closed.has(date)) continue;
        if (!byDate.has(date)) byDate.set(date, { date, weekday: WEEKDAY[local.getUTCDay()], day: String(local.getUTCDate()), month: MONTH[local.getUTCMonth()], times: [], cal: true });
        byDate.get(date).times.push(`${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}`);
      }
      return [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date));
    }
  }
  for (let t = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), first.getUTCDate())); t < end; t = new Date(t.getTime() + 86_400_000)) {
    const date = ymd(t), y = t.getUTCFullYear();
    if (!hol.has(y)) hol.set(y, holidays(y));
    if (!s.days.includes(t.getUTCDay()) || hol.get(y).has(date) || s.closed.has(date)) continue;
    const times = s.times.filter((tm) => { const at = sastToUtc(date, tm); return at.getTime() >= earliest && !taken.has(at.toISOString()); });
    out.push({ date, weekday: WEEKDAY[t.getUTCDay()], day: String(t.getUTCDate()), month: MONTH[t.getUTCMonth()], times });
  }
  return out;
}

// ---- checks --------------------------------------------------------------------------------------------------------------
const clean = (v, max) => String(v ?? "").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim().slice(0, max);
const oneLine = (v, max) => clean(v, max).replace(/[\r\n]+/g, " ");
const EMAIL_RE = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]{2,}$/;
const PHONE_RE = /^\+?[\d\s()-]{9,20}$/;

/** A South African ID number or a card number in free text: we never want either. */
export function hasSensitiveNumber(text) {
  for (const m of String(text).matchAll(/(?:\d[ -]?){13,19}/g)) {
    const d = m[0].replace(/\D/g, "");
    if (d.length < 13 || d.length > 19) continue;
    let sum = 0;
    for (let i = 0; i < d.length; i++) {
      let n = Number(d[d.length - 1 - i]);
      if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
      sum += n;
    }
    if (sum % 10 === 0) return true;                                   // both SA ID numbers and card numbers pass the Luhn check
  }
  return false;
}

async function readBody(request) {
  const len = Number(request.headers.get("content-length") || 0);
  if (len > MAX_BODY) throw new Refusal("That's too long. Please shorten your message.", 413);
  const text = await request.text();
  if (text.length > MAX_BODY) throw new Refusal("That's too long. Please shorten your message.", 413);
  try { return JSON.parse(text); } catch { throw new Refusal("The form couldn't be read. Refresh the page and try again."); }
}

async function sha256(s) {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function verifyHuman(env, token, ip) {
  if (!token || typeof token !== "string" || token.length > 2048) throw new Refusal("Please wait for the bot check, then send again.");
  const form = new FormData();
  form.append("secret", need(env, "TURNSTILE_SECRET"));
  form.append("response", token);
  if (ip) form.append("remoteip", ip);
  const r = await fetch(env.TURNSTILE_VERIFY_URL || "https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form });
  const v = await r.json().catch(() => ({}));
  if (!v.success) throw new Refusal("The bot check didn't pass. Please try again.", 403);
}

async function rateLimit(env, ip) {
  const key = await sha256(`${ip || "none"}|${need(env, "RATE_SALT")}`);
  const since = Date.now() - 3600_000;
  const row = await env.DB.prepare("select count(*) as n from hits where ip_hash = ? and at > ?").bind(key, since).first();
  if ((row?.n ?? 0) >= HOURLY_LIMIT) throw new Refusal("You've sent several forms in the last hour. Please try again later, or email us.", 429);
  await env.DB.prepare("insert into hits (ip_hash, at) values (?, ?)").bind(key, Date.now()).run();
}

function newRef() {
  const abc = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const b = crypto.getRandomValues(new Uint8Array(6));
  return "AS-" + [...b].map((x) => abc[x % abc.length]).join("");
}

// ---- POST /api/enquiry ---------------------------------------------------------------------------------------------------
async function enquiry(request, env, ctx) {
  const b = await readBody(request);
  const ip = request.headers.get("cf-connecting-ip") || "";
  const kind = String(b.kind || "");
  if (!KINDS[kind]) throw new Refusal("The form couldn't be read. Refresh the page and try again.");
  if (clean(b.website, 200)) return json({ ok: true, ref: newRef() });   // the hidden field: a program filled it in
  await verifyHuman(env, b.token, ip);
  if (b.consent !== true) throw new Refusal("Please tick the box that lets us use your details to answer you.");

  const e = {
    kind, page: oneLine(b.page, 120), name: oneLine(b.name, 120), email: oneLine(b.email, 200).toLowerCase(), phone: oneLine(b.phone, 30),
    company: oneLine(b.company, 160), message: clean(b.message, 2000), updates: b.updates === true, topic: "", profession: "", size: null,
    when: "", slotStart: null, slotEnd: null,
  };
  if (!e.name) throw new Refusal("Please add your name.");
  if (kind !== "callback" && !EMAIL_RE.test(e.email)) throw new Refusal("Please check your email address.");
  if (kind === "callback" && e.email && !EMAIL_RE.test(e.email)) throw new Refusal("Please check your email address, or leave it empty.");
  if ((kind === "callback" || e.phone) && !PHONE_RE.test(e.phone)) throw new Refusal("Please check the phone number.");
  if (kind !== "message" && !e.company) throw new Refusal("Please add your practice, firm or company.");
  if (kind === "message" && !e.message) throw new Refusal("Please write your message.");
  if (hasSensitiveNumber(`${e.message} ${e.company} ${e.name}`)) throw new Refusal("Please remove the ID, account or card number. We never need it.");

  if (kind === "message") {
    const t = String(b.topic || "");
    if (!TOPICS[t]) throw new Refusal("Please choose a topic.");
    e.topic = t;
    if (t === "privacy") e.updates = false;
  } else if (kind === "pilot") {
    const p = String(b.profession || "");
    if (!PROFESSIONS[p]) throw new Refusal("Please choose your profession.");
    e.profession = p; e.topic = oneLine(b.topic, 160) || "Pilot list";
    const n = Number(b.size);
    e.size = Number.isInteger(n) && n > 0 && n <= 5000 ? n : null;
  } else if (kind === "callback") {
    e.when = WHEN.includes(b.when) ? b.when : WHEN[0];
    e.topic = oneLine(b.topic, 160) || "Call me back";
  } else {
    e.topic = oneLine(b.topic, 160) || "A 15-minute call";
    const date = String(b.slot?.date || ""), time = String(b.slot?.time || "");
    const day = (await openDays(env)).find((d) => d.date === date);
    if (!day || !day.times.includes(time)) throw new Refusal("That time was just taken. Please pick another.", 409);
    const start = sastToUtc(date, time);
    e.slotStart = start.toISOString();
    e.slotEnd = new Date(start.getTime() + CALL_MINUTES * 60_000).toISOString();
    e.slotLabel = `${day.weekday} ${day.day} ${day.month} at ${time}`;
    e.fromCal = !!day.cal;
  }

  await rateLimit(env, ip);
  const ref = newRef();
  e.calUid = ""; e.calError = "";
  if (e.fromCal) {
    try { e.calUid = await calBook(env, { ...e, ref }); }
    catch (err) { if (err instanceof Refusal) throw err; e.calError = String(err && err.message || err).slice(0, 300); console.error("calendar booking failed; kept here", ref, e.calError); }
  } else if (kind === "meeting" && calOn(env)) e.calError = "the calendar couldn't be reached when the visitor picked the time";
  try {
    await env.DB.prepare(`insert into enquiries (ref, kind, topic, page, name, email, phone, company, message, profession, size, callback_when,
        slot_start, slot_end, status, consent, updates, cal_uid) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)`)
      .bind(ref, kind, e.topic, e.page, e.name, e.email || null, e.phone || null, e.company || null, e.message || null, e.profession || null,
        e.size, e.when || null, e.slotStart, e.slotEnd, kind === "meeting" ? "booked" : "new", e.updates ? 1 : 0, e.calUid || null).run();
  } catch (err) {
    if (/UNIQUE/i.test(String(err && err.message))) throw new Refusal("That time was just taken. Please pick another.", 409);
    throw err;
  }
  if (e.updates && e.email) await env.DB.prepare("delete from opt_outs where hash = ?").bind(await sha256(e.email)).run();

  ctx.waitUntil(notify(env, { ...e, ref, created: new Date().toISOString() }));
  return json({ ok: true, ref, ...(e.slotStart ? { slot: { start: e.slotStart, end: e.slotEnd, label: e.slotLabel } } : {}) });
}

// ---- POST /api/opt-out -----------------------------------------------------------------------------------------------------
async function optOut(request, env, ctx) {
  const b = await readBody(request);
  const ip = request.headers.get("cf-connecting-ip") || "";
  if (clean(b.website, 200)) return json({ ok: true, ref: newRef() });
  await verifyHuman(env, b.token, ip);
  const email = oneLine(b.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) throw new Refusal("Please check your email address.");
  await rateLimit(env, ip);
  await env.DB.prepare("insert or ignore into opt_outs (hash) values (?)").bind(await sha256(email)).run();
  await env.DB.prepare("update enquiries set updates = 0 where email = ?").bind(email).run();
  const ref = newRef();
  ctx.waitUntil(send(env, {
    subject: `[Opt-out] ${email} · ${ref}`,
    text: `${email} asked to stop all marketing contact (ref ${ref}).\n\nThe website has recorded it and switched off news for this address.\nRemove the address from any list you keep elsewhere. Don't reply with marketing.\n`,
  }).catch((err) => console.error("opt-out email failed", err && err.code || err)));
  return json({ ok: true, ref });
}

// ---- email -------------------------------------------------------------------------------------------------------------------
function subjectFor(e) {
  const who = [e.name, e.company].filter(Boolean).join(", ");
  if (e.kind === "meeting") return `[Meeting] ${e.slotLabel} · ${who}`;
  if (e.kind === "callback") return `[Call-back] ${e.when} · ${who} · ${e.phone}`;
  if (e.kind === "pilot") return `[Pilot] ${PROFESSIONS[e.profession]} · ${who}`;
  const tag = TOPICS[e.topic];
  if (e.topic === "privacy") {
    const due = new Date(Date.parse(e.created) + 30 * 86_400_000);
    return `[Privacy] Reply by ${due.getUTCDate()} ${MONTH[due.getUTCMonth()]} ${due.getUTCFullYear()} · ${who}`;
  }
  return `[${tag}] ${who}`;
}

function bodyFor(e) {
  const line = (k, v) => (v ? `${k}: ${v}\n` : "");
  return `${KINDS[e.kind].label} from the website · ${e.ref}\n\n`
    + line("Topic", e.kind === "message" ? TOPIC_LABELS[e.topic] : e.topic)
    + line("When", e.slotLabel ? `${e.slotLabel} (SAST), 15 minutes` : e.when)
    + line("Name", e.name) + line("Company", e.company) + line("Email", e.email) + line("Phone", e.phone)
    + line("Profession", e.profession && PROFESSIONS[e.profession]) + line("People in the office", e.size)
    + (e.message ? `\nMessage:\n${e.message}\n` : "")
    + `\nSent from ${e.page || "the website"} at ${e.created}.\n`
    + `Consent to be answered: yes. News about products: ${e.updates ? "yes" : "no"}.\n`
    + (e.kind === "meeting" && e.calUid ? "\nBooked in your calendar: the visitor has its invitation with the video link.\n" : "")
    + (e.kind === "meeting" && !e.calUid ? `\n${e.calError ? `Your booking calendar didn't take it (${e.calError}): ` : ""}The invitation is attached: open it, add it to your calendar with a video link and save, so the visitor gets the invitation.\n` : "")
    + (e.topic === "privacy" ? "\nThis is a privacy or PAIA request: POPIA and PAIA give 30 days to answer. Confirm who they are before sharing personal information.\n" : "")
    + (e.email ? "\nReply to this email to answer them directly.\n" : "\nNo email given: answer by phone.\n");
}

function invite(e, from) {
  const z = (iso) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s) => String(s).replace(/[\\;,]/g, (m) => `\\${m}`).replace(/\n/g, "\\n");
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Architected Systems//Website//EN", "METHOD:REQUEST", "BEGIN:VEVENT",
    `UID:${e.ref}@architectedsystems.co.za`, `DTSTAMP:${z(new Date().toISOString())}`, `DTSTART:${z(e.slotStart)}`, `DTEND:${z(e.slotEnd)}`,
    `SUMMARY:${esc(`15-minute call: ${e.name}${e.company ? `, ${e.company}` : ""}`)}`,
    `DESCRIPTION:${esc(`${e.topic}\n${e.message || ""}\nRef ${e.ref}`)}`,
    `ORGANIZER;CN=Architected Systems:mailto:${from}`,
    `ATTENDEE;CN=${esc(e.name)};ROLE=REQ-PARTICIPANT;RSVP=TRUE:mailto:${e.email}`,
    "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
}

async function send(env, { subject, text, replyTo, to, attachments }) {
  const from = need(env, "MAIL_FROM");
  return env.EMAIL.send({ from: { email: from, name: "Architected Systems website" }, to: to || need(env, "OWNER_INBOX"), subject: subject.slice(0, 250), text,
    ...(replyTo ? { replyTo } : {}), ...(attachments ? { attachments } : {}) });
}

async function notify(env, e) {
  try {
    const from = need(env, "MAIL_FROM");
    const attachments = e.kind === "meeting" && !e.calUid ? [{ content: new TextEncoder().encode(invite(e, from)), filename: "invite.ics", type: "text/calendar", disposition: "attachment" }] : undefined;
    await send(env, { subject: subjectFor(e), text: bodyFor(e), replyTo: e.email ? { email: e.email, name: e.name } : undefined, attachments });
    await env.DB.prepare("update enquiries set notified = 1 where ref = ?").bind(e.ref).run();
  } catch (err) {
    console.error("owner email failed; retried within the hour", e.ref, err && err.code || err);
    return;
  }
  if (String(env.VISITOR_EMAILS || "off") === "on" && e.email) {
    try { await confirmVisitor(env, e); } catch (err) { console.error("visitor email not sent", e.ref, err && err.code || err); }
  }
}

/** A copy for the visitor: needs the Workers Paid plan (the free plan sends only to your own verified address). */
async function confirmVisitor(env, e) {
  const from = need(env, "MAIL_FROM");
  const what = e.kind === "meeting" ? `Your 15-minute call is booked for ${e.slotLabel} (South African time). The video link follows from ${from} before the call.`
    : e.kind === "callback" ? `We'll call you on ${e.phone}, ${e.when.toLowerCase()}, on the next working day at the latest.`
    : e.kind === "pilot" ? "You're on the pilot list. We'll email you once, when the pilot for your profession opens."
    : e.topic === "privacy" ? "We've received your privacy request and will answer within 30 days. We may ask you to confirm who you are first."
    : "We've received your message and will answer within one working day.";
  await send(env, {
    to: e.email, replyTo: from,
    subject: e.kind === "meeting" ? `Your call with Architected Systems, ${e.slotLabel}` : `We received your ${e.kind === "pilot" ? "pilot sign-up" : "message"} · ${e.ref}`,
    text: `Hello ${e.name},\n\n${what}\n\nReference: ${e.ref}\n\nArchitected Systems (Pty) Ltd\n${from}\n\nYou're receiving this because you used the form on our website. We never ask for ID, account or card numbers.\n`,
    attachments: e.kind === "meeting" ? [{ content: new TextEncoder().encode(invite(e, from).replace("METHOD:REQUEST", "METHOD:PUBLISH")), filename: "call.ics", type: "text/calendar", disposition: "attachment" }] : undefined,
  });
}

// ---- hourly housekeeping -------------------------------------------------------------------------------------------------
async function housekeeping(env) {
  const day = 86_400_000, now = Date.now();
  const iso = (ms) => new Date(ms).toISOString();
  await env.DB.batch([
    env.DB.prepare("delete from hits where at < ?").bind(now - day),
    env.DB.prepare("delete from enquiries where kind <> 'pilot' and created_at < ?").bind(iso(now - 365 * day)),
    env.DB.prepare("delete from enquiries where kind = 'pilot' and notified_at is not null and notified_at < ?").bind(iso(now - 365 * day)),
  ]);
  const unsent = await env.DB.prepare("select * from enquiries where notified = 0 and created_at > ? order by id limit 20").bind(iso(now - 7 * day)).all();
  for (const r of unsent.results || []) {
    const start = r.slot_start ? new Date(r.slot_start) : null;
    const sast = start ? new Date(start.getTime() + SAST * 60_000) : null;
    await notify(env, {
      kind: r.kind, ref: r.ref, topic: r.topic, page: r.page, name: r.name, email: r.email || "", phone: r.phone || "", company: r.company || "",
      message: r.message || "", profession: r.profession || "", size: r.size, when: r.callback_when || "", updates: !!r.updates, created: r.created_at,
      slotStart: r.slot_start, slotEnd: r.slot_end, calUid: r.cal_uid || "",
      slotLabel: sast ? `${WEEKDAY[sast.getUTCDay()]} ${sast.getUTCDate()} ${MONTH[sast.getUTCMonth()]} at ${pad(sast.getUTCHours())}:${pad(sast.getUTCMinutes())}` : "",
    });
  }
}

// ---- /api/admin: the owner's lists ------------------------------------------------------------------------------------------
// The Access application in front of /admin and /api/admin signs every request it lets through (Cf-Access-Jwt-Assertion).
// The token is checked here as well: its RS256 signature against the team's published keys, its expiry, issuer and
// audience. Without CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD set, the lists stay closed.
const b64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4)), (c) => c.charCodeAt(0));
const accessKeys = { team: "", at: 0, keys: new Map() };

async function accessKey(env, team, kid) {
  const fresh = accessKeys.team === team && Date.now() - accessKeys.at < 6 * 3600_000;
  if (fresh && accessKeys.keys.has(kid)) return accessKeys.keys.get(kid);
  if (fresh && Date.now() - accessKeys.at < 300_000) return null;
  const r = await fetch(env.CF_ACCESS_CERTS_URL || `https://${team}/cdn-cgi/access/certs`, { signal: AbortSignal.timeout(8000) }).catch(() => null);
  if (!r || !r.ok) return accessKeys.team === team ? accessKeys.keys.get(kid) || null : null;
  const keys = new Map();
  for (const k of (await r.json().catch(() => ({}))).keys || []) {
    if (k.kty !== "RSA" || !k.kid) continue;
    try { keys.set(k.kid, await crypto.subtle.importKey("jwk", { kty: "RSA", n: k.n, e: k.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"])); }
    catch { /* skip a key we can't read */ }
  }
  Object.assign(accessKeys, { team, at: Date.now(), keys });
  return keys.get(kid) || null;
}

/** The signed-in person's email when the request carries a valid Access token for one of our Access applications. */
export async function accessUser(request, env) {
  const team = String(env.CF_ACCESS_TEAM_DOMAIN || "").replace(/^https:\/\//, "").replace(/\/$/, "");
  const auds = String(env.CF_ACCESS_AUD || "").split(",").map((x) => x.trim()).filter(Boolean);
  if (!team || !auds.length) throw new Refusal("The owner's lists aren't switched on yet (CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD).", 503);
  const token = request.headers.get("cf-access-jwt-assertion") || "";
  const parts = token.split(".");
  if (parts.length !== 3) throw new Refusal("Sign in first.", 403);
  let header, claims;
  try { header = JSON.parse(new TextDecoder().decode(b64url(parts[0]))); claims = JSON.parse(new TextDecoder().decode(b64url(parts[1]))); }
  catch { throw new Refusal("Sign in first.", 403); }
  if (header.alg !== "RS256") throw new Refusal("Sign in first.", 403);
  const key = await accessKey(env, team, String(header.kid || ""));
  const ok = key && await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
  const now = Date.now() / 1000, aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!ok || !(Number(claims.exp) > now - 60) || Number(claims.nbf || 0) > now + 60 || claims.iss !== `https://${team}` || !aud.some((a) => auds.includes(a)))
    throw new Refusal("Sign in first.", 403);
  return String(claims.email || claims.common_name || "owner");
}

const LIST_KINDS = ["meeting", "callback", "message", "pilot"];
const COLUMNS = "ref, kind, topic, page, name, email, phone, company, message, profession, size, callback_when, slot_start, slot_end, status, updates, notified_at, cal_uid, created_at";
const csvCell = (v) => { const t = String(v ?? ""); const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };

async function admin(request, env, url) {
  const who = await accessUser(request, env);
  const path = url.pathname.slice("/api/admin/".length);
  if (path === "overview" && request.method === "GET") {
    const now = new Date().toISOString();
    const one = async (sql, ...b) => (await env.DB.prepare(sql).bind(...b).first())?.n ?? 0;
    const pilots = await env.DB.prepare("select profession, count(*) as n, sum(case when notified_at is null then 0 else 1 end) as told from enquiries where kind = 'pilot' group by profession").all();
    return json({ ok: true, who, calendar: calOn(env), counts: {
      meetings: await one("select count(*) as n from enquiries where kind = 'meeting' and status = 'booked' and slot_start >= ?", now),
      callbacks: await one("select count(*) as n from enquiries where kind = 'callback' and status = 'new'"),
      messages: await one("select count(*) as n from enquiries where kind = 'message' and status = 'new'"),
      privacy: await one("select count(*) as n from enquiries where kind = 'message' and topic = 'privacy' and status = 'new'"),
      pilot: await one("select count(*) as n from enquiries where kind = 'pilot'"),
      optOuts: await one("select count(*) as n from opt_outs"),
    }, pilots: (pilots.results || []).map((r) => ({ profession: r.profession, label: PROFESSIONS[r.profession] || r.profession, n: r.n, told: r.told })) });
  }
  if (path === "enquiries" && request.method === "GET") {
    const kind = url.searchParams.get("kind") || "";
    if (!LIST_KINDS.includes(kind)) throw new Refusal("Choose a list.");
    const order = kind === "meeting" ? "slot_start desc" : "created_at desc";
    const rows = await env.DB.prepare(`select ${COLUMNS} from enquiries where kind = ? order by ${order} limit 300`).bind(kind).all();
    return json({ ok: true, rows: rows.results || [] });
  }
  if (path === "pilot.csv" && request.method === "GET") {
    const prof = url.searchParams.get("profession") || "";
    const rows = await env.DB.prepare(`select name, email, phone, company, profession, size, updates, created_at, notified_at from enquiries
      where kind = 'pilot' and (? = '' or profession = ?) order by created_at`).bind(prof, prof).all();
    const head = ["name", "email", "phone", "company", "profession", "size", "news", "joined", "told"];
    const body = (rows.results || []).map((r) => [r.name, r.email, r.phone, r.company, PROFESSIONS[r.profession] || r.profession, r.size, r.updates ? "yes" : "no", r.created_at, r.notified_at].map(csvCell).join(","));
    return new Response([head.join(","), ...body].join("\r\n") + "\r\n", { headers: { "content-type": "text/csv; charset=utf-8", "cache-control": "no-store",
      "content-disposition": `attachment; filename="pilot-list${prof ? `-${prof}` : ""}.csv"`, "x-content-type-options": "nosniff" } });
  }
  const m = path.match(/^enquiries\/(AS-[A-Z2-9]{6})$/);
  if (m && request.method === "POST") {
    const b = await readBody(request);
    const row = await env.DB.prepare(`select ${COLUMNS} from enquiries where ref = ?`).bind(m[1]).first();
    if (!row) throw new Refusal("Not found.", 404);
    let calCancelled = false;
    if (b.notified === true) {
      if (row.kind !== "pilot") throw new Refusal("Only the pilot list is marked as told.");
      await env.DB.prepare("update enquiries set notified_at = coalesce(notified_at, ?) where ref = ?").bind(new Date().toISOString(), row.ref).run();
    }
    if (b.status !== undefined) {
      const allowed = row.kind === "meeting" ? ["booked", "cancelled"] : ["new", "answered"];
      if (!allowed.includes(b.status)) throw new Refusal("That status doesn't fit this entry.");
      await env.DB.prepare("update enquiries set status = ? where ref = ?").bind(b.status, row.ref).run();
      if (row.kind === "meeting" && b.status === "cancelled" && row.cal_uid && env.CAL_API_KEY) {
        const r = await fetch(`${calBase(env)}/v2/bookings/${encodeURIComponent(row.cal_uid)}/cancel`, { method: "POST",
          headers: calHeaders(env, env.CAL_BOOKING_API_VERSION || "2024-08-13"), body: JSON.stringify({ cancellationReason: "Cancelled by Architected Systems" }),
          signal: AbortSignal.timeout(15000) }).catch(() => null);
        calCancelled = !!(r && r.ok);
      }
    }
    console.log("admin change", row.ref, JSON.stringify({ status: b.status, notified: b.notified }), "by", who);
    return json({ ok: true, row: await env.DB.prepare(`select ${COLUMNS} from enquiries where ref = ?`).bind(row.ref).first(), calCancelled });
  }
  throw new Refusal("Not found.", 404);
}
