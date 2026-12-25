// ANVIL · Constants, programs (Day A/B lists), ladders, wave + balance-chain helpers, icons.
// Classic script (shared global scope, no build step); load order is set in index.html.
// Preview build (served from /anvil-preview/ — its own repo — on the same origin as live; the old /preview/ path is
// still recognised for safety): every storage key gets a prefix so the
// preview can never read-modify-write the live app's data, and cloud sync/restore are switched off.
const ANVIL_PREVIEW = /\/(anvil-)?preview\//.test(location.pathname);
const PREVIEW_PREFIX = "anvil-preview:";
function K(key){ return ANVIL_PREVIEW ? PREVIEW_PREFIX + key : key; }
const STORAGE = K("anvil_app_v3");
const APP_VERSION = "anvil-v68";
const CUE_LOUDNESS = 2.4;
const CUE_MAX_GAIN = 0.95;
const SET_OPTS = [1,2,3,4,5];
const REP_OPTS = [5,6,8,10,12,15,20,30,40];
const WAVE_REPS = [6, 8, 10, 12];
const PUSH_LEVELS = ["Kitchen bench","Kitchen table","Workout bench","Knees","Toes"];
const HEAVE_STAGES = [
  { name:"Dead hang", note:"Hang from the bar, shoulders packed. Timed holds — seconds, not reps.", seconds:true, startReps:20 },
  { name:"Heaves (feet assisted)", note:"Hang from the bar. Feet on floor or a box for assist. Chin over bar, lower with control.", seconds:false, startReps:6 },
  { name:"Negative heaves", note:"Jump or step to chin-over-bar, then lower in 3–5 seconds. No pull required.", seconds:false, startReps:6 },
  { name:"Heaves", note:"Full pull-ups or chin-ups. Chin over bar, lower with control.", seconds:false, startReps:6 },
];

const BENCH_STAGES = [
  { name:"Plate bench", note:"Lie on bench or floor. Press plates together or use a plate in each hand. Build to 10 kg × 12, then move to the bar.", startWeight:2.5, startReps:6, useBar:false },
  { name:"Bench Press", note:"Empty bar first if needed. Feet planted, lower to chest, press up.", startWeight:20, startReps:6, useBar:true },
];

function isHeaveLadder(ex){
  return !!ex?.heaveLadder;
}
function heaveStage(ex){
  const idx = Math.min(HEAVE_STAGES.length - 1, Math.max(0, ex?.levelIndex ?? 0));
  return HEAVE_STAGES[idx];
}
function syncHeaveExercise(ex){
  if (!isHeaveLadder(ex)) return ex;
  const stage = heaveStage(ex);
  let note = stage.note;
  if (stage.seconds && !/seconds/i.test(note)) note = `${note} Timed — seconds, not reps.`;
  return {...ex, name: stage.name, note};
}
function isBenchLadder(ex){
  return !!ex?.benchLadder;
}
function benchStage(ex){
  const idx = Math.min(BENCH_STAGES.length - 1, Math.max(0, ex?.levelIndex ?? 0));
  return BENCH_STAGES[idx];
}
function syncBenchExercise(ex){
  if (!isBenchLadder(ex)) return ex;
  const stage = benchStage(ex);
  return {...ex, name: stage.name, note: stage.note};
}

const COSSACK_STAGES = [
  { name:"Supported lateral squat", note:"Hold a rack or bench. Shallow sit to the side — heel down. Both sides.", startReps:6, startWeight:0, loaded:false },
  { name:"Bodyweight Cossack (short)", note:"No hold. Short range to the side — stay upright, heel planted. Both sides.", startReps:6, startWeight:0, loaded:false },
  { name:"Full-depth Cossack", note:"Sit deep to the side, other leg straight. Chest up, heel down. Both sides.", startReps:6, startWeight:0, loaded:false },
  { name:"Goblet Cossack", note:"Light plate or KB at your chest. Full depth each side — add kg when 3×12 is clean.", startReps:6, startWeight:0, loaded:true },
];
function isCossackLadder(ex){
  return !!ex?.cossackLadder;
}
function cossackStage(ex){
  const idx = Math.min(COSSACK_STAGES.length - 1, Math.max(0, ex?.levelIndex ?? 0));
  return COSSACK_STAGES[idx];
}
function syncCossackExercise(ex){
  if (!isCossackLadder(ex)) return ex;
  const stage = cossackStage(ex);
  return {...ex, name: stage.name, note: stage.note};
}
/** v50 Neck isometric (4-way): timed holds per direction; +5 s per clean session, capped at 20 s. */
const NECK_IDS = new Set(["neck", "em-neck"]);
const NECK_START = 5, NECK_STEP = 5, NECK_MAX = 20;
const NECK_NOTE = "2 rounds: hold forward → left → back → right against your hand. Seconds per direction, not reps. Gentle push, no movement.";
function isNeckIso(ex){ return !!ex && (!!ex.neckIso || NECK_IDS.has(ex.id)); }
function isPlankSeconds(ex){
  if (ex?.mobility) return !!ex.timed;
  if (isNeckIso(ex)) return true;
  // Heave ladder: only Dead hang is timed — stage notes for negatives mention "seconds" of lowering, not hold time
  if (isHeaveLadder(ex)) return !!heaveStage(ex).seconds;
  return ex.id === "em-plank" || ex.id === "tp-plank" || /seconds/i.test(ex.note||"");
}
const AMRAP_BONUS = 2;
// Retention caps (were 60 sessions / 90 weigh-ins / 500 walks, which silently deleted old training history).
// 500 sessions ≈ 4–5 years at 2–3×/week and keeps the sync body well under the script's 2 MB limit.
const HISTORY_MAX = 500;
const BODYWEIGHT_MAX = 1000;
const WALKS_MAX = 2000;
const KG_STEP = 2.5;
const KG_FLOOR = -50; // assisted (negative) loads; floor is practical plate steps
function clampKg(w){
  const n = +Number(w).toFixed(2);
  if (!Number.isFinite(n)) return 0;
  return Math.max(KG_FLOOR, n);
}
/** Display kg; unicode minus for negatives (assisted). */
function fmtKg(w){
  const n = +Number(w).toFixed(2);
  if (!Number.isFinite(n)) return "0";
  const body = String(Math.abs(n));
  return n < 0 ? ("−" + body) : body;
}
function usesAmrap(ex){
  if (!ex || (ex.sets ?? 0) < 2) return false;
  if (ex.mobility) return false;
  if (isWeeklySpecial(ex)) return false;
  if (isPlankSeconds(ex)) return false;
  if (ex.finisher) return false;
  if (isNoAutoKg(ex)) return false;
  if (isHeaveLadder(ex) && (ex.levelIndex ?? 0) < HEAVE_STAGES.length - 1) return false;
  if (isCossackLadder(ex) && (ex.levelIndex ?? 0) < COSSACK_STAGES.length - 1) return false;
  return true;
}
function isWaveProgram(programId, ex){
  const pid = programId || (typeof state !== "undefined" && state?.programId);
  return pid === "ember" || pid === "anvil" || pid === "titan" || String(ex?.id||"").startsWith("em-");
}

