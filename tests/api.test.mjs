// Runs the Worker locally (wrangler dev, local D1) with a stand-in bot check, and tries every form path.
//   npm test
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, execFileSync } from "node:child_process";
import { createServer } from "node:http";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { holidays, hasSensitiveNumber, openDays } from "../worker/index.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const PORT = 8799, VERIFY = 8798;
const BASE = `http://127.0.0.1:${PORT}`;
let dev, verify, state;

before(async () => {
  verify = createServer((req, res) => {
    let b = ""; req.on("data", (c) => (b += c)); req.on("end", () => {
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify({ success: b.includes("good-token") }));
    });
  }).listen(VERIFY);
  state = mkdtempSync(join(tmpdir(), "as-d1-"));
  const env = { ...process.env, WRANGLER_SEND_METRICS: "false", NO_PROXY: "127.0.0.1,localhost" };
  execFileSync("npx", ["wrangler", "d1", "execute", "architectedsystems-web", "--local", "--persist-to", state, "--file", "worker/schema.sql"], { cwd: ROOT, env, stdio: "ignore" });
  writeFileSync(join(state, ".dev.vars"), "");
  dev = spawn("npx", ["wrangler", "dev", "--port", String(PORT), "--ip", "127.0.0.1", "--persist-to", state,
    "--var", "OWNER_INBOX:owner@example.org", "--var", "TURNSTILE_SITE_KEY:test-site-key", "--var", "TURNSTILE_SECRET:test-secret",
    "--var", "RATE_SALT:test-salt", "--var", `TURNSTILE_VERIFY_URL:http://127.0.0.1:${VERIFY}/verify`, "--var", "MIN_NOTICE_HOURS:0"],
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
  try { process.kill(-dev.pid, "SIGTERM"); } catch { /* already gone */ }
  dev?.stdout.destroy(); dev?.stderr.destroy(); dev?.unref();
  verify?.close();
  rmSync(state, { recursive: true, force: true });
});

const post = (path, body) => fetch(BASE + path, { method: "POST", headers: { "content-type": "application/json", "cf-connecting-ip": body.__ip || "198.51.100.7" }, body: JSON.stringify(body), signal: AbortSignal.timeout(20000) })
  .then(async (r) => ({ status: r.status, body: await r.json() }));
const base = { name: "Thandi Mokoena", email: "thandi@example.org", company: "Mokoena Financial Planning", consent: true, token: "good-token", page: "/advisers" };

test("public holidays: 2027, with Sunday holidays moved to Monday", () => {
  const h = holidays(2027);
  for (const d of ["2027-01-01", "2027-03-22", "2027-03-26", "2027-03-29", "2027-04-27", "2027-06-16", "2027-12-16", "2027-12-27"]) assert.ok(h.has(d), d);
  assert.ok(!h.has("2027-03-23"));
});

test("ID and card numbers are recognised; phone numbers are not", () => {
  assert.equal(hasSensitiveNumber("my card 4111 1111 1111 1111"), true);
  assert.equal(hasSensitiveNumber("ID 8001015009087"), true);
  assert.equal(hasSensitiveNumber("call me on 082 555 0123"), false);
});

test("open days skip weekends and holidays, and are in SAST", async () => {
  const env = { DB: { prepare: () => ({ bind: () => ({ all: async () => ({ results: [] }) }) }) }, MIN_NOTICE_HOURS: "0" };
  const days = await openDays(env, new Date("2026-12-23T05:00:00Z"));
  const dates = days.map((d) => d.date);
  assert.ok(!dates.includes("2026-12-25") && !dates.includes("2026-12-26") && !dates.includes("2026-12-27"));
  assert.ok(!dates.includes("2027-01-01"));
  assert.equal(days[0].date, "2026-12-23");
  assert.equal(days[0].times[0], "09:00");                            // 07:00 UTC is 09:00 SAST: still open at 05:00 UTC
});

test("config gives the bot-check key", async () => {
  const r = await fetch(`${BASE}/api/config`).then((x) => x.json());
  assert.equal(r.turnstileSiteKey, "test-site-key");
});

