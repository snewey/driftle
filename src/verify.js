// Server-side check of a finished run. The game is deterministic, so feeding a run's recorded key presses back into the
// same physics on the same day's track must give the same finish time. The Supabase Edge Function `verify-run` calls this
// (it imports this file straight from the repo, pinned to a commit), and the ghost it returns is the one that gets stored,
// so a made-up time, a made-up ghost or a run on a different track can't reach the leaderboard.
// IMPORTANT: if sim.js, track.js (or anything they import) change physics or track shapes, redeploy the function with the new commit.
import { Sim } from './sim.js';
import { generateTrack } from './track.js';
import { packSamples, unpackInputs } from './ghost.js';

export const MAX_TICKS = 120 * 900; // 15 minutes
export const TIME_TOLERANCE_MS = 1500; // how far the claimed time may be from the replay before the run is rejected

const trackCache = new Map();
function trackFor(day) {
  let t = trackCache.get(day);
  if (!t) {
    t = generateTrack(day);
    if (trackCache.size > 3) trackCache.clear();
    trackCache.set(day, t);
  }
  return t;
}

/** Returns { ok: true, timeMs, laps, ghost, boosts } or { ok: false, reason }. */
export function verifyRun(day, inputsB64, claimedMs) {
  if (typeof day !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(day)) return { ok: false, reason: 'bad day' };
  if (typeof inputsB64 !== 'string' || inputsB64.length < 4 || inputsB64.length >= 30000) return { ok: false, reason: 'no inputs' };
  let masks;
  try {
    masks = unpackInputs(inputsB64);
  } catch (_) {
    return { ok: false, reason: 'bad inputs' };
  }
  if (!masks || !masks.length || masks.length > MAX_TICKS) return { ok: false, reason: 'bad inputs' };

  const track = trackFor(day);
  const sim = new Sim(track, track.laps);
  const inp = { throttle: false, brake: false, left: false, right: false, handbrake: false };
  let boosts = 0;
  for (let i = 0; i < masks.length && !sim.finished; i++) {
    const m = masks[i];
    inp.throttle = !!(m & 1);
    inp.brake = !!(m & 2);
    inp.left = !!(m & 4);
    inp.right = !!(m & 8);
    inp.handbrake = !!(m & 16);
    sim.step(inp);
    for (const e of sim.events) if (e.type === 'boost') boosts++;
    sim.events.length = 0;
  }
  if (!sim.finished || sim.finishTime == null) return { ok: false, reason: 'run does not finish' };
  const timeMs = Math.round(sim.finishTime * 1000);
  if (Number.isFinite(claimedMs) && Math.abs(timeMs - claimedMs) > TIME_TOLERANCE_MS) return { ok: false, reason: 'time does not match the replay' };
  const laps = sim.lapTimes.map((t, i) => Math.round((t - (i ? sim.lapTimes[i - 1] : 0)) * 1000));
  return { ok: true, timeMs, laps, ghost: packSamples(sim.samples), boosts: Math.min(boosts, 20) };
}