/** Upwards-only strength chain: a lift may not kg-progress past the next lift UP the chain. */
const BALANCE_CHAINS = {
  anvil: { row: "bench", bench: "squat", squat: "rdl" },
  ember: { "em-press": "em-row", "em-row": "em-bench", "em-bench": "em-squat", "em-squat": "em-rdl" },
  titan: { "tp-press": "tp-row", "tp-row": "tp-bench", "tp-bench": "tp-squat", "tp-squat": "tp-rdl" },
};
const SQUAT_IDS = new Set(["squat", "em-squat", "tp-squat"]);
function ceilingFor(programId, exerciseId, sessionExs, progress){
  const explicit = BALANCE_CHAINS[programId];
  if (explicit) return explicit[exerciseId] || null;
  // Other programs with shared generic ids: press ≤ row ≤ bench ≤ squat ≤ rdl (or dl)
  if (exerciseId === "ohp") return "row";
  if (exerciseId === "row") return "bench";
  if (exerciseId === "bench") return "squat";
  if (exerciseId === "squat") {
    // Prefer rdl if both rdl and dl have a working weight
    if (workingWeightFor("rdl", sessionExs, progress) != null) return "rdl";
    if (workingWeightFor("dl", sessionExs, progress) != null) return "dl";
    return "rdl";
  }
  return null;
}
function liftLabelFor(id, sessionExs){
  const hit = (sessionExs || []).find(e => e.id === id);
  if (hit?.name) return hit.name;
  for (const p of PROGRAMS) {
    for (const d of p.days) {
      const ex = d.exercises.find(e => e.id === id);
      if (ex?.name) return ex.name;
    }
  }
  return id;
}
function workingWeightFor(id, sessionExs, progress){
  const hit = (sessionExs || []).find(e => e.id === id);
  if (hit && Number.isFinite(Number(hit.weight))) return Number(hit.weight);
  const p = progress?.[id];
  if (p && typeof p === "object" && Number.isFinite(Number(p.weight))) return Number(p.weight);
  return null;
}
/** v62: a lift may run up to this many kg ahead of the lift above it in the chain; cap + this is the hard ceiling. */
const CHAIN_ALLOWANCE_KG = 40;
/** The capping lift for ex (same skips as the gate), or null. */
function chainCeiling(programId, ex, sessionExs, progress){
  if (!ex || isHeaveLadder(ex) || isWeeklySpecial(ex)) return null;
  if (isCossackLadder(ex) && ((ex.levelIndex ?? 0) < COSSACK_STAGES.length - 1 || !(Number(ex.weight) > 0))) return null;
  const ceilId = ceilingFor(programId, ex.id, sessionExs, progress);
  if (!ceilId) return null;
  const ceilW = workingWeightFor(ceilId, sessionExs, progress);
  if (ceilW == null || !Number.isFinite(ceilW)) return null;
  if (SQUAT_IDS.has(ceilId) && !(ceilW > 0)) return null;
  return { ceilingId: ceilId, ceilingName: liftLabelFor(ceilId, sessionExs), ceilingWeight: ceilW };
}
/** Reminder when a lift sits above its capping lift: { gap, ceilingName, ... } or null. */
function chainAhead(programId, ex, sessionExs, progress, weight){
  const c = chainCeiling(programId, ex, sessionExs, progress);
  if (!c) return null;
  const w = +Number(weight ?? ex.weight).toFixed(2);
  if (!(w > c.ceilingWeight)) return null;
  return { id: ex.id, name: ex.name, weight: w, ...c, gap: +(w - c.ceilingWeight).toFixed(2), limit: +(c.ceilingWeight + CHAIN_ALLOWANCE_KG).toFixed(2) };
}
function chainAheadText(a){ return `Ahead of ${a.ceilingName} by ${fmtKg(a.gap)} kg — ${a.ceilingName} is holding this back`; }
/** Gate a would-be kg bump. Up to cap + CHAIN_ALLOWANCE_KG is OK; beyond that is held. Skips heave ladders. */
function balanceKgHold(programId, ex, nextWeight, sessionExs, progress){
  if (!ex || isHeaveLadder(ex)) return null;
  // Cossack ladder: skip early stages; only gate final stage when loaded
  if (isCossackLadder(ex) && ((ex.levelIndex ?? 0) < COSSACK_STAGES.length - 1 || !(Number(ex.weight) > 0))) return null;
  const ceilId = ceilingFor(programId, ex.id, sessionExs, progress);
  if (!ceilId) return null;
  const ceilW = workingWeightFor(ceilId, sessionExs, progress);
  if (ceilW == null || !Number.isFinite(ceilW)) return null;
  // A bodyweight (0 kg), assisted or unset squat is no ceiling — otherwise EMBER/TITAN bench (and the
  // row/press chained under it) could never gain kg. A loaded squat still caps bench as before.
  if (SQUAT_IDS.has(ceilId) && !(ceilW > 0)) return null;
  const nw = +Number(nextWeight).toFixed(2);
  const limit = +(ceilW + CHAIN_ALLOWANCE_KG).toFixed(2);
  if (!(nw > limit)) return null;
  return {
    limit,
    gap: +((Number(ex.weight) || 0) - ceilW).toFixed(2),
    id: ex.id,
    name: ex.name,
    weight: Number(ex.weight) || 0,
    ceilingId: ceilId,
    ceilingName: liftLabelFor(ceilId, sessionExs),
    ceilingWeight: ceilW,
  };
}
/** v51 per-exercise edits: wave rungs climb +2 reps from the range's low end to its top, then +kg and back to low. */
function waveRepsFor(ex){
  const lo = Number.isInteger(ex?.repLow) ? ex.repLow : null, hi = Number.isInteger(ex?.repTop) ? ex.repTop : null;
  if (lo == null && hi == null) return WAVE_REPS;
  const low = lo ?? WAVE_REPS[0], top = Math.max(low, hi ?? WAVE_REPS[WAVE_REPS.length - 1]);
  const out = [];
  for (let r = low; r < top; r += 2) out.push(r);
  out.push(top);
  return out;
}
function kgStepFor(ex){ const n = Number(ex?.kgStep); return Number.isFinite(n) && n > 0 ? n : KG_STEP; }
function neckStepFor(ex){ const n = Number(ex?.secStep); return Number.isInteger(n) && n > 0 ? n : NECK_STEP; }
function neckMaxFor(ex){ const n = Number(ex?.secMax); return Number.isInteger(n) && n >= NECK_START ? n : NECK_MAX; }
function fmtStep(n){ return String(+Number(n).toFixed(2)); }
function snapWaveRep(reps, rungs = WAVE_REPS){
  const n = Number(reps);
  if (!Number.isFinite(n)) return rungs[0];
  if (rungs.includes(n)) return n;
  const up = rungs.find(w => w >= n);
  return up != null ? up : rungs[rungs.length - 1];
}
function nextWaveStep(reps, weight, ex){
  const rungs = waveRepsFor(ex), step = kgStepFor(ex), sets = ex?.sets ?? 3;
  const low = rungs[0], top = rungs[rungs.length - 1];
  const idx = rungs.indexOf(reps);
  if (idx >= 0 && idx < rungs.length - 1) {
    const r = rungs[idx + 1];
    return {reps:r, weight, note:`wave → ${sets}×${r}`};
  }
  if (idx === rungs.length - 1 || reps >= top) {
    const w = +(weight + step).toFixed(2);
    return {reps:low, weight:w, note:`wave → ${sets}×${low} +${fmtStep(step)}kg → ${w}kg`};
  }
  const next = rungs.find(w => w > reps);
  if (next != null) return {reps:next, weight, note:`wave snap → ${sets}×${next}`};
  const w = +(weight + step).toFixed(2);
  return {reps:low, weight:w, note:`wave → ${sets}×${low} +${fmtStep(step)}kg → ${w}kg`};
}
function normalizeWaveTargets(){
  const pid = state?.programId;
  if (pid !== "anvil" && pid !== "ember" && pid !== "titan") return false;
  let changed = false;
  const progress = {...(state.liftProgress || {})};
  state.exercises = (state.exercises || []).map(ex => {
    const rungs = waveRepsFor(ex);
    if (isWeeklySpecial(ex) || isPlankSeconds(ex) || ex.reps == null || rungs.includes(ex.reps)) return ex;
    const reps = snapWaveRep(ex.reps, rungs);
    changed = true;
    const p = progress[ex.id];
    if (p && typeof p === "object" && p.reps !== reps) progress[ex.id] = {...p, reps};
    return {...ex, reps};
  });
  for (const [id, p] of Object.entries(progress)) {
    if (!p || typeof p !== "object" || p.reps == null) continue;
    if (id === "em-plank" || id === "em-heaves" || id === "tp-plank" || id === "tp-heaves" || NECK_IDS.has(id) || isWeeklySpecial(id) || /seconds/i.test(p.note||"")) continue;
    const rungs = waveRepsFor(editFor(pid, id));
    if (rungs.includes(p.reps)) continue;
    progress[id] = {...p, reps: snapWaveRep(p.reps, rungs)};
    changed = true;
  }
  if (changed) state.liftProgress = progress;
  return changed;
}

