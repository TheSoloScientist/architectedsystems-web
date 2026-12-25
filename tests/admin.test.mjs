// The owner's lists (/api/admin, behind the sign-in token) and the optional booking calendar, run against the Worker
// locally with a stand-in calendar and a stand-in sign-in key server.   npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { generateKeyPairSync, sign } from "node:crypto";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8789, STUB = 8788, BASE = `http://127.0.0.1:${PORT}`;
const TEAM = "architected.cloudflareaccess.com", AUD = "aud-owner-lists";
const { publicKey, privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const other = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const b64u = (b) => Buffer.from(b).toString("base64url");
function token({ key = privateKey, aud = AUD, iss = `https://${TEAM}`, exp = 600, kid = "k1" } = {}) {
  const now = Math.floor(Date.now() / 1000);
  const head = b64u(JSON.stringify({ alg: "RS256", kid, typ: "JWT" }));
  const body = b64u(JSON.stringify({ aud: [aud], iss, exp: now + exp, iat: now, nbf: now, email: "owner@example.org" }));
  return `${head}.${body}.${b64u(sign("sha256", Buffer.from(`${head}.${body}`), key))}`;
}

// a stand-in booking calendar: two days of times; one time is "taken" there; bookings and cancellations recorded
const cal = { booked: [], cancelled: [], slots: [] };
let dev, stub, state;

before(async () => {
  const day = (n) => { const d = new Date(Date.now() + n * 86_400_000); return d.toISOString().slice(0, 10); };
  cal.slots = [`${day(3)}T07:00:00.000Z`, `${day(3)}T07:30:00.000Z`, `${day(4)}T12:00:00.000Z`];
  stub = createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url.startsWith("/certs")) return res.end(JSON.stringify({ keys: [jwk] }));
      if (req.url.startsWith("/verify")) return res.end(JSON.stringify({ success: b.includes("good-token") }));
      if (req.url.startsWith("/v2/slots")) {
        const data = {};
        for (const s of cal.slots) (data[s.slice(0, 10)] ||= []).push({ start: s });
        return res.end(JSON.stringify({ status: "success", data }));
      }
      if (req.url === "/v2/bookings" && req.method === "POST") {
        const body = JSON.parse(b);
        if (body.start === cal.slots[1]) { res.statusCode = 400; return res.end(JSON.stringify({ error: { message: "User either already has booking at this time or is not available" } })); }
        cal.booked.push(body);
        return res.end(JSON.stringify({ status: "success", data: { uid: `uid-${cal.booked.length}` } }));
      }
      const m = req.url.match(/^\/v2\/bookings\/([^/]+)\/cancel$/);
      if (m) { cal.cancelled.push(m[1]); return res.end(JSON.stringify({ status: "success" })); }
      res.statusCode = 404; res.end("{}");
    });
  }).listen(STUB);
  state = mkdtempSync(join(tmpdir(), "as-admin-"));
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false", NO_PROXY: "127.0.0.1,localhost" };
  execFileSync("npx", ["wrangler", "d1", "execute", "architectedsystems-web", "--local", "--persist-to", state, "--file", "worker/schema.sql"], { cwd: ROOT, env, stdio: "ignore" });
  writeFileSync(join(state, ".dev.vars"), "");
  const v = (k, val) => ["--var", `${k}:${val}`];
  dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", state,
    ...v("OWNER_INBOX", "owner@example.org"), ...v("TURNSTILE_SITE_KEY", "k"), ...v("TURNSTILE_SECRET", "s"), ...v("RATE_SALT", "salt"),
    ...v("TURNSTILE_VERIFY_URL", `http://127.0.0.1:${STUB}/verify`), ...v("MIN_NOTICE_HOURS", "0"),
    ...v("CAL_USERNAME", "architected"), ...v("CAL_EVENT_SLUG", "call15"), ...v("CAL_API_URL", `http://127.0.0.1:${STUB}`), ...v("CAL_API_KEY", "cal-key"),
    ...v("CF_ACCESS_TEAM_DOMAIN", TEAM), ...v("CF_ACCESS_AUD", `other-app, ${AUD}`), ...v("CF_ACCESS_CERTS_URL", `http://127.0.0.1:${STUB}/certs`)],
    { cwd: ROOT, env, stdio: ["ignore", "pipe", "pipe"], detached: true });
  dev.logs = "";
  dev.stdout.on("data", (d) => (dev.logs += d)); dev.stderr.on("data", (d) => (dev.logs += d));
  for (let i = 0; i < 120; i++) {
    try { const r = await fetch(`${BASE}/api/config`); if (r.ok) return; } catch { /* starting */ }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("wrangler dev did not start:\n" + dev.logs);
});
after(() => {
  try { process.kill(-dev.pid, "SIGTERM"); } catch { /* gone */ }
  dev?.stdout.destroy(); dev?.stderr.destroy(); dev?.unref();
  stub?.close();
  rmSync(state, { recursive: true, force: true });
});

