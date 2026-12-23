/* Architected Systems website: theme, menu, the pop-ups (phone bar, "Not convinced yet?", "Is your profession next?")
   and the four forms (book a call, call me back, write to us, join a pilot), all answered by /api on this site. */
(() => {
  "use strict";
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const store = {
    get(k) { try { return sessionStorage.getItem(k); } catch { return null; } },
    set(k, v) { try { sessionStorage.setItem(k, v); } catch { /* private mode */ } },
  };
  const page = (() => { try { return JSON.parse($("#page-data")?.textContent || "{}"); } catch { return {}; } })();
  const ACCOUNTS = page.accounts || "accounts@architectedsystems.co.za";

  // ---- theme ------------------------------------------------------------------------------------------------------------
  $$("[data-theme-toggle]").forEach((b) => b.addEventListener("click", () => {
    const dark = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", dark);
    try { localStorage.setItem("as-theme", dark ? "dark" : "light"); } catch { /* storage off */ }
    $$("[data-theme-toggle]").forEach((x) => x.setAttribute("aria-label", dark ? "Switch to light theme" : "Switch to dark theme"));
  }));
  $$("[data-theme-toggle]").forEach((x) => x.setAttribute("aria-label", document.documentElement.classList.contains("dark") ? "Switch to light theme" : "Switch to dark theme"));

  // ---- mobile menu --------------------------------------------------------------------------------------------------------
  const menuBtn = $("[data-menu]"), menu = $("#mobile-nav");
  if (menuBtn && menu) {
    menuBtn.addEventListener("click", () => { const open = menu.classList.toggle("open"); menuBtn.setAttribute("aria-expanded", String(open)); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu.classList.contains("open")) { menu.classList.remove("open"); menuBtn.setAttribute("aria-expanded", "false"); menuBtn.focus(); } });
  }

  // ---- the API ------------------------------------------------------------------------------------------------------------
  async function api(path, body) {
    const r = await fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) } : { headers: { accept: "application/json" } });
    let data = {};
    try { data = await r.json(); } catch { /* not JSON */ }
    if (!r.ok || data.ok === false) throw new Error(data.error || `The form couldn't be sent. Please email ${ACCOUNTS}.`);
    return data;
  }
  let configP = null;
  const config = () => (configP ??= api("/api/config").catch((e) => { configP = null; throw e; }));

  // the bot check: loaded the first time a form opens, shown only when it needs the visitor
  let turnstileP = null;
  function loadTurnstile() {
    return (turnstileP ??= new Promise((ok, fail) => {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
      s.async = true; s.onload = () => ok(window.turnstile); s.onerror = () => { turnstileP = null; fail(new Error("The bot check didn't load. Refresh the page and try again.")); };
      document.head.appendChild(s);
    }));
  }
  async function botCheck(form) {
    const box = $(".cf-turnstile", form);
    if (!box || box.dataset.ready) return;
    box.dataset.ready = "1";
    try {
      const [c, ts] = await Promise.all([config(), loadTurnstile()]);
      box.dataset.widget = ts.render(box, { sitekey: c.turnstileSiteKey, appearance: "interaction-only", action: form.dataset.kind || "form",
        callback: (t) => { form.dataset.token = t; }, "expired-callback": () => { form.dataset.token = ""; }, "error-callback": () => { form.dataset.token = ""; } });
    } catch (e) { box.dataset.ready = ""; showError(form, e.message); }
  }
  function resetBotCheck(form) {
    const box = $(".cf-turnstile", form);
    form.dataset.token = "";
    if (box?.dataset.widget && window.turnstile) window.turnstile.reset(box.dataset.widget);
  }
  function showError(form, msg) { const e = $(".err", form); if (e) { e.textContent = msg; e.classList.toggle("hidden", !msg); } }

  function hidePrompts() { $$(".prompt.show").forEach((p) => p.classList.remove("show")); }

  // ---- dialogs ----------------------------------------------------------------------------------------------------------------
  let lastFocus = null;
  function open(id, topic) {
    const d = document.getElementById(id);
    if (!d) return null;
    lastFocus = document.activeElement;
    $$(".dlg-step", d).forEach((s, i) => s.classList.toggle("hidden", i !== 0));
    $$("form", d).forEach((f) => { f.reset(); showError(f, ""); f.dataset.topic = topic || f.dataset.default || ""; const t = $("[data-topic-label]", f); if (t) { t.textContent = f.dataset.topic; t.parentElement.classList.toggle("hidden", !f.dataset.topic); } botCheck(f); });
    d.showModal();
    hidePrompts();
    return d;
  }
  $$("dialog").forEach((d) => {
    d.addEventListener("click", (e) => { if (e.target === d) d.close(); });
    d.addEventListener("close", () => { lastFocus?.focus?.(); });
    $$("[data-close]", d).forEach((b) => b.addEventListener("click", () => d.close()));
  });
  document.addEventListener("click", (e) => {
    const t = e.target.closest("[data-book],[data-contact],[data-pilot],[data-callback],[data-ways]");
    if (!t) return;
    e.preventDefault();
    if (t.dataset.book !== undefined) openBooking(t.dataset.book || page.reason || "A 15-minute call");
    else if (t.dataset.callback !== undefined) open("dlg-callback", t.dataset.callback || page.reason || "Call me back");
    else if (t.dataset.pilot !== undefined) openPilot(t.dataset.pilot);
    else if (t.dataset.ways !== undefined) open("dlg-ways", t.dataset.ways || page.reason || "");
    else openContact(t.dataset.contact);
  });

  // ---- 1. book a 15-minute call -------------------------------------------------------------------------------------------------
  let slots = null;
  async function openBooking(topic) {
    const d = open("dlg-book", topic);
    if (!d) return;
    const days = $(".days", d), times = $(".times", d), next = $("[data-next]", d), status = $("[data-slot-status]", d);
    days.innerHTML = ""; times.innerHTML = ""; next.disabled = true; status.textContent = "Finding open times…"; status.classList.remove("hidden");
    d.dataset.date = ""; d.dataset.time = "";
    try { slots = await api("/api/slots"); } catch (e) { status.textContent = e.message; return; }
    const avail = slots.days.filter((x) => x.times.length);
    if (!avail.length) { status.innerHTML = `No open times in the next two weeks. Use <button type="button" class="link" data-callback>call me back</button> or <button type="button" class="link" data-contact="meeting">write to us</button>.`; return; }
    status.classList.add("hidden");
    avail.forEach((x, i) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "day"; b.setAttribute("aria-pressed", "false");
      b.innerHTML = `<span>${x.weekday}</span><b>${x.day}</b><span>${x.month}</span>`;
      b.addEventListener("click", () => pickDay(d, x, b));
      days.appendChild(b);
      if (i === 0) pickDay(d, x, b);
    });
    next.onclick = () => {
      $(".dlg-step[data-step='1']", d).classList.add("hidden");
      $(".dlg-step[data-step='2']", d).classList.remove("hidden");
      $("[data-when]", d).textContent = `${d.dataset.label} (South African time)`;
      $("input[name=name]", d).focus();
    };
    $("[data-back]", d).onclick = () => { $(".dlg-step[data-step='2']", d).classList.add("hidden"); $(".dlg-step[data-step='1']", d).classList.remove("hidden"); };
  }
  function pickDay(d, x, btn) {
    $$(".day", d).forEach((b) => b.setAttribute("aria-pressed", String(b === btn)));
    const times = $(".times", d);
    times.innerHTML = "";
    d.dataset.date = x.date; d.dataset.time = ""; $("[data-next]", d).disabled = true;
    x.times.forEach((t) => {
      const b = document.createElement("button");
      b.type = "button"; b.className = "time"; b.textContent = t; b.setAttribute("aria-pressed", "false");
      b.addEventListener("click", () => {
        $$(".time", d).forEach((y) => y.setAttribute("aria-pressed", String(y === b)));
        d.dataset.time = t; d.dataset.label = `${x.weekday} ${x.day} ${x.month} at ${t}`;
        $("[data-next]", d).disabled = false;
      });
      times.appendChild(b);
    });
  }

  // ---- 2. write to us (a topic for every email) ----------------------------------------------------------------------------------
  function openContact(key) {
    const d = open("dlg-contact", "");
    if (!d) return;
    const sel = $("select[name=topic]", d);
    if (key && [...sel.options].some((o) => o.value === key)) sel.value = key;
    syncTopic(d);
  }
  function syncTopic(d) {
    const sel = $("select[name=topic]", d);
    const priv = sel.value === "privacy";
    $("[data-privacy-note]", d).classList.toggle("hidden", !priv);
    $("[data-updates]", d).classList.toggle("hidden", priv);
  }
  const contactDlg = $("#dlg-contact");
  if (contactDlg) $("select[name=topic]", contactDlg).addEventListener("change", () => syncTopic(contactDlg));

  // ---- 3. join a pilot -----------------------------------------------------------------------------------------------------------
  function openPilot(key) {
    const d = open("dlg-pilot", "");
    if (!d) return;
    const sel = $("select[name=profession]", d);
    if (key && [...sel.options].some((o) => o.value === key)) sel.value = key;
  }

  // a form on the page itself (the opt-out page) starts its bot check when the visitor first uses it
  $$("[data-inline] form").forEach((f) => f.addEventListener("focusin", () => botCheck(f), { once: true }));

  // ---- sending any form ----------------------------------------------------------------------------------------------------------
  $$("form[data-kind]").forEach((form) => form.addEventListener("submit", async (e) => {
    e.preventDefault();
    showError(form, "");
    const d = form.closest("dialog") || form.closest("[data-inline]");
    const btn = $("button[type=submit]", form);
    if (!form.reportValidity()) return;
    if (!form.dataset.token) {
      showError(form, "One moment: the bot check is still running. Press the button again in a few seconds.");
      botCheck(form);
      return;
    }
    const fd = Object.fromEntries(new FormData(form).entries());
    const body = { ...fd, kind: form.dataset.kind, page: location.pathname, token: form.dataset.token,
      topic: fd.topic || form.dataset.topic || "", updates: fd.updates === "on", consent: fd.consent === "on" };
    if (form.dataset.kind === "meeting" && d) body.slot = { date: d.dataset.date, time: d.dataset.time };
    btn.disabled = true; const label = btn.innerHTML; btn.textContent = "Sending…";
    try {
      const r = await api(form.dataset.kind === "opt-out" ? "/api/opt-out" : "/api/enquiry", body);
      done(form, r);
    } catch (err) {
      showError(form, err.message);
      resetBotCheck(form);
      if (/just taken/i.test(err.message) && d?.id === "dlg-book") openBooking(form.dataset.topic);
    } finally { btn.disabled = false; btn.innerHTML = label; }
  }));

  function done(form, r) {
    const host = form.closest(".dlg") || form.closest("[data-inline]");
    const ok = $(".ok-step", host);
    $$(".dlg-step", host).forEach((s) => s.classList.add("hidden"));
    form.classList.add("hidden");
    ok.classList.remove("hidden");
    const ref = $("[data-ref]", ok); if (ref && r.ref) ref.textContent = r.ref;
    if (r.slot) {
      $("[data-ok-when]", ok).textContent = r.slot.label;
      const a = $("[data-ics]", ok);
      a.href = URL.createObjectURL(new Blob([ics(r.slot, r.ref)], { type: "text/calendar" }));
    }
    ok.querySelector("h3")?.focus();
  }
  // the visitor's own calendar entry; the video link follows by email
  function ics(slot, ref) {
    const z = (iso) => iso.replace(/[-:]/g, "").replace(/\.\d{3}/, "");
    return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Architected Systems//Website//EN", "METHOD:PUBLISH", "BEGIN:VEVENT",
      `UID:${ref}@architectedsystems.co.za`, `DTSTAMP:${z(new Date().toISOString())}`, `DTSTART:${z(slot.start)}`, `DTEND:${z(slot.end)}`,
      "SUMMARY:15-minute call with Architected Systems", `DESCRIPTION:Reference ${ref}. The video link comes by email from ${ACCOUNTS}.`,
      "END:VEVENT", "END:VCALENDAR", ""].join("\r\n");
  }
  // a dialog that was finished shows its form again next time
  $$("dialog").forEach((d) => d.addEventListener("close", () => { $$("form", d).forEach((f) => f.classList.remove("hidden")); $$(".ok-step", d).forEach((o) => o.classList.add("hidden")); }));

  // ---- the pop-ups ---------------------------------------------------------------------------------------------------------------
  if (!page.popups) return;
  const key = (k) => `as-${k}:${location.pathname}`;
  const bar = $("#sticky-bar"), nc = $("#prompt-nc"), prof = $("#prompt-prof");
  const scrolled = () => (window.scrollY + innerHeight) / Math.max(1, document.documentElement.scrollHeight);
  function show(p, k) { if (!p || store.get(key(k)) || document.querySelector("dialog[open]") || document.querySelector(".prompt.show")) return false; p.classList.add("show"); return true; }
  $$("[data-dismiss]").forEach((b) => b.addEventListener("click", () => { const p = b.closest(".prompt, .sticky-bar"); p.classList.remove("show"); store.set(key(p.id), "1"); }));
  let ncShown = 0;
  const marks = [0.33, 0.6, 0.85];
  function onScroll() {
    const s = scrolled();
    if (bar && !store.get(key("sticky-bar"))) bar.classList.toggle("show", window.scrollY > innerHeight * 0.6);
    if (nc && ncShown < marks.length && s >= marks[ncShown]) { if (show(nc, "prompt-nc")) setTimeout(() => nc.classList.remove("show"), 12000); ncShown++; }
    if (prof && s >= 0.6) show(prof, "prompt-prof");
  }
  addEventListener("scroll", onScroll, { passive: true });
  if (prof) setTimeout(() => show(prof, "prompt-prof"), 40000);
})();
