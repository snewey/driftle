// Drift score pop-ups and a gear read-out for slide days. Purely cosmetic: nothing here touches the sim,
// the leaderboard or the saved run, so it can never change a time.

const RATINGS = [
  [900, 'PERFECT'],
  [450, 'GREAT'],
  [180, 'GOOD'],
];

export function makeDriftScore(root) {
  const style = document.createElement('style');
  style.textContent = `
  #ds-pop{position:fixed;left:50%;top:22%;transform:translateX(-50%);z-index:20;pointer-events:none;text-align:center;font:800 34px/1 system-ui,sans-serif;color:#fff;text-shadow:0 2px 0 rgba(0,0,0,.35),0 0 18px rgba(0,0,0,.25);opacity:0;white-space:nowrap}
  #ds-pop small{display:block;font:700 20px system-ui,sans-serif;margin-top:6px;color:#ffd166}
  #ds-pop.show{animation:ds-pop 1.5s ease-out forwards}
  #ds-pop.bad{color:#ff6b6b}
  @keyframes ds-pop{0%{opacity:0;transform:translateX(-50%) scale(.6)}12%{opacity:1;transform:translateX(-50%) scale(1.12)}22%{transform:translateX(-50%) scale(1)}75%{opacity:1}100%{opacity:0;transform:translateX(-50%) translateY(-26px) scale(1)}}
  #ds-live{position:fixed;left:50%;top:15%;transform:translateX(-50%);z-index:20;pointer-events:none;font:700 18px system-ui,sans-serif;color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.4);opacity:0;transition:opacity .15s}
  #ds-total{position:fixed;right:14px;top:96px;z-index:20;pointer-events:none;font:700 14px system-ui,sans-serif;color:#fff;text-shadow:0 1px 0 rgba(0,0,0,.4);opacity:.85}
  .hud-gear{margin-left:10px;padding:2px 8px;border-radius:6px;background:rgba(0,0,0,.35);font:800 18px system-ui,sans-serif;color:#fff}`;
  document.head.appendChild(style);
  const mk = (id) => {
    const d = document.createElement('div');
    d.id = id;
    root.appendChild(d);
    return d;
  };
  const pop = mk('ds-pop');
  const live = mk('ds-live');
  const total = mk('ds-total');
  let gearEl = null;
  let cur = 0; // points in the slide you are in right now
  let score = 0; // total for the lap
  let lastT = 0;
  let wasDrifting = false;
  let hold = 0; // keeps a slide "alive" for a moment so a quick flick between corners chains

  const show = (title, sub, bad) => {
    pop.className = '';
    void pop.offsetWidth; // restart the animation
    pop.innerHTML = `${title}<small>${sub}</small>`;
    pop.className = 'show' + (bad ? ' bad' : '');
  };
  const bank = () => {
    let name = null;
    for (const [min, n] of RATINGS) if (cur >= min) { name = n; break; }
    if (name) {
      score += Math.round(cur);
      show(name, `+${Math.round(cur)}`);
      total.textContent = `DRIFT ${score}`;
    }
    cur = 0;
    live.style.opacity = '0';
  };

  return {
    reset() {
      cur = 0;
      score = 0;
      hold = 0;
      wasDrifting = false;
      lastT = 0;
      pop.className = '';
      live.style.opacity = '0';
      total.textContent = '';
    },
    total() {
      return score + (cur >= 180 ? Math.round(cur) : 0);
    },
    crash() {
      if (cur > 60) show('CRASH', 'slide lost', true);
      cur = 0;
      hold = 0;
      live.style.opacity = '0';
    },
    update(car, t, racing) {
      const dt = Math.max(0, Math.min(0.1, t - lastT));
      lastT = t;
      const sp = Math.hypot(car.vx, car.vy);
      // gear from speed: six gears, shown beside the speed
      if (!gearEl) {
        const sp0 = document.getElementById('hud-speed');
        if (sp0) {
          gearEl = document.createElement('span');
          gearEl.className = 'hud-gear';
          sp0.parentElement.appendChild(gearEl);
        }
      }
      if (gearEl) gearEl.textContent = sp < 8 ? 'N' : 'G' + Math.min(6, 1 + Math.floor(sp / 130));
      if (!racing) return;
      if (car.drifting && sp > 150) {
        cur += (sp / 100) * Math.abs(Math.sin(car.beta || 0)) * dt * 100;
        hold = 0.35;
        wasDrifting = true;
        if (cur > 60) {
          live.textContent = `+${Math.round(cur)}`;
          live.style.opacity = '1';
        }
      } else if (wasDrifting) {
        hold -= dt;
        if (hold <= 0) {
          bank();
          wasDrifting = false;
        }
      }
    },
  };
}
