import { makeDriftScore } from './driftscore.js';
import './style.css';
import { mountPicker } from './preview-picker.js';
import { inject } from '@vercel/analytics';
import { dayKeyUTC, msUntilReset, generateTrack } from './track.js';
import { Sim, DT, PHYS } from './sim.js';
import { GhostPlayer, packSamples, unpackSamples, packInputs, unpackInputs } from './ghost.js';
import { Renderer } from './render3d.js';
import { makeMinimap, drawMinimap } from './minimap.js';
import { GameAudio } from './audio.js';
import { currentStreak, recordFinish, streakText, hintSeen, markHintSeen, makeShareCard, shareBlob } from './extras.js';
import { LocalBackend, getSavedName, saveName } from './backend.js';
import { onlineAvailable, OnlineBackend, currentUser, onAuthChange, ensureProfile, signIn, signUp, signOut, signInAsGuest, upgradeGuest } from './online.js';
import * as online from './online.js';
import { initGarage, mockGarageApi } from './garage.js';
import { loadDecal } from './car.js';

inject(); // Vercel Web Analytics: anonymous visitor and page-view counts, no cookies
import { DEFAULT_LOADOUT, cleanLoadout, itemById, BOXES, DAILY_REWARDS } from './catalog.js';
import { carThumb } from './thumbs.js';
import { boostTimeline } from './replay.js';


const $ = (id) => document.getElementById(id);

// ---- setup ---------------------------------------------------------------
const todayKey = dayKeyUTC();
const ARCHIVE_DAYS = 14;
const dayOffset = (key, n) => new Date(Date.parse(key + 'T00:00:00Z') + n * 86400000).toISOString().slice(0, 10);
// The preview build (VITE_PREVIEW=1, never the live game) may open any date, to try future tracks before they go live.
const PREVIEW = import.meta.env.VITE_PREVIEW === '1';
// ?day=YYYY-MM-DD opens one of the last 14 days as a practice track (never today's, never the future)
const wantedDay = new URLSearchParams(location.search).get('day') || (PREVIEW ? '2026-12-06' : null);
const dayKey =
  wantedDay && /^\d{4}-\d{2}-\d{2}$/.test(wantedDay) && (PREVIEW || (wantedDay < todayKey && wantedDay >= dayOffset(todayKey, -ARCHIVE_DAYS))) ? wantedDay : todayKey;
const isArchive = dayKey !== todayKey;
const track = generateTrack(dayKey);
const localBackend = new LocalBackend();
let backend = localBackend;
const publicReader = onlineAvailable ? new OnlineBackend(null, null) : localBackend; // read-only: anyone can see the board
let boardKind = 'local';
const reader = () => (account ? backend : publicReader);
let account = null; // { user, name } when signed in
const audio = new GameAudio();
const renderer = new Renderer($('game'), track);
const miniMap = makeMinimap(track, 220, 160);
const previewMap = makeMinimap(track, 360, 240);

if (track.slide) {
  // no drift boost in the slide handling: hide the charge bar
  const st = document.createElement('style');
  st.textContent = '.hud-tr .bar, .hud-tr .small { display: none !important; }';
  document.head.appendChild(st);
}
if (track.slideTest) {
  const tag = document.createElement('div');
  tag.textContent = `TEST: auto-slide ${track.slide ? 'ON' : 'OFF'} (times not saved)`;
  tag.style.cssText = 'position:fixed;left:8px;top:8px;z-index:50;background:#ff3d71;color:#fff;font:700 12px system-ui;padding:4px 8px;border-radius:6px;pointer-events:none';
  document.body.appendChild(tag);
}
audio.setDirt(!!track.slide);
if (track.slide) {
  // slide days steer-to-drift: no separate drift button and no Space handbrake
  document.querySelector('.tc-drift')?.classList.add('hidden');
  for (const id of ['hint-space', 'tip-drift', 'k-space']) document.getElementById(id)?.classList.add('hidden');
}
const driftScore = track.slide ? makeDriftScore(document.body) : null;
let sim = new Sim(track, track.laps);
let ghost = null;
let pb = null;
let state = 'menu'; // menu | countdown | racing | finished
let countdown = 0;
let acc = 0;
let lastNow = performance.now();
let bannerUntil = 0;
let lastBanner = '';
let lastCount = 0;
let ghostOn = loadGhostPref(); // press G to turn your ghost off or on
let hintShown = false;
let lastResult = null;
let rival = null;
let opponent = null; // { runId, name, timeMs } when racing someone else's ghost; null = your own best
let selected = null;
// ---- car customisation ----
let myLoadout = { ...DEFAULT_LOADOUT };
let myDecals = null;
let carOwner = 'me'; // whose car is on the renderer right now: 'me' or a user id (replays)
let boostCount = 0;
let garageUI = null;
const carCache = new Map(); // userId -> { loadout, decals } (other drivers' cars)

// ---- opening the garage / Drift Boxes screens, and the daily reward -------------------------
let mockApi = null; // the demo database (test page only)
function needAccountPrompt(text) {
  setAuthMode(account ? 'up' : 'in');
  authMsg(text, true);
  $('auth').classList.remove('hidden');
  $('auth-email').focus();
}
const LOCKED_TILES = ['home-garage', 'home-boxes', 'home-daily', 'home-archive'];
/** Only signed-in players can use the garage, Drift Boxes, the daily reward and past tracks; everyone can play and see the leaderboard. */
function updateLocks() {
  const locked = onlineAvailable && !account;
  for (const id of LOCKED_TILES) $(id).classList.toggle('locked', locked);
}
function openGarageScreen(mode) {
  if (!onlineAvailable) return garageUI.open('demo-user', mode);
  if (!account) return needAccountPrompt(mode === 'boxes' ? 'Create a free account to open Drift Boxes.' : 'Create a free account to customise your car.');
  garageUI.open(account.user.id, mode);
}

const dailyApi = () => (onlineAvailable ? (account ? online : null) : mockApi);
let dailyInfo = null;
let dailyBusy = false;
const rewardLabel = (r) => (r.box ? `${BOXES[r.box].name.replace(' BOX', '')} Box` : `◎ ${r.coins}`);
async function refreshDaily() {
  const api = dailyApi();
  const sub = $('hd-sub');
  dailyInfo = null;
  if (!api) {
    sub.textContent = 'Sign in to start a streak';
    $('hd-dot').classList.add('hidden');
    return;
  }
  try {
    dailyInfo = await api.getDaily();
  } catch (err) {
    console.error('Could not load the daily reward', err);
    sub.textContent = 'Day 1 of 7';
    return;
  }
  const d = dailyInfo;
  sub.textContent = !d.canClaim ? `Claimed. Day ${d.next} tomorrow` : d.raced ? `Day ${d.next} is ready. Claim it!` : `Day ${d.next}: finish a race today to claim`;
  $('hd-dot').classList.toggle('hidden', !(d.canClaim && d.raced));
}
function renderDaily() {
  const d = dailyInfo;
  const wrap = $('daily-days');
  wrap.innerHTML = '';
  const done = d ? (d.canClaim ? d.next - 1 : d.streak) : 0;
  for (const r of DAILY_REWARDS) {
    const cell = document.createElement('div');
    const today = !!d && d.canClaim && r.day === d.next;
    cell.className = 'dl-day' + (r.day <= done ? ' done' : '') + (today ? ' today' : '') + (r.box ? ' big' : '');
    cell.innerHTML = `<span class="dl-n">DAY ${r.day}</span><span class="dl-r">${r.box ? '🎁' : '◎'}</span><b>${rewardLabel(r)}</b>${r.day <= done ? '<i class="dl-tick">✓</i>' : ''}`;
    wrap.appendChild(cell);
  }
  const btn = $('daily-claim');
  btn.disabled = !d || !d.canClaim || !d.raced || dailyBusy;
  btn.textContent = !d ? 'SIGN IN TO CLAIM' : !d.canClaim ? 'COME BACK TOMORROW' : !d.raced ? 'RACE FIRST TO CLAIM' : `CLAIM DAY ${d.next}`;
  $('daily-msg').textContent = d && d.canClaim && !d.raced ? 'Finish a race on today\'s stage first, then come back to claim your reward.' : $('daily-msg').textContent;
  $('daily-test').classList.toggle('hidden', !(mockApi && mockApi.isTest));
}
async function openDaily() {
  if (!dailyApi()) return needAccountPrompt('Create a free account to collect your daily reward.');
  $('daily-msg').textContent = '';
  await refreshDaily();
  renderDaily();
  show('daily', true);
}
async function claimDailyReward() {
  const api = dailyApi();
  if (!api || dailyBusy || !dailyInfo || !dailyInfo.canClaim || !dailyInfo.raced) return;
  dailyBusy = true;
  renderDaily();
  try {
    const r = await api.claimDaily();
    setCoinBadge(r.coins);
    if (r.box && r.items && r.items.length) {
      show('daily', false);
      garageUI.open(onlineAvailable ? account.user.id : 'demo-user', 'boxes', { box: r.box, result: { coins: r.coins, items: r.items } });
    } else {
      $('daily-msg').textContent = `Day ${r.day}: you got ◎ ${r.gained} Drift Coins!`;
    }
  } catch (err) {
    $('daily-msg').textContent = err.message || 'Could not claim that.';
  } finally {
    dailyBusy = false;
    await refreshDaily();
    renderDaily();
  }
}
$('home-daily').addEventListener('click', openDaily);
$('daily-close').addEventListener('click', () => show('daily', false));
$('daily-claim').addEventListener('click', claimDailyReward);
$('daily-test').addEventListener('click', async () => {
  if (mockApi && mockApi.advanceDay) mockApi.advanceDay();
  await refreshDaily();
  renderDaily();
});