/** v60 ANVIL Day B: double-leg psoas sit-up (both feet hooked, one set = both legs, no switch-sides). Id stays psoas-situp. */
const PSOAS_DOUBLE_NAME = "Double-leg psoas sit-up";
const PSOAS_DOUBLE_NOTE = "Lie on a bench or floor. Hook both feet (under a bar, KB, strap or partner). Knees slightly bent. Sit up by flexing at the hips, keep the back long; lower with control.";
/** v64 ANVIL 6-lift split: new Day A lifts + Back extension without the twist. */
const SEATED_BAR_RDL_NAME = "Seated Barbell RDL (Resistance band)";
const SEATED_BAR_RDL_NOTE = "Sit on a bench, barbell on your thighs, resistance band anchored in front pulling the bar forward. Hinge forward slowly against the band, flat back, then sit tall. Stretch + strength through the range. Bar stays 20 kg — progress by a stronger band, never more bar weight.";
const PSOAS_SINGLE_NAME = "Seated Single-Leg Psoas Sit-Up";
const PSOAS_SINGLE_NOTE = "Sit tall on a bench. Hug one knee to your chest, let the other leg hang (or hook that foot). Lean back slightly, then sit up tall by flexing the hanging hip — psoas does the work. Lower with control. Each side.";
const BEXT_NOTE = "Hips on the pad edge, feet locked in. Lower slowly by hinging at the hips, rise to a straight line — not past it. No twist. Bodyweight, no kg.";
// v68 ANVIL 3-day A/B/C: three new lifts
const REV_HYPER_NAME = "Reverse hyper";
const REV_HYPER_NOTE = "Lie face down with your hips at the edge of the bench, hold the bench. Squeeze your glutes to lift your legs smoothly to horizontal, then lower slowly. Keep it light and controlled — glutes and lower-back decompression, no heavy swinging. Bodyweight.";
const COPENHAGEN_NAME = "Copenhagen hold";
const COPENHAGEN_NOTE = "Side plank with your top foot or knee on a bench. Lift your hips into a straight line and squeeze the inner thigh. Seconds each side.";
const BAND_ABD_NAME = "Banded standing abduction";
const BAND_ABD_NOTE = "Band anchored low on the rack, around the working ankle. Stand side-on, sweep the working leg out to the side with a tall torso and no lean, then bring it back slowly. Each side.";
/** Lifts whose kg never changes by itself (no wave / AMRAP kg bump, no ROM bump question). Manual kg stepper still works. */
const NO_AUTO_KG_IDS = new Set(["seated-bar-rdl"]);
function isNoAutoKg(ex){ const id = (ex && typeof ex === "object") ? ex.id : ex; return NO_AUTO_KG_IDS.has(id) || !!(ex && typeof ex === "object" && ex.noAutoKg); }
function bb(id,name,sets,reps,rest,block,extra={}) {
  return {id,name,sets,reps,rest,weight: extra.weight ?? 20, block, ...extra};
}
function bw(id,name,sets,reps,rest,block,extra={}) {
  return {id,name,sets,reps,rest,weight:0, bw:true, block, ...extra};
}

const PROGRAMS = [
  {id:"anvil", name:"ANVIL", blurb:"3-day A/B/C · 5 fixed lifts a day. Wave 6→8→10→12 then +2.5kg. Heaves + Cossack ladder on C.", days:[
    // v68: fixed 3-day A/B/C split, 5 lifts a day (no supersets, no rolling slots, no weekly special).
    {label:"A", exercises:[
      bb("squat","Squat",3,8,120,"Day A"),
      bb("bench","Bench Press",3,8,120,"Day A"),
      bb("row","Bent over row",3,8,90,"Day A"),
      bw("psoas-situp-single",PSOAS_SINGLE_NAME,3,8,45,"Day A",{bilateral:true,cap:12,note:PSOAS_SINGLE_NOTE}),
      bw("rev-hyper",REV_HYPER_NAME,3,12,60,"Day A",{cap:20,note:REV_HYPER_NOTE}),
    ]},
    {label:"B", exercises:[
      bb("rdl","RDL",3,8,120,"Day B"),
      bb("ohp","Overhead press",3,8,90,"Day B"),
      bw("lmr","Landmine rotation",3,8,60,"Day B",{cap:12,bilateral:true}),
      bw("copenhagen",COPENHAGEN_NAME,3,20,45,"Day B",{bilateral:true,cap:45,note:COPENHAGEN_NOTE}),
      bw("band-abd",BAND_ABD_NAME,3,12,45,"Day B",{bilateral:true,cap:20,note:BAND_ABD_NOTE}),
    ]},
    {label:"C", exercises:[
      bw("heaves","Heaves",3,6,120,"Day C",{nocap:true,note:"Pull-ups or chin-ups. Clean reps; assist if needed."}),
      bw("lunge","Bulgarian split squat",3,8,75,"Day C",{cap:12,bilateral:true}),
      bw("cossack", COSSACK_STAGES[0].name, 3, COSSACK_STAGES[0].startReps, 45, "Day C", {
        bilateral:true, cossackLadder:true, levels: COSSACK_STAGES.map(s=>s.name), levelIndex:0,
        note: COSSACK_STAGES[0].note
      }),
      bb("seated-bar-rdl",SEATED_BAR_RDL_NAME,3,10,90,"Day C",{weight:20,noAutoKg:true,note:SEATED_BAR_RDL_NOTE}),
      bw("bext","Back extension",3,10,60,"Day C",{finisher:true,note:BEXT_NOTE}),
    ]},
  ]},
  {id:"titan", name:"TITAN PROTOCOL", blurb:"Marcus · junior ANVIL. A/B wave 6→8→10→12. Plate bench → bar at 10kg×12.", days:[
    {label:"A", exercises:[
      bb("tp-squat","Squat",3,6,75,"Day A",{weight:0,cap:12,note:"Chair OK. Feet shoulder-width. Sit back, knees track toes, stand tall."}),
      bb("tp-bench", BENCH_STAGES[0].name, 3, 6, 90, "Day A", {
        weight:2.5, cap:12, benchLadder:true, levels: BENCH_STAGES.map(s=>s.name), levelIndex:0,
        note: BENCH_STAGES[0].note
      }),
      bb("tp-row","Bent over row",3,6,60,"Day A",{weight:2.5,cap:14,note:"Light plates start 2.5. Hinge, pull to ribs, lower slow."}),
      bw("tp-deadbug","Dead bug",3,6,45,"Day A",{bilateral:true,cap:12,note:"Lower back glued to the floor. Opposite arm and leg."}),
    ]},
    {label:"B", exercises:[
      bb("tp-rdl","Plate RDL",3,6,75,"Day B",{weight:2.5,cap:12,note:"2.5 kg plates in both hands. Soft knees, hips back, flat back."}),
      bb("tp-press","Overhead press",3,6,60,"Day B",{weight:2.5,cap:12,note:"2.5 kg plates. Press overhead, don’t shrug."}),
      bw("tp-lunge","Reverse lunges",3,6,60,"Day B",{bilateral:true,cap:12,note:"Reverse lunge. Step back, both knees ~90°. Drive through front heel."}),
      bw("tp-heaves", HEAVE_STAGES[0].name, 3, HEAVE_STAGES[0].startReps, 75, "Day B", {
        nocap:true, heaveLadder:true, levels: HEAVE_STAGES.map(s=>s.name), levelIndex:0,
        note: HEAVE_STAGES[0].note
      }),
      bw("tp-plank","Plank",3,20,45,"Day B",{cap:45,note:"Seconds, not reps. Knees down if needed."}),
    ]},
  ]},
  {id:"ember", name:"EMBER", blurb:"Beginner 3× week. Wave 6→8→10→12 then +2.5kg. Cossack ladder on A; Bulgarian split squat on B. Day B heaves: hang → feet assist → negatives → full (auto-graduate).", days:[
    {label:"A", exercises:[
      bb("em-squat","Squat",3,6,75,"Day A",{weight:0,cap:12,note:"Sit to a chair if needed. Hold a plate when ready."}),
      bb("em-bench","Bench Press",3,6,90,"Day A",{weight:20,cap:10,note:"Empty bar first if needed. Feet planted, lower to chest, press up."}),
      bb("em-row","Bent over row",3,6,60,"Day A",{weight:2.5,cap:14,note:"2.5 kg plates. Hinge, pull to ribs, lower slow."}),
      bw("em-cossack", COSSACK_STAGES[0].name, 3, COSSACK_STAGES[0].startReps, 45, "Day A", {
        bilateral:true, cossackLadder:true, levels: COSSACK_STAGES.map(s=>s.name), levelIndex:0,
        note: COSSACK_STAGES[0].note
      }),
      bw("em-deadbug","Dead bug",3,6,45,"Day A",{bilateral:true,cap:12,note:"Lower back glued to the floor. Opposite arm and leg."}),
      bw("em-neck","Neck isometric (4-way)",2,NECK_START,30,"Day A",{finisher:true,neckIso:true,note:NECK_NOTE}),
    ]},
    {label:"B", exercises:[
      bb("em-rdl","Plate RDL",3,6,75,"Day B",{weight:2.5,cap:12,note:"2.5 kg plates in both hands. Soft knees, hips back, flat back."}),
      bw("em-bss","Bulgarian split squat",3,6,75,"Day B",{cap:12,bilateral:true,note:"Rear foot on a bench, front foot well forward. Drop the back knee straight down, drive up through the front heel. Each side. Bodyweight first — hold plates when 3×12 is clean."}),
      bb("em-press","Overhead press",3,6,60,"Day B",{weight:2.5,cap:12,note:"2.5 kg plates. Press overhead, don’t shrug."}),
      bw("em-heaves", HEAVE_STAGES[0].name, 3, HEAVE_STAGES[0].startReps, 90, "Day B", {
        nocap:true, heaveLadder:true, levels: HEAVE_STAGES.map(s=>s.name), levelIndex:0,
        note: HEAVE_STAGES[0].note
      }),
      bw("em-plank","Plank",3,20,45,"Day B",{cap:45,note:"Seconds, not reps. Knees down if needed."}),
      bw("em-neck","Neck isometric (4-way)",2,NECK_START,30,"Day B",{finisher:true,neckIso:true,note:NECK_NOTE}),
    ]},
  ]},
  {id:"five-by-five", name:"5×5", blurb:"StrongLifts-style. Alternate A / B, add 2.5 kg when all 5s are clean.", days:[
    {label:"A", exercises:[bb("squat","Squat",5,5,180,"Day A",{cap:5}), bb("bench","Bench Press",5,5,150,"Day A",{cap:5}), bb("row","Bent over row",5,5,150,"Day A",{cap:5})]},
    {label:"B", exercises:[bb("squat","Squat",5,5,180,"Day B",{cap:5}), bb("ohp","Overhead press",5,5,150,"Day B",{cap:5}), bb("dl","Deadlift",1,5,180,"Day B",{cap:5})]},
  ]},
  {id:"starting-strength", name:"Starting Strength", blurb:"Novice 3×5. Squat every session. Bench and press trade days.", days:[
    {label:"A", exercises:[bb("squat","Squat",3,5,180,"Day A",{cap:5}), bb("bench","Bench Press",3,5,150,"Day A",{cap:5}), bb("dl","Deadlift",1,5,180,"Day A",{cap:5})]},
    {label:"B", exercises:[bb("squat","Squat",3,5,180,"Day B",{cap:5}), bb("ohp","Overhead press",3,5,150,"Day B",{cap:5}), bw("chin","Chin-ups",3,8,120,"Day B",{nocap:true})]},
  ]},
  {id:"greyskull", name:"Greyskull LP", blurb:"2–3×5 with a last-set push. Simple linear progression.", days:[
    {label:"A", exercises:[bb("bench","Bench Press",3,5,150,"Day A",{cap:8}), bb("row","Bent over row",3,5,120,"Day A",{cap:8}), bb("squat","Squat",3,5,180,"Day A",{cap:8})]},
    {label:"B", exercises:[bb("ohp","Overhead press",3,5,150,"Day B",{cap:8}), bw("chin","Chin-ups",3,8,120,"Day B",{nocap:true}), bb("dl","Deadlift",1,5,180,"Day B",{cap:5})]},
  ]},
  {id:"gzclp", name:"GZCLP", blurb:"T1 heavy, T2 volume, T3 pump. Two rotating days.", days:[
    {label:"A", exercises:[bb("squat","Squat",5,3,180,"T1",{cap:3}), bb("bench","Bench Press",3,10,120,"T2",{cap:10}), bb("pulldown","Lat pulldown",3,15,75,"T3",{cap:15})]},
    {label:"B", exercises:[bb("ohp","Overhead press",5,3,150,"T1",{cap:3}), bb("dl","Deadlift",3,10,150,"T2",{cap:10}), bb("row","Bent over row",3,15,90,"T3",{cap:15})]},
  ]},
  {id:"phraks", name:"Phraks GSLP", blurb:"3×5 full-body. A/B like 5×5, slightly less volume.", days:[
    {label:"A", exercises:[bb("squat","Squat",3,5,180,"Day A",{cap:5}), bb("bench","Bench Press",3,5,150,"Day A",{cap:5}), bb("row","Bent over row",3,5,120,"Day A",{cap:5})]},
    {label:"B", exercises:[bb("squat","Squat",3,5,180,"Day B",{cap:5}), bb("ohp","Overhead press",3,5,150,"Day B",{cap:5}), bb("dl","Deadlift",1,5,180,"Day B",{cap:5})]},
  ]},
  {id:"ppl", name:"Push Pull Legs", blurb:"Classic split. One day each, then repeat.", days:[
    {label:"Push", exercises:[bb("bench","Bench Press",3,8,150,"Push"), bb("ohp","Overhead press",3,8,120,"Push"), bw("dip","Dips",3,8,90,"Push",{nocap:true}), bw("pu","Push-ups",3,15,75,"Push",{nocap:true})]},
    {label:"Pull", exercises:[bb("dl","Deadlift",3,5,180,"Pull",{cap:5}), bb("row","Bent over row",3,8,120,"Pull"), bw("pullup","Pull-ups",3,6,120,"Pull",{nocap:true}), bb("curl","Dumbbell curl",3,10,60,"Pull",{cap:14})]},
    {label:"Legs", exercises:[bb("squat","Squat",3,8,180,"Legs"), bb("rdl","RDL",3,8,150,"Legs"), bw("lunge","Walking lunge",3,10,90,"Legs",{bilateral:true,cap:14}), bb("calf","Calf raise",3,12,45,"Legs",{cap:20})]},
  ]},
];

