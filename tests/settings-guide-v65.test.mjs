// Follow-up: the long instruction paragraph at the bottom of the Workout screen is hidden on every day;
// the same rules live in Settings → How-to as short sections.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, openApp, closeBrowser } from "./helpers.mjs";

let srv;
before(async () => { srv = await startServer(); });
after(async () => { srv?.server.close(); await closeBrowser(); });

const RULES = [
  "Tap the big number to complete that set (tap again clears).",
  "First tap = side 1 done → short Switch sides countdown.",
  "Tap again after side 2 to log the set.",
  "Switch time is in ✏️ Edit (0 = off).",
  "− / + dial that set’s reps — going below the target marks it failed (red).",
  "Leave a lift blank or skip — it won’t count.",
  "Weight − can go negative (assist kg; less assist = progress).",
  "Last set AMRAP on most lifts — hit target+2 (or more) to add 2.5kg next time.",
  "Timed holds and early heave stages skip AMRAP.",
  "Ember / Anvil / Titan: 3 clean at a rung climbs 6→8→10→12, then 3×6 +2.5kg (plank waves 20→30→20s, no kg).",
  "AMRAP load bump skips the wave climb that session.",
  "Heaves ladder: hang → feet assist → negatives → full (auto-graduate after wave).",
  "ANVIL Cossack ladder: supported → short → full depth → goblet (auto-graduate after wave; kg on final).",
  "Titan plate bench: 3 clean at 3×12 @ ≥10kg → barbell 3×6 @ 20kg (AMRAP at 12 @ ≥10kg also graduates).",
  "Other programs: 3 clean → +2 reps (or +2.5 kg at cap).",
  "3 short sessions → reset week (drop kg first if loaded).",
];

test("workout screen: no instruction footer on ANVIL Day A / Day B, EMBER, TITAN or Mobility", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  for (const [pid, day] of [["anvil", 0], ["anvil", 1], ["ember", 0], ["ember", 1], ["titan", 0]]) {
    const r = await p.evaluate((pid, day) => {
      setProgram(pid, day);
      const txt = document.querySelector("#app").textContent;
      return { foot: document.querySelectorAll("#app p.foot").length, tap: txt.includes("Tap the big number"), week: txt.includes("reset week (drop kg first if loaded)"), log: !!document.querySelector("#log-session") };
    }, pid, day);
    assert.deepEqual(r, { foot: 0, tap: false, week: false, log: true }, `${pid} day ${day}`);
  }
  const mob = await p.evaluate(() => { setProgram("anvil", 0); enterMobility(); const txt = document.querySelector("#app").textContent; return [document.querySelectorAll("#app p.foot").length, txt.includes("Tap the big number")]; });
  assert.deepEqual(mob, [0, false]);
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("Settings → How-to tab shows every rule as short sections; other tabs still work", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  await p.click('[data-act="panel"][data-p="settings"]');
  const tabs = await p.$$eval('[data-act="settings-tab"]', (els) => els.map((e) => [e.dataset.tab, e.textContent.trim()]));
  assert.deepEqual(tabs.map((t) => t[0]), ["program", "sound", "history", "progress", "guide", "backup", "about"]);
  assert.equal(tabs.find((t) => t[0] === "guide")[1], "How-to");
  await p.click('[data-act="settings-tab"][data-tab="guide"]');
  assert.ok(await p.$('[data-act="settings-tab"][data-tab="guide"].on'));
  const secs = await p.$$eval("[data-guide-sec]", (els) => els.map((e) => e.querySelector(".tiny").textContent));
  assert.deepEqual(secs, ["Logging sets", "“Each side” lifts", "Weight", "AMRAP (last set)", "Progression", "Ladders", "Reset week"]);
  const items = await p.$$eval("[data-guide] li", (els) => els.map((e) => e.textContent.trim()));
  for (const r of RULES) assert.ok(items.includes(r), `guide has: ${r}`);
  assert.equal(items.length, RULES.length);
  for (const tab of ["program", "sound", "history", "progress", "backup", "about"]) {
    await p.click(`[data-act="settings-tab"][data-tab="${tab}"]`);
    assert.equal(await p.$("[data-guide]"), null, `${tab} doesn't show the guide`);
  }
  assert.deepEqual(app.errors, []);
  await app.close();
});