async function fetchCar(userId) {
  if (!userId || !onlineAvailable) return { loadout: { ...DEFAULT_LOADOUT }, decals: null };
  if (carCache.has(userId)) return carCache.get(userId);
  let car = { loadout: { ...DEFAULT_LOADOUT }, decals: null };
  try {
    const row = await online.getLoadout(userId);
    if (row) {
      const [side, top] = await Promise.all([loadDecal(row.decal_side, 'side'), loadDecal(row.decal_top, 'top')]);
      car = { loadout: cleanLoadout(row), decals: { side, top } };
    }
  } catch (err) {
    console.error('Could not load car', err);
  }
  carCache.set(userId, car);
  return car;
}
// online leaderboard run ids are the driver's user id
const ownerId = (entry) => (boardKind === 'online' ? entry.runId : null);
function showMyCar() {
  if (carOwner === 'me') return;
  carOwner = 'me';
  renderer.setCar(myLoadout, myDecals);
}
const COIN = '<i class="coin"></i>';
function coinPop(n) {
  const el = document.createElement('div');
  el.className = 'coin-pop gold';
  el.innerHTML = `+${n} ${COIN}`;
  $('hud').appendChild(el);
  setTimeout(() => el.remove(), 1300);
}
function setCoinBadge(n) {
  const b = $('coin-badge');
  if (n == null) return b.classList.add('hidden');
  b.innerHTML = `${COIN} <b>${n}</b> Drift Coins`;
  b.classList.remove('hidden');
}
let cacheBoard = []; // leaderboard entry the player clicked
let lbPage = 0; // which 25 of the board is showing (0 = top 25)
let lbLead = 0; // the fastest time of the day, so later pages still show the gap to first
let homeTop = []; // top three for the home screen, always from page 1

function loadGhostPref() {
  try {
    return localStorage.getItem('driftle:v1:ghost') !== '0';
  } catch {
    return true;
  }
}
function saveGhostPref() {
  try {
    localStorage.setItem('driftle:v1:ghost', ghostOn ? '1' : '0');
  } catch {
    /* private window: not remembered */
  }
}

const input = { throttle: false, brake: false, left: false, right: false, handbrake: false };
const KEYS = {
  ArrowUp: 'throttle', KeyW: 'throttle',
  ArrowDown: 'brake', KeyS: 'brake',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  Space: 'handbrake',
};

