import { DAILY_REWARDS, dailyState, CATALOG, KINDS, GARAGE_KINDS, KIND_LABEL, DEFAULT_LOADOUT, GLOW_COLORS, TOP3_HINT, isFree, itemById, cleanLoadout, BOXES, BOX_ORDER, BOX_ITEMS, RARITY_COLOR, RARITY_LABEL, DUP_REFUND, rollBox } from './catalog.js';
import { GaragePreview } from './garage-preview.js';
import { blankDecals, flagSvg } from './car.js';

// The garage screen: spin your car, open Drift Boxes with Drift Coins and fit what you win.
// Only signed-in players can open it; the database also refuses anyone else.

const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');

function cardSwatch(kind, it) {
  if (kind === 'paint' && !it.anim) return `<span class="sw" style="background:${hex(it.color)}"></span>`;
  if (kind === 'flame') return `<span class="sw" style="background:${it.rainbow ? 'linear-gradient(90deg,#f33,#fc3,#3f6,#39f,#c3f)' : `linear-gradient(135deg,${hex(it.outer)},${hex(it.inner)})`}"></span>`;
  if (kind === 'smoke') {
    if (it.rainbow) return '<span class="sw" style="background:linear-gradient(90deg,#f33,#fc3,#3f6,#39f,#c3f)"></span>';
    if (it.anim && it.anim.hue) return `<span class="sw anim" style="background:linear-gradient(135deg,hsl(${Math.round(it.anim.hue[0] * 360)} 90% 55%),hsl(${Math.round(it.anim.hue[1] * 360)} 90% 55%))"></span>`;
    return `<span class="sw" style="background:${hex(it.color || 0xe2d6c8)}"></span>`;
  }
  if (kind === 'flag') return `<span class="sw flagsw">${flagSvg(it.id)}</span>`;
  if (kind === 'paint' && it.anim) return `<span class="sw anim" style="background:${it.anim.cycle ? 'conic-gradient(#f33,#fc3,#3f6,#39f,#c3f,#f33)' : it.anim.hue ? 'linear-gradient(135deg,#3df5a0,#6a5cff)' : `linear-gradient(135deg,${hex(it.anim.a)},${hex(it.anim.b)})`}"></span>`;
  if (kind === 'glow') {
    const c = GLOW_COLORS[it.id];
    if (it.anim) return `<span class="sw anim" style="background:linear-gradient(135deg,${hex(it.anim.a)},${hex(it.anim.b)});box-shadow:0 0 10px currentColor"></span>`;
    return `<span class="sw" style="background:${it.id === 'glow_rainbow' ? 'linear-gradient(90deg,#f33,#fc3,#3f6,#39f,#c3f)' : c ? hex(c) : '#2a2d35'};${c || it.id === 'glow_rainbow' ? 'box-shadow:0 0 10px currentColor' : ''}"></span>`;
  }
  return '';
}

