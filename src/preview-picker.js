// Preview build only (VITE_PREVIEW=1): a tiny bar for hopping between upcoming test days. Not in the live game.
import { dayConfig } from './biomes.js';
import { generateTrack } from './track.js';

export function mountPicker(current) {
  const days = [];
  for (let i = 4; i <= 24 && days.length < 8; i++) {
    const key = `2026-12-${String(i).padStart(2, '0')}`;
    const cfg = dayConfig(key);
    if (!['forest', 'desert', 'snow'].includes(cfg.biome)) continue;
    days.push({ key, label: `${cfg.biome[0].toUpperCase()}${cfg.biome.slice(1)}${cfg.size > 1.4 ? ' (big)' : ''}` });
  }
  const bar = document.createElement('div');
  bar.style.cssText = 'position:fixed;left:50%;top:6px;transform:translateX(-50%);z-index:99;display:flex;gap:6px;flex-wrap:wrap;justify-content:center;max-width:96vw;font:600 11px system-ui,sans-serif;pointer-events:auto';
  const tag = document.createElement('span');
  tag.textContent = 'HILLS PREVIEW';
  tag.style.cssText = 'color:#ffd23b;padding:5px 4px';
  bar.append(tag);
  for (const d of days) {
    const b = document.createElement('button');
    b.textContent = `${d.key.slice(5)} ${d.label}`;
    b.style.cssText = `background:${d.key === current ? '#ff3d71' : 'rgba(10,12,20,.75)'};color:#fff;border:1px solid rgba(255,255,255,.25);border-radius:12px;padding:4px 9px;cursor:pointer`;
    b.addEventListener('click', () => (location.search = `?day=${d.key}`));
    bar.append(b);
  }
  document.body.append(bar);
}