// ---- formatting ----------------------------------------------------------
function fmt(ms) {
  ms = Math.max(0, Math.round(ms));
  const m = Math.floor(ms / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const r = ms % 1000;
  return `${m}:${String(s).padStart(2, '0')}.${String(r).padStart(3, '0')}`;
}

function cleanName(v) {
  return (v || '').replace(/[^\w \-]/g, '').trim().slice(0, 16) || 'Driver';
}

// ---- menu ----------------------------------------------------------------
function setupMenu() {
  $('track-name').textContent = track.name;
  $('day-label').textContent = new Date(dayKey + 'T00:00:00Z').toLocaleDateString(undefined, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
  $('name-input').value = getSavedName();
  $('day-label').textContent += ' · ' + renderer.themeName + ' · ' + track.laps + (track.laps === 1 ? ' lap' : ' laps');
  $('home-track').textContent = track.name;
  $('home-day').textContent = $('day-label').textContent.replace(/^[^,]*, /, '');
  $('home-date').textContent = new Date(dayKey + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }).replace(',', '').toUpperCase() + (isArchive ? ' · PRACTICE' : ' · DAILY STAGE');
  refreshStreak();
  const pv = $('preview');
  pv.getContext('2d').drawImage(previewMap.base, 0, 0);
  $('home-map').getContext('2d').drawImage(previewMap.base, 0, 0);
  if (isArchive) {
    $('track-label').textContent = 'PAST TRACK (PRACTICE)';
    $('reset-line').innerHTML = "Practice only: times on past tracks aren't posted.<b id=\"reset-timer\" hidden></b>";
    $('home-play').innerHTML = "PLAY TODAY'S TRACK <small>[Enter]</small>";
  }
  refreshMenuData();
  tickResetTimer();
  setInterval(tickResetTimer, 1000);
}

function refreshStreak() {
  const n = currentStreak(todayKey);
  const el = $('home-streak');
  el.textContent = n > 0 ? '🔥 ' + streakText(n) : '';
  el.classList.toggle('hidden', n === 0 || isArchive);
}

const NEWS_ID = 'news-2026-12';
function newsSeen() { try { return localStorage.getItem('driftle:' + NEWS_ID) === '1'; } catch { return false; } }
function closeNews() {
  show('news', false);
  $('news-dot').classList.add('hidden');
  try { localStorage.setItem('driftle:' + NEWS_ID, '1'); } catch {}
}
$('home-news').addEventListener('click', () => show('news', true));
$('news-close').addEventListener('click', closeNews);
$('news-ok').addEventListener('click', closeNews);
let newsShown = false;
function showHome() {
  if (!newsShown) {
    newsShown = true;
    if (!newsSeen()) show('news', true);
  }
  $('news-dot').classList.toggle('hidden', newsSeen());
  show('menu', false);
  show('daily', false);
  show('archive', false);
  show('home', true);
}
function showTrackScreen() {
  show('home', false);
  show('archive', false);
  show('menu', true);
}
const homeVisible = () => !$('home').classList.contains('hidden');

function tickResetTimer() {
  const ms = msUntilReset();
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  const t = [h, m, s].map((v) => String(v).padStart(2, '0')).join(':');
  $('reset-timer').textContent = t;
  $('home-timer').textContent = t;
  if (!isArchive && dayKeyUTC() !== dayKey && (state === 'menu' || state === 'finished')) location.reload();
}

async function refreshMenuData() {
  let board = [];
  try {
    pb = await backend.getPersonalBest(dayKey);
  } catch (err) {
    console.error('Could not load your best, using offline data', err);
    pb = await localBackend.getPersonalBest(dayKey);
  }
  try {
    const r = reader();
    board = await r.getLeaderboard(dayKey, lbPage);
    if (lbPage > 0 && !board.length) {
      // the board shrank since the last look: go back to the first page
      lbPage = 0;
      board = await r.getLeaderboard(dayKey, 0);
    }
    boardKind = r.kind;
  } catch (err) {
    console.error('Could not load the worldwide board, using offline data', err);
    board = await localBackend.getLeaderboard(dayKey);
    boardKind = 'local';
  }

  // not signed in: your saved time is not on the board, but we can say where it would place
  let wouldBe = null;
  if (!account && onlineAvailable && boardKind === 'online' && !isArchive && pb) {
    try {
      wouldBe = await online.rankForTime(dayKey, pb.timeMs);
    } catch (err) {
      console.error('Could not work out where your best would place', err);
    }
  }

  if (lbPage === 0 && opponent && !board.some((r) => r.runId === opponent.runId)) opponent = null;
  cacheBoard = board;
  renderGhostRow();

  const list = $('leaderboard');
  list.innerHTML = '';
  if (!board.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = isArchive ? 'Nobody posted a time on this day.' : 'No runs yet today. Be the first.';
    list.appendChild(li);
  }
  $('lb-title').textContent = (isArchive ? 'LEADERBOARD FOR THIS DAY' : boardKind === 'online' ? "TODAY'S WORLDWIDE LEADERBOARD" : 'YOUR BEST TIMES TODAY');
  $('lb-note').textContent =
    boardKind === 'online'
      ? (account ? 'One best time per driver. Click a name to watch or race them.' : 'One best time per driver. Click a name to watch or race them. Sign in to post your own time.') +
        (board.standing ? ` You are #${board.standing.rank} of ${board.standing.total} today.` : '')
      : 'Offline leaderboard (this browser only).';
  if (lbPage === 0) {
    lbLead = board.length ? board[0].timeMs : 0;
    homeTop = board.slice(0, 3);
  }
  const lead = lbLead;
  board.forEach((r, idx) => {
    const li = document.createElement('li');
    const rank = boardKind === 'online' ? r.rank : idx + 1;
    if (r.isYou && boardKind === 'online') li.classList.add('you');
    if (r.far) li.classList.add('far');
    if (rank <= 3) li.classList.add('p' + rank);
    if (selected && selected.runId === r.runId) li.classList.add('sel');

    const rk = document.createElement('span');
    rk.className = 'rk';
    rk.textContent = String(rank);

    let who;
    if (r.hasGhost) {
      who = document.createElement('button');
      who.type = 'button';
      who.title = 'Click to watch this run or race their ghost';
      who.addEventListener('click', () => selectEntry(r));
    } else who = document.createElement('span');
    who.className = 'who';
    who.textContent = r.name;
    if (r.isYou && boardKind === 'online') {
      const tag = document.createElement('em');
      tag.textContent = 'YOU';
      who.append(tag);
    }

    const time = document.createElement('b');
    time.className = 'tm';
    time.textContent = fmt(r.timeMs);
    const gap = document.createElement('span');
    gap.className = 'gap';
    gap.textContent = r.timeMs === lead ? '' : `+${((r.timeMs - lead) / 1000).toFixed(3)}`;

    const pic = document.createElement('img');
    pic.className = 'carpic';
    pic.alt = '';
    // drivers who never saved a car have no loadout row: show the default car instead of an empty gap
    const lo = r.isYou && boardKind === 'online' ? myLoadout : r.loadout || DEFAULT_LOADOUT;
    const url = lo ? carThumb(lo) : null;
    if (url) pic.src = url;
    else pic.classList.add('none');
    li.append(rk, pic, who, time, gap);
    list.appendChild(li);
  });
  updatePager(board);

  // home screen: the top three, as a short clean list
  const hl = $('home-lb');
  hl.innerHTML = '';
  if (!board.length) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = isArchive ? 'Nobody posted a time on this day.' : 'No runs yet today. Be the first.';
    hl.appendChild(li);
  }
  homeTop.forEach((r, idx) => {
    const li = document.createElement('li');
    if (r.isYou && boardKind === 'online') li.className = 'you';
    li.innerHTML = '<span class="rk"></span><span class="who"></span><b class="tm"></b>';
    li.children[0].textContent = String(boardKind === 'online' ? r.rank : idx + 1);
    li.children[1].textContent = r.name;
    li.children[2].textContent = fmt(r.timeMs);
    hl.appendChild(li);
  });

  // not signed in: your saved time is not on the board, but here is where it would place
  if (wouldBe) {
    for (const [target, label] of [[hl, 'Your best (not signed in)'], [list, 'Your time']]) {
      const li = document.createElement('li');
      li.className = 'wouldbe';
      li.innerHTML = '<span class="rk"></span><span class="who"></span><b class="tm"></b>';
      li.children[0].textContent = '#' + wouldBe.rank;
      li.children[1].textContent = label;
      li.children[2].textContent = fmt(pb.timeMs);
      li.title = 'Saved on this device. Sign in to post it to the leaderboard.';
      target.appendChild(li);
    }
    const note = document.createElement('li');
    note.className = 'empty';
    note.textContent = 'Sign in to put your time on the leaderboard.';
    hl.appendChild(note);
  }
}

// ---- ghost -----------------------------------------------------------------
function renderGhostRow() {
  let text;
  if (!ghostOn) text = 'Ghost is off. Press G to turn it on.';
  else if (opponent) text = `Racing ${opponent.name}'s ghost (${fmt(opponent.timeMs)})`;
  else if (pb) text = `Racing your own best ghost (${fmt(pb.timeMs)})`;
  else text = 'No ghost yet. Finish a run and your best becomes your ghost.';
  $('ghost-text').textContent = text;
  $('ghost-toggle').textContent = ghostOn ? 'GHOST ON [G]' : 'GHOST OFF [G]';
  $('ghost-row').classList.toggle('off', !ghostOn);
  $('ghost-reset').classList.toggle('hidden', !opponent);
}

function toggleGhost() {
  ghostOn = !ghostOn;
  saveGhostPref();
  renderGhostRow();
  if (state === 'countdown' || state === 'racing') setBanner(ghostOn ? 'GHOST ON' : 'GHOST OFF', 900);
}

/** Previous / next buttons under the leaderboard (25 drivers a page). */
function updatePager(board) {
  const online = boardKind === 'online';
  const hasNext = online && !!board.hasMore;
  const show = online && (lbPage > 0 || hasNext);
  $('lb-pager').classList.toggle('hidden', !show);
  $('lb-page').textContent = `RANKS ${lbPage * 25 + 1}-${lbPage * 25 + Math.max(board.filter((x) => !x.far).length, 1)}`;
  $('lb-prev').disabled = lbPage === 0;
  $('lb-next').disabled = !hasNext;
}
async function goBoardPage(d) {
  const next = Math.max(0, lbPage + d);
  if (next === lbPage) return;
  lbPage = next;
  $('lb-prev').disabled = $('lb-next').disabled = true;
  selected = null;
  $('lb-actions').classList.add('hidden');
  await refreshMenuData();
}
$('lb-prev').addEventListener('click', () => goBoardPage(-1));
$('lb-next').addEventListener('click', () => goBoardPage(1));

function selectEntry(r) {
  selected = r;
  $('lb-actions').classList.remove('hidden');
  const mine = pb && r.runId === pb.runId;
  $('lb-actions-name').textContent = `${r.name}  ${fmt(r.timeMs)}`;
  $('act-vs').textContent = mine ? 'RACE MY GHOST' : 'RACE THEIR GHOST';
  const rows = [...document.querySelectorAll('#leaderboard li')];
  rows.forEach((li) => li.classList.remove('sel'));
  const i = (cacheBoard || []).findIndex((x) => x.runId === r.runId);
  if (rows[i]) rows[i].classList.add('sel');
}

// ---- race flow -----------------------------------------------------------
function show(id, on) {
  $(id).classList.toggle('hidden', !on);
}

function setBanner(text, ms = 0) {
  if (text !== lastBanner) {
    $('banner').textContent = text;
    lastBanner = text;
  }
  bannerUntil = ms ? performance.now() + ms : 0;
}