const LIBRARY = [
  {group:"Squat / hinge", lifts:[
    bb("squat","Squat",3,8,120,"Add-on"), bb("front-squat","Front squat",3,6,150,"Add-on"),
    bb("goblet","Goblet squat",3,10,75,"Add-on",{cap:14}), bb("dl","Deadlift",3,5,180,"Add-on",{cap:5}),
    bb("rdl","RDL",3,8,120,"Add-on"), bb("db-rdl","Dumbbell RDL",3,10,90,"Add-on",{cap:14}),
    bb("single-rdl","Single-leg RDL",3,8,75,"Add-on",{bilateral:true,cap:12}), bb("xrdl","Crossed-leg straight-leg forward fold / RDL",3,6,75,"Add-on",{weight:5,bilateral:true,cap:12,note:"Cross one leg in front, legs straight (soft knees), hinge to a flat-back fold. Reps per side — switch the cross. Bodyweight or light dumbbell."}), bb("good-morning","Good morning",3,8,90,"Add-on"),
    bb("kb-swing","Kettlebell swing",3,15,60,"Add-on",{cap:20}), bb("hip-thrust","Hip thrust",3,10,75,"Add-on",{cap:14}),
    bw("glute-bridge","Glute bridge",3,12,45,"Add-on",{cap:20}), bw("bext","Back extension",3,10,75,"Add-on",{cap:14}),
  ]},
  {group:"Push", lifts:[
    bb("bench","Bench Press",3,8,150,"Add-on"), bb("incline","Incline bench",3,8,120,"Add-on"),
    bb("floor-press","Floor press",3,8,120,"Add-on"), bb("db-bench","Dumbbell bench",3,10,90,"Add-on"),
    bb("ohp","Overhead press",3,8,90,"Add-on"), bb("db-ohp","Dumbbell OHP",3,8,90,"Add-on"),
    bw("pu","Push-ups",3,15,75,"Add-on",{nocap:true}), bw("close-pu","Close-grip push-ups",3,12,75,"Add-on",{nocap:true}),
    bw("pike-pu","Pike push-up",3,8,75,"Add-on",{nocap:true}), bw("dip","Dips",3,8,90,"Add-on",{nocap:true}),
    bb("lateral-raise","Lateral raise",3,12,45,"Add-on",{cap:16}),
  ]},
  {group:"Pull", lifts:[
    bb("row","Bent over row",3,8,90,"Add-on"), bb("db-row","Dumbbell row",3,10,75,"Add-on",{bilateral:true}),
    bw("inverted-row","Inverted row",3,8,75,"Add-on",{nocap:true}), bw("pullup","Pull-ups",3,6,120,"Add-on",{nocap:true}),
    bw("chin","Chin-ups",3,8,120,"Add-on",{nocap:true}), bb("pulldown","Lat pulldown",3,10,75,"Add-on",{cap:14}),
    bw("band-pull","Band pull-apart",3,15,45,"Add-on",{cap:20}), bb("facepull","Face pulls",3,12,45,"Add-on",{cap:16}),
    bb("curl","Dumbbell curl",3,10,60,"Add-on",{cap:14}), bb("hammer","Hammer curl",3,10,60,"Add-on",{cap:14}),
  ]},
  {group:"Legs / single-leg", lifts:[
    bw("lunge","Walking lunge",3,10,90,"Add-on",{bilateral:true,cap:14}),
    bw("reverse-lunge","Reverse lunge",3,10,75,"Add-on",{bilateral:true,cap:14}),
    bw("split-squat","Bulgarian split squat",3,8,75,"Add-on",{bilateral:true,cap:12}),
    bw("step-up","Step-up",3,10,75,"Add-on",{bilateral:true,cap:14}),
    bw("wall-sit","Wall sit",3,30,45,"Add-on",{cap:60,note:"Seconds, not reps"}),
    bb("calf","Calf raise",3,12,45,"Add-on",{cap:20}),
  ]},
  {group:"Core / extras", lifts:[
    bw("neck","Neck isometric (4-way)",2,NECK_START,30,"Add-on",{neckIso:true,note:NECK_NOTE}),
    bw("plank","Plank",3,30,45,"Add-on",{cap:60,note:"Seconds, not reps"}),
    bw("dead-bug","Dead bug",3,10,45,"Add-on",{bilateral:true,cap:16}),
    bw("situp","Sit-ups",3,12,45,"Add-on",{nocap:true}),
    bw("knee-raise","Hanging knee raise",3,10,60,"Add-on",{cap:16}),
    bw("psoas","Psoas march",3,8,45,"Add-on",{bilateral:true,cap:12}),
    bw("psoas-situp",PSOAS_DOUBLE_NAME,3,8,45,"Add-on",{bilateral:false,cap:12,note:PSOAS_DOUBLE_NOTE}),
    bw("psoas-situp-single","Psoas sit-up",3,8,45,"Add-on",{bilateral:true,cap:12,note:"Lie on a bench. Hug one knee to the chest. Hook the working foot (KB handle, dumbbell, strap, or just hang). Sit up by flexing that hip; lower with control. Each side."}),
    bw("lmr","Landmine rotation",3,8,60,"Add-on",{bilateral:true,cap:12}),
    bw("rev-hyper",REV_HYPER_NAME,3,12,60,"Add-on",{cap:20,note:REV_HYPER_NOTE}),
    bw("copenhagen",COPENHAGEN_NAME,3,20,45,"Add-on",{bilateral:true,cap:45,note:COPENHAGEN_NOTE}),
    bw("band-abd",BAND_ABD_NAME,3,12,45,"Add-on",{bilateral:true,cap:20,note:BAND_ABD_NOTE}),
    bw("abd","Side-lying abduction",3,12,45,"Add-on",{bilateral:true,cap:16,note:"Extra on the right"}),
    bb("farmer","Farmer carry",3,40,60,"Add-on",{cap:60,note:"Metres per set"}),
  ]},
];

