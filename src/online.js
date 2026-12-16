// Online backend (Supabase). Only the public URL and the publishable key are used here.
// Those are designed to be visible in the browser; what protects the data is Row Level
// Security plus the submit_run() function in supabase/migrations. Never put a
// service_role / secret key anywhere in this project.
import { createClient } from '@supabase/supabase-js';

const URL = import.meta.env.VITE_SUPABASE_URL;
const KEY = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

const PAGE_SIZE = 25;
export const onlineAvailable = !!(URL && KEY);
export const supabase = onlineAvailable
  ? createClient(URL, KEY, { auth: { persistSession: true, autoRefreshToken: true } })
  : null;

const NAME_OK = /^(?=.*[A-Za-z0-9])[A-Za-z0-9_ -]{2,16}$/;

function niceError(err) {
  const m = (err && err.message) || String(err);
  if (/already registered|already been registered/i.test(m)) return 'That email already has an account. Try signing in.';
  if (/invalid login/i.test(m)) return 'Wrong email or password.';
  if (/password/i.test(m) && /6|short|weak/i.test(m)) return 'Password needs at least 6 characters.';
  if (/rate limit|too many/i.test(m)) return 'Too many tries. Wait a minute and try again.';
  if (/email/i.test(m) && /invalid/i.test(m)) return 'That email address does not look right.';
  return m;
}

export async function currentUser() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getSession();
  const u = data.session ? data.session.user : null;
  // Guest (anonymous) sessions from older versions are signed out: only signed-in players are on the board.
  if (u && u.is_anonymous) {
    await supabase.auth.signOut().catch(() => {});
    return null;
  }
  return u;
}

export function onAuthChange(cb) {
  if (!supabase) return;
  supabase.auth.onAuthStateChange((_evt, session) => setTimeout(() => cb(session && !session.user.is_anonymous ? session.user : null), 0));
}

const GUEST_NAME = /^driver-\d+$/i;
async function profileName(uid) {
  const { data } = await supabase.from('profiles').select('name').eq('id', uid).maybeSingle();
  return data ? data.name : null;
}
const refreshed = new Set();
const claims = new Map(); // one name request at a time per guest

/** Makes sure the signed-in user has a profile (display name). Returns the name. */
export async function ensureProfile(user, wantedName) {
  // A guest who just made an account still carries a "guest" login token until it is refreshed,
  // so refresh it here: the server then treats them as a real account and lets the name change.
  if (!user.is_anonymous && !refreshed.has(user.id) && GUEST_NAME.test((await profileName(user.id)) || '')) {
    refreshed.add(user.id); // once only, so a failed rename can't loop
    const { data: fresh } = await supabase.auth.refreshSession();
    if (fresh && fresh.user) user = fresh.user;
  }
  const { data: row } = await supabase.from('profiles').select('name').eq('id', user.id).maybeSingle();
  if (row) {
    // a guest who just made a real account: apply the name they chose (it doesn't use up the weekly change)
    const chosen = user.user_metadata?.name;
    if (GUEST_NAME.test(row.name) && !user.is_anonymous && chosen && NAME_OK.test(chosen) && !GUEST_NAME.test(chosen)) {
      const { data } = await supabase.rpc('rename_driver', { p_name: chosen });
      if (data && data.name) return data.name;
    }
    return row.name;
  }
  if (user.is_anonymous) return claimGuestName(user.id);
  const name = wantedName || user.user_metadata?.name;
  if (!name || !NAME_OK.test(name)) throw new Error('Pick a driver name (2-16 letters, numbers, spaces, - or _).');
  const { error } = await supabase.from('profiles').insert({ id: user.id, name });
  if (error) {
    if (error.code === '23505') throw new Error('That driver name is taken. Pick another.');
    throw error;
  }
  return name;
}

function claimGuestName(uid) {
  if (!claims.has(uid)) {
    claims.set(
      uid,
      supabase.rpc('claim_guest_name').then(({ data, error }) => {
        claims.delete(uid);
        if (error) throw error;
        return data;
      }),
    );
  }
  return claims.get(uid);
}

/** Starts a guest session (no email, no password) and gives it a numbered driver name like Driver-000123. */
export async function signInAsGuest() {
  const { data, error } = await supabase.auth.signInAnonymously();
  if (error) throw error;
  const name = await claimGuestName(data.user.id);
  return { user: data.user, name };
}