export function initGarage({ api, onSaved }) {
  let preview = null;
  let userId = null;
  let owned = new Set();
  let coins = 0;
  let saved = { ...DEFAULT_LOADOUT };
  let draft = { ...DEFAULT_LOADOUT };
  let decals = blankDecals();
  let tab = 'paint';
  let mode = 'garage'; // 'garage' (fit parts) or 'boxes' (open Drift Boxes)
  let dirty = false;
  let busy = false;

  const isOwned = (id) => {
    const it = itemById(id);
    return !!it && (isFree(it) || owned.has(id));
  };
  const msg = (t, bad = false) => {
    $('g-msg').textContent = t;
    $('g-msg').classList.toggle('bad', bad);
  };
  const setCoins = (n) => {
    coins = n;
    $('g-coins').textContent = `◎ ${n.toLocaleString()} Drift Coins`;
  };
  const touched = () => {
    dirty = true;
    $('g-save').classList.add('pulse');
    msg('Unsaved changes');
  };

  function rebuildPreview() {
    preview.setLoadout(draft, decals);
  }

  function renderTabs() {
    const tabs = mode === 'boxes' ? [] : GARAGE_KINDS;
    $('g-tabs').classList.toggle('hidden', mode === 'boxes');
    $('g-title').textContent = mode === 'boxes' ? 'DRIFT BOXES' : 'GARAGE';
    $('g-switch').textContent = mode === 'boxes' ? 'GARAGE' : 'DRIFT BOXES';
    $('g-tabs').innerHTML = '';
    for (const t of tabs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'g-tab' + (t === tab ? ' on' : '');
      b.textContent = KIND_LABEL[t];
      b.addEventListener('click', () => {
        tab = t;
        renderTabs();
        renderBody();
      });
      $('g-tabs').appendChild(b);
    }
  }

  function renderBody() {
    $('g-items').classList.toggle('boxgrid', mode === 'boxes');
    const grid = $('g-items');
    grid.innerHTML = '';
    if (mode === 'boxes') return renderBoxes(grid);
    for (const it of CATALOG[tab]) {
      const have = isOwned(it.id);
      const on = draft[tab] === it.id;
      const card = document.createElement('div');
      card.className = 'g-card' + (on ? ' on' : '') + (have ? '' : ' locked');
      card.tabIndex = 0;
      const status = on ? 'ON YOUR CAR' : have ? (isFree(it) ? 'FREE' : it.top3 ? 'TOP 3 REWARD' : 'OWNED') : it.box ? 'DRIFT BOX ONLY' : '';
      if (it.box) {
        card.style.borderColor = RARITY_COLOR[it.rarity];
        card.insertAdjacentHTML('beforeend', `<span class="g-rar" style="background:${RARITY_COLOR[it.rarity]}">${RARITY_LABEL[it.rarity]}</span>`);
      }
      card.innerHTML = `${cardSwatch(tab, it)}<div class="nm">${it.name}</div>${it.blurb ? `<div class="bl">${it.blurb}</div>` : ''}<div class="st">${status}</div>`;
      if (!have && it.top3) {
        const note = document.createElement('div');
        note.className = 'g-reward';
        note.textContent = '🏆 TOP 3 REWARD';
        note.title = TOP3_HINT;
        card.appendChild(note);
        card.addEventListener('click', () => msg(`${it.name}: ${TOP3_HINT}`));
        grid.appendChild(card);
        continue;
      }
      if (!have && !it.box) {
        const buy = document.createElement('button');
        buy.type = 'button';
        buy.className = 'g-buy' + (coins < it.cost ? ' poor' : '');
        buy.textContent = `BUY ◎ ${it.cost}`;
        buy.addEventListener('click', (e) => {
          e.stopPropagation();
          buyItem(it);
        });
        card.appendChild(buy);
      }
      const pick = () => {
        draft[tab] = it.id;
        rebuildPreview();
        touched();
        renderBody();
        if (!have) msg(it.box ? `Previewing ${it.name}. Open a Drift Box to unlock it.` : `Previewing ${it.name}. Buy it to keep it.`);
      };
      card.addEventListener('click', pick);
      card.addEventListener('keydown', (e) => {
        if (e.code === 'Enter' || e.code === 'Space') {
          e.preventDefault();
          pick();
        }
      });
      grid.appendChild(card);
    }
  }

  function renderBoxes(grid) {
    grid.classList.add('boxgrid');
    for (const id of BOX_ORDER) {
      const t = BOXES[id];
      const card = document.createElement('div');
      card.className = 'g-box';
      card.style.setProperty('--bc', t.color);
      const odds = Object.entries(t.odds)
        .filter(([, v]) => v > 0)
        .map(([k, v]) => `<span style="color:${RARITY_COLOR[k]}">${RARITY_LABEL[k]} ${v}%</span>`)
        .join(' · ');
      card.innerHTML = `<div class="bx-art"><i></i></div><div class="bx-main"><div class="bx-name">${t.name}</div><div class="bx-sub">${BOX_ITEMS} items · ${t.blurb}</div><div class="bx-odds">${odds}</div><div class="bx-sub">Duplicates pay back Drift Coins.</div></div>`;
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bx-open' + (coins < t.cost ? ' poor' : '');
      btn.textContent = `OPEN ◎ ${t.cost.toLocaleString()}`;
      btn.addEventListener('click', () => openBox(id));
      card.appendChild(btn);
      grid.appendChild(card);
    }
    const note = document.createElement('div');
    note.className = 'muted tiny bx-note';
    note.textContent = 'Every part except the free starters comes from Drift Boxes: paint (including moving paint), wheels, spoilers, exhausts, underglow, tyre smoke colours and flags. Everything is for looks only. Earn Drift Coins by finishing races.';
    grid.appendChild(note);
  }

  const hexNum = (css) => parseInt(css.slice(1), 16);
  let opening = false;
  async function openBox(tierId) {
    if (busy || opening) return;
    const t = BOXES[tierId];
    if (coins < t.cost) return msg(`You need ◎ ${(t.cost - coins).toLocaleString()} more Drift Coins for a ${t.name}. Win them by finishing races.`, true);
    busy = true;
    msg('Opening...');
    let r;
    try {
      r = await api.openBox(tierId);
    } catch (e) {
      busy = false;
      return msg(e.message || 'Could not open that box.', true);
    }
    playOpening(tierId, r);
  }

  /** The opening show for a box that has already been rolled by the server (bought in the boxes screen, or won as a daily reward). */
  function playOpening(tierId, r) {
    const t = BOXES[tierId];
    busy = true;
    for (const it of r.items) owned.add(it.id);
    setCoins(r.coins);
    api.onCoins && api.onCoins(r.coins);
    opening = true;
    $('garage').classList.add('opening');
    let i = 0;
    let equippedAny = false;
    const carWith = (n) => ({ ...draft, [itemById(r.items[n].id).kind]: r.items[n].id });
    const showPop = () => {
      const got = r.items[i];
      const it = itemById(got.id);
      const pop = $('boxpop');
      const last = i === r.items.length - 1;
      const eq = draft[it.kind] === it.id;
      pop.style.setProperty('--rc', RARITY_COLOR[got.rarity]);
      pop.innerHTML = `<div class="bp-rar">${RARITY_LABEL[got.rarity]}</div><div class="bp-name">${it.name}</div><div class="bp-kind">${KIND_LABEL[it.kind]} · item ${i + 1} of ${r.items.length}</div>${got.duplicate ? `<div class="bp-dup">Already owned: +◎ ${got.refund} Drift Coins back</div>` : '<div class="bp-new">NEW!</div>'}<div class="bp-btns"><button type="button" id="bp-equip" class="bp-eq">${eq ? 'EQUIPPED ✓' : 'EQUIP'}</button><button type="button" id="bp-next" class="bp-nx">${last ? 'FINISH' : 'NEXT ITEM'}</button></div>`;
      pop.classList.remove('hidden');
      pop.classList.remove('pop');
      void pop.offsetWidth;
      pop.classList.add('pop');
      $('bp-equip').addEventListener('click', () => {
        draft[it.kind] = it.id;
        equippedAny = true;
        $('bp-equip').textContent = 'EQUIPPED ✓';
        $('bp-equip').classList.add('done');
      });
      $('bp-next').addEventListener('click', async () => {
        if (!last) {
          i++;
          preview.setLoadout(carWith(i), decals);
          showPop();
          return;
        }
        pop.classList.add('hidden');
        $('garage').classList.remove('opening');
        opening = false;
        busy = false;
        rebuildPreview();
        if (equippedAny) {
          touched();
          await save();
        } else msg('Boxes opened. Pick the new parts any time from the tabs.');
        renderBody();
      });
    };
    preview.playBoxOpen(hexNum(t.color), carWith(0), decals, showPop);
  }

  async function buyItem(it) {
    if (busy) return;
    if (it.top3) return msg(TOP3_HINT, true);
    if (coins < it.cost) return msg(`You need ◎ ${it.cost - coins} more Drift Coins. Win them by finishing races.`, true);
    busy = true;
    try {
      const r = await api.buyItem(it.id);
      owned.add(it.id);
      setCoins(r.coins);
      api.onCoins && api.onCoins(r.coins);
      msg(`Bought ${it.name}!`);
      renderBody();
    } catch (e) {
      msg(e.message || 'Could not buy that.', true);
    } finally {
      busy = false;
    }
  }

  // ---- open / save / close ---------------------------------------------------------------

  /** mode: 'garage' (fit parts) or 'boxes' (open Drift Boxes). reveal = { box, result } plays a box the server has already rolled (the daily reward). */
  async function open(uid, startMode = 'garage', reveal = null) {
    userId = uid;
    mode = startMode;
    tab = 'paint';
    $('garage').classList.remove('hidden');
    if (!preview) {
      preview = new GaragePreview($('g-canvas'));
      $('g-smoke').addEventListener('click', (e) => {
        const on = e.currentTarget.dataset.on !== '1';
        e.currentTarget.dataset.on = on ? '1' : '0';
        e.currentTarget.textContent = on ? 'TYRE SMOKE: ON' : 'TYRE SMOKE: OFF';
        preview.setSmoke(on);
        e.currentTarget.blur();
      });
      $('g-switch').addEventListener('click', () => {
        if (busy || opening) return;
        mode = mode === 'boxes' ? 'garage' : 'boxes';
        renderTabs();
        renderBody();
        msg(mode === 'boxes' ? 'Open a box to win new parts.' : 'Pick a part to try it on. Open Drift Boxes to unlock more.');
      });
      $('g-close').addEventListener('click', close);
      $('g-save').addEventListener('click', save);
      $('garage').addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Escape') close();
      });
    }
    msg(mode === 'boxes' ? 'Loading your boxes...' : 'Loading your garage...');
    preview.start();
    try {
      const fresh = api.claimTop3 ? await api.claimTop3().catch(() => []) : [];
      const [c, unl, row] = await Promise.all([api.getWallet(), api.getUnlocks(), api.getLoadout(uid)]);
      owned = new Set(unl);
      setCoins(c);
      saved = cleanLoadout(row);
      draft = { ...saved };
      decals = blankDecals(); // the old drawing feature is gone: saving clears any old drawing
      dirty = false;
      $('g-save').classList.remove('pulse');
      rebuildPreview();
      renderTabs();
      renderBody();
      if (fresh.length) msg(`🏆 You finished in the official top 3! Unlocked: ${fresh.map((id) => itemById(id).name).join(' and ')}.`);
      else msg(mode === 'boxes' ? 'Open a box to win new parts.' : 'Pick a part to try it on. Open Drift Boxes to unlock more.');
      if (reveal && reveal.result && reveal.result.items && reveal.result.items.length) playOpening(reveal.box, reveal.result);
    } catch (e) {
      msg('Could not load your garage: ' + (e.message || e), true);
    }
  }

  async function save() {
    if (busy) return;
    const final = { ...draft };
    const removed = [];
    for (const k of KINDS) {
      if (!isOwned(final[k])) {
        final[k] = isOwned(saved[k]) ? saved[k] : DEFAULT_LOADOUT[k];
        removed.push(itemById(draft[k]).name);
      }
    }
    busy = true;
    msg('Saving...');
    try {
      await api.saveLoadout(final, '', '');
      saved = final;
      draft = { ...final };
      dirty = false;
      $('g-save').classList.remove('pulse');
      rebuildPreview();
      renderBody();
      msg(removed.length ? `Saved. ${removed.join(', ')} not fitted because you do not own ${removed.length > 1 ? 'them' : 'it'} yet.` : 'Saved! Your car is ready for the next race.');
      onSaved(final, decals);
    } catch (e) {
      msg(e.message || 'Could not save.', true);
    } finally {
      busy = false;
    }
  }

  function close() {
    if (dirty && !confirm('Close without saving your changes?')) return;
    dirty = false;
    if (opening) return;
    preview && (preview.stopBoxOpen(), preview.stop());
    $('garage').classList.add('hidden');
  }

  return { open, close, isOpen: () => !$('garage').classList.contains('hidden'), setCoins, userId: () => userId };
}