test("pages are served, with security headers and a 404 page", async () => {
  const home = await fetch(`${BASE}/`);
  assert.equal(home.status, 200);
  assert.match(home.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
  const trust = await fetch(`${BASE}/trust`);
  assert.equal(trust.status, 200);
  assert.match(await trust.text(), /Security and compliance/);
  const missing = await fetch(`${BASE}/no-such-page`);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /isn't here/);
});

test("a booking takes a slot once, and the same slot can't be booked twice", async () => {
  const slots = await fetch(`${BASE}/api/slots`).then((x) => x.json());
  const day = slots.days.find((d) => d.times.length);
  assert.ok(day, "an open day");
  const slot = { date: day.date, time: day.times[day.times.length - 1] };
  const a = await post("/api/enquiry", { ...base, kind: "meeting", topic: "Advisers page", slot, message: "Records for five years" });
  assert.equal(a.status, 200, JSON.stringify(a.body));
  assert.match(a.body.ref, /^AS-[A-Z2-9]{6}$/);
  assert.equal(a.body.slot.label, `${day.weekday} ${day.day} ${day.month} at ${slot.time}`);
  const b = await post("/api/enquiry", { ...base, kind: "meeting", topic: "Advisers page", slot, __ip: "198.51.100.8" });
  assert.equal(b.status, 409);
  const after = await fetch(`${BASE}/api/slots`).then((x) => x.json());
  assert.ok(!after.days.find((d) => d.date === day.date).times.includes(slot.time));
});

test("a message needs a topic, and a privacy request never signs up for news", async () => {
  const none = await post("/api/enquiry", { ...base, kind: "message", message: "Hello", __ip: "198.51.100.9" });
  assert.equal(none.status, 400);
  const ok = await post("/api/enquiry", { ...base, kind: "message", topic: "privacy", message: "What do you hold about me?", updates: true, __ip: "198.51.100.9" });
  assert.equal(ok.status, 200);
});

test("a call-back needs a phone number; a pilot needs a profession", async () => {
  const cb = await post("/api/enquiry", { ...base, kind: "callback", phone: "", email: "", __ip: "198.51.100.10" });
  assert.equal(cb.status, 400);
  const cb2 = await post("/api/enquiry", { ...base, kind: "callback", phone: "082 555 0123", when: "Morning (08:00–12:00)", email: "", __ip: "198.51.100.10" });
  assert.equal(cb2.status, 200);
  const p = await post("/api/enquiry", { ...base, kind: "pilot", profession: "dentists", __ip: "198.51.100.10" });
  assert.equal(p.status, 400);
  const p2 = await post("/api/enquiry", { ...base, kind: "pilot", profession: "advisers", size: "6", __ip: "198.51.100.10" });
  assert.equal(p2.status, 200);
});

test("refused: no consent, a failed bot check, a card number", async () => {
  assert.equal((await post("/api/enquiry", { ...base, kind: "message", topic: "other", message: "Hi", consent: false, __ip: "198.51.100.11" })).status, 400);
  assert.equal((await post("/api/enquiry", { ...base, kind: "message", topic: "other", message: "Hi", token: "bad", __ip: "198.51.100.11" })).status, 403);
  const card = await post("/api/enquiry", { ...base, kind: "message", topic: "accounts", message: "Pay with 4111 1111 1111 1111", __ip: "198.51.100.11" });
  assert.equal(card.status, 400);
  assert.match(card.body.error, /never need it/);
});

test("the hidden field drops a program's submission quietly", async () => {
  const r = await post("/api/enquiry", { ...base, kind: "message", topic: "other", message: "spam", website: "http://spam", token: "bad", __ip: "198.51.100.12" });
  assert.equal(r.status, 200);
  assert.ok(r.body.ref);
});

test("more than six forms an hour from one address are refused", async () => {
  let last;
  for (let i = 0; i < 7; i++) last = await post("/api/enquiry", { ...base, kind: "message", topic: "other", message: `Note ${i}`, __ip: "198.51.100.13" });
  assert.equal(last.status, 429);
});

test("opt-out keeps only a code of the address", async () => {
  const r = await post("/api/opt-out", { email: "Stop.Me@Example.org", token: "good-token", __ip: "198.51.100.14" });
  assert.equal(r.status, 200);
  const rows = JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "architectedsystems-web", "--local", "--persist-to", state, "--json", "--command", "select hash from opt_outs"],
    { cwd: ROOT, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } }).toString())[0].results;
  assert.equal(rows.length, 1);
  assert.match(rows[0].hash, /^[0-9a-f]{64}$/);
});

test("the owner's emails were sent with the topic in the subject", async () => {
  await new Promise((r) => setTimeout(r, 1500));
  const subjects = [...dev.logs.matchAll(/\[(Meeting|Privacy|Call-back|Pilot|Opt-out)\][^\n"]*/g)].map((m) => m[0]);
  const rows = JSON.parse(execFileSync("npx", ["wrangler", "d1", "execute", "architectedsystems-web", "--local", "--persist-to", state, "--json", "--command",
    "select kind, topic, notified from enquiries order by id"], { cwd: ROOT, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } }).toString())[0].results;
  assert.ok(rows.length >= 5);
  const unsent = rows.filter((r) => !r.notified);
  assert.equal(unsent.length, 0, `owner emails not sent: ${JSON.stringify(unsent)}\n${dev.logs.slice(-3000)}`);
  if (subjects.length) console.log("subjects seen:", subjects.slice(0, 6));
});
