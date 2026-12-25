// v68: ANVIL 3-day A/B/C split, 5 fixed lifts a day.
// A: squat, bench, row, psoas-situp-single, rev-hyper. B: rdl, ohp, lmr, copenhagen, band-abd. C: heaves, lunge, cossack, seated-bar-rdl, bext.
// Rotation A→B→C→A, per-day drafts across 3 days, Day C ember accent, one-shot migration anvilThreeDayV68 (v67 + v63 saves/backups).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, openApp, closeBrowser, ls, reload } from "./helpers.mjs";
import { KEYS, stewartState, anvilProgress } from "./fixtures.mjs";

let srv;
before(async () => { srv = await startServer(); });
after(async () => { srv?.server.close(); await closeBrowser(); });

const A = ["squat", "bench", "row", "psoas-situp-single", "rev-hyper"];
const B = ["rdl", "ohp", "lmr", "copenhagen", "band-abd"];
const C = ["heaves", "lunge", "cossack", "seated-bar-rdl", "bext"];
const V67 = { anvilXrdlV49: true, neckIsoV50: true, anvilPsoasSitupV58: true, emberSplitV59: true, anvilPsoasDoubleV60: true, anvilWeeklySpecialV61: true, anvilSixLiftV64: true };
const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };

const ex = (id, name, o = {}) => ({ id, name, sets: 3, reps: 8, rest: 90, weight: 0, block: "Day A", ...o });
const tick1 = { setsLog: [{ ok: true, miss: false, reps: 8 }, { ok: false, miss: false }, { ok: false, miss: false }] };

// Stewart's live v67 phone on Day A, mid-session (cossack set 1 ticked), with an Add-on, custom orders and a parked Day B draft (heaves ticked).
const v67DayA = () => stewartState({
  ...V67, dayIndex: 0,
  exercises: [
    ex("squat", "Squat", { weight: 69, ...tick1 }), ex("bench", "Bench Press", { weight: 50 }), ex("row", "Bent over row", { weight: 40, reps: 10 }),
    ex("cossack", "Full-depth Cossack", { bw: true, bilateral: true, levelIndex: 1, ...tick1 }),
    ex("seated-bar-rdl", "Seated Barbell RDL (Resistance band)", { weight: 20, reps: 10 }),
    ex("psoas-situp-single", "Seated Single-Leg Psoas Sit-Up", { bw: true, bilateral: true }),
    ex("curl", "Dumbbell curl", { weight: 10, block: "Add-on" }),
  ],
  liftProgress: { ...anvilProgress(), cossack: { reps: 8, weight: 0, streak: 1, failStreak: 0, levelIndex: 1 }, "seated-bar-rdl": { reps: 10, weight: 20, streak: 0, failStreak: 0 }, "psoas-situp-single": { reps: 10, weight: 0, streak: 0, failStreak: 0 }, lmr: { reps: 10, weight: 0, streak: 2, failStreak: 0 }, bext: { reps: 12, weight: 0, streak: 1, failStreak: 0 }, heaves: { reps: 6, weight: -10, streak: 0, failStreak: 0 } },
  dayOrder: { "anvil:0": ["bench", "squat"], "anvil:1": ["heaves", "rdl"], "ember:0": ["em-bench", "em-squat"] },
  dayDrafts: { "anvil:1": [
    ex("rdl", "RDL", { weight: 80, block: "Day B" }), ex("ohp", "Overhead press", { weight: 40, block: "Day B" }),
    ex("heaves", "Heaves", { bw: true, reps: 6, block: "Day B", ...tick1 }),
    ex("lunge", "Bulgarian split squat", { bw: true, block: "Day B" }), ex("lmr", "Landmine rotation", { bw: true, block: "Day B" }), ex("bext", "Back extension", { bw: true, reps: 12, block: "Day B" }),
  ] },
});