let starting = false;
async function startRace() {
  if (starting) return;
  rp = null;
  show('replay', false);
  starting = true;
  audio.unlock();
  lastCount = 0;
  if (!account) {
    saveName(cleanName($('name-input').value));
    $('name-input').value = getSavedName();
  } else $('name-input').value = account.name;
  sim = new Sim(track, track.laps);
  prevCar = null;
  if (driftScore) driftScore.reset();
  if (track.slide && !hintSeen()) {
    const h = $('hint');
    h.innerHTML = IS_TOUCH
      ? '<b>HOLD ◀ OR ▶ TO TURN</b><span>Keep it held and the car slides. Let go of the wheel to straighten up.</span>'
      : '<b>HOLD ← OR → TO TURN</b><span>Keep it held and the car slides. Let go to straighten up. Ease off the gas to tighten.</span>';
    h.classList.remove('hidden');
    hintShown = true;
  }
  renderer.reset(sim);
  ghost = null;
  boostCount = 0;
  showMyCar();
  try {
    // Your own best is loaded automatically; a leaderboard ghost replaces it if you picked one.
    // The ghost is always loaded so G can switch it on mid-race; ghostOn only controls whether it shows.
    if (opponent) {
      const g = await (boardKind === 'online' ? reader() : localBackend).getGhost(dayKey, opponent.runId);
      if (g && g.ghost) ghost = new GhostPlayer(unpackSamples(g.ghost), g.timeMs / 1000);
    }
    if (!ghost && pb && pb.ghost) ghost = new GhostPlayer(unpackSamples(pb.ghost), pb.timeMs / 1000);
    // the ghost wears its owner's car (your own best = your current car)
    if (ghost) renderer.setGhostCar(opponent && !(pb && opponent.runId === pb.runId) ? (await fetchCar(ownerId(opponent))).loadout : myLoadout);
  } catch (err) {
    console.error('Could not load ghost', err);
  }
  starting = false;
  acc = 0;
  countdown = 3;
  state = 'countdown';
  show('home', false);
  show('menu', false);
  show('finish', false);
  show('hud', true);
  setBanner('3');
}

function toMenu() {
  state = 'menu';
  rp = null;
  showMyCar();
  show('replay', false);
  sim = new Sim(track, track.laps);
  prevCar = null;
  if (driftScore) driftScore.reset();
  renderer.reset(sim);
  ghost = null;
  show('hud', false);
  show('finish', false);
  hintShown = false;
  $('hint').classList.add('hidden');
  if (isArchive) showTrackScreen();
  else showHome(); // back to the clean home screen
  setBanner('');
  refreshMenuData();
}

function handleEvents() {
  for (const e of sim.events.splice(0)) {
    if (e.type === 'boost') {
      boostCount++;
      if (account && !isArchive && boostCount <= 20) coinPop(2);
      setBanner('DRIFT BOOST!', 900);
      audio.boost();
    } else if (e.type === 'crash') {
      audio.crash(e.impact);
      if (driftScore) driftScore.crash();
      renderer.kick(Math.min(1, e.impact / 500));
      setBanner('CRASH', 700);
    }
    else if (e.type === 'respawn') setBanner('BACK ON TRACK', 1000);
    else if (e.type === 'lap' && e.lap < track.laps) {
      const prevT = e.lap > 1 ? sim.lapTimes[e.lap - 2] : 0;
      setBanner(`LAP ${e.lap}  ${fmt((e.time - prevT) * 1000)}`, 1800);
      audio.lap();
    } else if (e.type === 'finish') onFinish();
  }
}

async function onFinish() {
  state = 'finished';
  audio.finish();
  setBanner('FINISH!', 2000);
  const timeMs = Math.round(sim.finishTime * 1000);
  const prevBest = pb ? pb.timeMs : null;
  const laps = sim.lapTimes.map((t, i) => (t - (i ? sim.lapTimes[i - 1] : 0)) * 1000);
  const ghostData = packSamples(sim.samples);
  const inputsData = packInputs(sim.inputRuns);
  const wait = new Promise((r) => setTimeout(r, 900));
  let res = null;
  try {
    if (track.slideTest) {
      // test physics (?slide=1 or ?slide=0 in the address): never saved, so it can't land on the real leaderboard
    } else if (isArchive) res = await localBackend.submitRun({ day: dayKey, name: getSavedName(), timeMs, laps, ghost: ghostData, inputs: inputsData });
    else res = await backend.submitRun({ day: dayKey, name: getSavedName(), timeMs, laps, ghost: ghostData, inputs: inputsData, boosts: boostCount });
    if (!track.slideTest && !isArchive && backend.kind === 'online') await localBackend.submitRun({ day: dayKey, name: getSavedName(), timeMs, laps, ghost: ghostData, inputs: inputsData, boosts: boostCount });
  } catch (err) {
    console.error('Could not save run', err);
  }
  // not signed in: the time stays on this device, but we can still say where it would place on today's board
  let wouldBe = null;
  if (!account && onlineAvailable && !isArchive && !track.slideTest) {
    try {
      wouldBe = await online.rankForTime(dayKey, timeMs);
    } catch (err) {
      console.error('Could not work out where that time would place', err);
    }
  }
  if (mockApi && mockApi.markRaced && !isArchive) mockApi.markRaced(); // test page: counts as today's race for the daily reward
  await wait;
  await refreshMenuData();
  refreshDaily();
  if (state !== 'finished') return; // player already restarted

  $('finish-time').textContent = fmt(timeMs);
  const sub = $('finish-sub');
  sub.className = 'sub';
  if (!isArchive && backend.kind === 'online' && res && res.isPB === false && prevBest != null) {
    sub.textContent = `+${((timeMs - prevBest) / 1000).toFixed(3)}s off your best`;
    sub.classList.add('bad');
  } else if (prevBest == null) {
    sub.textContent = 'First run of the day';
    sub.classList.add('good');
  } else if (timeMs < prevBest) {
    sub.textContent = `NEW PERSONAL BEST  -${((prevBest - timeMs) / 1000).toFixed(3)}s`;
    sub.classList.add('good');
  } else {
    sub.textContent = `+${((timeMs - prevBest) / 1000).toFixed(3)}s off your best`;
    sub.classList.add('bad');
  }
  const ul = $('finish-laps');
  ul.innerHTML = '';
  laps.forEach((l, i) => {
    const li = document.createElement('li');
    li.textContent = `Lap ${i + 1}   ${fmt(l)}`;
    ul.appendChild(li);
  });
  if (track.slideTest) {
    sub.textContent = `TEST: auto-slide ${track.slide ? 'ON' : 'OFF'}. Time not saved.`;
    sub.className = 'sub bad';
  }
  const cb = $('finish-coins');
  if (track.slideTest) {
    cb.textContent = 'Test run: not posted and no Drift Coins.';
    cb.classList.remove('hidden');
  } else if (isArchive) {
    cb.textContent = 'Practice run on a past track: no Drift Coins and not posted.';
    cb.classList.remove('hidden');
  } else if (account && account.guest && res) {
    cb.innerHTML = `<div class="guest-line">You are <b>${account.name}</b>. Your time is on the worldwide board.</div><div class="muted tiny">Create a free account to pick your own name, customise your car and keep your times and Drift Coins.</div>`;
    cb.classList.remove('hidden');
  } else if (account && res && res.coins) {
    const c = res.coins;
    const rows = [['Finished the race', c.finish], [`Drift boosts x${Math.min(boostCount, 20)}`, c.boosts], ['New personal best', c.pb], ['Top of the board', c.top]].filter((r) => r[1] > 0);
    cb.innerHTML =
      rows.map((r, i) => `<div class="coin-line" style="animation-delay:${i * 0.22}s"><span>${r[0]}</span><b class="gold">+${r[1]} ${COIN}</b></div>`).join('') +
      `<div class="coin-total" style="animation-delay:${rows.length * 0.22 + 0.1}s"><span>TOTAL</span><b class="gold">+${c.total} ${COIN}</b></div>`;
    cb.classList.remove('hidden');
    if (res.wallet != null) setCoinBadge(res.wallet);
    if (res.rank <= 3) cb.insertAdjacentHTML('beforeend', '<div class="unlock-line">🏆 You are in the top 3! Still there when the day ends (midnight UTC)? You unlock the Rainbow underglow.</div>');
  } else if (!account) {
    cb.innerHTML = wouldBe
      ? `<div class="guest-line">Not on the leaderboard: you are not signed in.</div><div class="muted tiny">Your time is saved on this device. Signed in, it would place <b>#${wouldBe.rank}</b> of ${wouldBe.total + 1} today. Sign in to post your times, earn Drift Coins and open Drift Boxes.</div>`
      : onlineAvailable
        ? 'Your time is saved on this device only. Sign in to post it to the leaderboard and earn Drift Coins.'
        : 'Sign in to earn Drift Coins for every race and spend them in the garage.';
    cb.classList.remove('hidden');
  } else cb.classList.add('hidden');
  lastResult = { timeMs, rank: account && res && res.rank ? res.rank : null, drift: driftScore ? driftScore.total() : null };
  const realRun = !track.slideTest && !isArchive && res && res.rank;
  const stEl = $('fin-streak');
  if (realRun) {
    const n = recordFinish(dayKey);
    refreshStreak();
    stEl.textContent = '🔥 ' + streakText(n);
    lastResult.streak = streakText(n);
  } else lastResult.streak = '';
  stEl.classList.toggle('hidden', !lastResult.streak);
  // rival nudge: the next time up the board
  const ahead = (cacheBoard || []).filter((r) => r.timeMs < timeMs && !(pb && r.runId === pb.runId)).pop();
  rival = ahead || null;
  $('fin-rival').classList.toggle('hidden', !ahead || track.slideTest);
  if (ahead) {
    const pos = cacheBoard.findIndex((r) => r.runId === ahead.runId) + 1;
    $('fin-rival-text').textContent = `You're ${((timeMs - ahead.timeMs) / 1000).toFixed(3)}s behind #${pos} ${ahead.name}`;
  }
  $('fin-rank-n').textContent = !account && wouldBe ? '#' + wouldBe.rank : account && res && res.rank ? '#' + res.rank : '-';
  $('fin-rank-n').title = !account && wouldBe ? 'Where it would place if you signed in' : '';
  $('fin-drift').textContent = driftScore ? String(driftScore.total()) : '-';
  const top = (cacheBoard || []).reduce((m, r) => Math.min(m, r.timeMs), Infinity);
  const gapEl = $('fin-gap');
  if (!isFinite(top) || track.slideTest) gapEl.textContent = '-';
  else if (timeMs <= top) gapEl.textContent = 'FASTEST';
  else gapEl.textContent = `+${((timeMs - top) / 1000).toFixed(3)}s`;
  $('finish-laps').classList.toggle('hidden', laps.length < 2);
  $('finish-rank').textContent = res && res.rank ? (backend.kind === 'online' ? `Rank #${res.rank} worldwide today` : `Rank #${res.rank} in your runs today`) : backend.kind === 'online' ? 'Could not reach the leaderboard. Check your connection.' : onlineAvailable ? 'This time was NOT posted. Go back to the menu and create a free account to join the worldwide leaderboard.' : '';
  setBanner('');
  show('finish', true);
}