/** Turns the current guest into a real account. Their times, number history and coins stay with them. */
export async function upgradeGuest(email, password, name) {
  if (!NAME_OK.test(name) || /^driver[ _-]?\d+$/i.test(name)) return { error: 'Driver name: 2-16 letters, numbers, spaces, - or _.' };
  const { data: free } = await supabase.rpc('name_available', { p_name: name });
  if (free === false) return { error: 'That driver name is already taken. Pick another one.' };
  const { data, error } = await supabase.auth.updateUser({ email, password, data: { name } });
  if (error) return { error: niceError(error) };
  if (data.user.is_anonymous) return { confirm: true }; // waiting for the email link; the name is applied when they come back
  try {
    return { user: data.user, name: await ensureProfile(data.user) };
  } catch (e) {
    return { error: niceError(e) };
  }
}

export async function signUp(email, password, name) {
  if (!NAME_OK.test(name)) return { error: 'Driver name: 2-16 letters, numbers, spaces, - or _.' };
  const { data: free } = await supabase.rpc('name_available', { p_name: name });
  if (free === false) return { error: 'That driver name is already taken. Pick another one.' };
  const { data, error } = await supabase.auth.signUp({ email, password, options: { data: { name } } });
  if (error) return { error: niceError(error) };
  if (!data.session) return { confirm: true }; // email confirmation is switched on
  try {
    await ensureProfile(data.user, name);
  } catch (e) {
    return { error: niceError(e) };
  }
  return { user: data.user };
}

export async function signIn(email, password) {
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) return { error: niceError(error) };
  try {
    const name = await ensureProfile(data.user);
    return { user: data.user, name };
  } catch (e) {
    return { error: niceError(e) };
  }
}

export async function signOut() {
  await supabase.auth.signOut();
}

export class OnlineBackend {
  constructor(user, name) {
    this.kind = 'online';
    this.user = user;
    this.name = name;
  }

  async getPersonalBest(day) {
    if (!this.user) return null;
    const { data } = await supabase
      .from('daily_bests')
      .select('time_ms, ghost, inputs')
      .eq('user_id', this.user.id)
      .eq('day', day)
      .maybeSingle();
    return data ? { timeMs: data.time_ms, ghost: data.ghost, inputs: data.inputs, runId: this.user.id } : null;
  }

  /** One page of the board, 25 drivers a page. `rows.hasMore` says whether a next page exists. */
  async getLeaderboard(day, page = 0) {
    const { data, error } = await supabase.rpc('get_leaderboard', { p_day: day, p_limit: PAGE_SIZE + 1, p_offset: page * PAGE_SIZE });
    if (error) throw error;
    const hasMore = (data || []).length > PAGE_SIZE;
    const rows = (data || []).slice(0, PAGE_SIZE).map((r) => ({
      runId: r.user_id,
      name: r.name,
      timeMs: r.time_ms,
      rank: Number(r.rank),
      hasGhost: true,
      loadout: r.car ? { car: r.car, paint: r.paint, flame: r.flame, exhaust: r.exhaust, spoiler: r.spoiler, wheels: r.wheels, glow: r.glow, smoke: r.smoke, flag: r.flag } : null,
      isYou: !!this.user && r.user_id === this.user.id,
    }));
    rows.hasMore = hasMore;
    rows.page = page;
    if (this.user) {
      const { data: st } = await supabase.rpc('my_standing', { p_day: day });
      if (st) {
        rows.standing = { rank: Number(st.rank), timeMs: st.time_ms, total: Number(st.total) };
        // outside the page you are looking at: first page only, add your own row at the bottom so you can always see where you are
        if (page === 0 && !rows.some((r) => r.isYou)) {
          rows.push({ runId: this.user.id, name: this.name, timeMs: st.time_ms, rank: Number(st.rank), hasGhost: true, loadout: null, isYou: true, far: true });
        }
      }
    }
    return rows;
  }

  async submitRun({ day, timeMs, laps, ghost, inputs, boosts }) {
    // The server replays the run first (edge function `verify-run`) and hands back the time, laps and ghost it worked out itself;
    // those are what get posted. If the check can't be reached the original values are sent and the database decides
    // (it refuses unverified runs once that switch is on).
    let run = { timeMs, laps, ghost, boosts };
    try {
      const { data: v, error: verr } = await supabase.functions.invoke('verify-run', { body: { day, timeMs, inputs: inputs || '' } });
      if (!verr && v && v.ghost) run = { timeMs: v.timeMs, laps: v.laps, ghost: v.ghost, boosts: v.boosts };
      else if (verr) console.warn('Run check failed', verr.message || verr);
    } catch (err) {
      console.warn('Run check unavailable', err);
    }
    const { data, error } = await supabase.rpc('submit_run', {
      p_day: day,
      p_time_ms: run.timeMs,
      p_laps: run.laps.map((l) => Math.round(l)),
      p_ghost: run.ghost,
      p_inputs: inputs || '',
      p_boosts: run.boosts || 0,
    });
    if (error) throw error;
    return { rank: data.rank, isPB: data.improved, runId: this.user.id, coins: data.coins, wallet: data.wallet };
  }