const v63DayA = () => {
  const st = stewartState({
    anvilXrdlV49: true, neckIsoV50: true, anvilPsoasSitupV58: true, emberSplitV59: true, anvilPsoasDoubleV60: true, anvilWeeklySpecialV61: true, dayIndex: 0,
    exercises: [
      ex("squat", "Squat", { weight: 69, ...tick1 }), ex("bench", "Bench Press", { weight: 50 }), ex("row", "Bent over row", { weight: 40 }),
      ex("xrdl", "Crossed-leg straight-leg forward fold / RDL", { weight: 12.5, bilateral: true }), ex("cossack", "Full-depth Cossack", { bw: true, bilateral: true }),
      ex("sgm", "Seated good morning", { weight: 20 }), ex("bext", "Back extension (twist)", { bw: true, reps: 10, finisher: true }), ex("neck", "Neck isometric (4-way)", { sets: 2, bw: true, neckIso: true }),
    ],
    liftProgress: { ...anvilProgress(), xrdl: { reps: 6, weight: 12.5 }, bext: { reps: 12, weight: 0 }, lmr: { reps: 10, weight: 0 } },
  });
  return st;
};

test("fresh install: ANVIL is 3-day A/B/C, 5 lifts each in exact order; blurb says 3-day A/B/C; day bar A B C Mobility fits 390 px", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  await p.setViewport({ width: 390, height: 844 });
  const r = await p.evaluate(() => ({
    prog: getProgram("anvil").days.map((d) => [d.label, d.exercises.map((e) => e.id)]),
    blurb: getProgram("anvil").blurb,
    a: state.exercises.map((e) => e.id),
    bar: [...document.querySelectorAll(".days button")].map((b) => { const r = b.getBoundingClientRect(); return [b.textContent.trim(), Math.round(r.left), Math.round(r.right), Math.round(r.top), b.scrollWidth > b.clientWidth + 1]; }),
    overflow: document.documentElement.scrollWidth > window.innerWidth,
  }));
  assert.deepEqual(r.prog, [["A", A], ["B", B], ["C", C]]);
  assert.deepEqual(r.a, A);
  assert.match(r.blurb, /3-day A\/B\/C/);
  assert.deepEqual(r.bar.map((b) => b[0]), ["A", "B", "C", "Mobility"]);
  assert.ok(r.bar.every((b) => b[1] >= 0 && b[2] <= 390 && !b[4]), "buttons inside 390 px, no clipped labels");
  assert.equal(new Set(r.bar.map((b) => b[3])).size, 1, "one row, no wrapping");
  assert.equal(r.overflow, false);
  for (const [d, ids] of [[1, B], [2, C]]) {
    await p.evaluate((d) => setDay(d), d);
    assert.deepEqual(await p.$$eval("article.card", (els) => els.map((e) => e.id)), ids.map((id) => "ex-" + id));
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth), false);
  }
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("rev-hyper, copenhagen (timed seconds, no AMRAP), band-abd: definitions, notes, and in Add-a-lift", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  const r = await p.evaluate(() => {
    const all = getProgram("anvil").days.flatMap((d) => d.exercises);
    const g = (id) => all.find((e) => e.id === id);
    const rh = g("rev-hyper"), cp = g("copenhagen"), ba = g("band-abd");
    const lib = LIBRARY.flatMap((x) => x.lifts).map((l) => l.id);
    return {
      rh: [rh.name, rh.bw, rh.sets, rh.reps, rh.rest, rh.cap, rh.weight, !!rh.bilateral], rhNote: rh.note, rhAmrap: usesAmrap(rh), rhLabel: targetLabel(rh),
      cp: [cp.name, cp.bw, cp.sets, cp.reps, cp.rest, cp.cap, cp.bilateral], cpNote: cp.note, cpTimed: isPlankSeconds(cp), cpAmrap: usesAmrap(cp), cpLabel: targetLabel(cp),
      ba: [ba.name, ba.bw, ba.sets, ba.reps, ba.rest, ba.cap, ba.bilateral], baNote: ba.note, baLabel: targetLabel(ba),
      lib: ["rev-hyper", "copenhagen", "band-abd"].map((id) => lib.includes(id)),
    };
  });
  assert.deepEqual(r.rh, ["Reverse hyper", true, 3, 12, 60, 20, 0, false]);
  assert.match(r.rhNote, /hips at the edge/i); assert.match(r.rhNote, /no heavy swinging/i);
  assert.equal(r.rhLabel, "3 × 12");
  assert.deepEqual(r.cp, ["Copenhagen hold", true, 3, 20, 45, 45, true]);
  assert.match(r.cpNote, /seconds/i); assert.match(r.cpNote, /inner thigh/i);
  assert.equal(r.cpTimed, true, "copenhagen is a timed hold"); assert.equal(r.cpAmrap, false, "no AMRAP on a timed hold");
  assert.equal(r.cpLabel, "3 × 20s each");
  assert.deepEqual(r.ba, ["Banded standing abduction", true, 3, 12, 45, 20, true]);
  assert.match(r.baNote, /ankle/i); assert.match(r.baNote, /no lean/i);
  assert.equal(r.baLabel, "3 × 12 each");
  assert.deepEqual(r.lib, [true, true, true]);
  // Copenhagen card shows seconds in its target line
  await p.evaluate(() => setDay(1));
  assert.match(await p.$eval("#ex-copenhagen", (el) => el.textContent), /3 × 20s each/);
  assert.doesNotMatch(await p.$eval("#ex-copenhagen", (el) => el.textContent), /AMRAP/);
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("logging rotates A → B → C → A; drafts parked on each of the 3 days come back", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  // fresh app for a clean rotation check
  const app2 = await openApp(srv.url);
  const p2 = app2.page;
  const rot = [];
  for (let i = 0; i < 4; i++) {
    rot.push(await p2.evaluate(() => state.dayIndex));
    await p2.evaluate(() => {
      for (const e of state.exercises) e.setsLog = e.setsLog.map(() => ({ ok: true, miss: false, reps: e.reps }));
      finishLog({});
      ui.panel = "none"; render();
    });
  }
  assert.deepEqual(rot, [0, 1, 2, 0]);
  assert.deepEqual(await p2.evaluate(() => state.history.slice(0, 4).map((h) => h.day)), ["A", "C", "B", "A"]);
  await app2.close();

  // drafts: tick on A, switch to B, tick on B, switch to C, tick on C, back to A/B/C
  const app3 = await openApp(srv.url);
  const p3 = app3.page;
  const tick = (id) => p3.evaluate((id) => { const e = state.exercises.find((x) => x.id === id); e.setsLog[0] = { ok: true, miss: false, reps: e.reps }; save(); }, id);
  const ticked = (id) => p3.evaluate((id) => !!state.exercises.find((x) => x.id === id)?.setsLog?.[0]?.ok, id);
  await tick("squat");
  await p3.evaluate(() => setDay(1)); await tick("rdl");
  await p3.evaluate(() => setDay(2)); await tick("heaves");
  await p3.evaluate(() => setDay(0)); assert.equal(await ticked("squat"), true, "Day A draft");
  await p3.evaluate(() => setDay(1)); assert.equal(await ticked("rdl"), true, "Day B draft");
  await p3.evaluate(() => setDay(2)); assert.equal(await ticked("heaves"), true, "Day C draft");
  await reload(app3);
  assert.equal(await p3.evaluate(() => state.dayIndex), 2);
  assert.equal(await ticked("heaves"), true, "Day C draft survives reload");
  await p3.evaluate(() => setDay(0)); assert.equal(await ticked("squat"), true);
  assert.deepEqual(app.errors, []); assert.deepEqual(app3.errors, []);
  await app.close(); await app3.close();
});