// ---- HUD -----------------------------------------------------------------
function updateHud(ghostPose) {
  const c = sim.car;
  const racing = state === 'racing' || state === 'finished';
  $('hud-time').textContent = fmt(racing ? (sim.finishTime ?? sim.time) * 1000 : 0);
  $('hud-lap').textContent = `LAP ${Math.min(track.laps, sim.lapsDone + 1)}/${track.laps}`;
  $('hud-speed').textContent = String(Math.round(Math.hypot(c.vx, c.vy) * 0.3));
  if (driftScore) driftScore.update(c, sim.time, state === 'racing');
  if (hintShown && ((state === 'racing' && (c.drifting || sim.time > 9)) || state === 'finished')) {
    hintShown = false;
    $('hint').classList.add('hidden');
    if (c.drifting || sim.time > 9) markHintSeen();
  }
  const fill = $('boost-fill');
  fill.style.width = `${Math.min(1, c.charge / PHYS.maxCharge) * 100}%`;
  fill.classList.toggle('ready', c.charge >= PHYS.minCharge);

  const delta = $('hud-delta');
  if (ghost && ghostOn && state === 'racing' && sim.progMax > 0) {
    const d = sim.time - ghost.timeAtProg(sim.progMax);
    delta.textContent = `${d > 0 ? '+' : '-'}${Math.abs(d).toFixed(2)}`;
    delta.className = d > 0 ? 'behind' : 'ahead';
  } else {
    delta.textContent = '';
  }

  if (state === 'racing' && sim.wrongWayT > 0.8) setBanner('WRONG WAY', 300);
  drawMinimap($('minimap'), miniMap, sim, ghostPose);
}

// ---- main loop -----------------------------------------------------------
// Smooth motion: the car's pose one physics step ago, and a view of the sim whose car is blended toward it.
let prevCar = null;
function snapCar(c) {
  prevCar = { x: c.x, y: c.y, a: c.a, steer: c.steer };
}
function viewSim(alpha) {
  const c = sim.car;
  if (!prevCar || alpha >= 1 || Math.hypot(c.x - prevCar.x, c.y - prevCar.y) > 200) return sim; // first step, or a respawn jump
  let da = c.a - prevCar.a;
  da -= Math.round(da / (Math.PI * 2)) * Math.PI * 2; // shortest way round
  const view = Object.assign({}, c);
  view.x = prevCar.x + (c.x - prevCar.x) * alpha;
  view.y = prevCar.y + (c.y - prevCar.y) * alpha;
  view.a = prevCar.a + da * alpha;
  view.steer = prevCar.steer + (c.steer - prevCar.steer) * alpha;
  const v = Object.create(sim);
  v.car = view;
  return v;
}

function frame(now) {
  const real = Math.min(0.1, (now - lastNow) / 1000);
  lastNow = now;

  if (state === 'replay' && rp) {
    updateReplay(real);
    requestAnimationFrame(frame);
    return;
  }

  if (state === 'countdown') {
    countdown -= real;
    if (countdown <= 0) {
      state = 'racing';
      acc = 0;
      setBanner('GO!', 800);
      audio.go();
    } else {
      const n = Math.ceil(countdown);
      if (n !== lastCount) {
        lastCount = n;
        audio.beep();
      }
      setBanner(String(n));
    }
  } else if (state === 'racing') {
    acc += real;
    while (acc >= DT && !sim.finished) {
      snapCar(sim.car); // remember where the car was, so the picture can glide between physics steps
      sim.step(input);
      acc -= DT;
    }
    handleEvents();
  }
  if (bannerUntil && now > bannerUntil) setBanner('');

  // the physics runs in fixed steps; the picture is drawn between the last two, so motion is smooth at any frame rate
  const alpha = state === 'racing' && !sim.finished ? Math.min(1, Math.max(0, acc / DT)) : 1;
  const vsim = viewSim(alpha);
  const ghostPose = ghost && ghostOn ? ghost.at(sim.time + (alpha < 1 ? alpha * DT : 0)) : null;
  const c = sim.car;
  const spd = Math.hypot(c.vx, c.vy);
  const fwd = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
  audio.update(real, {
    active: state === 'racing' || state === 'countdown',
    speed: spd / PHYS.maxSpeed,
    throttle: state === 'racing' && input.throttle,
    drifting: c.drifting,
    slip: spd > 60 ? Math.min(1, Math.abs(Math.sin(Math.atan2(c.vy, c.vx) - c.a)) * Math.sign(fwd || 1) ** 2) : 0,
    onRoad: sim.dist <= track.halfWidth + PHYS.kerb,
    boosting: c.boostT > 0,
  });
  document.body.classList.toggle('in-race', state === 'countdown' || state === 'racing');
  renderer.orbit = state === 'menu';
  renderer.homeLayout = homeVisible();
  renderer.update(real, vsim);
  renderer.draw(vsim, ghostPose);
  if (state !== 'menu') updateHud(ghostPose);
  if (IS_TOUCH) $('touch').classList.toggle('hidden', !(state === 'countdown' || state === 'racing'));
  requestAnimationFrame(frame);
}

