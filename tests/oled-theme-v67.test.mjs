// v67 OLED black theme for ANVIL only: Day A electric cyan (#00E5FF), Day B volt lime (#CCFF00), Mobility cyan.
// Switching days updates the theme live. EMBER / TITAN keep their original palette.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { startServer, openApp, closeBrowser } from "./helpers.mjs";

let srv;
before(async () => { srv = await startServer(); });
after(async () => { srv?.server.close(); await closeBrowser(); });

const rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; };
const CYAN = rgb("#00E5FF"), VOLT = rgb("#CCFF00");

const snap = (p) => p.evaluate(() => {
  const cs = (sel, prop = "backgroundColor") => { const el = document.querySelector(sel); return el ? getComputedStyle(el)[prop] : null; };
  const root = getComputedStyle(document.documentElement);
  const active = document.querySelector(".card.active");
  const okSet = active && active.querySelector(".set.ok .set-hit");
  return {
    theme: document.documentElement.dataset.theme ?? null,
    day: state.dayIndex, mobile: !!state.mobile, program: state.programId,
    body: cs("body"), card: cs(".card"), timerBar: cs(".timer-bar"), fg: root.getPropertyValue("--fg").trim(),
    primary: root.getPropertyValue("--primary").trim(), primaryFg: root.getPropertyValue("--primary-fg").trim(),
    install: cs(".install"), installFg: cs(".install", "color"),
    dayOn: cs(".days button.on"), dayOnFg: cs(".days button.on", "color"),
    activeBorder: active ? getComputedStyle(active).boxShadow : null,
    heading: cs(".block", "color"), logo: cs(".logo", "color"),
    timerDigits: cs(".timer-bar .big", "color"), restDigits: cs(".rest-box .big", "color"),
    okSet: okSet ? getComputedStyle(okSet).backgroundColor : null, okSetFg: okSet ? getComputedStyle(okSet).color : null,
    tabOn: cs(".tab-bar button.on"), tabOnFg: cs(".tab-bar button.on", "color"),
    themeColor: document.querySelector('meta[name="theme-color"]').content,
  };
});

async function tickFirstSet(p) {
  await p.evaluate(() => { const c = document.querySelector(".card.active"); c && c.querySelector('[data-act="set"]')?.click(); });
}

test("ANVIL Day A: OLED black + electric cyan on every accented control", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  await tickFirstSet(p);
  const s = await snap(p);
  assert.equal(s.program, "anvil"); assert.equal(s.day, 0);
  assert.equal(s.theme, "anvil-a");
  assert.equal(s.body, "rgb(0, 0, 0)");
  assert.equal(s.card, rgb("#0c0c0e"));
  assert.equal(s.timerBar, rgb("#070709"));
  assert.equal(s.fg, "#ffffff");
  assert.equal(s.primary, "#00E5FF");
  for (const k of ["install", "dayOn", "tabOn"]) assert.equal(s[k], CYAN, k);
  for (const k of ["installFg", "dayOnFg", "tabOnFg"]) assert.equal(s[k], "rgb(0, 0, 0)", k);
  assert.match(s.activeBorder, /rgb\(0, 229, 255\)/);
  assert.equal(s.heading, CYAN); assert.equal(s.logo, CYAN);
  assert.equal(s.timerDigits, CYAN);
  if (s.restDigits) assert.equal(s.restDigits, CYAN);
  assert.equal(s.okSet, CYAN, "ticked set uses the accent"); assert.equal(s.okSetFg, "rgb(0, 0, 0)");
  assert.equal(s.themeColor, "#000000");
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("ANVIL Day B: volt lime; switching days updates the theme live (A → B → A) and Mobility falls back to cyan", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  await p.click('[data-act="day"][data-d="1"]');
  await tickFirstSet(p);
  let s = await snap(p);
  assert.equal(s.day, 1); assert.equal(s.theme, "anvil-b");
  assert.equal(s.body, "rgb(0, 0, 0)"); assert.equal(s.card, rgb("#0c0c0e"));
  assert.equal(s.primary, "#CCFF00");
  for (const k of ["install", "dayOn", "tabOn", "heading", "logo", "timerDigits", "okSet"]) assert.equal(s[k], VOLT, k);
  for (const k of ["installFg", "dayOnFg", "tabOnFg", "okSetFg"]) assert.equal(s[k], "rgb(0, 0, 0)", k);
  assert.match(s.activeBorder, /rgb\(204, 255, 0\)/);
  // Settings modal follows the Day B accent
  await p.click('[data-act="panel"][data-p="settings"]');
  const nav = await p.$eval(".settings-nav button.on", (el) => [getComputedStyle(el).backgroundColor, getComputedStyle(el).color]);
  assert.deepEqual(nav, [VOLT, "rgb(0, 0, 0)"]);
  assert.equal(await p.$eval(".settings-sheet", (el) => getComputedStyle(el).backgroundColor), "rgb(0, 0, 0)");
  await p.click('[data-act="panel"][data-p="settings"]');
  // live switch back to A
  await p.click('[data-act="day"][data-d="0"]');
  s = await snap(p);
  assert.equal(s.theme, "anvil-a"); assert.equal(s.dayOn, CYAN); assert.equal(s.heading, CYAN);
  await p.click('[data-act="day"][data-d="1"]');
  s = await snap(p);
  assert.equal(s.theme, "anvil-b"); assert.equal(s.dayOn, VOLT);
  // Mobility: cyan (only opens once the session is cleared)
  await p.evaluate(() => resetChecks());
  await p.click('[data-act="mobility"]');
  s = await snap(p);
  assert.equal(s.mobile, true); assert.equal(s.theme, "anvil-mob");
  assert.equal(s.body, "rgb(0, 0, 0)"); assert.equal(s.primary, "#00E5FF"); assert.equal(s.tabOn, CYAN);
  assert.deepEqual(app.errors, []);
  await app.close();
});

test("EMBER and TITAN keep their original palette on both days", async () => {
  const app = await openApp(srv.url);
  const p = app.page;
  for (const prog of ["ember", "titan"]) {
    for (const d of [0, 1]) {
      await p.evaluate((prog, d) => setProgram(prog, d), prog, d);
      await tickFirstSet(p);
      const s = await snap(p);
      assert.equal(s.program, prog);
      assert.equal(s.theme, null, `${prog} has no OLED theme`);
      assert.equal(s.body, rgb("#0d0d0d"), `${prog} bg`);
      assert.equal(s.card, rgb("#171717"), `${prog} card`);
      assert.equal(s.primary, "#ff4d1c", `${prog} accent`);
      assert.equal(s.dayOn, rgb("#ff4d1c"));
      assert.equal(s.tabOn, rgb("#ff4d1c"));
      if (s.okSet) assert.equal(s.okSet, rgb("#2ecc71"), `${prog} ticked set stays green`);
      assert.equal(s.themeColor, "#0d0d0d");
    }
  }
  // back to ANVIL → OLED returns
  await p.evaluate(() => setProgram("anvil", 1));
  const s = await snap(p);
  assert.equal(s.theme, "anvil-b"); assert.equal(s.body, "rgb(0, 0, 0)");
  assert.deepEqual(app.errors, []);
  await app.close();
});
