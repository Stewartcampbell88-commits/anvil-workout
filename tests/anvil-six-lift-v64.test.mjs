// v64: ANVIL fixed 6-lift A/B split (no supersets, no rolling slots, no weekly special).
// Day A: squat, bench, row, cossack, seated-bar-rdl, psoas-situp-single. Day B: rdl, ohp, heaves, lunge, lmr, bext ("Back extension").
// seated-bar-rdl never changes kg/reps by itself (progress = stronger band). Migration flag anvilSixLiftV64.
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
const V63 = { anvilXrdlV49: true, neckIsoV50: true, anvilPsoasSitupV58: true, emberSplitV59: true, anvilPsoasDoubleV60: true, anvilWeeklySpecialV61: true };

// Stewart's live v63 phone on Day A mid-session (squat set 1 ticked), with an Add-on, kept specials, custom orders, parked Day B draft.
const v63DayA = () => {
  const st = stewartState({
    ...V63, dayIndex: 0,
    weeklySpecial: { anvil: { idx: 2, count: 1, kept: ["sl-bridge"] } },
    exercises: [
      { id: "squat", name: "Squat", sets: 3, reps: 8, rest: 120, weight: 69, block: "Day A", streak: 1, setsLog: [{ ok: true, miss: false, reps: 8 }, { ok: false, miss: false }, { ok: false, miss: false }] },
      { id: "bench", name: "Bench Press", sets: 3, reps: 8, rest: 120, weight: 50, block: "Day A", streak: 2 },
      { id: "row", name: "Bent over row", sets: 3, reps: 10, rest: 90, weight: 40, block: "Day A" },
      { id: "xrdl", name: "Crossed-leg straight-leg forward fold / RDL", sets: 3, reps: 6, rest: 75, weight: 12.5, bilateral: true, block: "Day A" },
      { id: "cossack", name: "Full-depth Cossack", sets: 3, reps: 8, rest: 45, weight: 0, bw: true, bilateral: true, block: "Day A", levelIndex: 1 },
      { id: "sgm", name: "Seated good morning", sets: 3, reps: 8, rest: 90, weight: 20, block: "Day A" },
      { id: "bext", name: "Back extension (twist)", sets: 3, reps: 10, rest: 60, weight: 0, bw: true, block: "Day A", finisher: true },
      { id: "neck", name: "Neck isometric (4-way)", sets: 2, reps: 10, rest: 30, weight: 0, bw: true, block: "Day A", neckIso: true, finisher: true },
      { id: "curl", name: "Dumbbell curl", sets: 3, reps: 10, rest: 60, weight: 10, block: "Add-on" },
    ],
    liftProgress: { ...anvilProgress(), xrdl: { reps: 6, weight: 12.5, streak: 1, failStreak: 0 }, sgm: { reps: 8, weight: 20, streak: 0, failStreak: 0 }, neck: { reps: 10, weight: 0, streak: 0, failStreak: 0 }, ohp: { reps: 8, weight: 40, streak: 1, failStreak: 0 }, lunge: { reps: 8, weight: 0, streak: 0, failStreak: 0 }, lmr: { reps: 10, weight: 0, streak: 2, failStreak: 0 }, bext: { reps: 12, weight: 0, streak: 1, failStreak: 0 } },
    dayOrder: { "anvil:0": ["bench", "squat", "row"], "anvil:1": ["heaves", "rdl", "ohp"], "ember:0": ["em-bench", "em-squat"] },
    dayDrafts: { "anvil:1": [
      { id: "rdl", name: "RDL", sets: 3, reps: 8, rest: 120, weight: 80, block: "Day B", setsLog: [{ ok: true, miss: false, reps: 8 }, { ok: false, miss: false }, { ok: false, miss: false }] },
      { id: "psoas-situp", name: "Double-leg psoas sit-up", sets: 3, reps: 8, rest: 45, weight: 0, bw: true, block: "Day B", setsLog: [{ ok: true, miss: false, reps: 8 }, { ok: false, miss: false }, { ok: false, miss: false }] },
      { id: "ws-tib-raise", name: "Tibialis raise", sets: 3, reps: 15, rest: 45, weight: 0, bw: true, block: "Weekly special", setsLog: [{ ok: true, miss: false, reps: 15 }, { ok: false, miss: false }, { ok: false, miss: false }] },
    ] },
  });
  st.history[0] = { ...st.history[0], lifts: [...st.history[0].lifts, { id: "bext", name: "Back extension (twist)", weight: 0, reps: 12, clean: true, sets: [] }] };
  return st;
};

