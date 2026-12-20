// ANVIL · Logging sets, progression (wave / AMRAP / ladders / balance chain), rest timer, updates, body weight.
// Classic script (shared global scope, no build step); load order is set in index.html.
// ---- Overall workout clock (v47): starts at the first logged set, runs off timestamps in its own
// K()-prefixed key, so screen lock / background / closing the app don't matter. Stops when the session is logged.
const WORKOUT_CLOCK_KEY = K("anvil_workout_clock_v1");
const CLOCK_IDLE_MS = 90 * 60 * 1000;   // no set for 90+ min → treat the session as forgotten
const CLOCK_TAIL_MS = 5 * 60 * 1000;    // ... and end it at last set + 5 min
function loadClock(){
  try {
    const c = JSON.parse(localStorage.getItem(WORKOUT_CLOCK_KEY) || "null");
    return (c && Number.isFinite(c.startedAt) && Number.isFinite(c.lastSetAt)) ? c : null;
  } catch { return null; }
}
function saveClock(c){ try { if (c) localStorage.setItem(WORKOUT_CLOCK_KEY, JSON.stringify(c)); else localStorage.removeItem(WORKOUT_CLOCK_KEY); } catch {} }
function clockClear(){ saveClock(null); syncClockTicker(); }
/** A set was just logged: start the clock (or restart it after a 90+ min gap) and note the time. */
function clockNoteSet(now = Date.now()){
  const c = loadClock();
  if (!c || now - c.lastSetAt > CLOCK_IDLE_MS) saveClock({ startedAt: now, lastSetAt: now });
  else saveClock({ ...c, lastSetAt: Math.max(c.lastSetAt, now) });
}
function clockEndAt(c, now = Date.now()){ return (now - c.lastSetAt > CLOCK_IDLE_MS) ? c.lastSetAt + CLOCK_TAIL_MS : now; }
function clockElapsedSec(now = Date.now()){
  const c = loadClock();
  return c ? Math.max(0, Math.floor((clockEndAt(c, now) - c.startedAt) / 1000)) : null;
}
/** Timing to save on a session (null when no set started the clock, e.g. sets ticked before v47). */
function workoutTiming(now = Date.now()){
  const c = loadClock();
  if (!c) return null;
  const durationSec = Math.max(0, Math.round((clockEndAt(c, now) - c.startedAt) / 1000));
  return { startedAt: new Date(c.startedAt).toISOString(), endedAt: new Date(c.startedAt + durationSec * 1000).toISOString(), durationSec };
}
function fmtClock(sec){
  const s = Math.max(0, Math.floor(sec)), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60;
  return h ? `${h}:${String(m).padStart(2,"0")}:${String(r).padStart(2,"0")}` : `${m}:${String(r).padStart(2,"0")}`;
}
function fmtDurMin(sec){
  const m = Math.max(1, Math.round((Number(sec) || 0) / 60));
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2,"0")} min`;
}
// Header clock: ticks once a second only while the page is visible and a clock is running.
let clockTimer = null;
function clockTick(){
  const sec = clockElapsedSec();
  if (sec == null) { syncClockTicker(); return; }
  document.querySelectorAll("[data-wclock]").forEach(el => { const t = fmtClock(sec); if (el.textContent !== t) el.textContent = t; });
}
function syncClockTicker(){
  const want = document.visibilityState !== "hidden" && !!loadClock() && !!document.querySelector("[data-wclock]");
  if (want && !clockTimer) clockTimer = setInterval(clockTick, 1000);
  else if (!want && clockTimer) { clearInterval(clockTimer); clockTimer = null; }
}
document.addEventListener("visibilitychange", () => { syncClockTicker(); if (document.visibilityState === "visible") clockTick(); });

function markSet(ei, si){
  const wasResolved = exerciseResolved(state.exercises[ei]);
  const prev = state.exercises[ei]?.setsLog?.[si];
  if (prev && !prev.ok && !prev.miss) clockNoteSet();
  state.exercises = state.exercises.map((ex,i) => {
    if (i!==ei) return ex;
    const log = ex.setsLog.map((s,j) => {
      if (j!==si) return s;
      const logged = s.ok || s.miss;
      if (!logged) {
        const r = s.reps ?? ex.reps;
        // Pass/fail only on rep-box tap: at/above target = ok, below = miss
        if (r >= ex.reps) return {ok:true, miss:false, reps:r};
        return {ok:false, miss:true, reps:r};
      }
      // Clear completion; keep any adjusted reps
      return s.reps != null ? {ok:false, miss:false, reps:s.reps} : {ok:false, miss:false};
    });
    return {...ex, skipped:false, setsLog:log};
  });
  const ex = state.exercises[ei];
  const justFinished = !wasResolved && exerciseResolved(ex) && !ex.skipped;
  if (justFinished) ensureExpandedEx().delete(ex.id);
  save(); render();
  return justFinished;
}
function bumpWeight(ei, d){
  state.exercises = state.exercises.map((ex,i) => i===ei ? {...ex, weight: clampKg(+(ex.weight+d).toFixed(2))} : ex);
  state.liftProgress = captureProgress(state.exercises, state.liftProgress);
  save(); render();
}
function bumpLevel(ei, d){
  state.exercises = state.exercises.map((ex,i) => {
    if (i!==ei || !ex.levels?.length) return ex;
    const next = Math.min(ex.levels.length-1, Math.max(0, (ex.levelIndex??0)+d));
    if (next === (ex.levelIndex??0)) return ex;
    let updated = {...ex, levelIndex: next};
    if (isHeaveLadder(updated)) {
      const stage = heaveStage(updated);
      updated = syncHeaveExercise({...updated, reps: stage.startReps, weight: 0, streak: 0, failStreak: 0});
    }
    if (isBenchLadder(updated)) {
      const stage = benchStage(updated);
      updated = syncBenchExercise({...updated, reps: stage.startReps, weight: stage.startWeight, streak: 0, failStreak: 0});
    }
    if (isCossackLadder(updated)) {
      const stage = cossackStage(updated);
      updated = syncCossackExercise({...updated, reps: stage.startReps, weight: stage.startWeight ?? 0, streak: 0, failStreak: 0});
    }
    return updated;
  });
  state.liftProgress = captureProgress(state.exercises, state.liftProgress);
  save(); render();
}
/** Toggle skip. Skipping can carry a reason id (SKIP_REASONS) + note for "other"; unskipping clears both. */
function skipExercise(ei, reason, note){
  state.exercises = state.exercises.map((ex,i) => {
    if (i!==ei) return ex;
    const { skipReason, skipNote, ...rest } = ex;
    if (ex.skipped) return {...rest, skipped:false};
    const r = skipReasonId(reason), n = r === "other" ? cleanSkipNote(note) : "";
    return {...rest, skipped:true, ...(r ? { skipReason:r } : {}), ...(n ? { skipNote:n } : {})};
  });
  save(); render();
}
/** Skip button: a skipped lift unskips at once; otherwise ask why first (Cancel = no skip). */
function onSkipTap(ei){
  const ex = state.exercises[ei];
  if (!ex) return;
  if (ex.skipped) { skipExercise(ei); afterSkipToggle(ei); return; }
  ui.skipAsk = { ei, other:false, note:"" };
  ui.panel = "skip-why";
  render();
}
function chooseSkipReason(reason){
  const ask = ui.skipAsk;
  if (!ask || !skipReasonId(reason)) return;
  if (reason === "other" && !ask.other) { ui.skipAsk = {...ask, other:true}; render(); document.querySelector("[data-skip-note]")?.focus(); return; }
  const note = reason === "other" ? (document.querySelector("[data-skip-note]")?.value ?? ask.note ?? "") : "";
  ui.skipAsk = null; ui.panel = "none";
  skipExercise(ask.ei, reason, note);
  afterSkipToggle(ask.ei);
}
function cancelSkip(){ ui.skipAsk = null; ui.panel = "none"; render(); }
function afterSkipToggle(ei){ if (ei===currentIndex(state.exercises)) { stopRest(); render(); } }
function resetChecks(){
  if (typeof stopRoutine === "function" && ui.run) stopRoutine();
  state.exercises = state.exercises.map(({skipReason, skipNote, ...ex}) => ({...ex, skipped:false, setsLog: blankSets(ex.sets)}));
  clearExpandedEx();
  clockClear();
  save(); render();
}
// ---- v63 per-day drafts: an unlogged session is parked when you switch away and restored when you come back ----
/** Anything typed into this day that a switch must not lose: ticked / half / missed sets, rep tweaks, skips. */
function hasDraftWork(exs){
  return (exs || []).some(e => e.skipped || (e.setsLog || []).some(s => s.ok || s.miss || s.half || s.reps != null));
}
function sanitizeDayDrafts(o){
  const out = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const [k, v] of Object.entries(o)) {
    if (!/^[\w-]+:\d+$/.test(k) || !Array.isArray(v)) continue;
    const list = hydrate(v.slice(0, 60));
    if (list && hasDraftWork(list)) out[k] = list;
  }
  return out;
}
/** Park the on-screen lift list under its program:day (or drop the draft when nothing is in progress). */
function stashDayDraft(){
  if (state.mobile) return;
  const key = dayOrderKey(), drafts = {...(state.dayDrafts || {})};
  if (hasDraftWork(state.exercises)) drafts[key] = state.exercises.map(e => ({...e, setsLog: (e.setsLog || []).map(s => ({...s}))}));
  else delete drafts[key];
  state.dayDrafts = drafts;
}
/** The day as it should appear: fresh list (current targets, order, weekly special) with any parked draft laid over it.
 *  Targets always come from liftProgress so progress logged on another day in between is never undone. */
function dayWithDraft(pid, day, progress){
  const base = dayList(pid, day, progress);
  const key = `${pid}:${day}`, drafts = {...(state.dayDrafts || {})};
  const draft = drafts[key];
  delete drafts[key];
  state.dayDrafts = drafts;
  if (!draft || !draft.length) return base;
  const byId = new Map(base.map(e => [e.id, e]));
  const out = [];
  for (const d of draft) {
    let src = byId.get(d.id);
    if (!src) {
      if (isWeeklySpecial(d)) continue; // the special rotated meanwhile
      // v64: on ANVIL a programmed lift that's no longer on this day (old layout) doesn't come back from a parked draft — only Add-ons do
      if (pid === "anvil" && d.block !== "Add-on") continue;
      const h = hydrate([d]);
      if (!h) continue;
      src = applyProgress(h, progress || {}, pid)[0];
    }
    byId.delete(d.id);
    const sets = src.sets;
    const log = (d.setsLog || []).slice(0, sets).map(x => ({...x}));
    while (log.length < sets) log.push({ok:false, miss:false});
    out.push({...src, setsLog: log, skipped: !!d.skipped, ...(d.skipped && d.skipReason ? { skipReason: d.skipReason } : {}), ...(d.skipped && d.skipNote ? { skipNote: d.skipNote } : {})});
  }
  // Lifts the day gained since the draft was parked keep their usual slot
  base.forEach((e, i) => { if (byId.has(e.id)) out.splice(Math.min(i, out.length), 0, e); });
  return out;
}
function setProgram(id, dayIndex=0){
  if (state.mobile) { swapMobility(false); stopRest(); }
  const program = getProgram(id);
  const day = Math.min(Math.max(0, dayIndex), program.days.length-1);
  const progress = captureProgress(state.exercises, state.liftProgress);
  stashDayDraft();
  const parked = hasDraftWork(state.exercises);
  state = {...state, programId: program.id, dayIndex: day, liftProgress: progress};
  state.exercises = dayWithDraft(program.id, day, progress);
  clearExpandedEx();
  if (!parked && !hasDraftWork(state.exercises)) clockClear();
  save(); render();
}
/** opts.fresh: the day being left was just logged — don't park it (logging clears that day's draft). */
function setDay(dayIndex, opts = {}){
  if (state.mobile) { swapMobility(false); stopRest(); }
  const program = getProgram(state.programId);
  const day = Math.min(Math.max(0, dayIndex), program.days.length-1);
  const progress = captureProgress(state.exercises, state.liftProgress);
  if (opts.fresh) { const d = {...(state.dayDrafts || {})}; delete d[dayOrderKey()]; state.dayDrafts = d; }
  else stashDayDraft();
  const parked = !opts.fresh && hasDraftWork(state.exercises);
  state.dayIndex = day;
  state.liftProgress = progress;
  state.exercises = dayWithDraft(state.programId, day, progress);
  clearExpandedEx();
  // The workout clock keeps running while a session is parked or resumed; otherwise it resets as before.
  if (!parked && !hasDraftWork(state.exercises)) clockClear();
  save(); render();
}
/** v57: at = insert index (0 = Top, length/undefined = End). Order is remembered per program + day. */
function addExercise(def, at){
  if (state.exercises.some(e => e.id === def.id)) return false;
  const ex = applyProgress([applyEdits(toExercise({...def, block: def.block || "Add-on"}), state.programId, state.exerciseEdits)], state.liftProgress || {}, state.programId, state.exerciseEdits)[0];
  const n = state.exercises.length;
  const i = (typeof at === "number" && Number.isFinite(at)) ? Math.min(Math.max(0, Math.round(at)), n) : n;
  state.exercises = [...state.exercises.slice(0, i), ex, ...state.exercises.slice(i)];
  rememberDayOrder();
  save(); return true;
}
/** v57: move lift at index i by d (-1 up, +1 down). Lifting days only. */
function moveExercise(i, d){
  if (state.mobile) return false;
  const j = i + d;
  if (i < 0 || j < 0 || i >= state.exercises.length || j >= state.exercises.length) return false;
  const list = [...state.exercises];
  [list[i], list[j]] = [list[j], list[i]];
  state.exercises = list;
  rememberDayOrder();
  save(); return true;
}
/** Programmed day + kept weekly specials, progress applied, saved order, then this week's special (v61). */
function dayList(pid, day, progress){
  const base = withKeptSpecials(seedProgram(pid, day), pid, day);
  return withWeeklySpecial(applyDayOrder(applyProgress(base, progress || {}, pid), pid, day), pid, day);
}
// ---- v61 Weekly special (ANVIL Day B trial slot) ----
function sanitizeWeeklySpecial(o){
  const out = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const pid of Object.keys(WS_PROGRAMS)) {
    const v = o[pid];
    if (!v || typeof v !== "object") continue;
    const idx = Number.isInteger(v.idx) ? ((v.idx % WEEKLY_SPECIALS.length) + WEEKLY_SPECIALS.length) % WEEKLY_SPECIALS.length : 0;
    const count = Number.isInteger(v.count) ? Math.min(WS_SESSIONS - 1, Math.max(0, v.count)) : 0;
    const kept = Array.isArray(v.kept) ? [...new Set(v.kept.filter(k => WEEKLY_SPECIALS.some(w => w.key === k)))] : [];
    out[pid] = { idx, count, kept };
  }
  return out;
}
function wsState(pid){
  return sanitizeWeeklySpecial(state?.weeklySpecial)[pid] || { idx: 0, count: 0, kept: [] };
}
/** The rotation entry at or after idx that hasn't been kept (null when all five are kept). */
function wsPick(pid, from){
  const st = wsState(pid), n = WEEKLY_SPECIALS.length;
  for (let k = 0; k < n; k++) {
    const i = (from + k) % n;
    if (!st.kept.includes(WEEKLY_SPECIALS[i].key)) return { i, w: WEEKLY_SPECIALS[i] };
  }
  return null;
}
function wsCurrent(pid){ return wsPick(pid, wsState(pid).idx); }
function wsNext(pid){
  const cur = wsCurrent(pid);
  if (!cur) return null;
  const nx = wsPick(pid, cur.i + 1);
  return nx && nx.i !== cur.i ? nx : null;
}
function wsExercise(w){
  return toExercise({...w.def, id: "ws-" + w.key, block: "Weekly special", weeklySpecial: true});
}
function wsHasSlot(pid, day){ return Object.prototype.hasOwnProperty.call(WS_PROGRAMS, pid) && WS_PROGRAMS[pid] === day; }
function withKeptSpecials(list, pid, day){
  if (!wsHasSlot(pid, day)) return list;
  let out = list;
  for (const key of wsState(pid).kept) {
    if (out.some(e => e.id === key)) continue;
    const w = WEEKLY_SPECIALS.find(x => x.key === key);
    const n = out.findIndex(e => NECK_IDS.has(e.id));
    const at = n >= 0 ? n : out.length;
    out = [...out.slice(0, at), toExercise({...w.def}), ...out.slice(at)];
  }
  return out;
}
/** Put this week's special in the slot (before the neck finisher, else at the end). Same move → keeps its logged sets. */
function withWeeklySpecial(list, pid, day){
  const saved = list.find(e => isWeeklySpecial(e));
  let out = list.filter(e => !isWeeklySpecial(e));
  if (!wsHasSlot(pid, day)) return out;
  const cur = wsCurrent(pid);
  if (!cur) return out;
  let ex = wsExercise(cur.w);
  if (saved && saved.id === ex.id) ex = {...ex, weight: saved.weight ?? ex.weight, reps: saved.reps ?? ex.reps, setsLog: saved.setsLog || ex.setsLog, skipped: !!saved.skipped, ...(saved.skipReason ? { skipReason: saved.skipReason } : {}), ...(saved.skipNote ? { skipNote: saved.skipNote } : {})};
  const n = out.findIndex(e => NECK_IDS.has(e.id));
  const at = n >= 0 ? n : out.length;
  return [...out.slice(0, at), ex, ...out.slice(at)];
}
/** After a logged Day B session: count it; after WS_SESSIONS the next move takes over (loops). */
function advanceWeeklySpecial(pid){
  const cur = wsCurrent(pid);
  if (!cur) return;
  const st = wsState(pid);
  let { count } = st, idx = cur.i;
  count += 1;
  if (count >= WS_SESSIONS) { count = 0; const nx = wsPick(pid, cur.i + 1); idx = nx ? nx.i : cur.i; }
  state.weeklySpecial = {...sanitizeWeeklySpecial(state.weeklySpecial), [pid]: { ...st, idx, count }};
}
/** "Keep it": the trial move becomes a normal Day B lift (via addExercise, in the special's slot); rotation skips it from now on. */
function keepWeeklySpecial(){
  const pid = state.programId;
  if (state.mobile || !wsHasSlot(pid, state.dayIndex)) return false;
  const cur = wsCurrent(pid);
  if (!cur) return false;
  const si = state.exercises.findIndex(e => isWeeklySpecial(e));
  const st = wsState(pid);
  state.weeklySpecial = {...sanitizeWeeklySpecial(state.weeklySpecial), [pid]: { ...st, kept: [...st.kept, cur.w.key], count: 0 }};
  const added = state.exercises.some(e => e.id === cur.w.key) || addExercise({...cur.w.def}, si >= 0 ? si : undefined);
  // Next move in the rotation takes the special slot right away
  state.exercises = withWeeklySpecial(state.exercises, pid, state.dayIndex);
  rememberDayOrder();
  save();
  return { kept: cur.w.def.name, added: !!added };
}
function dayOrderKey(){ return `${state.programId}:${state.dayIndex}`; }
function rememberDayOrder(){
  if (state.mobile) return;
  state.dayOrder = {...sanitizeDayOrder(state.dayOrder), [dayOrderKey()]: state.exercises.filter(e => !isWeeklySpecial(e)).map(e => e.id)};
}
/** Sort a freshly seeded day by the saved order; unknown lifts keep seed order at the end. */
function applyDayOrder(list, programId, dayIndex){
  const order = sanitizeDayOrder(state.dayOrder)[`${programId}:${dayIndex}`];
  if (!order || !order.length) return list;
  const rank = new Map(order.map((id, k) => [id, k]));
  return list.map((e, k) => ({e, k, r: rank.has(e.id) ? rank.get(e.id) : order.length + k})).sort((a, b) => a.r - b.r).map(x => x.e);
}
function removeExercise(id){
  if (state.exercises.length <= 1) return false;
  state.exercises = state.exercises.filter(e => e.id !== id);
  if (sanitizeDayOrder(state.dayOrder)[dayOrderKey()]) rememberDayOrder();
  save(); return true;
}
/** v59 range-of-motion gate. opts.rom = { [liftId]: true|false } answers to "Full range of motion on every rep?".
 *  false → the kg stays (reps/target kept), streak stays at 3 so the next clean session asks again.
 *  Missing answer = go ahead (old callers / tests). opts.dry → returns the lifts that would gain kg, changes nothing. */
const ROM_QUESTION = "Full range of motion on every rep?";
const ROM_HOLD_MSG = "Weight stays. Full range beats more weight.";
function logSession(opts = {}){
  const rom = (opts && typeof opts.rom === "object" && opts.rom) || {};
  const dry = !!opts?.dry;
  const romAsks = [];
  const notes = [];
  const lifts = [];
  const balanceHolds = [];
  const chainAheads = [];
  const sessionExs = state.exercises;
  const progressSnap = state.liftProgress || {};
  const programId = state.programId;
  /** ROM first: would-be kg increase on a lift answered "No" → hold. In a dry run, collect the question instead. */
  function romHold(ex, nextWeight){
    const from = Number(ex.weight) || 0, to = +Number(nextWeight).toFixed(2);
    if (!(to > from)) return false;
    if (dry) { if (!romAsks.some(a => a.id === ex.id)) romAsks.push({ id: ex.id, name: ex.name, from, to }); return false; }
    if (rom[ex.id] !== false) return false;
    notes.push(`${ex.name}: ${ROM_HOLD_MSG} Stays ${fmtKg(from)} kg × ${ex.reps} — asks again next time`);
    return true;
  }
  /** Apply a +kg bump, hold for range of motion, or hold for balance. On hold: keep weight + reps, streak stays at 3 so next clean retries. */
  function takeKgBump(ex, nextWeight, nextReps, streakAfterOk, successNote){
    // Chain-held lifts don't move anyway — no ROM question for them.
    const hold = balanceKgHold(programId, ex, nextWeight, sessionExs, progressSnap);
    if (!hold && romHold(ex, nextWeight)) return { weight: ex.weight, reps: ex.reps, streak: 3, held: true, rom: true };
    if (hold) {
      notes.push(`${ex.name}: held for balance — stays ${fmtKg(hold.weight)} kg, ${fmtKg(CHAIN_ALLOWANCE_KG)} kg over ${hold.ceilingName} (${fmtKg(hold.ceilingWeight)} kg) is the limit. ${hold.ceilingName} is holding this back`);
      balanceHolds.push(hold);
      return { weight: ex.weight, reps: ex.reps, streak: 3, held: true };
    }
    // v62: allowed over the cap (within CHAIN_ALLOWANCE_KG) — remind in the post-log popup.
    const ahead = chainAhead(programId, ex, sessionExs, progressSnap, nextWeight);
    if (ahead && !dry) { chainAheads.push(ahead); notes.push(`${ex.name}: ${chainAheadText(ahead)}`); }
    notes.push(successNote);
    return { weight: nextWeight, reps: nextReps, streak: streakAfterOk, held: false };
  }
  const skips = [];
  const exercises = state.exercises.map(({skipReason, skipNote, ...ex}) => {
    const touched = ex.setsLog.some(s => s.ok || s.miss);
    if (ex.skipped || !touched) {
      if (ex.skipped) {
        const why = skipReasonText(skipReason, skipNote);
        notes.push(why ? `${ex.name}: Skipped: ${why}` : `${ex.name}: skipped`);
        const r = skipReasonId(skipReason), n = cleanSkipNote(skipNote);
        skips.push({ id: ex.id, name: ex.name, ...(r ? { reason: r, reasonText: why } : {}), ...(r === "other" && n ? { note: n } : {}) });
      }
      return {...ex, skipped:false, setsLog: blankSets(ex.sets)};
    }
    // Snapshot working targets before wave / progression bumps
    const workedWeight = ex.weight;
    const workedReps = ex.reps;
    const all = ex.setsLog.every(s => s.ok || s.miss);
    // Enforce: ok only when reps >= target; otherwise treat as miss
    const setsLog = ex.setsLog.map(s => {
      if (!s.ok && !s.miss) return s;
      const r = s.reps ?? ex.reps;
      if (r >= ex.reps) return {ok:true, miss:false, reps:r};
      return {ok:false, miss:true, reps:r};
    });
    const clean = all && setsLog.every(s => s.ok && !s.miss);
    const lastSet = setsLog[setsLog.length - 1];
    const lastReps = lastSet?.reps ?? ex.reps;
    const amrapHit = usesAmrap(ex) && clean && lastReps >= ex.reps + AMRAP_BONUS;
    const liftEntry = { id: ex.id, name: ex.name, weight: workedWeight, reps: workedReps, clean, sets: setsLog.map(s => ({ok:!!s.ok, miss:!!s.miss, reps:s.reps ?? null})) };
    if (usesAmrap(ex)) liftEntry.amrapReps = lastReps;
    if (isWeeklySpecial(ex)) {
      // v61 Weekly special: logged to history only — no wave, no kg, no streaks, no ROM / balance popups.
      liftEntry.special = true;
      lifts.push(liftEntry);
      if (!dry) notes.push(`${ex.name}: weekly special logged${all ? "" : " (incomplete)"}`);
      return {...ex, setsLog: blankSets(ex.sets)};
    }
    lifts.push(liftEntry);
    if (!all) { notes.push(`${ex.name}: incomplete`); return {...ex, setsLog: blankSets(ex.sets)}; }
    if (isNoAutoKg(ex)) {
      // v64 Seated Barbell RDL (Resistance band): logged only — kg and reps never change by themselves, so no kg bump,
      // no ROM bump question and no reset-week drop. Progress is a stronger band; the kg stepper stays manual.
      if (!dry) notes.push(!all ? `${ex.name}: incomplete` : clean ? `${ex.name}: logged — bar stays ${fmtKg(ex.weight)} kg, progress with a stronger band` : `${ex.name}: logged — bar stays ${fmtKg(ex.weight)} kg`);
      return {...ex, setsLog: blankSets(ex.sets)};
    }
    if (!clean && isNeckIso(ex)) {
      // Neck iso: 3 short sessions → drop 5 s (never below 5 s). No kg involved.
      let failStreak = (ex.failStreak||0)+1;
      let reps = ex.reps;
      if (failStreak >= 3) {
        failStreak = 0;
        reps = Math.max(NECK_START, reps - neckStepFor(ex));
        notes.push(`${ex.name}: RESET WEEK — back to ${reps}s each`);
      } else notes.push(`${ex.name}: short hold ${failStreak}/3 — stay at ${reps}s`);
      return {...ex, streak:0, failStreak, reps, weight:0, setsLog: blankSets(ex.sets)};
    }
    if (isNeckIso(ex)) {
      // Neck iso (v50): every clean session adds 5 s per direction, capped at 20 s. Outside the kg wave / balance chain.
      const nMax = neckMaxFor(ex);
      const reps = Math.min(nMax, Math.max(NECK_START, (Number(ex.reps)||NECK_START) + neckStepFor(ex)));
      notes.push(reps > ex.reps ? `${ex.name}: hold → ${reps}s each` : `${ex.name}: max ${nMax}s each — hold there`);
      return {...ex, streak:0, failStreak:0, reps, weight:0, setsLog: blankSets(ex.sets)};
    }
    if (!clean) {
      let failStreak = (ex.failStreak||0)+1;
      let {reps, weight} = ex;
      if (failStreak >= 3) {
        failStreak = 0;
        if (ex.bw) {
          if (weight !== 0) {
            weight = clampKg(+(weight-kgStepFor(ex)).toFixed(2));
            notes.push(`${ex.name}: RESET WEEK — ${fmtKg(weight)} kg × ${reps}`);
          } else {
            if (reps>6) reps-=2;
            notes.push(`${ex.name}: RESET WEEK — reps back to ${reps}`);
          }
        } else {
          weight = clampKg(+(weight-kgStepFor(ex)).toFixed(2));
          if (ex.cap) notes.push(`${ex.name}: RESET WEEK — ${fmtKg(weight)} kg × ${reps}`);
          else { if (reps>8) reps-=2; notes.push(`${ex.name}: RESET WEEK — ${fmtKg(weight)} kg × ${reps}`); }
        }
      } else notes.push(`${ex.name}: no-rep ${failStreak}/3 — stay at ${reps}`);
      return {...ex, streak:0, failStreak, reps, weight, setsLog: blankSets(ex.sets)};
    }
    if (isWaveProgram(state.programId, ex)) {
      // Ember / Anvil / Titan shared ladder: 6 → 8 → 10 → 12, then 6 +2.5kg
      // Heave ladder + TITAN plate-bench → barbell graduate
      // AMRAP last-set (+2 over target) bumps load immediately — skips wave climb this session
      // Balance chain only gates kg bumps (not wave climbs or stage graduates)
      let streak = (ex.streak||0) + 1;
      let {reps, weight} = ex;
      let levelIndex = ex.levelIndex ?? 0;
      const kgStep = kgStepFor(ex), rungs = waveRepsFor(ex), topRung = rungs[rungs.length - 1];
      if (amrapHit) {
        streak = 0;
        if (isBenchLadder(ex)) {
          const idx = levelIndex;
          const stage = BENCH_STAGES[Math.min(idx, BENCH_STAGES.length-1)];
          const last = idx >= BENCH_STAGES.length - 1;
          if (!last && !stage.useBar && reps >= topRung && weight >= 10 && romHold(ex, BENCH_STAGES[idx + 1].startWeight)) {
            streak = 3;
          } else if (!last && !stage.useBar && reps >= topRung && weight >= 10) {
            levelIndex = idx + 1;
            const nextStage = BENCH_STAGES[levelIndex];
            reps = nextStage.startReps; weight = nextStage.startWeight;
            notes.push(`${ex.name}: AMRAP ${lastReps} → graduated → ${nextStage.name}`);
          } else {
            const bumped = +(weight + kgStep).toFixed(2);
            const r = takeKgBump(ex, bumped, reps, 0, `${ex.name}: AMRAP ${lastReps} → +${fmtStep(kgStep)}kg · ${bumped}kg × ${reps}`);
            weight = r.weight; reps = r.reps; streak = r.streak;
          }
        } else {
          // Full heaves (final stage) and normal wave lifts: +2.5kg, keep reps
          const bumped = +(weight + kgStep).toFixed(2);
          const r = takeKgBump(ex, bumped, reps, 0, `${ex.name}: AMRAP ${lastReps} → +${fmtStep(kgStep)}kg · ${bumped}kg × ${reps}`);
          weight = r.weight; reps = r.reps; streak = r.streak;
        }
      } else if (streak < 3) {
        const sec = isPlankSeconds(ex);
        notes.push(`${ex.name}: clean streak ${streak}/3 at ${ex.sets}×${reps}${sec?"s":""}`);
      } else if (isHeaveLadder(ex)) {
        const idx = levelIndex;
        const stage = HEAVE_STAGES[Math.min(idx, HEAVE_STAGES.length-1)];
        const last = idx >= HEAVE_STAGES.length - 1;
        if (stage.seconds) {
          if (reps < 30) {
            reps = 30; streak = 0;
            notes.push(`${ex.name}: wave → 3×30s`);
          } else if (!last) {
            levelIndex = idx + 1; reps = rungs[0]; weight = 0; streak = 0;
            notes.push(`${ex.name}: graduated → ${HEAVE_STAGES[levelIndex].name}`);
          } else {
            reps = 20; streak = 0;
            notes.push(`${ex.name}: wave → 3×20s`);
          }
        } else {
          const atGraduatePoint = reps >= topRung;
          if (atGraduatePoint && !last) {
            levelIndex = idx + 1; reps = rungs[0]; weight = 0; streak = 0;
            notes.push(`${ex.name}: graduated → ${HEAVE_STAGES[levelIndex].name}`);
          } else {
            // Heave ladder kg bumps are skipped from the balance chain (BW / no clear ceiling)
            const step = nextWaveStep(reps, weight, ex);
            if (step.weight > weight && romHold(ex, step.weight)) streak = 3;
            else {
              reps = step.reps; weight = step.weight; streak = 0;
              notes.push(`${ex.name}: ${step.note}`);
            }
          }
        }
      } else if (isCossackLadder(ex)) {
        const idx = levelIndex;
        const last = idx >= COSSACK_STAGES.length - 1;
        const atGraduatePoint = reps >= topRung;
        if (atGraduatePoint && !last) {
          levelIndex = idx + 1;
          const nextStage = COSSACK_STAGES[levelIndex];
          reps = nextStage.startReps; weight = nextStage.startWeight ?? 0; streak = 0;
          notes.push(`${ex.name}: graduated → ${nextStage.name}`);
        } else {
          const step = nextWaveStep(reps, weight, ex);
          if (step.weight > weight) {
            const r = takeKgBump(ex, step.weight, step.reps, 0, `${ex.name}: ${step.note}`);
            weight = r.weight; reps = r.reps; streak = r.streak;
          } else {
            reps = step.reps; weight = step.weight; streak = 0;
            notes.push(`${ex.name}: ${step.note}`);
          }
        }
      } else if (isBenchLadder(ex)) {
        const idx = levelIndex;
        const stage = BENCH_STAGES[Math.min(idx, BENCH_STAGES.length-1)];
        const last = idx >= BENCH_STAGES.length - 1;
        const atTopWave = reps >= topRung;
        // 3 clean at 3×12 with plate weight ≥ 10 kg → Bench Press 3×6 @ 20 kg
        if (!last && !stage.useBar && atTopWave && weight >= 10 && romHold(ex, BENCH_STAGES[idx + 1].startWeight)) {
          streak = 3;
        } else if (!last && !stage.useBar && atTopWave && weight >= 10) {
          levelIndex = idx + 1;
          const nextStage = BENCH_STAGES[levelIndex];
          reps = nextStage.startReps; weight = nextStage.startWeight; streak = 0;
          notes.push(`${ex.name}: graduated → ${nextStage.name}`);
        } else {
          const step = nextWaveStep(reps, weight, ex);
          if (step.weight > weight) {
            const r = takeKgBump(ex, step.weight, step.reps, 0, `${ex.name}: ${step.note}`);
            weight = r.weight; reps = r.reps; streak = r.streak;
          } else {
            reps = step.reps; weight = step.weight; streak = 0;
            notes.push(`${ex.name}: ${step.note}`);
          }
        }
      } else if (isPlankSeconds(ex)) {
        if (reps < 30) {
          reps = 30; streak = 0;
          notes.push(`${ex.name}: wave → 3×30s`);
        } else {
          reps = 20; streak = 0;
          notes.push(`${ex.name}: wave → 3×20s (no kg)`);
        }
      } else if (ex.finisher) {
        const step = nextWaveStep(reps, weight, ex);
        streak = 0;
        if (step.weight > weight) notes.push(`${ex.name}: finisher — hold ${ex.sets}×${reps}, no kg`);
        else { reps = step.reps; notes.push(`${ex.name}: ${step.note}`); }
      } else {
        const step = nextWaveStep(reps, weight, ex);
        if (step.weight > weight) {
          const r = takeKgBump(ex, step.weight, step.reps, 0, `${ex.name}: ${step.note}`);
          weight = r.weight; reps = r.reps; streak = r.streak;
        } else {
          reps = step.reps; weight = step.weight; streak = 0;
          notes.push(`${ex.name}: ${step.note}`);
        }
      }
      let out = {...ex, streak, failStreak:0, reps, weight, levelIndex, setsLog: blankSets(ex.sets)};
      if (isHeaveLadder(out)) out = syncHeaveExercise(out);
      if (isBenchLadder(out)) out = syncBenchExercise(out);
      if (isCossackLadder(out)) out = syncCossackExercise(out);
      return out;
    }
    let {reps, weight} = ex;
    let levelIndex = ex.levelIndex ?? 0;
    const kgStep = kgStepFor(ex), sKg = fmtStep(kgStep);
    // Edited rep range (v51): top replaces the built-in cap / 12, low is where reps restart after a kg bump
    const capTop = ex.repTop ?? ex.cap, restartReps = ex.repLow ?? 8;
    if (amrapHit) {
      if (weight > 0 || !ex.bw) {
        const bumped = +(weight + kgStep).toFixed(2);
        const r = takeKgBump(ex, bumped, reps, 0, `${ex.name}: AMRAP ${lastReps} → +${sKg}kg · ${bumped}kg × ${reps}`);
        weight = r.weight; reps = r.reps;
        return {...ex, streak:r.streak, failStreak:0, reps, weight, levelIndex, setsLog: blankSets(ex.sets)};
      } else {
        reps = Math.max(ex.reps + 2, lastReps);
        notes.push(`${ex.name}: AMRAP ${lastReps} → reps ${reps}`);
      }
      return {...ex, streak:0, failStreak:0, reps, weight, levelIndex, setsLog: blankSets(ex.sets)};
    }
    const minLogged = Math.min(...setsLog.map(s => s.reps ?? ex.reps));
    // Carry-forward: all sets clean above target → raise range immediately
    if (minLogged > ex.reps) {
      reps = minLogged;
      notes.push(`${ex.name}: target → ${reps} (from logged sets)`);
      return {...ex, streak:1, failStreak:0, reps, weight, levelIndex, setsLog: blankSets(ex.sets)};
    }
    let streak = ex.streak+1;
    if (streak >= 3) {
      streak = 0;
      if (ex.levels?.length) {
        const last = levelIndex >= ex.levels.length-1;
        if (!last && reps >= (ex.cap||10)) { levelIndex += 1; reps = 5; notes.push(`${ex.name}: ${ex.levels[levelIndex]} · start at ${reps}`); }
        else { reps += 2; notes.push(`${ex.name}: reps → ${reps} · ${ex.levels[levelIndex]}`); }
      } else if (ex.bw) {
        if ((ex.nocap && ex.repTop == null) || reps < (capTop||16)) { reps += 2; notes.push(`${ex.name}: reps → ${reps}`); }
        else {
          const bumped = +(weight+kgStep).toFixed(2);
          const r = takeKgBump(ex, bumped, reps, 3, `${ex.name}: +${sKg}kg → ${bumped}`);
          weight = r.weight; reps = r.reps; streak = r.held ? 3 : 0;
        }
      } else if (capTop && reps >= capTop && ex.repTop == null) {
        const bumped = +(weight+kgStep).toFixed(2);
        const r = takeKgBump(ex, bumped, reps, 3, `${ex.name}: +${sKg}kg → ${bumped}`);
        weight = r.weight; reps = r.reps; streak = r.held ? 3 : 0;
      } else if (reps >= (ex.repTop ?? 12)) {
        const bumped = +(weight+kgStep).toFixed(2);
        const r = takeKgBump(ex, bumped, restartReps, 3, `${ex.name}: +${sKg}kg → ${bumped}, reps ${restartReps}`);
        weight = r.weight; reps = r.reps; streak = r.held ? 3 : 0;
      }
      else { reps += 2; notes.push(`${ex.name}: reps → ${reps}`); }
    } else notes.push(`${ex.name}: clean ${streak}/3 at ${reps}`);
    return {...ex, streak, failStreak:0, reps, weight, levelIndex, setsLog: blankSets(ex.sets)};
  });
  if (dry) return romAsks;
  state.exercises = exercises;
  if (wsHasSlot(programId, state.dayIndex)) {
    advanceWeeklySpecial(programId);
    state.exercises = withWeeklySpecial(state.exercises, programId, state.dayIndex);
  }
  state.liftProgress = captureProgress(exercises, state.liftProgress);
  const dayLabel = getProgram(programId)?.days?.[state.dayIndex]?.label || "";
  const timing = workoutTiming();
  state.history = [{date:new Date().toISOString(), programId, day: dayLabel, notes, lifts, ...(skips.length ? { skips } : {}), ...(timing || {})}, ...state.history].slice(0,HISTORY_MAX);
  clockClear();
  ui.pendingHolds = balanceHolds.length ? balanceHolds : null;
  ui.pendingAhead = chainAheads.length ? chainAheads : null;
  save();
  newLocalActivity();
  syncSoon();
  return notes;
}


async function applyUpdate(){
  const reg = ui.swReg || (await navigator.serviceWorker.getRegistration());
  const waiting = reg && reg.waiting;
  if (waiting) {
    ui.refreshing = true;
    waiting.postMessage({ type: "SKIP_WAITING" });
    setTimeout(() => location.reload(), 1500);
    return;
  }
  try { await reg?.update(); } catch {}
  location.reload();
}

async function checkForUpdate(){
  if (!("serviceWorker" in navigator) || !location.protocol.startsWith("http")) {
    toast("Updates need the web app", "Open the GitHub Pages link, not a downloaded file.");
    return;
  }
  ui.updateChecking = true;
  toast("Checking…");
  render();
  try {
    const reg = ui.swReg || (await navigator.serviceWorker.getRegistration());
    if (!reg) {
      toast("No service worker yet");
      ui.updateChecking = false;
      render();
      return;
    }
    await reg.update();
    await new Promise((r) => setTimeout(r, 600));
    const pending = Boolean(reg.waiting || (reg.installing && navigator.serviceWorker.controller));
    if (pending || ui.updateReady) {
      ui.updateReady = true;
      toast("Update available");
    } else {
      toast("You're on the latest");
    }
  } catch {
    toast("Check failed");
  }
  ui.updateChecking = false;
  render();
}

function toast(msg, desc){
  const el = document.getElementById("toast");
  el.textContent = desc ? `${msg} — ${desc}` : msg;
  el.classList.remove("hide");
  clearTimeout(ui.toastTimer);
  ui.toastTimer = setTimeout(() => el.classList.add("hide"), 2800);
}

function clearTick(){ if (tick) { clearInterval(tick); tick = null; } }
function cueGo(){
  ui.running = false; ui.isGo = true; ui.remain = 0; remainVal = 0;
  cueComplete();
  if (navigator.vibrate) navigator.vibrate([180,70,180,70,280]);
  render();
}
// Rest runs off an end timestamp, so time with the screen locked / app in the background still counts
// (phones freeze or throttle intervals). On return: overdue → GO once; mid-countdown → only that second's cue.
let restEndAt = 0;
function restLeft(){ return Math.max(0, Math.ceil((restEndAt - Date.now()) / 1000)); }
function restTick(){
  if (!ui.running || !restEndAt) return;
  const r = restLeft();
  if (r <= 0) { clearTick(); restEndAt = 0; onTimerEnd(); return; }
  if ((r===3||r===2||r===1) && lastCue !== r) { lastCue = r; cueCountdown(r); if (navigator.vibrate) navigator.vibrate(80); }
  if (r !== remainVal) { remainVal = r; ui.remain = r; renderTimerOnly(); }
}
function startRest(sec, mode){
  clearTick(); lastCue = -1; ui.isGo = false; remainVal = sec; ui.remain = sec; ui.running = true;
  ui.restMode = (mode === "switch" || mode === "hold") ? mode : "rest";
  restEndAt = Date.now() + sec * 1000;
  render();
  tick = setInterval(restTick, 250);
}
function stopRest(){ clearTick(); restEndAt = 0; ui.running=false; ui.remain=0; remainVal=0; ui.isGo=false; ui.restMode="rest"; ui.hold=null; }
function adjustRest(d){
  if (ui.running && tick && restEndAt) {
    const next = Math.max(5, restLeft() + d);
    restEndAt = Date.now() + next * 1000;
    if (next > 3) lastCue = -1;
    remainVal = next; ui.remain = next; render(); return;
  }
  const base = remainVal > 0 ? remainVal : (ui.remain || 90);
  startRest(Math.max(5, base + d));
}
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") restTick(); });
window.addEventListener("focus", () => restTick());

function bumpSetReps(ei, si, delta){
  const ex0 = state.exercises[ei];
  if (!ex0 || ex0.skipped) return;
  state.exercises = state.exercises.map((ex,i) => {
    if (i!==ei) return ex;
    const target = ex.reps;
    const max = maxRep(ex) || 50;
    const log = ex.setsLog.map((s,j) => {
      if (j!==si) return s;
      const cur = s.reps ?? target;
      const next = Math.max(0, Math.min(max, cur + delta));
      // −/+ only adjust displayed reps; never mark complete/miss
      return {...s, reps:next};
    });
    return {...ex, setsLog:log};
  });
  save(); render();
}
/** v52: first tap on a single-side set = side 1 done (set stays open, marked half). No pass/fail, no progression. */
function markHalf(ei, si){
  clockNoteSet();
  state.exercises = state.exercises.map((ex,i) => i!==ei ? ex : {...ex, skipped:false, setsLog: ex.setsLog.map((s,j) => j===si ? {...s, half:true} : s)});
  save(); render();
}
function onMark(ei, si){
  unlockAudio();
  // v54 routine running: tapping the current move = done now; other moves just tick (no timers)
  if (state.mobile && runActive()) {
    const r = ui.run;
    if (ei === r.ei && (r.phase === "work" || r.phase === "switch")) { runAdvance(Date.now(), false); save(); render(); if (runActive()) runScrollTo(ui.run.ei); }
    else markSet(ei, si);
    return;
  }
  const ex0 = state.exercises[ei];
  const before = ex0.setsLog[si];
  const starting = !before.ok && !before.miss;
  // v53 timed mobility move: tap starts the hold countdown (tap again during it = done now)
  if (ex0.mobility && ex0.timed && !ex0.skipped) {
    const h = ui.hold;
    if (h && h.ei === ei && h.si === si && ui.running && (ui.restMode === "hold" || ui.restMode === "switch")) {
      clearTick(); restEndAt = 0;
      if (ui.restMode === "hold") advanceHold(); else startHold(ei, si, 2);
      return;
    }
    if (starting) { clockNoteSet(); startHold(ei, si, before.half ? 2 : 1); return; }
  }
  const sw = switchSecFor(ex0);
  if (starting && !before.half && sw > 0 && !ex0.skipped) {
    markHalf(ei, si);
    startRest(sw, "switch");
    cueSwitch();
    if (navigator.vibrate) navigator.vibrate([120,60,120]);
    return;
  }
  const justFinished = markSet(ei, si);
  if (starting) startRest(state.exercises[ei].rest);
  if (justFinished) scheduleJumpToNextIncomplete();
}
function onLog(){
  if (state.mobile) return onLogMobility();
  const startedOpen = state.exercises.some(ex => {
    if (ex.skipped) return false;
    const touched = ex.setsLog.some(s => s.ok || s.miss || s.half);
    if (!touched) return false;
    return !ex.setsLog.every(s => s.ok || s.miss);
  });
  if (startedOpen) { toast("Finish or skip the lifts you started"); return; }
  const anyWork = state.exercises.some(ex => !ex.skipped && ex.setsLog.some(s => s.ok || s.miss));
  if (!anyWork) { toast("Tick a set first — blank lifts are skipped"); return; }
  // v59: ask "Full range of motion on every rep?" for each lift about to gain kg — before anything is logged.
  const asks = logSession({ dry: true });
  if (asks.length) {
    ui.romAsk = { queue: asks, idx: 0, answers: {} };
    ui.panel = "rom-ask";
    render();
    return;
  }
  finishLog({});
}
/** Yes / No on the current ROM question; after the last one the session is logged with the answers. */
function answerRom(yes){
  const ask = ui.romAsk;
  if (!ask || !ask.queue[ask.idx]) return;
  const cur = ask.queue[ask.idx];
  const answers = {...ask.answers, [cur.id]: !!yes};
  if (!yes) toast(ROM_HOLD_MSG, `${cur.name} stays at ${fmtKg(cur.from)} kg`);
  if (ask.idx + 1 < ask.queue.length) { ui.romAsk = {...ask, idx: ask.idx + 1, answers}; render(); return; }
  ui.romAsk = null; ui.panel = "none";
  finishLog(answers);
}
/** Close (✕) on the ROM sheet: nothing is logged; back to the session. */
function cancelRom(){ ui.romAsk = null; ui.panel = "none"; render(); }
function finishLog(rom){
  const notes = logSession({ rom });
  const program = getProgram(state.programId);
  if (program.days.length > 1) {
    setDay((state.dayIndex + 1) % program.days.length, { fresh: true });
  }
  const romHeld = Object.entries(rom || {}).filter(([, ok]) => ok === false).map(([id]) => state.history[0]?.lifts?.find(l => l.id === id)?.name || id);
  if (romHeld.length) toast("Session logged", `${ROM_HOLD_MSG} ${romHeld.join(", ")}: same kg next time.`);
  else toast("Session logged", notes.slice(0,3).join(" · "));
  clearExpandedEx();
  stopRest();
  if (ui.pendingHolds?.length || ui.pendingAhead?.length) {
    ui.panel = "balance-hold";
  } else {
    const lastKg = state.bodyWeightLog[0]?.kg;
    ui.bwDraftKg = (typeof lastKg === "number" && lastKg > 0) ? lastKg : null;
    ui.bwLinkSession = true;
    ui.panel = "bodyweight";
  }
  render();
}
function dismissBalanceHold(){
  ui.pendingHolds = null;
  ui.pendingAhead = null;
  const lastKg = state.bodyWeightLog[0]?.kg;
  ui.bwDraftKg = (typeof lastKg === "number" && lastKg > 0) ? lastKg : null;
  ui.bwLinkSession = true;
  ui.panel = "bodyweight";
  render();
}

function openBodyWeightPrompt(linkSession){
  const lastKg = state.bodyWeightLog[0]?.kg;
  ui.bwDraftKg = (typeof lastKg === "number" && lastKg > 0) ? lastKg : null;
  ui.bwLinkSession = !!linkSession;
  ui.panel = "bodyweight";
  render();
}

function bumpBodyWeight(delta){
  const base = (typeof ui.bwDraftKg === "number" && ui.bwDraftKg > 0) ? ui.bwDraftKg : (state.bodyWeightLog[0]?.kg || 70);
  ui.bwDraftKg = Math.max(20, Math.min(300, +(base + delta).toFixed(1)));
  render();
}

function saveBodyWeight(){
  const kg = typeof ui.bwDraftKg === "number" ? +ui.bwDraftKg.toFixed(1) : 0;
  if (!(kg > 0)) { toast("Set your body weight"); return; }
  const date = (ui.bwLinkSession && state.history[0]?.date) ? state.history[0].date : new Date().toISOString();
  if (ui.bwLinkSession && state.history[0]) {
    state.history[0] = {...state.history[0], bodyWeightKg: kg};
  }
  state.bodyWeightLog = [{ date, kg }, ...(state.bodyWeightLog || [])].slice(0, BODYWEIGHT_MAX);
  newLocalActivity();
  save();
  toast("Body weight saved", `${kg} kg`);
  ui.bwLinkSession = false;
  ui.panel = "settings";
  ui.settingsTab = "progress";
  render();
}

function skipBodyWeight(){
  ui.bwLinkSession = false;
  ui.panel = "settings";
  ui.settingsTab = "progress";
  render();
}

// ---- v51 Edit an exercise (pencil on each card + in the Remove list) ----
/** What the Edit sheet shows for this lift. */
function editKind(ex){
  const timed = isPlankSeconds(ex), neck = isNeckIso(ex);
  if (ex.mobility) return { neck:false, timed, ladder:false, wave:false, kg:false, kgStep:false, range:false, names:true, switch: !!ex.bilateral, mobility:true, work: !timed };
  return {
    neck, timed,
    ladder: isStageLadder(ex),
    wave: isWaveProgram(state.programId, ex) && !timed,
    kg: !timed,                       // working kg (BW lifts too — negative = assisted)
    kgStep: !timed && !ex.finisher,   // finishers never add kg
    range: !timed,
    names: !isStageLadder(ex),        // ladder names/notes follow the stage
    switch: !!ex.bilateral,           // "each side" lifts get the switch-sides timer
  };
}
/** Built-in (unedited) rep range for a lift: wave rungs 6–12, or the old double-progression cap. */
function baseRange(ex){
  const plain = applyEdits(ex, state.programId, {});
  if (isWaveProgram(state.programId, plain)) { const r = waveRepsFor(plain); return [r[0], r[r.length - 1]]; }
  const top = plain.cap || 12;
  return [Math.min(plain.reps || 8, 8, top), top];
}
function editDraftFrom(ex, ei){
  const k = editKind(ex), [bl, bt] = baseRange(ex);
  return {
    ei, id: ex.id, name: ex.name, note: ex.note || "", sets: ex.sets, reps: ex.reps, repsPick: ex.reps, rest: ex.rest,
    weight: Number(ex.weight) || 0, kgStep: kgStepFor(ex),
    repLow: ex.repLow ?? (k.wave ? waveRepsFor(ex)[0] : bl), repTop: ex.repTop ?? (k.wave ? waveRepsFor(ex).slice(-1)[0] : bt),
    secStep: neckStepFor(ex), secMax: neckMaxFor(ex), switchSec: switchSecFor(ex), workSec: workSecFor(ex), msg: "",
  };
}
function openExerciseEdit(ei){
  const ex = state.exercises[ei];
  if (!ex) return;
  ui.editEx = editDraftFrom(ex, ei);
  ui.panel = "edit-ex";
  render();
}
function cancelExerciseEdit(){ ui.editEx = null; ui.panel = "none"; render(); }
function draftRungs(d){ return waveRepsFor({repLow: d.repLow, repTop: d.repTop}); }
function editStep(field, dir){
  const d = ui.editEx; if (!d) return;
  const ex = state.exercises[d.ei]; if (!ex) return;
  const k = editKind(ex);
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
  d.msg = "";
  if (field === "sets") d.sets = clamp(d.sets + dir, 1, 10);
  else if (field === "rest") d.rest = clamp(Math.round((d.rest + dir * 15) / 15) * 15, 15, 600);
  else if (field === "weight") d.weight = clamp(+(d.weight + dir * d.kgStep).toFixed(2), KG_FLOOR, 500);
  else if (field === "repLow") { d.repLow = clamp(d.repLow + dir, 1, 50); if (d.repTop < d.repLow) d.repTop = d.repLow; }
  else if (field === "repTop") d.repTop = clamp(d.repTop + dir, d.repLow, 60);
  else if (field === "secStep") d.secStep = clamp(d.secStep + dir, 1, 30);
  else if (field === "workSec") d.workSec = clamp(Math.round((d.workSec + dir * 5) / 5) * 5, 5, 300);
  else if (field === "switchSec") d.switchSec = clamp(Math.round((d.switchSec + dir * 5) / 5) * 5, 0, 60);
  else if (field === "secMax") d.secMax = clamp(d.secMax + dir * 5, Math.max(NECK_START, 5), 300);
  else if (field === "reps") {
    if (k.neck) d.reps = clamp(d.reps + dir, NECK_START, d.secMax);
    else if (k.timed) d.reps = clamp(d.reps + dir * 5, 5, 600);
    else d.reps = clamp(d.reps + dir, 1, 60);
  }
  if (field === "reps") d.repsPick = d.reps;
  // Snap from the reps last picked, so stepping the range around doesn't ratchet the target upwards
  if (k.wave && (field === "repLow" || field === "repTop")) d.reps = snapWaveRep(d.repsPick ?? d.reps, draftRungs(d));
  if (k.neck && d.reps > d.secMax) d.reps = d.secMax;
  render();
}
function editSetKgStep(v){
  const d = ui.editEx; const n = Number(v);
  if (!d || !KG_STEP_OPTS.includes(n)) return;
  d.kgStep = n; d.msg = ""; render();
}
function editSetReps(v){ const d = ui.editEx; if (!d) return; d.reps = d.repsPick = Number(v); d.msg = ""; render(); }
/** Reset to default: fill the sheet with the program's settings. Working kg + target reps are progress, so they stay
 *  (target reps only snap onto the default wave rungs). Nothing changes until Save. */
function resetExerciseEditDraft(){
  const d = ui.editEx; if (!d) return;
  const ex = state.exercises[d.ei]; if (!ex) return;
  const def = exerciseDefault(state.programId, ex.id) || ex;
  const plain = applyEdits({...ex, sets: def.sets, rest: def.rest}, state.programId, {});
  const fresh = editDraftFrom({...plain, name: isStageLadder(ex) ? ex.name : def.name, note: isStageLadder(ex) ? ex.note : (def.note || "")}, d.ei);
  const k = editKind(ex);
  ui.editEx = {...fresh, weight: d.weight, reps: k.wave ? snapWaveRep(d.reps, draftRungs(fresh)) : (k.neck ? Math.min(d.reps, NECK_MAX) : d.reps), msg: "Defaults loaded — tap Save to keep them"};
  render();
}
function readEditTextFields(){
  const d = ui.editEx; if (!d) return;
  const n = document.querySelector("[data-edit-name]"), t = document.querySelector("[data-edit-note]");
  if (n) d.name = n.value;
  if (t) d.note = t.value;
}
function saveExerciseEdit(){
  const d = ui.editEx; if (!d) return false;
  const ei = state.exercises.findIndex(e => e.id === d.id);
  const ex = state.exercises[ei]; if (!ex) { cancelExerciseEdit(); return false; }
  const k = editKind(ex), pid = state.programId;
  const name = String(d.name || "").replace(/\s+/g, " ").trim();
  const fail = (m) => { d.msg = m; render(); return false; };
  if (k.names && !name) return fail("Name can’t be blank");
  if (!(d.kgStep > 0)) return fail("kg increase must be more than 0");
  if (d.repTop < d.repLow) return fail("Top of the rep range must be at or above the bottom");
  if (!(d.sets >= 1 && d.sets <= 10)) return fail("Sets must be 1–10");
  if (!(d.rest >= 15 && d.rest <= 600)) return fail("Rest must be 15 s – 10 min");
  const def = exerciseDefault(pid, ex.id) || ex;
  const [bl, bt] = baseRange(ex);
  const edit = {};
  if (k.kgStep && d.kgStep !== KG_STEP) edit.kgStep = d.kgStep;
  if (k.range && (d.repLow !== bl || d.repTop !== bt)) { edit.repLow = d.repLow; edit.repTop = d.repTop; }
  if (d.sets !== def.sets) edit.sets = d.sets;
  if (d.rest !== def.rest) edit.rest = d.rest;
  if (k.names && name !== def.name) edit.name = name.slice(0, EDIT_NAME_MAX);
  if (k.names && String(d.note || "").trim() !== String(def.note || "")) edit.note = String(d.note || "").trim().slice(0, EDIT_NOTE_MAX);
  if (k.neck && d.secStep !== NECK_STEP) edit.secStep = d.secStep;
  if (k.neck && d.secMax !== NECK_MAX) edit.secMax = d.secMax;
  if (k.switch && d.switchSec !== switchSecFor({...def, switchSec: undefined})) edit.switchSec = d.switchSec;
  if (k.work && d.workSec !== workSecFor({...def, workSec: undefined})) edit.workSec = d.workSec;
  const all = sanitizeEdits(state.exerciseEdits);
  const clean = sanitizeEdit(edit);
  if (clean) (all[pid] ||= {})[ex.id] = clean;
  else if (all[pid]) { delete all[pid][ex.id]; if (!Object.keys(all[pid]).length) delete all[pid]; }
  state.exerciseEdits = all;
  // Back to the program's sets / rest / name / note first, then lay the edits over them
  let next = {...ex, sets: def.sets, rest: def.rest};
  if (k.names) next = {...next, name: def.name, note: def.note};
  if (next.sets !== ex.sets) next.setsLog = resizeSetsLog(ex.setsLog, next.sets);
  next = applyEdits(next, pid, all);
  if (next.sets !== ex.sets && next.setsLog.length !== next.sets) next.setsLog = resizeSetsLog(ex.setsLog, next.sets);
  if (k.kg) next.weight = clampKg(d.weight);
  let reps = Math.round(Number(d.reps) || ex.reps);
  if (k.wave) reps = snapWaveRep(reps, waveRepsFor(next));
  if (k.neck) reps = Math.max(NECK_START, Math.min(neckMaxFor(next), reps));
  next.reps = Math.max(1, reps);
  state.exercises = state.exercises.map((e, i) => i === ei ? next : e);
  if (!ex.mobility) state.liftProgress = captureProgress(state.exercises, state.liftProgress);
  ui.editEx = null; ui.panel = "none";
  save();
  toast(`${next.name} saved`, clean ? "Your settings" : "Program defaults");
  render();
  return true;
}

// ---- v53 ANVIL Mobility session (own list; never touches Day A/B, liftProgress, wave, streaks or balance chain) ----
function sessionStarted(exs){ return (exs || []).some(e => (e.setsLog || []).some(s => s.ok || s.miss || s.half)); }
function enterMobility(){
  if (state.programId !== "anvil" || state.mobile) return state.mobile;
  if (sessionStarted(state.exercises)) { toast("Log or Reset this session first", "Then open Mobility"); return false; }
  stopRest(); swapMobility(true); clearExpandedEx(); ui.panel = "none";
  save(); render(); try { window.scrollTo(0, 0); } catch {}
  return true;
}
function exitMobility(){
  if (!state.mobile) return true;
  if (sessionStarted(state.exercises)) { toast("Log or Reset Mobility first"); return false; }
  stopRest(); swapMobility(false); clearExpandedEx(); ui.panel = "none";
  save(); render();
  return true;
}
/** Timed hold (side 1 / 2) for a mobility move: countdown with the usual 3-2-1 cues. */
function startHold(ei, si, side){
  const ex = state.exercises[ei]; if (!ex) return;
  startRest(Math.max(1, Number(ex.reps) || 1), "hold");
  ui.hold = { ei, si, side };
  renderTimerOnly();
  cueHoldStart();
  if (navigator.vibrate) navigator.vibrate(60);
}
/** Hold finished (or tapped early): side 1 → switch sides → side 2 hold; last side → set done + short rest. */
function advanceHold(){
  const h = ui.hold; ui.hold = null;
  const ex = h && state.exercises[h.ei];
  if (!ex) { cueGo(); return; }
  cueComplete();
  if (ex.bilateral && h.side === 1) {
    markHalf(h.ei, h.si);
    const sw = switchSecFor(ex);
    if (sw > 0) { startRest(sw, "switch"); ui.hold = { ei: h.ei, si: h.si, side: 2 }; renderTimerOnly(); cueSwitch(); if (navigator.vibrate) navigator.vibrate([120,60,120]); }
    else startHold(h.ei, h.si, 2);
    return;
  }
  const justFinished = markSet(h.ei, h.si);
  if (ex.rest > 0) startRest(ex.rest); else { stopRest(); render(); }
  if (justFinished) scheduleJumpToNextIncomplete();
}
function onTimerEnd(){
  const h = ui.hold;
  if (h && ui.restMode === "hold") { advanceHold(); return; }
  if (h && ui.restMode === "switch" && h.side === 2 && state.exercises[h.ei]?.timed) { startHold(h.ei, h.si, 2); return; }
  cueGo();
}
/** Log Mobility: history entry type "mobility" (moves in lifts[] so the Sheet's Sessions tab lists them as day "Mobility"). */
function logMobility(){
  const lifts = [], skips = [], notes = [];
  for (const ex of state.exercises) {
    if (ex.skipped) {
      const why = skipReasonText(ex.skipReason, ex.skipNote);
      notes.push(why ? `${ex.name}: Skipped: ${why}` : `${ex.name}: skipped`);
      const r = skipReasonId(ex.skipReason), n = cleanSkipNote(ex.skipNote);
      skips.push({ id: ex.id, name: ex.name, ...(r ? { reason: r, reasonText: why } : {}), ...(r === "other" && n ? { note: n } : {}) });
      continue;
    }
    if (!ex.setsLog.some(s => s.ok || s.miss)) continue;
    const sets = ex.setsLog.map(s => ({ ok: !!s.ok, miss: !!s.miss, reps: s.reps ?? null }));
    lifts.push({ id: ex.id, name: ex.name, weight: 0, reps: ex.reps, clean: sets.every(s => s.ok), sets, level: cleanMobLevel(ex.mobLevel), ...(ex.timed ? { unit: "s" } : {}), ...(ex.bilateral ? { eachSide: true } : {}) });
  }
  const timing = workoutTiming();
  notes.unshift(`Mobility: ${lifts.length}/${state.exercises.length} moves${skips.length ? ` · ${skips.length} skipped` : ""}${timing ? ` · ${fmtDurMin(timing.durationSec)}` : ""}`);
  const entry = { date: new Date().toISOString(), programId: "anvil", type: "mobility", day: "Mobility", notes, lifts, ...(skips.length ? { skips } : {}), ...(timing || {}) };
  state.history = [entry, ...state.history].slice(0, HISTORY_MAX);
  state.exercises = state.exercises.map(({ skipReason, skipNote, ...ex }) => ({ ...ex, skipped: false, setsLog: blankSets(ex.sets) }));
  clockClear();
  swapMobility(false); clearExpandedEx();
  save();
  newLocalActivity();
  syncSoon();
  return entry;
}
/** v55: pick a move's level (B / M / X). Saved per profile; the move is rebuilt at that level (edits still laid over).
 *  Not once the move has been started (tapped, holding, or the routine is working on it) — the log has to match the level. */
function setMobLevel(ei, level){
  const ex = state.exercises[ei];
  if (!state.mobile || !ex?.mobility || !MOB_LEVELS.includes(level)) return false;
  if (cleanMobLevel(ex.mobLevel) === level) return true;
  const busy = (ex.setsLog || []).some(s => s.ok || s.miss || s.half) || (ui.hold && ui.hold.ei === ei)
    || (runActive() && ui.run.ei === ei && ui.run.phase !== "next");
  if (busy) { toast("Change the level before you start this move", "Or Reset to clear it"); return false; }
  const levels = sanitizeMobLevels(state.mobilityLevels);
  if (level === "M") delete levels[ex.id]; else levels[ex.id] = level;
  state.mobilityLevels = levels;
  const fresh = mobilityMove(ex.id, state.exerciseEdits, levels);
  const keep = ex.skipped ? { skipped: true, ...(ex.skipReason ? { skipReason: ex.skipReason } : {}), ...(ex.skipNote ? { skipNote: ex.skipNote } : {}) } : {};
  state.exercises = state.exercises.map((e, i) => i === ei ? { ...fresh, ...keep } : e);
  save(); render();
  return true;
}
function onLogMobility(){
  if (state.exercises.some(ex => !ex.skipped && ex.setsLog.some(s => s.ok || s.miss || s.half) && !ex.setsLog.every(s => s.ok || s.miss))) { toast("Finish or skip the moves you started"); return; }
  if (!state.exercises.some(ex => !ex.skipped && ex.setsLog.some(s => s.ok || s.miss))) { toast("Do a move first — blank moves are skipped"); return; }
  stopRest();
  const e = logMobility();
  toast("Mobility logged", e.notes[0].replace(/^Mobility: /, ""));
  render();
}

// ---- v54 continuous Mobility routine: Start → every move runs hands-free (end-time based, like the rest timer) ----
// Phases: "next" (Get ready / Next: <move>) → "work" side 1 → "switch" → "work" side 2 → next move … → "done".
let runTimer = null, runLock = null;
function runActive(){ return !!(ui.run && ui.run.phase && ui.run.phase !== "done"); }
function runNextIndex(from){
  for (let i = Math.max(0, from); i < state.exercises.length; i++) { const e = state.exercises[i]; if (!e.skipped && !exerciseResolved(e)) return i; }
  return -1;
}
function runNextAfter(ei){ const n = runNextIndex(ei + 1); return n >= 0 ? n : runNextIndex(0); }
function runFirstOpenSet(ex){ const i = (ex?.setsLog || []).findIndex(s => !s.ok && !s.miss); return i < 0 ? 0 : i; }
function runPhaseSec(r){
  const ex = state.exercises[r.ei];
  if (r.phase === "work") return workSecFor(ex);
  if (r.phase === "switch") return switchSecFor(ex);
  if (r.phase === "next") return r.lead ? RUN_LEAD_IN : Math.max(0, r.gap ?? 15);
  return 0;
}
function runEnter(phase, ei, side, at = Date.now(), opts = {}){
  const ex = state.exercises[ei];
  const r = { ...(ui.run || {}), phase, ei, side, si: opts.si ?? (phase === "next" ? runFirstOpenSet(ex) : (ui.run?.si ?? 0)), lead: !!opts.lead, gap: opts.gap, paused: false, left: null, lastCue: -1, phaseAt: at };
  r.endAt = at + runPhaseSec(r) * 1000;
  ui.run = r;
}
function startRoutine(){
  if (!state.mobile) return false;
  const ei = runNextIndex(0);
  if (ei < 0) { toast("All moves done — tap Log mobility"); return false; }
  stopRest();
  clockNoteSet();
  ui.run = { skipped: null };
  runEnter("next", ei, 1, Date.now(), { lead: true });
  cueHoldStart();
  runEnsureTicker(); runWake(true);
  render(); runScrollTo(ei);
  return true;
}
function stopRoutine(){ ui.run = null; runEnsureTicker(); runWake(false); }
function runMarkHalf(ei, si){
  state.exercises = state.exercises.map((e, i) => i !== ei ? e : {...e, skipped: false, setsLog: e.setsLog.map((s, j) => j === si ? {...s, half: true} : s)});
}
function runMarkDone(ei, si){
  clockNoteSet();
  state.exercises = state.exercises.map((e, i) => i !== ei ? e : {...e, skipped: false, setsLog: e.setsLog.map((s, j) => j === si ? {ok: true, miss: false, reps: s.reps ?? e.reps} : s)});
}
function runFinish(at, silent){
  ui.run = { phase: "done", endAt: at, skipped: ui.run?.skipped || null };
  runEnsureTicker(); runWake(false);
  if (!silent) { cueComplete(); if (navigator.vibrate) navigator.vibrate([200,80,200]); }
}
/** One phase has ended at `at` (ms). silent = catching up after the phone was locked (no burst of cues). */
function runAdvance(at, silent){
  const r = ui.run; if (!runActive()) return;
  const ex = state.exercises[r.ei];
  if (!ex) { runFinish(at, silent); return; }
  if (r.phase === "next" || r.phase === "switch") {
    runEnter("work", r.ei, r.phase === "switch" ? 2 : 1, at, { si: r.si });
    if (!silent) cueComplete();
    return;
  }
  // work ended
  if (runSides(ex) === 2 && r.side === 1) {
    runMarkHalf(r.ei, r.si);
    if (switchSecFor(ex) > 0) { runEnter("switch", r.ei, 2, at, { si: r.si }); if (!silent) { cueSwitch(); if (navigator.vibrate) navigator.vibrate([120,60,120]); } }
    else { runEnter("work", r.ei, 2, at, { si: r.si }); if (!silent) cueComplete(); }
    return;
  }
  runMarkDone(r.ei, r.si);
  ui.run.skipped = null;
  if (r.si + 1 < ex.sets) { runEnter("next", r.ei, 1, at, { gap: ex.rest || 0, si: r.si + 1 }); if (!silent) cueHoldStart(); return; }
  const ni = runNextAfter(r.ei);
  if (ni < 0) { runFinish(at, silent); return; }
  runEnter("next", ni, 1, at, { gap: ex.rest || 0 });
  if (!silent) cueHoldStart();
}
function runTick(){
  const r = ui.run;
  if (!runActive() || r.paused) return;
  const now = Date.now();
  let changed = false, guard = 0;
  const cur = state.exercises[r.ei];
  if (cur && cur.skipped && r.phase !== "next") { // skipped from its card mid-move
    const ni = runNextAfter(r.ei);
    if (ni < 0) runFinish(now, false); else runEnter("next", ni, 1, now, { gap: 5 });
    changed = true;
  }
  while (runActive() && !ui.run.paused && now >= ui.run.endAt && guard++ < 500) {
    runAdvance(ui.run.endAt, now - ui.run.endAt > 1500);
    changed = true;
  }
  if (changed) { save(); render(); if (runActive()) runScrollTo(ui.run.ei); return; }
  const left = Math.ceil((ui.run.endAt - now) / 1000);
  if ((left === 3 || left === 2 || left === 1) && ui.run.lastCue !== left) { ui.run.lastCue = left; cueCountdown(left); if (navigator.vibrate) navigator.vibrate(60); }
  renderRunOnly();
}
function runLeftSec(){
  const r = ui.run; if (!runActive()) return 0;
  return Math.max(0, Math.ceil((r.paused ? r.left : r.endAt - Date.now()) / 1000));
}
function runPauseToggle(){
  const r = ui.run; if (!runActive()) return;
  const now = Date.now();
  if (r.paused) { r.endAt = now + (r.left ?? 0); r.paused = false; r.left = null; runWake(true); }
  else { r.left = Math.max(0, r.endAt - now); r.paused = true; }
  runEnsureTicker(); render();
}
function runAdjust(d){
  const r = ui.run; if (!runActive()) return;
  const now = Date.now();
  if (r.paused) r.left = Math.max(1000, (r.left ?? 0) + d * 1000);
  else r.endAt = Math.max(now + 1000, r.endAt + d * 1000);
  r.lastCue = -1; renderRunOnly();
}
/** Skip move: no questions asked; reason chips appear in the player (optional). */
function runSkip(){
  const r = ui.run; if (!runActive()) return;
  const ei = r.ei;
  state.exercises = state.exercises.map((e, i) => {
    if (i !== ei) return e;
    const { skipReason, skipNote, ...rest } = e;
    return {...rest, skipped: true, setsLog: e.setsLog.map(s => (s.ok || s.miss) ? s : {ok: false, miss: false})};
  });
  ui.run.skipped = { ei };
  const ni = runNextAfter(ei);
  if (ni < 0) runFinish(Date.now(), false);
  else { runEnter("next", ni, 1, Date.now(), { gap: 5 }); cueHoldStart(); }
  save(); render(); if (runActive()) runScrollTo(ui.run.ei);
}
function runSkipReason(reason){
  const s = ui.run?.skipped; if (!s || !skipReasonId(reason)) return;
  state.exercises = state.exercises.map((e, i) => i === s.ei && e.skipped ? {...e, skipReason: reason} : e);
  ui.run.skipped = null; save(); render();
}
/** Back: within the first 3 s of a move (or between moves) → redo the previous move; later → restart this move. */
function runBack(){
  const r = ui.run; if (!runActive()) return;
  const now = Date.now();
  let target = r.ei;
  const early = r.phase === "next" || (r.phase === "work" && r.side === 1 && now - (r.phaseAt || now) <= 3000);
  if (early) target = Math.max(0, r.ei - (r.phase === "next" && r.si > 0 ? 0 : 1));
  state.exercises = state.exercises.map((e, i) => {
    if (i !== target && i !== r.ei) return e;
    const { skipReason, skipNote, ...rest } = e;
    if (i === target) return {...rest, skipped: false, setsLog: blankSets(e.sets)};
    return {...e, setsLog: e.setsLog.map(s => (s.ok || s.miss) ? s : {ok: false, miss: false})};
  });
  ui.run.skipped = null;
  runEnter("next", target, 1, now, { lead: true, si: 0 });
  cueHoldStart();
  save(); render(); runScrollTo(target);
}
function runEnsureTicker(){
  const want = runActive() && !ui.run.paused;
  if (want && !runTimer) runTimer = setInterval(runTick, 250);
  else if (!want && runTimer) { clearInterval(runTimer); runTimer = null; }
}
async function runWake(on){
  try {
    if (on && navigator.wakeLock?.request) { if (!runLock) runLock = await navigator.wakeLock.request("screen"); }
    else if (!on && runLock) { const l = runLock; runLock = null; await l.release(); }
  } catch { runLock = null; }
}
function runScrollTo(ei){
  try {
    const id = state.exercises[ei]?.id; if (!id) return;
    requestAnimationFrame(() => document.getElementById("ex-" + id)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState !== "visible" || !runActive()) return;
  runLock = null; if (!ui.run.paused) runWake(true);
  runTick();
});
window.addEventListener("focus", () => { if (runActive()) runTick(); });
