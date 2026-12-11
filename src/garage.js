import { CATALOG, KINDS, GARAGE_KINDS, KIND_LABEL, DEFAULT_LOADOUT, GLOW_COLORS, TOP3_HINT, isFree, itemById, cleanLoadout, BOXES, BOX_ORDER, BOX_ITEMS, RARITY_COLOR, RARITY_LABEL, DUP_REFUND, rollBox } from './catalog.js';
import { GaragePreview } from './garage-preview.js';
import { blankDecals, loadDecal, decalIsBlank, CELL, DECAL_CELLS } from './car.js';

// The garage screen: spin your car, buy and fit parts with Drift Coins, and draw on it.
// Only signed-in players can open it; the database also refuses anyone else.

const $ = (id) => document.getElementById(id);
const hex = (n) => '#' + n.toString(16).padStart(6, '0');
const SWATCHES = ['#ffffff', '#111111', '#ff3d71', '#ff8a2b', '#ffd23b', '#4cd964', '#1fc8b4', '#2f6bff', '#8e3bff', '#ff4fa3', '#9aa3b2', '#7a4a2a'];
const MAX_URL = 88000; // the database accepts drawings up to 90,000 characters

const tri = (a, b, c) => `linear-gradient(90deg,${a} 33%,${b} 33% 66%,${c} 66%)`;
const tri3 = (a, b, c) => `linear-gradient(180deg,${a} 33%,${b} 33% 66%,${c} 66%)`;
const FLAG_CSS = {
  flag_jp: 'radial-gradient(circle at 50% 50%,#bc002d 0 28%,#fff 29%)',
  flag_fr: tri('#0055a4', '#fff', '#ef4135'),
  flag_it: tri('#009246', '#fff', '#ce2b37'),
  flag_ie: tri('#169b62', '#fff', '#ff883e'),
  flag_de: tri3('#111', '#dd0000', '#ffce00'),
  flag_nl: tri3('#ae1c28', '#fff', '#21468b'),
  flag_se: 'linear-gradient(90deg,transparent 30%,#fecc00 30% 45%,transparent 45%),linear-gradient(180deg,#006aa7 38%,#fecc00 38% 62%,#006aa7 62%)',
  flag_us: 'linear-gradient(135deg,#3c3b6e 0 35%,transparent 35%),repeating-linear-gradient(180deg,#b22234 0 14%,#fff 14% 28%)',
  flag_uk: 'linear-gradient(90deg,transparent 42%,#c8102e 42% 58%,transparent 58%),linear-gradient(180deg,transparent 40%,#c8102e 40% 60%,transparent 60%),linear-gradient(135deg,#012169 44%,#fff 44% 56%,#012169 56%)',
  flag_check: 'conic-gradient(#111 25%,#fff 0 50%,#111 0 75%,#fff 0) 0 0/50% 50%',
};