/** v61 ANVIL Day B "Weekly special": one trial move at a time, 2 Day B sessions each, then the next (loops).
 *  Session ids are "ws-<key>" (logged to history, never progressed); "Keep it" adds <key> as a normal Day B lift. */
const WS_PROGRAMS = {}; // v64: Weekly special retired from the 6-lift split (kept inert so old saves / backups still load)
const WS_SESSIONS = 2;
const WEEKLY_SPECIALS = [
  { key:"copenhagen", def: bw("copenhagen","Copenhagen hold (short lever)",3,15,45,"Day B",{bilateral:true,cap:45,note:"Side plank with your top knee on a bench, bottom leg tucked under. Hips high, body straight. Seconds each side. Progress: mid lever (shin on the bench) → long lever (foot on the bench)."}) },
  { key:"sl-bridge",  def: bw("sl-bridge","Single-leg glute bridge",3,10,45,"Day B",{bilateral:true,cap:16,note:"On your back, one foot planted near your hip, other leg up. Drive through the heel, squeeze the glute at the top, lower slowly. Each side. Bodyweight."}) },
  { key:"tib-raise",  def: bw("tib-raise","Tibialis raise",3,15,45,"Day B",{cap:25,note:"Back flat against a wall, heels about a foot out. Lift your toes as high as you can, pause, lower slowly. Legs straight."}) },
  { key:"suitcase",   def: bb("suitcase","Suitcase hold (bar)",3,20,60,"Day B",{weight:20,bilateral:true,cap:45,note:"Hold a bar by the middle in one hand at your side. Stand tall, shoulders level — don’t lean. Seconds each side."}) },
  { key:"birddog-row",def: bb("birddog-row","Bird dog row",3,8,60,"Day B",{weight:5,bilateral:true,cap:12,note:"One hand and the same-side knee on a bench, opposite leg straight out behind. Row a plate or dumbbell to your hip with the free hand, hips square. Each side."}) },
];
function isWeeklySpecial(ex){ return /^ws-/.test(String((ex && typeof ex === "object") ? ex.id : ex || "")); }
function wsSpecialById(id){ const k = String(id||"").replace(/^ws-/, ""); return WEEKLY_SPECIALS.find(w => w.key === k) || null; }

/** v53 ANVIL Mobility: its own session (not a Day A/B lift day). ~15 min full body, extra hips + lower back.
 *  Ids are "mob-*" so they never meet liftProgress, the kg wave or the balance chain. 1 set each, no kg. */
const MOBILITY_NOTE = "Pain-free, slow, no bouncing. Ease off anything that pinches.";
function mob(id, name, reps, extra = {}){ return { id: "mob-" + id, name, sets: 1, reps, rest: 15, weight: 0, bw: true, mobility: true, block: "Mobility", ...extra }; }
const MOBILITY = [
  mob("catcow", "Cat-cow", 8, { work: 40, note: "Hands and knees. Slowly round the whole back up, then let the belly drop and chest lift. Breathe with each rep." }),
  mob("child", "Child’s pose with side reach", 30, { timed: true, bilateral: true, note: "Hips back to heels, walk both hands to one side until the side of your back opens. Slow breaths." }),
  mob("9090", "90/90 hip switches", 8, { work: 50, bilateral: true, alternating: true, note: "Sit with both knees bent 90°. Rotate both knees to the other side; tall chest, hands behind for support if needed." }),
  mob("hipflex", "Half-kneeling hip flexor stretch", 30, { timed: true, bilateral: true, note: "Back knee down, squeeze that glute and tuck the pelvis, then shift forward a little. Don’t arch the lower back." }),
  mob("psoas", "Seated psoas lift over roller", 10, { work: 40, bilateral: true, note: "Sit tall, hands behind for support, foam roller beside one knee. Lift the leg up and over the roller and back, slow and controlled." }),
  mob("bridge", "Glute bridge (2 s hold)", 10, { work: 40, note: "Feet flat, ribs down. Drive through the heels, squeeze the glutes, hold 2 s at the top, lower slowly." }),
  mob("fig4", "Lying figure-4 stretch", 30, { timed: true, bilateral: true, note: "On your back, ankle over the other knee. Pull the bottom thigh in until you feel the outer hip / glute." }),
  mob("deadbug", "Dead bug", 6, { work: 40, bilateral: true, alternating: true, note: "Lower back pressed into the floor. Slowly reach the opposite arm and leg long, exhale, return." }),
  mob("wgs", "World’s greatest stretch", 4, { work: 25, bilateral: true, note: "Long lunge, hand inside the front foot, rotate the other arm to the ceiling. Back knee down if needed." }),
  mob("openbook", "Thoracic open book", 6, { work: 25, bilateral: true, note: "Lie on your side, knees bent and stacked. Open the top arm across, eyes follow the hand, knees stay together." }),
  mob("ankle", "Wall ankle rocks", 10, { work: 25, bilateral: true, note: "Foot a hand-width from the wall. Drive the knee toward the wall, heel stays down. Inch back as it gets easy." }),
  mob("wallslide", "Wall slides", 10, { work: 40, note: "Back, head and arms on the wall. Slide the arms up and down slowly, ribs down, lower back gently flat." }),
  mob("squat", "Deep squat hold", 30, { timed: true, note: "Sit into a deep squat, heels down, chest up. Hold a door frame or post for balance. 30–45 s." }),
];
const MOBILITY_IDS = new Set(MOBILITY.map(m => m.id));
/** v56 pose pictures, per move (not per level). Moves without one show text cues only. */
const MOBILITY_IMG = { "mob-catcow": "catcow", "mob-hipflex": "hipflex", "mob-fig4": "fig4", "mob-deadbug": "deadbug", "mob-wallslide": "wallslide" };
function mobImgSrc(id){ const f = MOBILITY_IMG[id]; return f ? "img/mobility/" + f + ".webp" : ""; }
/** v55 per-move levels: B (Beginner) / M (Medium = the v53/v54 move) / X (Expert). Saved per profile in
 *  state.mobilityLevels { "mob-…": "B"|"X" } (M = not stored). A level swaps the name + cue; timing changes only where
 *  the Expert variant adds a hold/pause (and single-leg bridge runs each side, 20 s per side). Edits still lay over it. */