// ---- input ---------------------------------------------------------------
window.addEventListener('keydown', (e) => {
  audio.unlock();
  if (garageUI && garageUI.isOpen()) return;
  if (!$('auth').classList.contains('hidden')) return;
  const typing = e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement;
  if (typing) {
    if (e.code === 'Enter' && state === 'menu') {
      e.preventDefault();
      e.target.blur();
      startRace();
    }
    return;
  }
  if (e.code === 'KeyM') {
    setMuteUi(audio.toggleMute());
    return;
  }
  if (e.code === 'KeyG' && state !== 'replay') {
    toggleGhost();
    return;
  }
  if (e.code === 'Space' && track.slide) {
    e.preventDefault(); // slide days are WASD only: the car slides by itself when you steer hard, no handbrake
    return;
  }
  if (KEYS[e.code]) {
    input[KEYS[e.code]] = true;
    e.preventDefault();
    return;
  }
  if (state === 'replay') {
    if (e.code === 'KeyR') restartReplay();
    else if (e.code === 'Escape') toMenu();
    else if (e.code === 'KeyP') $('rp-pause').click();
    return;
  }
  if (!$('archive').classList.contains('hidden')) return;
  if (e.code === 'Enter' && state === 'menu') (homeVisible() && isArchive ? showTrackScreen() : startRace());
  else if (e.code === 'Escape' && state === 'menu') {
    if (!homeVisible()) showHome();
  } else if (e.code === 'KeyR' && state !== 'menu') startRace();
  else if (e.code === 'Escape' && state !== 'menu') toMenu();
});
window.addEventListener('keyup', (e) => {
  if (KEYS[e.code]) input[KEYS[e.code]] = false;
});
window.addEventListener('blur', () => {
  for (const k of Object.keys(input)) input[k] = false;
});

// ---- touch controls (phones and tablets) ------------------------------------
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches;
function setupTouch() {
  const held = new Map(); // pointerId -> the control it is holding
  const press = (btn, id) => {
    audio.unlock();
    held.set(id, btn);
    input[btn.dataset.k] = true;
    btn.classList.add('down');
  };
  const release = (id) => {
    const btn = held.get(id);
    if (!btn) return;
    held.delete(id);
    // another finger may still be holding the same control
    if (![...held.values()].includes(btn)) {
      input[btn.dataset.k] = false;
      btn.classList.remove('down');
    }
  };
  for (const btn of document.querySelectorAll('#touch .tc')) {
    btn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      press(btn, e.pointerId);
    });
    for (const ev of ['pointerup', 'pointercancel', 'lostpointercapture']) btn.addEventListener(ev, (e) => release(e.pointerId));
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  $('tc-restart').addEventListener('click', () => startRace());
  $('tc-menu').addEventListener('click', () => toMenu());
  document.addEventListener('gesturestart', (e) => e.preventDefault()); // no pinch-zoom while racing
}
if (IS_TOUCH) setupTouch();


function setMuteUi(m) {
  $('sound-chip').textContent = m ? 'SOUND OFF' : 'SOUND ON';
  $('sound-chip').classList.toggle('off', m);
}
setMuteUi(audio.muted);
$('sound-chip').addEventListener('click', (e) => {
  audio.unlock();
  setMuteUi(audio.toggleMute());
  e.currentTarget.blur(); // so Space (handbrake) doesn't press the button again
});
window.addEventListener('pointerdown', () => audio.unlock());
$('start-btn').addEventListener('click', startRace);
$('retry-btn').addEventListener('click', startRace);
$('menu-btn').addEventListener('click', toMenu);

setupMenu();
if (isArchive) showTrackScreen();
else showHome();
requestAnimationFrame(frame);

// ---- replays -------------------------------------------------------------
// Watch how another driver drove: the car is posed from their recorded ghost, and the keys
// they pressed light up on screen. Their run is the data; nothing here changes the leaderboard.
let rp = null;
const KEYMAP = [['k-w', 1], ['k-s', 2], ['k-a', 4], ['k-d', 8], ['k-space', 16]];
const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));

async function watchReplay(entry) {
  audio.unlock();
  let g = null;
  try {
    g = entry.runId && pb && entry.runId === pb.runId && pb.inputs !== undefined ? pb : await (boardKind === 'online' ? reader() : localBackend).getGhost(dayKey, entry.runId);
  } catch (err) {
    console.error('Could not load replay', err);
  }
  if (!g || !g.ghost) return alert('Could not load that replay. Check your connection and try again.');
  const oid = ownerId(entry);
  const theirs = !oid || (account && oid === account.user.id) ? null : await fetchCar(oid);
  if (theirs) {
    carOwner = oid;
    renderer.setCar(theirs.loadout, theirs.decals);
  } else showMyCar();
  const inputs = unpackInputs(g.inputs);
  const player = new GhostPlayer(unpackSamples(g.ghost), g.timeMs / 1000);
  rp = {
    name: entry.name,
    player,
    inputs,
    boostFlags: inputs ? boostTimeline(track, track.laps, inputs, g.timeMs) : null,
    t: 0,
    paused: false,
    speed: 1,
    done: false,
    // the renderer and minimap read this like a Sim
    car: { x: 0, y: 0, a: 0, vx: 0, vy: 0, steer: 0, beta: 0, drifting: false, charge: 0, boostT: 0 },
    dist: 0,
    time: 0,
  };
  state = 'replay';
  ghost = null;
  show('menu', false);
  show('finish', false);
  show('hud', true);
  show('replay', true);
  $('rp-name').textContent = entry.name;
  $('rp-time').textContent = fmt(g.timeMs);
  $('rp-pause').textContent = 'PAUSE';
  $('rp-speed').textContent = 'SPEED 1x';
  show('rp-keys', !!rp.inputs);
  show('rp-nokeys', !rp.inputs);
  setBanner('');
  restartReplay();
}

function restartReplay() {
  if (!rp) return;
  rp.t = 0;
  rp.done = false;
  rp.paused = false;
  $('rp-pause').textContent = 'PAUSE';
  rp.car.steer = 0;
  rp.car.drifting = false;
  rp.prevPose = null;
  poseReplay(0);
  renderer.reset(rp);
  setBanner('');
}

function poseReplay(dt) {
  const P = rp.player;
  const c = rp.car;
  const pose = P.at(rp.t);
  const a0 = P.at(Math.max(0, rp.t - 0.03));
  const a1 = P.at(Math.min(P.time, rp.t + 0.03));
  const span = Math.max(0.001, Math.min(P.time, rp.t + 0.03) - Math.max(0, rp.t - 0.03));
  c.vx = (a1.x - a0.x) / span;
  c.vy = (a1.y - a0.y) / span;
  c.x = pose.x;
  c.y = pose.y;
  c.a = pose.a;
  const speed = Math.hypot(c.vx, c.vy);
  const mask = rp.inputs ? rp.inputs[Math.min(rp.inputs.length - 1, Math.floor(rp.t * 120))] : 0;
  rp.mask = mask;
  const want = (mask & 8 ? 1 : 0) - (mask & 4 ? 1 : 0);
  c.steer += (want - c.steer) * Math.min(1, dt * 9);
  c.beta = speed > 60 ? wrapA(Math.atan2(c.vy, c.vx) - c.a) : 0;
  const slip = Math.abs(c.beta);
  const bf = rp.boostFlags;
  c.boostT = bf ? bf[Math.min(bf.length - 1, Math.floor(rp.t * 120))] : speed > PHYS.maxSpeed * 1.01 ? 1 : 0;
  c.drifting = c.drifting ? slip > PHYS.driftExitSlip && speed > PHYS.driftExitSpeed : slip > PHYS.driftEnterSlip && speed > 150;
  // distance from the road centre, for skid marks
  const T = track;
  const base = Math.floor(pose.prog);
  let best = Infinity;
  for (let k = -3; k <= 4; k++) {
    const i = (((base + k) % T.n) + T.n) % T.n;
    best = Math.min(best, Math.hypot(c.x - T.xs[i], c.y - T.ys[i]));
  }
  rp.dist = best;
  rp.time = rp.t;
  rp.prog = pose.prog;
}

function updateReplay(real) {
  if (!rp.paused && !rp.done) {
    rp.t += real * rp.speed;
    if (rp.t >= rp.player.time) {
      rp.t = rp.player.time;
      rp.done = true;
      setBanner('REPLAY FINISHED ' + fmt(rp.player.time * 1000));
    }
  }
  poseReplay(real);
  for (const [id, bit] of KEYMAP) $(id).classList.toggle('on', !!(rp.mask & bit));
  const c = rp.car;
  const speed = Math.hypot(c.vx, c.vy);
  $('hud-time').textContent = fmt(rp.t * 1000);
  $('hud-lap').textContent = `LAP ${Math.min(track.laps, Math.floor(Math.max(0, rp.prog) / track.n) + 1)}/${track.laps}`;
  $('hud-speed').textContent = String(Math.round(speed * 0.3));
  if (driftScore) driftScore.update(c, rp.t, false); // keeps the gear read-out moving in replays
  $('hud-delta').textContent = '';
  $('boost-fill').style.width = '0%';
  audio.update(real, {
    active: !rp.paused && !rp.done,
    speed: speed / PHYS.maxSpeed,
    throttle: !!(rp.mask & 1),
    drifting: c.drifting,
    slip: Math.min(1, Math.abs(Math.sin(c.beta))),
    onRoad: rp.dist <= track.halfWidth + PHYS.kerb,
    boosting: false,
  });
  renderer.orbit = false;
  renderer.update(rp.paused ? 0 : real, rp);
  renderer.draw(rp, null);
  drawMinimap($('minimap'), miniMap, rp, null);
}