/** Stand-in for the database, used by the dev server (?mockgarage) and by the test page, so the garage and Drift Boxes can be tried without an account. Not saved anywhere real. */
export function mockGarageApi() {
  const KEY = 'driftle:test-garage';
  let st = { coins: 20000, unlocked: [], row: null };
  try {
    const v = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (v && typeof v.coins === 'number') st = v;
  } catch { /* ignore */ }
  const fakeToday = () => new Date(Date.now() + (st.dayShift || 0) * 86400000).toISOString().slice(0, 10);
  const persist = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(st));
    } catch { /* ignore */ }
  };
  return {
    isTest: true,
    getWallet: async () => st.coins,
    getUnlocks: async () => st.unlocked,
    getLoadout: async () => st.row,
    buyItem: async (id) => {
      const it = itemById(id);
      if (it.top3 || it.box) throw new Error('this item is not for sale');
      if (st.coins < it.cost) throw new Error('not enough Drift Coins');
      st.coins -= it.cost;
      if (!st.unlocked.includes(id)) st.unlocked.push(id);
      persist();
      return { coins: st.coins, item: id };
    },
    openBox: async (tier) => {
      const t = BOXES[tier];
      if (!t) throw new Error('unknown box');
      if (st.coins < t.cost) throw new Error('not enough Drift Coins');
      st.coins -= t.cost;
      const items = rollBox(tier, st.unlocked);
      for (const it of items) {
        if (it.duplicate) st.coins += it.refund;
        else if (!st.unlocked.includes(it.id)) st.unlocked.push(it.id);
      }
      persist();
      return { coins: st.coins, items };
    },
    saveLoadout: async (l, side, top) => {
      st.row = { ...l, decal_side: side, decal_top: top };
      persist();
    },
    // daily reward on the test page: the "day" can be skipped forward so all seven days can be tried
    markRaced: () => {
      st.racedDay = fakeToday();
      persist();
    },
    advanceDay: () => {
      st.dayShift = (st.dayShift || 0) + 1;
      persist();
    },
    getDaily: async () => {
      const today = fakeToday();
      const d = dailyState(st.daily, today);
      return { today, lastDay: st.daily ? st.daily.lastDay : null, streak: st.daily ? st.daily.streak : 0, next: d.next, canClaim: d.canClaim, raced: st.racedDay === today };
    },
    claimDaily: async () => {
      const today = fakeToday();
      const d = dailyState(st.daily, today);
      if (!d.canClaim) throw new Error('already claimed today');
      if (st.racedDay !== today) throw new Error('finish a race today first');
      const reward = DAILY_REWARDS[d.next - 1];
      st.daily = { lastDay: today, streak: d.next };
      let out;
      if (reward.box) {
        const items = rollBox(reward.box, st.unlocked);
        for (const it of items) {
          if (it.duplicate) st.coins += it.refund;
          else if (!st.unlocked.includes(it.id)) st.unlocked.push(it.id);
        }
        out = { day: d.next, box: reward.box, coins: st.coins, items };
      } else {
        st.coins += reward.coins;
        out = { day: d.next, box: null, gained: reward.coins, coins: st.coins, items: [] };
      }
      persist();
      return out;
    },
  };
}