const MOB_LEVELS = ["B", "M", "X"];
const MOB_LEVEL_NAME = { B: "Beginner", M: "Medium", X: "Expert" };
const MOBILITY_VARIANTS = {
  "mob-catcow": {
    B: { name: "Cat-cow on forearms", note: "Forearms and knees down (easier on wrists and shoulders). Slowly round the back up, then let the belly drop. Breathe with each rep." },
    X: { name: "Cat-cow with 3 s holds", reps: 6, work: 65, note: "Hands and knees. Round all the way up and hold 3 s, then drop the belly, lift the chest and hold 3 s. One slow breath each end." } },
  "mob-child": {
    B: { name: "Child’s pose side reach (pillow under hips)", note: "Pillow or folded towel between heels and hips so you can relax into it. Walk both hands to one side, slow breaths." },
    X: { name: "Child’s pose deep side reach", note: "Walk the hands further across and sink the hips back and down toward the heels. Breathe into the side of your back." } },
  "mob-9090": {
    B: { name: "90/90 switches (hands behind)", note: "Hands on the floor behind you for support. Rotate both knees to the other side, chest tall, slow and controlled." },
    X: { name: "90/90 switches + back-knee lift", note: "Hands-free, tall chest. After each switch lift the back knee off the floor for a beat, lower, then switch." } },
  "mob-hipflex": {
    B: { name: "Half-kneeling hip flexor (hold a support)", note: "Hold a chair, bench or wall for balance. Back knee down, squeeze that glute, tuck the pelvis, shift forward a little." },
    X: { name: "Half-kneeling hip flexor + overhead side bend", note: "Back-knee side arm reaches overhead and bends away toward the front-leg side. Glute squeezed, pelvis tucked, ribs down." } },
  "mob-psoas": {
    B: { name: "Seated psoas lift (knee bent)", reps: 8, work: 30, note: "Sit tall, hands behind for support. Knee bent, small lift up and over the roller and back. About 8 reps per side." },
    X: { name: "Seated psoas lift (straight leg, 2 s hold)", reps: 8, work: 50, note: "Leg straight. Lift up and over the roller, hold 2 s at the top, back. Sit taller and keep the hands light." } },
  "mob-bridge": {
    B: { name: "Glute bridge (small range)", note: "Feet flat, ribs down. Lift the hips only part way, squeeze the glutes, lower slowly. Stay in a pain-free range." },
    X: { name: "Single-leg glute bridge", reps: 8, work: 20, bilateral: true, note: "One foot flat, other knee hugged in or leg straight. Drive through the heel, hips level, squeeze at the top, lower slowly. Then switch sides." } },
  "mob-fig4": {
    B: { name: "Figure-4 with foot on the wall", note: "Lie close to a wall, bottom foot flat on the wall, other ankle over that knee. Scoot closer to the wall to deepen." },
    X: { name: "Seated figure-4 forward lean", note: "Sit tall, ankle over the other knee. Hinge forward from the hips with a long back until the outer hip / glute opens." } },
  "mob-deadbug": {
    B: { name: "Dead bug (arms only)", note: "Lower back pressed into the floor, knees up at 90°. Slowly lower one arm overhead at a time, exhale, return." },
    X: { name: "Dead bug with 3 s pause", reps: 5, work: 60, note: "Lower back pressed into the floor. Reach the opposite arm and leg long, pause 3 s at full reach, exhale, return." } },
  "mob-wgs": {
    B: { name: "World’s greatest stretch (back knee down)", note: "Back knee down on a pad. Hand inside the front foot, rotate the other arm to the ceiling, eyes follow." },
    X: { name: "World’s greatest stretch + hamstring rock-back", note: "Long lunge, rotate to the ceiling, then rock the hips back and straighten the front leg, toes up. Back into the lunge." } },
  "mob-openbook": {
    B: { name: "Open book (small arc)", note: "Side-lying, knees bent and stacked. Open the top arm only part way, eyes follow the hand, knees stay together." },
    X: { name: "Open book with 3 s hold", reps: 5, work: 40, note: "Open fully, hold 3 s and take one slow breath into the chest, then return. Knees stay together." } },
  "mob-ankle": {
    B: { name: "Wall ankle rocks (close to the wall)", note: "Toes close to the wall. Drive the knee to the wall, heel stays down. Small, easy range." },
    X: { name: "Wall ankle rocks (10 cm out, pause)", reps: 8, work: 35, note: "Foot about 10 cm from the wall. Drive the knee to the wall, pause 2 s at the end, heel stays down." } },
  "mob-wallslide": {
    B: { name: "Wall slides (short range)", note: "Back, head and arms on the wall. Slide up only as far as the arms stay on the wall, ribs down." },
    X: { name: "Wall slides (off the wall)", note: "Take a small step away from the wall and do the same slide with no wall support. Ribs down, arms in line, slow." } },
  "mob-squat": {
    B: { name: "Deep squat hold (hold a post)", note: "Hold a post or door frame and sit into a deep squat. Use it to stay upright; heels down if you can." },
    X: { name: "Deep squat with prying shift", note: "In the bottom, elbows inside the knees. Slowly shift side to side and pry the knees open. Heels down, chest up." } },
};
function cleanMobLevel(l){ return MOB_LEVELS.includes(l) ? l : "M"; }
/** Only valid moves with a non-Medium level are kept (Medium is the default). */
function sanitizeMobLevels(o){
  const out = {};
  if (!o || typeof o !== "object" || Array.isArray(o)) return out;
  for (const [id, l] of Object.entries(o)) if (MOBILITY_IDS.has(id) && (l === "B" || l === "X")) out[id] = l;
  return out;
}
function mobLevelFor(id, levels){
  const all = levels !== undefined ? levels : (typeof state !== "undefined" ? state?.mobilityLevels : null);
  return cleanMobLevel(all?.[id]);
}
/** The move as defined for a level (Medium = the base move). */
function mobilityDef(id, level){
  const m = MOBILITY.find(x => x.id === id); if (!m) return null;
  const l = cleanMobLevel(level);
  return { ...m, ...(l === "M" ? {} : (MOBILITY_VARIANTS[id]?.[l] || {})), mobLevel: l };
}
const RUN_LEAD_IN = 5; // "Get ready" before the first move
/** Work time for one side of a move: timed moves = their seconds; rep moves = their work timer (edit: workSec). */
function workSecFor(ex){
  if (ex?.timed) return Math.max(1, Number(ex.reps) || 1);
  const n = ex?.workSec ?? ex?.work;
  return Number.isInteger(n) && n > 0 ? n : 40;
}
function runSides(ex){ return ex?.bilateral && !ex?.alternating ? 2 : 1; }
/** Rough length of a continuous run over the given moves (lead-in + work + switches + transitions). */
function routineSeconds(exs){
  const todo = (exs || []).filter(e => !e.skipped && !(e.setsLog || []).every(s => s.ok || s.miss));
  if (!todo.length) return 0;
  return RUN_LEAD_IN + todo.reduce((t, e, i) => t + workSecFor(e) * runSides(e) + (runSides(e) === 2 ? switchSecFor(e) : 0) + (i < todo.length - 1 ? (e.rest || 0) : 0), 0);
}
function getProgram(id){ return PROGRAMS.find(p=>p.id===id) || PROGRAMS[0]; }
function blankSets(n){ return Array.from({length:n},()=>({ok:false,miss:false})); }
function toExercise(d){
  return {...d, streak:0, failStreak:0, levelIndex: d.levels?.length ? (d.levelIndex??0) : d.levelIndex, setsLog: blankSets(d.sets)};
}
function seedProgram(id, day=0){
  const p = getProgram(id);
  const d = p.days[Math.min(Math.max(0,day), p.days.length-1)];
  return d.exercises.map(toExercise);
}
function captureProgress(exs, prev={}){
  const next = {...prev};
  for (const ex of exs) next[ex.id] = {reps:ex.reps, weight:ex.weight, streak:ex.streak, failStreak:ex.failStreak, levelIndex:ex.levelIndex};
  return next;
}
function applyProgress(exs, progress, programId, edits){
  const pid = programId || (typeof state !== "undefined" && state?.programId);
  const allEdits = edits !== undefined ? edits : (typeof state !== "undefined" ? state?.exerciseEdits : null);
  const waveProg = pid === "ember" || pid === "anvil" || pid === "titan";
  return exs.map(ex => {
    const p = progress[ex.id];
    let next = p
      ? {...ex, reps:p.reps, weight:p.weight, streak:p.streak, failStreak:p.failStreak, levelIndex:p.levelIndex ?? ex.levelIndex}
      : ex;
    // Heave ladder: restore seed flags; em-heaves keeps migration for old progress
    if (ex.heaveLadder || next.heaveLadder || next.id === "em-heaves") {
      next = {
        ...next,
        heaveLadder: true,
        levels: (ex.levels?.length ? ex.levels : next.levels?.length ? next.levels : HEAVE_STAGES.map(s=>s.name)),
      };
      if (next.id === "em-heaves") {
        if (p && p.levelIndex != null && Number.isFinite(Number(p.levelIndex))) {
          next = {...next, levelIndex: Math.min(HEAVE_STAGES.length-1, Math.max(0, Number(p.levelIndex)))};
        } else if (p) {
          // Existing feet-assist progress without levelIndex → stage 1, keep reps/weight/streak
          next = {...next, levelIndex: 1};
        } else {
          next = {...next, levelIndex: 0, reps: HEAVE_STAGES[0].startReps};
        }
      } else if (p && p.levelIndex != null && Number.isFinite(Number(p.levelIndex))) {
        next = {...next, levelIndex: Math.min(HEAVE_STAGES.length-1, Math.max(0, Number(p.levelIndex)))};
      } else if (!p) {
        next = {...next, levelIndex: 0, reps: HEAVE_STAGES[0].startReps};
      }
      next = syncHeaveExercise(next);
    }
    // Bench ladder (TITAN plate → bar)
    if (ex.benchLadder || next.benchLadder) {
      next = {
        ...next,
        benchLadder: true,
        levels: (ex.levels?.length ? ex.levels : next.levels?.length ? next.levels : BENCH_STAGES.map(s=>s.name)),
      };
      if (p && p.levelIndex != null && Number.isFinite(Number(p.levelIndex))) {
        next = {...next, levelIndex: Math.min(BENCH_STAGES.length-1, Math.max(0, Number(p.levelIndex)))};
      } else if (!p) {
        next = {...next, levelIndex: 0, reps: BENCH_STAGES[0].startReps, weight: BENCH_STAGES[0].startWeight};
      }
      next = syncBenchExercise(next);
    }
    // Cossack ladder (ANVIL Day A)
    if (ex.cossackLadder || next.cossackLadder) {
      next = {
        ...next,
        cossackLadder: true,
        bilateral: true,
        levels: (ex.levels?.length ? ex.levels : next.levels?.length ? next.levels : COSSACK_STAGES.map(s=>s.name)),
      };
      if (p && p.levelIndex != null && Number.isFinite(Number(p.levelIndex))) {
        next = {...next, levelIndex: Math.min(COSSACK_STAGES.length-1, Math.max(0, Number(p.levelIndex)))};
      } else if (!p) {
        next = {...next, levelIndex: 0, reps: COSSACK_STAGES[0].startReps, weight: COSSACK_STAGES[0].startWeight};
      }
      next = syncCossackExercise(next);
    }
    next = applyEdits(next, pid, allEdits);
    const rungs = waveRepsFor(next);
    if ((waveProg || String(next.id||"").startsWith("em-") || String(next.id||"").startsWith("tp-")) && !isWeeklySpecial(next) && !isPlankSeconds(next) && next.reps != null && !rungs.includes(next.reps)) {
      next = {...next, reps: snapWaveRep(next.reps, rungs)};
    }
    if (isNeckIso(next) && next.reps > neckMaxFor(next)) next = {...next, reps: neckMaxFor(next)};
    return next;
  });
}
/** Why a lift was skipped (v48). Ids are stored; labels are shown. "other" carries a short free-text note. */
const SKIP_REASONS = [
  { id:"injury",    label:"Injury" },
  { id:"pain",      label:"Pain or discomfort" },
  { id:"fatigue",   label:"Fatigue" },
  { id:"time",      label:"Time constraint" },
  { id:"equipment", label:"Equipment unavailable" },
  { id:"heavy",     label:"Load too heavy" },
  { id:"technique", label:"Technique breakdown" },
  { id:"elsewhere", label:"Trained elsewhere" },
  { id:"illness",   label:"Illness" },
  { id:"other",     label:"Other" },
];
const SKIP_NOTE_MAX = 80;
function skipReasonId(id){ return SKIP_REASONS.some(r => r.id === id) ? id : ""; }
function cleanSkipNote(note){ return String(note ?? "").replace(/\s+/g, " ").trim().slice(0, SKIP_NOTE_MAX); }
/** "Time constraint" · "Other: knee niggle" · "Other" · "" (no reason given / old data). */
function skipReasonText(reason, note){
  const r = SKIP_REASONS.find(x => x.id === reason);
  const n = cleanSkipNote(note);
  if (!r) return n;
  return r.id === "other" && n ? `Other: ${n}` : r.label;
}
/** v51 per-exercise Edit screen. Settings live in state.exerciseEdits[programId][exerciseId] (only changed fields);
 *  working kg + target reps are progress, so they're written straight to the lift / liftProgress instead.
 *  The lift id never changes, so a rename keeps history, progress graphs and the balance chain linked. */