$('act-watch').addEventListener('click', () => selected && watchReplay(selected));
$('fin-rival-btn').addEventListener('click', () => {
  if (!rival) return;
  opponent = { runId: rival.runId, name: rival.name, timeMs: rival.timeMs };
  ghostOn = true;
  saveGhostPref();
  startRace();
});
$('fin-share').addEventListener('click', async () => {
  if (!lastResult) return;
  const btn = $('fin-share');
  btn.disabled = true;
  try {
    const blob = await makeShareCard({
      timeText: fmt(lastResult.timeMs),
      rankText: lastResult.rank ? '#' + lastResult.rank : '-',
      driftText: lastResult.drift != null ? String(lastResult.drift) : '-',
      dateText: new Date(dayKey + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }).toUpperCase(),
      trackName: track.name,
      mapCanvas: previewMap.base,
      streakText: lastResult.streak,
    });
    const r = await shareBlob(blob, `driftle-${dayKey}.png`, `${fmt(lastResult.timeMs)} on today's Driftle. Can you beat it? driftle.vercel.app @playdriftle`);
    btn.textContent = r === 'downloaded' ? 'SAVED!' : 'SHARE';
    setTimeout(() => (btn.textContent = 'SHARE'), 1800);
  } catch (err) {
    console.error('Share card failed', err);
  } finally {
    btn.disabled = false;
  }
});
$('act-vs').addEventListener('click', () => {
  if (!selected) return;
  if (pb && selected.runId === pb.runId) opponent = null;
  else opponent = { runId: selected.runId, name: selected.name, timeMs: selected.timeMs };
  ghostOn = true;
  saveGhostPref();
  renderGhostRow();
  $('ghost-row').classList.add('flash');
  setTimeout(() => $('ghost-row').classList.remove('flash'), 1200);
});
$('ghost-toggle').addEventListener('click', (e) => {
  toggleGhost();
  e.currentTarget.blur();
});
$('ghost-reset').addEventListener('click', () => {
  opponent = null;
  renderGhostRow();
});
$('rp-back').addEventListener('click', toMenu);
$('rp-restart').addEventListener('click', restartReplay);
$('rp-pause').addEventListener('click', (e) => {
  if (!rp) return;
  rp.paused = !rp.paused;
  e.currentTarget.textContent = rp.paused ? 'PLAY' : 'PAUSE';
  e.currentTarget.blur();
});
$('rp-speed').addEventListener('click', (e) => {
  if (!rp) return;
  rp.speed = rp.speed === 1 ? 0.5 : rp.speed === 0.5 ? 0.25 : 1;
  e.currentTarget.textContent = `SPEED ${rp.speed === 1 ? '1x' : rp.speed === 0.5 ? '0.5x' : '0.25x'}`;
  e.currentTarget.blur();
});

// ---- accounts ------------------------------------------------------------
// A time set before signing in is kept on this device. Once the player signs in, post today's best so it lands on the board
// and today's daily reward can be claimed straight away.
let postingOld = false;
async function postRunFromBeforeSignIn(uid) {
  if (!onlineAvailable || postingOld || track.slideTest) return;
  postingOld = true;
  try {
    const run = await localBackend.pendingUpload(todayKey, uid);
    if (!run) return;
    const res = await new OnlineBackend(account.user, account.name).submitRun({
      day: todayKey, timeMs: run.timeMs, laps: run.laps, ghost: run.ghost, inputs: run.inputs || '', boosts: run.boosts || 0,
    });
    localBackend.markUploaded(todayKey, uid, run.timeMs);
    if (lastResult && lastResult.timeMs === run.timeMs) lastResult.rank = res.rank;
    setBanner(`YOUR TIME ${fmt(run.timeMs)} IS ON THE LEADERBOARD${res.rank ? ' (#' + res.rank + ')' : ''}`, 5000);
    if (res.wallet != null) setCoinBadge(res.wallet);
    await refreshMenuData();
    await refreshDaily();
    renderDaily();
  } catch (err) {
    console.error('Could not post your earlier time', err);
  } finally {
    postingOld = false;
  }
}
let authMode = 'in';
function setAccount(user, name) {
  account = user ? { user, name, guest: !!user.is_anonymous } : null;
  backend = account ? new OnlineBackend(user, name) : localBackend;
  const ni = $('name-input');
  if (account && account.guest) {
    ni.value = name;
    ni.disabled = true;
    $('name-save').classList.add('hidden');
    $('name-msg').textContent = '';
    $('name-label').textContent = 'YOUR DRIVER NUMBER (CREATE AN ACCOUNT TO PICK A NAME)';
    $('account-text').textContent = `Racing as ${name}. Your times count on the worldwide board. Create a free account to customise your car and keep your times.`;
    $('account-text').classList.add('warn');
    $('account-btn').textContent = 'CREATE ACCOUNT';
    $('account-btn').classList.add('primary-chip');
  } else if (account) {
    ni.value = name;
    ni.disabled = false;
    $('name-label').textContent = 'DRIVER NAME (YOU CAN CHANGE IT ONCE A WEEK)';
    $('account-text').textContent = `Signed in as ${name}. Your times count on the worldwide board.`;
    $('account-text').classList.remove('warn');
    $('account-btn').textContent = 'SIGN OUT';
    $('account-btn').classList.remove('primary-chip');
  } else {
    ni.disabled = false;
    ni.value = getSavedName();
    $('name-save').classList.add('hidden');
    $('name-msg').textContent = '';
    $('name-label').textContent = onlineAvailable ? 'YOUR NAME (SHOWN ONLY ON THIS DEVICE)' : 'GUEST NAME (NOT POSTED ONLINE)';
    $('account-text').textContent = onlineAvailable
      ? 'You are not signed in. You can play and see the leaderboard, but your times stay on this device. Create a free account to post times, earn Drift Coins and customise your car.'
      : 'Playing as a guest. Your times are NOT on the worldwide leaderboard. Create a free account to post them.';
    $('account-text').classList.add('warn');
    $('account-btn').textContent = 'CREATE ACCOUNT / SIGN IN';
    $('account-btn').classList.add('primary-chip');
  }
  opponent = null;
  selected = null;
  myLoadout = { ...DEFAULT_LOADOUT };
  myDecals = null;
  carOwner = 'me';
  renderer.setCar(myLoadout, null);
  setCoinBadge(null);
  if (account && !account.guest) {
    loadMyGarage(user.id);
    postRunFromBeforeSignIn(user.id);
  }
  refreshDaily();
  updateLocks();
  refreshMenuData();
}