  async getGhost(day, userId) {
    const { data } = await supabase.from('daily_bests').select('time_ms, ghost, inputs').eq('user_id', userId).eq('day', day).maybeSingle();
    return data ? { timeMs: data.time_ms, ghost: data.ghost, inputs: data.inputs, runId: userId } : null;
  }
}

// ---- Drift Coins, shop and garage -------------------------------------------------------
// The server holds the real wallet and prices. These calls only ask it to do things.

export async function getWallet() {
  const { data } = await supabase.from('wallets').select('coins').maybeSingle();
  return data ? data.coins : 0;
}

/** Changes your driver name (server checks: unique, valid, once every 7 days). Returns { name } or { error }. */
export async function renameDriver(name) {
  const clean = String(name || '').trim();
  if (!NAME_OK.test(clean)) return { error: 'Driver name: 2-16 letters, numbers, spaces, - or _.' };
  const { data, error } = await supabase.rpc('rename_driver', { p_name: clean });
  if (error) return { error: error.message };
  return { name: data.name, changed: data.changed };
}

/** Hands out the rainbow rewards if you finished top 3 on a day that has now closed. Returns any newly unlocked item ids. */
export async function claimTop3() {
  const { data, error } = await supabase.rpc('claim_top3');
  if (error) return [];
  return data || [];
}

export async function getUnlocks() {
  const { data } = await supabase.from('unlocks').select('item_id');
  return (data || []).map((r) => r.item_id);
}

/** A driver's saved car (public, so other players can see it on ghosts and replays). */
export async function getLoadout(userId) {
  const { data } = await supabase
    .from('loadouts')
    .select('car, paint, flame, exhaust, spoiler, wheels, glow, smoke, flag, decal_side, decal_top')
    .eq('user_id', userId)
    .maybeSingle();
  return data || null;
}

export async function buyItem(itemId) {
  const { data, error } = await supabase.rpc('buy_item', { p_item: itemId });
  if (error) throw new Error(error.message);
  return data; // { coins, item, already_owned }
}

/** Opens a Drift Box on the server. Returns { coins, items: [{ id, rarity, duplicate, refund }] }. */
export async function openBox(tier) {
  const { data, error } = await supabase.rpc('open_box', { p_tier: tier });
  if (error) throw new Error(error.message);
  return data;
}

/** Where a time would place on today's worldwide board (for players who are not signed in): { rank, total }. */
export async function rankForTime(day, timeMs) {
  const { data, error } = await supabase.rpc('rank_for_time', { p_day: day, p_time_ms: Math.round(timeMs) });
  if (error) throw new Error(error.message);
  return { rank: Number(data.rank), total: Number(data.total) };
}

/** Daily reward state: { today, lastDay, streak, next, canClaim }. */
export async function getDaily() {
  const { data, error } = await supabase.rpc('get_daily');
  if (error) throw new Error(error.message);
  return { today: data.today, lastDay: data.last_day, streak: data.streak, next: data.next, canClaim: data.can_claim, raced: !!data.raced };
}

/** Claims today's reward. Returns { day, box, gained, coins, items }: box is 'dust' or 'heat' on box days (items are what came out), gained is the coins on coin days. */
export async function claimDaily() {
  const { data, error } = await supabase.rpc('claim_daily');
  if (error) throw new Error(error.message);
  return data;
}

export async function saveLoadout(l, sideUrl, topUrl) {
  const { error } = await supabase.rpc('set_loadout_v2', {
    p_paint: l.paint,
    p_flame: l.flame,
    p_exhaust: l.exhaust,
    p_spoiler: l.spoiler,
    p_wheels: l.wheels,
    p_glow: l.glow,
    p_smoke: l.smoke,
    p_flag: l.flag,
    p_side: sideUrl || '',
    p_top: topUrl || '',
  });
  if (error) throw new Error(error.message);
}