const KG_STEP_OPTS = [0.5, 1, 1.25, 2, 2.5, 5, 10];
const EDIT_NAME_MAX = 60, EDIT_NOTE_MAX = 300;
const EDIT_INT = { sets:[1,10], repLow:[1,50], repTop:[1,60], rest:[10,600], secStep:[1,30], secMax:[5,300], switchSec:[0,60], workSec:[5,300] };
const EDIT_DERIVED = ["kgStep","repLow","repTop","secStep","secMax","switchSec","workSec"];
/** v52 switch-sides timer: single-side ("each side" = bilateral) lifts only. Seconds between side 1 and side 2; 0 = off. */
const SWITCH_DEFAULT = 10;
function switchSecFor(ex){
  if (!ex?.bilateral) return 0;
  const n = ex.switchSec;
  if (Number.isInteger(n) && n >= 0 && n <= 60) return n;
  return ex.alternating ? 0 : SWITCH_DEFAULT; // v54: alternating-in-place moves (dead bug, 90/90) run as one block
}
function sanitizeEdit(o){
  if (!o || typeof o !== "object" || Array.isArray(o)) return null;
  const out = {};
  const k = Number(o.kgStep);
  if (o.kgStep != null && Number.isFinite(k) && k >= 0.25 && k <= 20) out.kgStep = +k.toFixed(2);
  for (const [f, [lo, hi]] of Object.entries(EDIT_INT)) {
    if (o[f] == null || o[f] === "") continue;
    const n = Number(o[f]);
    if (Number.isFinite(n) && Number.isInteger(n) && n >= lo && n <= hi) out[f] = n;
  }
  if (out.repLow != null && out.repTop != null && out.repTop < out.repLow) { delete out.repLow; delete out.repTop; }
  if (out.secMax != null && out.secMax < NECK_START) delete out.secMax;
  if (typeof o.name === "string") { const n = o.name.replace(/\s+/g, " ").trim().slice(0, EDIT_NAME_MAX); if (n) out.name = n; }
  if (typeof o.note === "string") out.note = o.note.replace(/[ \t]+/g, " ").trim().slice(0, EDIT_NOTE_MAX);
  return Object.keys(out).length ? out : null;
}
function sanitizeEdits(all){
  const out = {};
  if (!all || typeof all !== "object" || Array.isArray(all)) return out;
  for (const [pid, m] of Object.entries(all)) {
    if (!PROGRAMS.some(p => p.id === pid) || !m || typeof m !== "object" || Array.isArray(m)) continue;
    for (const [id, o] of Object.entries(m)) {
      if (!/^[\w-]{1,40}$/.test(id)) continue;
      const c = sanitizeEdit(o);
      if (c) (out[pid] ||= {})[id] = c;
    }
  }
  return out;
}
function editFor(pid, id, edits){
  const all = edits !== undefined ? edits : (typeof state !== "undefined" ? state?.exerciseEdits : null);
  const o = all?.[pid]?.[id];
  return (o && typeof o === "object") ? o : {};
}
/** The lift as the program (or the Add-a-lift list) defines it — what "Reset to default" goes back to. */
function exerciseDefault(pid, id){
  const prog = getProgram(pid);
  for (const d of prog.days) { const e = d.exercises.find(x => x.id === id); if (e) return e; }
  for (const g of LIBRARY) { const e = g.lifts.find(x => x.id === id); if (e) return e; }
  if (MOBILITY_IDS.has(id)) return mobilityDef(id, mobLevelFor(id));
  for (const p of PROGRAMS) for (const d of p.days) { const e = d.exercises.find(x => x.id === id); if (e) return e; }
  return null;
}
function isStageLadder(ex){ return isHeaveLadder(ex) || isBenchLadder(ex) || isCossackLadder(ex); }
function resizeSetsLog(log, n){
  const cur = Array.isArray(log) ? log.slice(0, n) : [];
  while (cur.length < n) cur.push({ok:false, miss:false});
  return cur;
}
/** Lay the saved edits for this program over a lift. Fields with no edit are cleared back to the built-in rules. */
function applyEdits(ex, pid, edits){
  if (!ex) return ex;
  const out = {...ex};
  for (const f of EDIT_DERIVED) delete out[f];
  const o = editFor(pid, ex.id, edits);
  for (const f of EDIT_DERIVED) if (o[f] != null) out[f] = o[f];
  if (o.sets != null && o.sets !== out.sets) { out.sets = o.sets; out.setsLog = resizeSetsLog(out.setsLog, o.sets); }
  if (o.rest != null) out.rest = o.rest;
  if (!isStageLadder(out)) {
    if (o.name != null) out.name = o.name;
    if (o.note != null) out.note = o.note || undefined;
  }
  return out;
}
function hydrate(raw){
  if (!raw?.length) return null;
  const next = [];
  for (const e of raw) {
    if (!e.id || !e.name) continue;
    const sets = e.sets ?? 3;
    next.push({
      id:e.id, name:e.name, sets, rest:e.rest??90, weight:e.weight??0, reps:e.reps??8,
      bw:e.bw, nocap:e.nocap, cap:e.cap, block:e.block??"Session", bilateral:e.bilateral, note:e.note, finisher:e.finisher,
      neckIso:e.neckIso, heaveLadder:e.heaveLadder, benchLadder:e.benchLadder, cossackLadder:e.cossackLadder, levels:e.levels, levelIndex: e.levels?.length ? (e.levelIndex??0) : e.levelIndex,
      streak:e.streak??0, failStreak:e.failStreak??0, skipped:e.skipped??false,
      ...(e.skipped && skipReasonId(e.skipReason) ? { skipReason: e.skipReason, ...(cleanSkipNote(e.skipNote) ? { skipNote: cleanSkipNote(e.skipNote) } : {}) } : {}),
      setsLog: e.setsLog && e.setsLog.length===sets ? e.setsLog : blankSets(sets),
    });
  }
  return next.length ? next : null;
}
function currentIndex(exs){
  if (!exs.length) return 0;
  const i = exs.findIndex(e => !e.skipped && (e.setsLog||[]).some(s => !s.ok && !s.miss));
  return i < 0 ? exs.length-1 : i;
}