test("OLED theme: Day A cyan, Day B volt, Day C ember orange with white text, Mobility cyan; EMBER / TITAN untouched", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  const snap = () => p.evaluate(() => {
    const cs = (sel, prop = "backgroundColor") => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
    return { theme: document.documentElement.dataset.theme ?? null, bg: cs("body"), card: cs(".card"), dayOn: cs(".days button.on"), dayFg: cs(".days button.on", "color"), install: cs(".install"), installFg: cs(".install", "color"), tab: cs(".tab-bar button.on"), tabFg: cs(".tab-bar button.on", "color"), heading: cs(".block", "color"), logo: cs(".logo", "color"), timer: cs(".timer-bar .big", "color"), accentLabel: document.querySelector(".days button.on")?.textContent.trim() };
  });
  const want = async (theme, accent, fg, label) => {
    const s = await snap();
    assert.equal(s.theme, theme); assert.equal(s.bg, "rgb(0, 0, 0)"); assert.equal(s.card, rgb("#0c0c0e"));
    for (const k of ["dayOn", "install", "tab", "heading", "logo", ...(s.timer ? ["timer"] : [])]) assert.equal(s[k], rgb(accent), `${theme} ${k}`);
    for (const k of ["dayFg", "installFg", "tabFg"]) assert.equal(s[k], fg, `${theme} ${k}`);
    if (label) assert.equal(s.accentLabel, label);
  };
  await want("anvil-a", "#00E5FF", "rgb(0, 0, 0)", "A");
  await p.evaluate(() => setDay(1)); await want("anvil-b", "#CCFF00", "rgb(0, 0, 0)", "B");
  await p.evaluate(() => setDay(2)); await want("anvil-c", "#FF5500", "rgb(255, 255, 255)", "C");
  await p.evaluate(() => { const c = document.querySelector(".card.active"); c.querySelector('[data-act="set"]')?.click(); });
  const ok = await p.$eval(".card.active .set.ok .set-hit", (el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]).catch(() => null);
  if (ok) assert.deepEqual(ok, [rgb("#FF5500"), "rgb(255, 255, 255)"], "ticked set on Day C");
  await p.click('[data-act="panel"][data-p="settings"]');
  assert.deepEqual(await p.$eval(".settings-nav button.on", (el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]), [rgb("#FF5500"), "rgb(255, 255, 255)"]);
  await p.click('[data-act="panel"][data-p="settings"]');
  await p.evaluate(() => setDay(0)); await want("anvil-a", "#00E5FF", "rgb(0, 0, 0)", "A");
  await p.evaluate(() => resetChecks());
  await p.click('[data-act="mobility"]'); await want("anvil-mob", "#00E5FF", "rgb(0, 0, 0)");
  for (const prog of ["ember", "titan"]) {
    await p.evaluate((prog) => setProgram(prog, 0), prog);
    const s = await snap();
    assert.equal(s.theme, null); assert.equal(s.bg, rgb("#0d0d0d")); assert.equal(s.card, rgb("#171717")); assert.equal(s.dayOn, rgb("#ff4d1c"));
    assert.equal(await p.evaluate(() => getProgram(state.programId).days.length), 2, `${prog} stays A/B`);
  }
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("v67 save migrates to A/B/C: kept stats/history, moved lifts keep progress, mid-session work follows the lift, idempotent", async () => {
  const raw = v67DayA();
  const app = await openApp(srv.url, { storage: { [KEYS.STATE]: raw } });
  const p = app.page;
  const s = await ls(p, KEYS.STATE);
  assert.equal(s.anvilThreeDayV68, true);
  assert.deepEqual(s.exercises.map((e) => e.id), [...A, "curl", "cossack"], "Day A layout + Add-on; ticked cossack stays until logged");
  assert.equal(s.exercises[0].setsLog[0].ok, true, "squat tick kept");
  for (const k of ["squat", "bench", "row", "cossack", "rdl", "heaves", "ohp", "lunge", "lmr", "bext", "seated-bar-rdl", "psoas-situp-single"]) assert.deepEqual(s.liftProgress[k], raw.liftProgress[k], `progress ${k} kept`);
  assert.deepEqual(s.history, raw.history, "history byte-for-byte");
  assert.deepEqual(s.dayOrder, { "ember:0": ["em-bench", "em-squat"] });
  assert.equal(s.dayDrafts["anvil:1"], undefined, "Day B draft had no work left on Day B lifts, so nothing parked there");
  assert.deepEqual(s.dayDrafts["anvil:2"].map((e) => e.id), ["heaves", "lunge", "cossack", "seated-bar-rdl", "bext"], "ticked heaves carried to Day C draft");
  await p.evaluate(() => setDay(1));
  assert.deepEqual(await p.evaluate(() => state.exercises.map((e) => e.id)), B);
  await p.evaluate(() => setDay(2));
  const c = await p.evaluate(() => state.exercises.map((e) => [e.id, e.name, e.reps, e.weight, e.levelIndex, e.setsLog.some((x) => x.ok)]));
  assert.deepEqual(c.map((x) => x[0]), C);
  assert.equal(c.find((x) => x[0] === "heaves")[5], true, "parked heaves tick restored on Day C");
  assert.equal(c.find((x) => x[0] === "heaves")[3], -10);
  assert.deepEqual(c.find((x) => x[0] === "cossack").slice(2, 5), [8, 0, 1], "cossack keeps reps, kg and ladder stage");
  assert.deepEqual(c.find((x) => x[0] === "seated-bar-rdl").slice(3, 4), [20]);
  assert.deepEqual(c.find((x) => x[0] === "bext").slice(1, 3), ["Back extension", 12]);
  const once = await ls(p, KEYS.STATE);
  await reload(app); await reload(app);
  const thrice = await ls(p, KEYS.STATE);
  assert.deepEqual(thrice.exercises.map((e) => e.id), once.exercises.map((e) => e.id));
  assert.deepEqual(thrice.liftProgress, once.liftProgress); assert.deepEqual(thrice.history, once.history); assert.deepEqual(thrice.dayDrafts, once.dayDrafts);
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("Import: old v67 and v63 backups migrate to A/B/C cleanly; a v68 backup round-trips; EMBER untouched", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  for (const old of [v67DayA(), v63DayA()]) {
    const r = await p.evaluate((bk) => { applyBackup(bk); return { ids: state.exercises.map((e) => e.id), lp: state.liftProgress, h: state.history, days: getProgram("anvil").days.length }; }, old);
    assert.equal(r.days, 3);
    assert.deepEqual(r.ids.slice(0, 5), A);
    assert.ok(r.ids.includes("curl") || !old.exercises.some((e) => e.id === "curl"));
    assert.deepEqual(r.lp.bext, old.liftProgress.bext); assert.deepEqual(r.lp.lmr, old.liftProgress.lmr); assert.deepEqual(r.h, old.history);
    const c = await p.evaluate(() => { setDay(2); return state.exercises.map((e) => e.id); });
    assert.deepEqual(c, C);
    await p.evaluate(() => setDay(0));
  }
  await p.evaluate(() => exportBackup());
  await new Promise((res) => setTimeout(res, 200));
  const exported = JSON.parse((await p.evaluate(() => window.__exports)).at(-1));
  assert.equal(exported.anvilThreeDayV68, true);
  const before = await p.evaluate(() => state.exercises.map((e) => e.id));
  const back = await p.evaluate((bk) => { applyBackup(bk); return state.exercises.map((e) => e.id); }, exported);
  assert.deepEqual([...back].sort(), [...before].sort());
  const em = await openApp(srv.url, { storage: { [KEYS.STATE]: { programId: "ember", dayIndex: 1, emberSplitV59: true, exercises: [], history: [], liftProgress: {} } } });
  assert.deepEqual((await ls(em.page, KEYS.STATE)).exercises.map((e) => e.id), ["em-rdl", "em-bss", "em-press", "em-heaves", "em-plank", "em-neck"]);
  assert.deepEqual(em.errors, []); await em.close();
  assert.deepEqual(app.errors, []);
  await app.close();
});