function cardSwatch(kind, it) {
  if (kind === 'paint' && !it.anim) return `<span class="sw" style="background:${hex(it.color)}"></span>`;
  if (kind === 'flame') return `<span class="sw" style="background:${it.rainbow ? 'linear-gradient(90deg,#f33,#fc3,#3f6,#39f,#c3f)' : `linear-gradient(135deg,${hex(it.outer)},${hex(it.inner)})`}"></span>`;
  if (kind === 'smoke') {
    if (it.id === 'smoke_match') return '<span class="sw" style="background:linear-gradient(135deg,#ff9f43,#fff3b0)"></span>';
    if (it.rainbow) return '<span class="sw" style="background:linear-gradient(90deg,#f33,#fc3,#3f6,#39f,#c3f)"></span>';
    return `<span class="sw" style="background:${hex(it.color || 0xe2d6c8)}"></span>`;
  }
  if (kind === 'flag') return `<span class="sw flagsw" style="background:${FLAG_CSS[it.id] || '#2a2d35'}"></span>`;
  if (kind === 'paint' && it.anim) return `<span class="sw anim" style="background:${it.anim.cycle ? 'conic-gradient(#f33,#fc3,#3f6,#39f,#c3f,#f33)' : it.anim.hue ? 'linear-gradient(135deg,#3df5a0,#6a5cff)' : `linear-gradient(135deg,${hex(it.anim.a)},${hex(it.anim.b)})`}"></span>`;
  if (kind === 'glow') {
    const c = GLOW_COLORS[it.id];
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
  let tab = 'boxes';
  let dirty = false;
  let tool = 'paint';
  let color = '#ff3d71';
  let brush = 1;
  let busy = false;
  let drawing = false;
  let undo = [];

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
    const tabs = ['boxes', ...GARAGE_KINDS, 'draw'];
    $('g-tabs').innerHTML = '';
    for (const t of tabs) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'g-tab' + (t === tab ? ' on' : '');
      b.textContent = t === 'draw' ? 'Draw' : t === 'boxes' ? '🎁 DRIFT BOXES' : KIND_LABEL[t];
      if (t === 'boxes') b.classList.add('boxtab');
      b.addEventListener('click', () => {
        tab = t;
        renderTabs();
        renderBody();
      });
      $('g-tabs').appendChild(b);
    }
  }

  function renderBody() {
    const draw = tab === 'draw';
    $('g-items').classList.toggle('hidden', draw);
    $('g-items').classList.toggle('boxgrid', tab === 'boxes');
    $('g-draw').classList.toggle('hidden', !draw);
    $('g-body').classList.toggle('drawing', draw);
    if (draw !== drawing) {
      drawing = draw;
      preview.setGrid(draw);
      preview.resize();
      setDrawView(draw ? 'right' : null);
      if (draw) preview.setZoom(0.72);
      renderTools();
      if (draw) msg('Click squares on the car to paint them. Use the view buttons to reach every side.');
    }
    if (draw) return;
    const grid = $('g-items');
    grid.innerHTML = '';
    if (tab === 'boxes') return renderBoxes(grid);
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
    note.textContent = 'Boxes hold paint (including moving paint), flags, tyre smoke colours, wheels and underglow. Everything is for looks only. Earn Drift Coins by finishing races.';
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

  // ---- drawing: click squares on the car -------------------------------------------------

  const rgba = (g, cx, cy) => g.getImageData(cx * CELL + CELL / 2, cy * CELL + CELL / 2, 1, 1).data;
  const same = (p, q) => (p[3] === 0 && q[3] === 0) || (p[0] === q[0] && p[1] === q[1] && p[2] === q[2] && p[3] === q[3]);

  function renderTools() {
    const sw = $('g-swatches');
    sw.innerHTML = '';
    for (const c of SWATCHES) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'swatch' + (c === color ? ' on' : '');
      b.style.background = c;
      b.addEventListener('click', () => {
        color = c;
        if (tool === 'erase' || tool === 'pick') tool = 'paint';
        $('g-color').value = c;
        renderTools();
      });
      sw.appendChild(b);
    }
    for (const t of document.querySelectorAll('#g-tools [data-tool]')) t.classList.toggle('on', t.dataset.tool === tool);
    for (const t of document.querySelectorAll('#g-sizes [data-size]')) t.classList.toggle('on', +t.dataset.size === brush);
    if (preview) preview.setPaintMode(tab === 'draw' && tool !== 'turn', paintHandlers);
  }

  function snapshot() {
    undo.push({
      side: decals.side.getContext('2d').getImageData(0, 0, decals.side.width, decals.side.height),
      top: decals.top.getContext('2d').getImageData(0, 0, decals.top.width, decals.top.height),
    });
    if (undo.length > 30) undo.shift();
  }

  function stampCells(which, cx, cy) {
    const g = decals[which].getContext('2d');
    const [W, H] = DECAL_CELLS[which];
    const off = Math.floor((brush - 1) / 2);
    for (let y = 0; y < brush; y++) {
      for (let x = 0; x < brush; x++) {
        const X = cx - off + x;
        const Y = cy - off + y;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
        if (tool === 'erase') g.clearRect(X * CELL, Y * CELL, CELL, CELL);
        else {
          g.clearRect(X * CELL, Y * CELL, CELL, CELL);
          g.fillStyle = color;
          g.fillRect(X * CELL, Y * CELL, CELL, CELL);
        }
      }
    }
  }

  // Every square between two hits, so quick drags leave no gaps.
  function line(which, x0, y0, x1, y1) {
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    for (let i = 0; i <= n; i++) stampCells(which, Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n));
  }

  function floodFill(which, cx, cy) {
    const g = decals[which].getContext('2d');
    const [W, H] = DECAL_CELLS[which];
    const target = rgba(g, cx, cy).slice();
    const c = document.createElement('canvas').getContext('2d');
    c.fillStyle = color;
    c.fillRect(0, 0, 1, 1);
    const want = c.getImageData(0, 0, 1, 1).data;
    if (same(target, want)) return;
    const seen = new Uint8Array(W * H);
    const stack = [[cx, cy]];
    while (stack.length) {
      const [x, y] = stack.pop();
      if (x < 0 || y < 0 || x >= W || y >= H || seen[y * W + x]) continue;
      seen[y * W + x] = 1;
      if (!same(rgba(g, x, y), target)) continue;
      g.clearRect(x * CELL, y * CELL, CELL, CELL);
      g.fillStyle = color;
      g.fillRect(x * CELL, y * CELL, CELL, CELL);
      stack.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
  }

  let lastHit = null;
  const paintHandlers = {
    down(hit) {
      lastHit = null;
      if (!hit) return;
      if (tool === 'pick') {
        const d = rgba(decals[hit.which].getContext('2d'), hit.cx, hit.cy);
        if (d[3] > 0) {
          color = '#' + [d[0], d[1], d[2]].map((v) => v.toString(16).padStart(2, '0')).join('');
          $('g-color').value = color;
          tool = 'paint';
          renderTools();
          msg('Colour picked.');
        }
        return;
      }
      snapshot();
      if (tool === 'fill') floodFill(hit.which, hit.cx, hit.cy);
      else {
        stampCells(hit.which, hit.cx, hit.cy);
        lastHit = hit;
      }
      preview.markDecalsChanged();
      touched();
    },
    move(hit) {
      if (!hit || tool === 'fill' || tool === 'pick') return;
      if (lastHit && lastHit.which === hit.which) line(hit.which, lastHit.cx, lastHit.cy, hit.cx, hit.cy);
      else stampCells(hit.which, hit.cx, hit.cy);
      lastHit = hit;
      preview.markDecalsChanged();
    },
    up() {
      lastHit = null;
    },
  };

  function setDrawView(name) {
    preview.setView(name);
    for (const b of document.querySelectorAll('#g-views [data-view]')) b.classList.toggle('on', b.dataset.view === name);
  }

  function wireDrawing() {
    $('g-color').addEventListener('input', (e) => {
      color = e.target.value;
      if (tool === 'erase' || tool === 'pick') tool = 'paint';
      renderTools();
    });
    for (const t of document.querySelectorAll('#g-tools [data-tool]')) {
      t.addEventListener('click', () => {
        tool = t.dataset.tool;
        renderTools();
      });
    }
    for (const t of document.querySelectorAll('#g-sizes [data-size]')) {
      t.addEventListener('click', () => {
        brush = +t.dataset.size;
        renderTools();
      });
    }
    for (const b of document.querySelectorAll('#g-views [data-view]')) b.addEventListener('click', () => setDrawView(b.dataset.view));
    $('g-turn-l').addEventListener('click', () => preview.turn(-Math.PI / 12));
    $('g-turn-r').addEventListener('click', () => preview.turn(Math.PI / 12));
    $('g-zoom-in').addEventListener('click', () => preview.setZoom(preview.zoom * 0.85));
    $('g-zoom-out').addEventListener('click', () => preview.setZoom(preview.zoom / 0.85));
    $('g-undo').addEventListener('click', () => {
      const st = undo.pop();
      if (!st) return;
      decals.side.getContext('2d').putImageData(st.side, 0, 0);
      decals.top.getContext('2d').putImageData(st.top, 0, 0);
      preview.markDecalsChanged();
      touched();
    });
    $('g-clear').addEventListener('click', () => {
      if (decalIsBlank(decals.side) && decals.top && decalIsBlank(decals.top)) return;
      snapshot();
      for (const w of ['side', 'top']) decals[w].getContext('2d').clearRect(0, 0, decals[w].width, decals[w].height);
      preview.markDecalsChanged();
      touched();
    });
  }

  // ---- open / save / close ---------------------------------------------------------------

  async function open(uid) {
    userId = uid;
    $('garage').classList.remove('hidden');
    if (!preview) {
      preview = new GaragePreview($('g-canvas'));
      wireDrawing();
      $('g-flame').addEventListener('click', (e) => {
        const on = e.currentTarget.dataset.on !== '1';
        e.currentTarget.dataset.on = on ? '1' : '0';
        e.currentTarget.textContent = on ? 'BOOST FLAMES: ON' : 'BOOST FLAMES: OFF';
        preview.setBoost(on);
        e.currentTarget.blur();
      });
      $('g-close').addEventListener('click', close);
      $('g-save').addEventListener('click', save);
      $('garage').addEventListener('keydown', (e) => {
        e.stopPropagation();
        if (e.code === 'Escape') close();
      });
    }
    msg('Loading your garage...');
    preview.start();
    try {
      const fresh = api.claimTop3 ? await api.claimTop3().catch(() => []) : [];
      const [c, unl, row] = await Promise.all([api.getWallet(), api.getUnlocks(), api.getLoadout(uid)]);
      owned = new Set(unl);
      setCoins(c);
      saved = cleanLoadout(row);
      draft = { ...saved };
      decals = { side: await loadDecal(row && row.decal_side, 'side'), top: await loadDecal(row && row.decal_top, 'top') };
      undo = [];
      dirty = false;
      $('g-save').classList.remove('pulse');
      rebuildPreview();
      renderTabs();
      renderTools();
      renderBody();
      if (fresh.length) msg(`🏆 You finished in the official top 3! Unlocked: ${fresh.map((id) => itemById(id).name).join(' and ')}.`);
      else msg('Pick a part to try it on. Free parts are yours already; buy the rest with Drift Coins.');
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
    const sideUrl = decalIsBlank(decals.side) ? '' : decals.side.toDataURL('image/png');
    const topUrl = decalIsBlank(decals.top) ? '' : decals.top.toDataURL('image/png');
    if (sideUrl.length > MAX_URL || topUrl.length > MAX_URL) return msg('That drawing is too detailed to save. Clear a little and try again.', true);
    busy = true;
    msg('Saving...');
    try {
      await api.saveLoadout(final, sideUrl, topUrl);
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
  };
}