const post = (path, body, headers = {}) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.40", ...headers }, body: JSON.stringify(body) })
  .then(async (r) => ({ status: r.status, body: await r.json() }));
const adminGet = (path, t = token()) => fetch(`${BASE}/api/admin/${path}`, { headers: t ? { "cf-access-jwt-assertion": t } : {} });
const base = { name: "Pieter Botha", email: "pieter@example.org", company: "Botha Attorneys", consent: true, token: "good-token", page: "/attorneys" };

test("with a booking calendar, the times are the calendar's, in SAST", async () => {
  const r = await fetch(`${BASE}/api/slots`).then((x) => x.json());
  const all = r.days.flatMap((d) => d.times.map((t) => `${d.date} ${t}`));
  assert.equal(all.length, 3);
  assert.equal(r.days[0].times[0], "09:00");                       // 07:00 UTC
});

test("a booking is made in the calendar; a time taken there is refused", async () => {
  const days = (await fetch(`${BASE}/api/slots`).then((x) => x.json())).days;
  const ok = await post("/api/enquiry", { ...base, kind: "meeting", slot: { date: days[0].date, time: "09:00" } });
  assert.equal(ok.status, 200, JSON.stringify(ok.body));
  assert.equal(cal.booked.length, 1);
  assert.equal(cal.booked[0].start, cal.slots[0]);
  assert.equal(cal.booked[0].attendee.email, "pieter@example.org");
  assert.equal(cal.booked[0].metadata.ref, ok.body.ref);
  const taken = await post("/api/enquiry", { ...base, kind: "meeting", slot: { date: days[0].date, time: "09:30" } }, { "cf-connecting-ip": "198.51.100.41" });
  assert.equal(taken.status, 409);
  await post("/api/enquiry", { ...base, kind: "pilot", profession: "attorneys", size: 4 }, { "cf-connecting-ip": "198.51.100.42" });
  await post("/api/enquiry", { ...base, kind: "message", topic: "privacy", message: "What do you hold?" }, { "cf-connecting-ip": "198.51.100.43" });
});

test("the owner's lists need a valid sign-in token", async () => {
  assert.equal((await adminGet("overview", "")).status, 403);
  for (const bad of ["x.y.z", token({ key: other.privateKey }), token({ aud: "someone-else" }), token({ iss: "https://evil.cloudflareaccess.com" }), token({ exp: -600 })]) {
    assert.equal((await adminGet("overview", bad)).status, 403, bad.slice(0, 30));
  }
  const r = await adminGet("overview");
  assert.equal(r.status, 200);
  const o = await r.json();
  assert.equal(o.who, "owner@example.org");
  assert.equal(o.counts.meetings, 1); assert.equal(o.counts.pilot, 1); assert.equal(o.counts.privacy, 1);
  assert.deepEqual(o.pilots.map((p) => p.profession), ["attorneys"]);
});

test("the owner marks entries, cancels a meeting (in the calendar too) and downloads the pilot list", async () => {
  const meetings = (await (await adminGet("enquiries?kind=meeting")).json()).rows;
  assert.equal(meetings[0].cal_uid, "uid-1");
  const put = (ref, body) => fetch(`${BASE}/api/admin/enquiries/${ref}`, { method: "POST", headers: { "content-type": "application/json", "cf-access-jwt-assertion": token() }, body: JSON.stringify(body) }).then((x) => x.json());
  const c = await put(meetings[0].ref, { status: "cancelled" });
  assert.equal(c.row.status, "cancelled"); assert.equal(c.calCancelled, true); assert.deepEqual(cal.cancelled, ["uid-1"]);
  const msg = (await (await adminGet("enquiries?kind=message")).json()).rows[0];
  assert.equal((await put(msg.ref, { status: "answered" })).row.status, "answered");
  assert.equal((await put(msg.ref, { status: "cancelled" })).ok, false);           // a message isn't a meeting
  const pilot = (await (await adminGet("enquiries?kind=pilot")).json()).rows[0];
  assert.ok((await put(pilot.ref, { notified: true })).row.notified_at);
  const csv = await (await adminGet("pilot.csv?profession=attorneys")).text();
  assert.match(csv, /^name,email,phone,company,profession,size,news,joined,told\r\n/);
  assert.match(csv, /Pieter Botha,pieter@example.org/);
  const slotsAfter = (await fetch(`${BASE}/api/slots`).then((x) => x.json())).days.flatMap((d) => d.times);
  assert.ok(slotsAfter.includes("09:00"));                         // the cancelled time is offered again
});

test("the owner's page is served, never indexed", async () => {
  const r = await fetch(`${BASE}/admin`);
  assert.equal(r.status, 200);
  assert.match(r.headers.get("x-robots-tag") || "", /noindex/);
  assert.match(await r.text(), /owner's lists/);
  const robots = await (await fetch(`${BASE}/robots.txt`)).text();
  assert.match(robots, /Disallow: \/admin/);
});