async function loadMyGarage(uid) {
  try {
    const [coins, car] = await Promise.all([online.getWallet(), fetchCar(uid)]);
    if (!account || account.user.id !== uid) return;
    myLoadout = car.loadout;
    myDecals = car.decals;
    if (carOwner === 'me') renderer.setCar(myLoadout, myDecals);
    setCoinBadge(coins);
  } catch (err) {
    console.error('Could not load garage', err);
  }
}
function setAuthMode(mode) {
  authMode = mode;
  const up = mode === 'up';
  $('auth-title').textContent = up ? 'Create account' : 'Sign in';
  $('auth-go').textContent = up ? 'SIGN UP' : 'SIGN IN';
  $('auth-switch').textContent = up ? 'Have an account? Sign in' : 'No account? Sign up';
  $('auth-name').classList.toggle('hidden', !up);
  $('auth-name-label').classList.toggle('hidden', !up);
  $('auth-pass').autocomplete = up ? 'new-password' : 'current-password';
  authMsg('');
}
function authMsg(t, ok = false) {
  $('auth-msg').textContent = t;
  $('auth-msg').classList.toggle('ok', ok);
}
async function doAuth() {
  const email = $('auth-email').value.trim();
  const pass = $('auth-pass').value;
  if (!email || !pass) return authMsg('Enter your email and password.');
  $('auth-go').disabled = true;
  authMsg('Working...', true);
  try {
    if (authMode === 'up' && account && account.guest) {
      const r = await upgradeGuest(email, pass, $('auth-name').value.trim());
      if (r.error) return authMsg(r.error);
      if (r.confirm) return authMsg('Check your email and click the confirm link. You keep your guest times, and your name is applied when you confirm.', true);
      authMsg('');
      $('auth').classList.add('hidden');
      setAccount(r.user, r.name);
    } else if (authMode === 'up') {
      const r = await signUp(email, pass, $('auth-name').value.trim());
      if (r.error) return authMsg(r.error);
      if (r.confirm) return authMsg('Check your email and click the confirm link, then sign in here.', true);
      authMsg('');
      $('auth').classList.add('hidden');
    } else {
      const r = await signIn(email, pass);
      if (r.error) return authMsg(r.error);
      authMsg('');
      $('auth').classList.add('hidden');
    }
  } finally {
    $('auth-go').disabled = false;
  }
}
if (!onlineAvailable) {
  // no database in this build (e.g. the test page): keep the sign-in button visible and say why it can't work here
  $('account').classList.remove('hidden');
  $('account-btn').addEventListener('click', () => {
    setAuthMode('in');
    authMsg('Sign-in is only connected on the live site. This test page has no database, so times stay on this device.', true);
    $('auth').classList.remove('hidden');
  });
  $('auth-go').addEventListener('click', () => authMsg('Sign-in is only connected on the live site.', true));
  $('auth-close').addEventListener('click', () => $('auth').classList.add('hidden'));
  $('auth-switch').addEventListener('click', () => setAuthMode(authMode === 'in' ? 'up' : 'in'));
}
if (onlineAvailable) {
  $('account').classList.remove('hidden');
  $('account-btn').addEventListener('click', async () => {
    if (account && !account.guest) await signOut();
    else if (account && account.guest) {
      setAuthMode('up');
      authMsg('Your guest times and coins move to your new account.', true);
      $('auth').classList.remove('hidden');
      $('auth-name').focus();
    } else {
      setAuthMode('in');
      $('auth').classList.remove('hidden');
      $('auth-email').focus();
    }
  });
  const dev = import.meta.env.DEV;
  garageUI = initGarage({
    api: { ...online, onCoins: (n) => setCoinBadge(n) },
    onSaved: (final, decals) => {
      myLoadout = final;
      myDecals = decals;
      carCache.delete(account && account.user.id);
      carOwner = 'me';
      renderer.setCar(myLoadout, myDecals);
    },
  });
  $('home-garage').addEventListener('click', () => openGarageScreen('garage'));
  $('home-boxes').addEventListener('click', () => openGarageScreen('boxes'));
  $('auth-switch').addEventListener('click', () => setAuthMode(authMode === 'in' ? 'up' : 'in'));
  $('auth-close').addEventListener('click', () => $('auth').classList.add('hidden'));
  $('auth-go').addEventListener('click', doAuth);
  $('auth').addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.code === 'Enter') doAuth();
  });
  setAuthMode('in');
  setAccount(null);
  updateLocks();
  currentUser().then(async (u) => {
    if (u) {
      try {
        setAccount(u, await ensureProfile(u));
      } catch (e) {
        console.error(e);
      }
    }
  });
  onAuthChange(async (u) => {
    if (u && !(account && account.user.id === u.id && account.guest === !!u.is_anonymous)) {
      try {
        setAccount(u, await ensureProfile(u));
      } catch (e) {
        console.error(e);
      }
    } else if (!u && account) setAccount(null);
  });
}

// No database in this build (the test page, or `npm run dev` without keys): the garage runs on a demo wallet so Drift Boxes can be tried.
// Nothing here is saved anywhere real. With a database connected this block does not run.
if (!onlineAvailable) {
  const mock = mockGarageApi();
  garageUI = initGarage({
    api: { ...mock, onCoins: (n) => setCoinBadge(n) },
    onSaved: (final, decals) => {
      myLoadout = final;
      myDecals = decals;
      renderer.setCar(myLoadout, myDecals);
    },
  });
  $('account').classList.remove('hidden');
  mock.getWallet().then(setCoinBadge);
  mockApi = mock;
  $('home-garage').addEventListener('click', () => openGarageScreen('garage'));
  $('home-boxes').addEventListener('click', () => openGarageScreen('boxes'));
  refreshDaily();
  mock.getLoadout().then(async (row) => {
    if (!row) return;
    myLoadout = cleanLoadout(row);
    myDecals = { side: await loadDecal(row.decal_side, 'side'), top: await loadDecal(row.decal_top, 'top') };
    renderer.setCar(myLoadout, myDecals);
  });
}

// ---- home screen and past tracks ---------------------------------------------
$('home-play').addEventListener('click', () => {
  if (isArchive) location.href = location.pathname;
  else startRace(); // straight into the countdown: no second screen
});
// the old track screen (leaderboard, replays, rival ghosts, driver name) is still one tap away
$('home-board').addEventListener('click', showTrackScreen);
$('menu-home').addEventListener('click', showHome);
$('home-archive').addEventListener('click', () => {
  if (onlineAvailable && !account) return needAccountPrompt('Create a free account to race past tracks.');
  openArchive();
});
$('archive-close').addEventListener('click', showHome);

function openArchive() {
  const list = $('archive-list');
  if (!list.childElementCount) {
    for (let i = 1; i <= ARCHIVE_DAYS; i++) {
      const key = dayOffset(todayKey, -i);
      const t = generateTrack(key);
      const card = document.createElement('button');
      card.type = 'button';
      card.className = 'arch-card';
      const cv = document.createElement('canvas');
      cv.width = 150;
      cv.height = 100;
      cv.getContext('2d').drawImage(makeMinimap(t, 150, 100).base, 0, 0);
      const info = document.createElement('div');
      const d = new Date(key + 'T00:00:00Z').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
      info.innerHTML = `<b></b><span class="muted tiny"></span>`;
      info.firstChild.textContent = t.name;
      info.lastChild.textContent = d;
      card.append(cv, info);
      card.addEventListener('click', () => (location.search = `?day=${key}`));
      list.appendChild(card);
    }
  }
  show('home', false);
  show('archive', true);
}

// Dev-only helper for checking replays: jump to a moment (seconds).
if (import.meta.env.DEV) {
  window.__seek = (t) => rp && (rp.t = t);
  window.__fakeFinish = (ms) => {
    sim.finishTime = ms / 1000;
    sim.lapTimes = [ms / 1000];
    onFinish();
  };
  window.__setCar = (l, d) => renderer.setCar(cleanLoadout(l), d || null);
}

// ---- changing your driver name (signed in) -------------------------------------
function nameMsg(t, bad = false) {
  $('name-msg').textContent = t;
  $('name-msg').classList.toggle('warn', bad);
}
$('name-input').addEventListener('input', () => {
  if (account && !account.guest) $('name-save').classList.toggle('hidden', $('name-input').value.trim() === account.name);
});
async function saveDriverName() {
  if (!account || account.guest) return;
  const wanted = $('name-input').value.trim();
  if (wanted === account.name) return;
  $('name-save').disabled = true;
  nameMsg('Saving...');
  const r = await online.renameDriver(wanted);
  $('name-save').disabled = false;
  if (r.error) return nameMsg(r.error, true);
  account.name = r.name;
  backend.name = r.name;
  $('name-input').value = r.name;
  $('name-save').classList.add('hidden');
  $('account-text').textContent = `Signed in as ${r.name}. Your times count on the worldwide board.`;
  nameMsg('Name changed! It shows on the leaderboard now.');
  refreshMenuData();
}
$('name-save').addEventListener('click', saveDriverName);
$('name-input').addEventListener('keydown', (e) => {
  if (e.code === 'Enter' && account && !account.guest) {
    e.stopPropagation();
    saveDriverName();
  }
});

if (PREVIEW) mountPicker(dayKey);