test("fresh install: exact Day A / Day B order, 6 each; seated-bar-rdl 20 kg 3×10 with kg stepper, no AMRAP; psoas single fresh; bext 'Back extension'", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  const r = await p.evaluate(() => ({
    prog: getProgram("anvil").days.map((d) => d.exercises.map((e) => e.id)),
    a: state.exercises.map((e) => e.id),
    sbr: state.exercises.find((e) => e.id === "seated-bar-rdl"),
    ps: state.exercises.find((e) => e.id === "psoas-situp-single"),
    ws: Object.keys(WS_PROGRAMS),
  }));
  assert.deepEqual(r.prog, [A, B, C]);
  assert.deepEqual(r.a, A);
  assert.deepEqual([r.ps.name, r.ps.bw, r.ps.sets, r.ps.reps, r.ps.bilateral, r.ps.cap, r.ps.rest, r.ps.weight], ["Seated Single-Leg Psoas Sit-Up", true, 3, 8, true, 12, 45, 0]);
  assert.ok(r.ps.note && r.ps.note.length > 20);
  assert.deepEqual(await p.$$eval("article.card", (els) => els.map((e) => e.id)), A.map((id) => "ex-" + id));
  assert.deepEqual(r.ws, [], "weekly special retired");
  await p.evaluate(() => setDay(2));
  const sbr = await p.evaluate(() => state.exercises.find((e) => e.id === "seated-bar-rdl"));
  assert.deepEqual([sbr.name, sbr.weight, sbr.sets, sbr.reps, sbr.rest, !!sbr.bw], ["Seated Barbell RDL (Resistance band)", 20, 3, 10, 90, false]);
  assert.equal(await p.evaluate(() => usesAmrap(state.exercises.find((e) => e.id === "seated-bar-rdl"))), false);
  assert.match(sbr.note, /band/i); assert.match(sbr.note, /never more bar weight/i);
  assert.ok(await p.$('#ex-seated-bar-rdl [data-act="weight"]'), "manual kg stepper present");
  assert.match(await p.$eval("#ex-seated-bar-rdl", (el) => el.textContent), /20/);
  await p.evaluate(() => setDay(1));
  assert.deepEqual(await p.evaluate(() => state.exercises.map((e) => e.id)), B);
  const bext = await p.evaluate(() => { setDay(2); return state.exercises.find((e) => e.id === "bext"); });
  assert.equal(bext.name, "Back extension"); assert.doesNotMatch(bext.note, /rotate|alternate sides/i); assert.match(bext.note, /No twist/);
  assert.deepEqual(await p.$$eval("article.card", (els) => els.map((e) => e.id)), C.map((id) => "ex-" + id));
  const howto = await p.evaluate(() => [HOWTO.bext.cues.join(" "), HOWTO.bext.mistakes.join(" "), !!HOWTO["seated-bar-rdl"]]);
  assert.doesNotMatch(howto[0] + " " + howto[1], /rotate your chest|Twisting before/i); assert.equal(howto[2], true);
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("seated-bar-rdl: logging 3×10 (even AMRAP reps) never bumps kg or reps and never asks the ROM question; manual kg stays", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  await p.evaluate(() => setDay(2)); // v68: seated-bar-rdl lives on Day C
  for (let i = 0; i < 4; i++) {
    const r = await p.evaluate(() => {
      const ei = state.exercises.findIndex((e) => e.id === "seated-bar-rdl");
      state.exercises[ei].setsLog = state.exercises[ei].setsLog.map(() => ({ ok: true, miss: false, reps: 12 }));
      const asks = logSession({ dry: true });
      ui.pending = null;
      logSession();
      const ex = state.exercises.find((e) => e.id === "seated-bar-rdl");
      return { asks: asks.map((a) => a.id), w: ex.weight, reps: ex.reps, panel: ui.panel, prog: state.liftProgress["seated-bar-rdl"], lift: state.history[0].lifts.find((l) => l.id === "seated-bar-rdl") };
    });
    assert.ok(!r.asks.includes("seated-bar-rdl"), "no ROM bump question");
    assert.notEqual(r.panel, "rom-ask");
    assert.deepEqual([r.w, r.reps], [20, 10]);
    assert.deepEqual([r.prog.weight, r.prog.reps], [20, 10]);
    assert.equal(r.lift.weight, 20);
  }
  // Manual kg change sticks and is not reset by logging
  const m = await p.evaluate(() => {
    const ei = state.exercises.findIndex((e) => e.id === "seated-bar-rdl");
    state.exercises[ei] = { ...state.exercises[ei], weight: 25 };
    state.exercises[ei].setsLog = state.exercises[ei].setsLog.map(() => ({ ok: true, miss: false, reps: 10 }));
    logSession();
    return state.exercises.find((e) => e.id === "seated-bar-rdl").weight;
  });
  assert.equal(m, 25);
  await reload(app);
  assert.equal(await p.evaluate(() => state.exercises.find((e) => e.id === "seated-bar-rdl").weight), 25);
  // Missed sets don't drop kg either (no reset-week drop)
  const miss = await p.evaluate(() => {
    for (let k = 0; k < 3; k++) {
      const ei = state.exercises.findIndex((e) => e.id === "seated-bar-rdl");
      state.exercises[ei].setsLog = state.exercises[ei].setsLog.map(() => ({ ok: false, miss: true, reps: 5 }));
      logSession();
    }
    return state.exercises.find((e) => e.id === "seated-bar-rdl").weight;
  });
  assert.equal(miss, 25);
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("v63 save migrates to the 6-lift layout: kept stats/history, bext renamed with stats, new lifts fresh, orders/drafts cleaned; idempotent", async () => {
  const raw = v63DayA();
  const app = await openApp(srv.url, { storage: { [KEYS.STATE]: raw } });
  const p = app.page;
  const s = await ls(p, KEYS.STATE);
  assert.deepEqual(s.exercises.map((e) => e.id), [...A, "curl"]);
  assert.equal(s.exercises[0].setsLog[0].ok, true, "in-progress squat set kept");
  assert.equal(s.exercises[0].weight, 69);
  assert.equal(s.liftProgress["psoas-situp-single"], undefined, "starts fresh");
  for (const k of ["squat", "bench", "row", "cossack", "rdl", "heaves", "ohp", "lunge", "lmr", "bext", "xrdl", "sgm", "neck"]) assert.deepEqual(s.liftProgress[k], raw.liftProgress[k], `progress ${k} kept`);
  assert.deepEqual(s.history, raw.history, "history byte-for-byte");
  assert.equal(s.anvilSixLiftV64, true);
  assert.deepEqual(s.dayOrder, { "ember:0": ["em-bench", "em-squat"] });
  assert.deepEqual(s.dayDrafts["anvil:1"].map((e) => e.id), ["rdl"], "parked Day B draft loses lifts that left Day B");
  await p.evaluate(() => setDay(2));
  const c = await p.evaluate(() => state.exercises.map((e) => [e.id, e.name, e.reps]));
  assert.deepEqual(c.map((x) => x[0]), C);
  const bext = c.find((x) => x[0] === "bext");
  assert.deepEqual([bext[1], bext[2]], ["Back extension", 12], "bext keeps its stats under the new name");
  await p.evaluate(() => setDay(1));
  const b = await p.evaluate(() => state.exercises.map((e) => [e.id, e.name, e.reps, e.setsLog.some((x) => x.ok)]));
  assert.deepEqual(b.map((x) => x[0]), B);
  assert.equal(b[0][3], true, "parked RDL tick restored");
  assert.equal((await p.evaluate(() => state.liftProgress.lmr.reps)), 10);
  const once = await ls(p, KEYS.STATE);
  await reload(app); await reload(app);
  const thrice = await ls(p, KEYS.STATE);
  assert.deepEqual(thrice.exercises.map((e) => e.id), once.exercises.map((e) => e.id));
  assert.deepEqual(thrice.liftProgress, once.liftProgress); assert.deepEqual(thrice.history, once.history);
  await p.evaluate(() => { ui.panel = "settings"; ui.settingsTab = "progress"; render(); ui.settingsTab = "history"; render(); });
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("Import: an old v63 backup migrates cleanly; a v64 backup round-trips; EMBER untouched", async () => {
  const app = await openApp(srv.url);
  const old = v63DayA();
  const r = await app.page.evaluate((bk) => { applyBackup(bk); return { ids: state.exercises.map((e) => e.id), flag: true, lp: state.liftProgress, h: state.history }; }, old);
  assert.deepEqual(r.ids, [...A, "curl"]);
  assert.deepEqual(r.lp.bext, old.liftProgress.bext); assert.deepEqual(r.h, old.history);
  await app.page.evaluate(() => { moveExercise(0, 1); exportBackup(); });
  await new Promise((res) => setTimeout(res, 200));
  const exported = JSON.parse((await app.page.evaluate(() => window.__exports)).at(-1));
  assert.equal(exported.anvilSixLiftV64, true);
  const moved = await app.page.evaluate(() => state.exercises.map((e) => e.id));
  assert.deepEqual(moved.slice(0, 2), ["bench", "squat"], "move worked before export");
  const back = await app.page.evaluate((bk) => { applyBackup(bk); return { ids: state.exercises.map((e) => e.id), w: state.liftProgress["seated-bar-rdl"]?.weight ?? 20 }; }, exported);
  assert.deepEqual([...back.ids].sort(), [...moved].sort(), "same lifts after re-import");
  assert.equal(back.w, 20);
  const em = await openApp(srv.url, { storage: { [KEYS.STATE]: { programId: "ember", dayIndex: 1, emberSplitV59: true, exercises: [], history: [], liftProgress: {} } } });
  assert.deepEqual((await ls(em.page, KEYS.STATE)).exercises.map((e) => e.id), ["em-rdl", "em-bss", "em-press", "em-heaves", "em-plank", "em-neck"]);
  assert.deepEqual(em.errors, []); await em.close();
  assert.deepEqual(app.errors, []);
  await app.close();
});