function exerciseResolved(ex){
  if (!ex) return true;
  if (ex.skipped) return true;
  const log = ex.setsLog || [];
  return log.length > 0 && log.every(s => s.ok || s.miss);
}
function exercisePassed(ex){
  if (!ex || ex.skipped) return false;
  const log = ex.setsLog || [];
  return log.length > 0 && log.every(s => s.ok && !s.miss);
}
function exerciseFailed(ex){
  if (!ex || ex.skipped) return false;
  return (ex.setsLog || []).some(s => s.miss);
}
function ensureExpandedEx(){
  if (!(ui.expandedEx instanceof Set)) ui.expandedEx = new Set();
  return ui.expandedEx;
}
function clearExpandedEx(){ ui.expandedEx = new Set(); }
function isExExpanded(ex){
  if (!ex || ex.skipped) return false;
  if (!exerciseResolved(ex)) return true;
  return ensureExpandedEx().has(ex.id);
}
function toggleExExpand(ei){
  const ex = state.exercises[ei];
  if (!ex || ex.skipped || !exerciseResolved(ex)) return;
  const set = ensureExpandedEx();
  if (set.has(ex.id)) set.delete(ex.id);
  else set.add(ex.id);
  render();
}
function nextIncompleteIndex(){
  return state.exercises.findIndex(e => !e.skipped && !exerciseResolved(e));
}
function scheduleJumpToNextIncomplete(){
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      const ni = nextIncompleteIndex();
      const el = ni >= 0
        ? document.getElementById("ex-" + state.exercises[ni].id)
        : document.getElementById("log-session");
      if (!el) return;
      el.scrollIntoView({ behavior:"smooth", block:"center" });
      if (ni >= 0) {
        el.classList.add("ex-flash");
        setTimeout(() => el.classList.remove("ex-flash"), 900);
      }
    });
  });
}
function fmtTime(sec){ const s=Math.max(0,Math.floor(sec)); return `${Math.floor(s/60)}:${String(s%60).padStart(2,"0")}`; }
function targetLabel(ex){
  if (ex?.mobility) {
    const t = ex.timed ? `${ex.reps}s` : `${ex.reps}${ex.bilateral ? "" : " reps"}`;
    return `${ex.sets > 1 ? `${ex.sets} × ` : ""}${t}${ex.bilateral ? (ex.alternating ? " each side, alternating" : " each side") : ""}`;
  }
  if (isNeckIso(ex)) return `${ex.sets} × 4-way · ${ex.reps}s each`;
  const unit = isPlankSeconds(ex) ? "s" : "";
  return ex.bilateral ? `${ex.sets} × ${ex.reps}${unit} each` : `${ex.sets} × ${ex.reps}${unit}`;
}
function maxRep(ex){
  if (ex?.mobility) return ex.timed ? Math.max(ex.reps || 0, 180) : Math.max(ex.reps || 0, 30);
  if (isNeckIso(ex)) return Math.max(ex.reps || 0, neckMaxFor(ex), 60);
  if (ex.nocap) return 50;
  if (ex.cap) return ex.cap;
  return Math.max(ex.reps || 0, 20);
}
function esc(s){ return String(s??"").replace(/[&<>"']/g, c => "&#"+c.charCodeAt(0)+";"); }
function fmtWhen(iso){
  try { return new Date(iso).toLocaleString("en-AU",{timeZone:"Australia/Brisbane",weekday:"short",day:"numeric",month:"short",hour:"2-digit",minute:"2-digit"}); }
  catch { return iso; }
}

const I = {
  anvil: `<svg class="logo" viewBox="0 0 24 24"><path d="M7 10h10l-1 8H8z"/><path d="M4 10h16l-2-5H6z"/><path d="M6 21h12"/><path d="M10 10V6"/></svg>`,
  layers: `<svg viewBox="0 0 24 24"><path d="M12 2 2 7l10 5 10-5-10-5z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>`,
  clock: `<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>`,
  plus: `<svg viewBox="0 0 24 24"><path d="M5 12h14"/><path d="M12 5v14"/></svg>`,
  minus: `<svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg>`,
  phone: `<svg viewBox="0 0 24 24"><rect x="5" y="2" width="14" height="20" rx="2"/><path d="M12 18h.01"/></svg>`,
  reset: `<svg viewBox="0 0 24 24"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/></svg>`,
  sound: `<svg viewBox="0 0 24 24"><path d="M11 5 6 9H2v6h4l5 4V5z"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a9 9 0 0 1 0 14"/></svg>`,
  settings: `<svg viewBox="0 0 24 24"><path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg>`,
  x: `<svg viewBox="0 0 24 24"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>`,
  pencil: `<svg viewBox="0 0 24 24"><path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/><path d="m15 5 4 4"/></svg>`,
  walk: `<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="2"/><path d="M10 22l2-7 2 3 3 2"/><path d="M9 10l3 2 2-3 3 1"/></svg>`,
  workout: `<svg viewBox="0 0 24 24"><path d="M6.5 6.5v11"/><path d="M17.5 6.5v11"/><path d="M4 9v6"/><path d="M20 9v6"/><path d="M6.5 12h11"/></svg>`,
};

/** Fresh mobility list (edits laid over), or the saved one merged onto it (targets, in-progress taps, skips kept). */
function mobilityMove(id, edits, levels){ return applyEdits(toExercise(mobilityDef(id, mobLevelFor(id, levels))), "anvil", edits); }
function mobilitySeed(edits, levels){ return MOBILITY.map(m => mobilityMove(m.id, edits, levels)); }
function hydrateMobility(raw, edits, levels){
  const saved = Object.fromEntries((Array.isArray(raw) ? raw : []).filter(e => e && typeof e.id === "string").map(e => [e.id, e]));
  return mobilitySeed(edits, levels).map(ex => {
    const e = saved[ex.id];
    if (!e || cleanMobLevel(e.mobLevel) !== ex.mobLevel) return ex; // level changed since → fresh move at the new level
    const n = Number(e.reps);
    let out = {...ex, reps: Number.isInteger(n) && n > 0 && n <= 600 ? n : ex.reps};
    if (Array.isArray(e.setsLog) && e.setsLog.length === out.sets) out.setsLog = e.setsLog.map(s => ({ok:!!s?.ok, miss:!!s?.miss, ...(Number.isFinite(s?.reps) ? {reps:s.reps} : {}), ...(s?.half ? {half:true} : {})}));
    if (e.skipped) { out.skipped = true; if (skipReasonId(e.skipReason)) { out.skipReason = e.skipReason; if (cleanSkipNote(e.skipNote)) out.skipNote = cleanSkipNote(e.skipNote); } }
    return out;
  });
}
