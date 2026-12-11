// Small retention / growth extras: day streak, first-run hint, share card. Browser-only (localStorage), nothing here
// touches the sim, the saved run or any online service.

const STREAK_KEY = 'driftle:v1:streak';
const HINT_KEY = 'driftle:v1:hint-seen';

const prevDay = (k) => new Date(Date.parse(k + 'T00:00:00Z') - 864e5).toISOString().slice(0, 10);

function readStreak() {
  try {
    const v = JSON.parse(localStorage.getItem(STREAK_KEY) || 'null');
    if (v && typeof v.last === 'string' && v.count > 0) return v;
  } catch { /* private window */ }
  return { last: '', count: 0 };
}

/** Streak as it stands today (a missed day resets it to 0 for display, but it is kept until you next finish). */
export function currentStreak(todayKey) {
  const s = readStreak();
  return s.last === todayKey || s.last === prevDay(todayKey) ? s.count : 0;
}

/** Call once when a real (posted, not practice/test) run finishes. Returns the new streak length. */
export function recordFinish(dayKey) {
  const s = readStreak();
  let count = s.count;
  if (s.last === dayKey) return count;
  count = s.last === prevDay(dayKey) ? s.count + 1 : 1;
  try {
    localStorage.setItem(STREAK_KEY, JSON.stringify({ last: dayKey, count }));
  } catch { /* ignore */ }
  return count;
}

export function streakText(n) {
  return n > 0 ? `DAY ${n} IN A ROW` : '';
}

// ---- first-run hint ------------------------------------------------------
export function hintSeen() {
  try {
    return localStorage.getItem(HINT_KEY) === '1';
  } catch {
    return true; // can't remember it, so don't nag every time
  }
}
export function markHintSeen() {
  try {
    localStorage.setItem(HINT_KEY, '1');
  } catch { /* ignore */ }
}

// ---- share card (1080x1920, Instagram Story size) ------------------------
export async function makeShareCard({ timeText, rankText, driftText, dateText, trackName, mapCanvas, streakText: st }) {
  const W = 1080;
  const H = 1920;
  const cv = document.createElement('canvas');
  cv.width = W;
  cv.height = H;
  const g = cv.getContext('2d');
  const font = "'Arial Narrow','Roboto Condensed','Helvetica Neue',Arial,sans-serif";
  const sky = g.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#f4b995');
  sky.addColorStop(0.55, '#d9774a');
  sky.addColorStop(1, '#6b2f20');
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  // low-poly style ridges
  g.fillStyle = 'rgba(80,28,16,.35)';
  g.beginPath();
  g.moveTo(0, 1500);
  [[140, 1380], [300, 1450], [470, 1300], [640, 1420], [820, 1330], [1000, 1440], [1080, 1390], [1080, H], [0, H]].forEach(([x, y]) => g.lineTo(x, y));
  g.fill();
  // wordmark
  g.textAlign = 'center';
  g.font = `italic 900 150px ${font}`;
  g.textAlign = 'left';
  const w1 = g.measureText('DRIFT').width;
  const w2 = g.measureText('LE').width;
  const wx = (W - w1 - w2) / 2;
  g.fillStyle = '#fff';
  g.fillText('DRIFT', wx, 250);
  g.fillStyle = '#ff4f7a';
  g.fillText('LE', wx + w1, 250);
  g.textAlign = 'center';
  // paper card
  const x0 = 90;
  const y0 = 340;
  const cw = W - 180;
  const ch = 1060;
  g.save();
  g.shadowColor = 'rgba(0,0,0,.4)';
  g.shadowBlur = 40;
  g.shadowOffsetY = 18;
  g.fillStyle = '#f1ebe1';
  g.beginPath();
  g.moveTo(x0, y0 + 14);
  g.lineTo(x0 + 22, y0);
  g.lineTo(x0 + cw, y0 + 10);
  g.lineTo(x0 + cw - 8, y0 + ch);
  g.lineTo(x0 + 10, y0 + ch - 14);
  g.closePath();
  g.fill();
  g.restore();
  g.fillStyle = '#e5352b';
  g.font = `900 38px ${font}`;
  g.fillText('M Y   R E S U L T', W / 2, y0 + 90);
  g.fillStyle = '#15110e';
  g.font = `900 170px ${font}`;
  g.fillText(timeText, W / 2, y0 + 270);
  g.font = `800 42px ${font}`;
  g.fillStyle = '#15110e';
  g.fillText(`${trackName.toUpperCase()}  ·  ${dateText}`, W / 2, y0 + 345);
  if (st) {
    g.fillStyle = '#e5352b';
    g.font = `900 36px ${font}`;
    g.fillText(st, W / 2, y0 + 400);
  }
  // map
  if (mapCanvas) {
    const mw = 540;
    const mh = Math.round((mw * mapCanvas.height) / mapCanvas.width);
    g.fillStyle = '#e6dccd';
    g.fillRect(W / 2 - mw / 2 - 12, y0 + 430, mw + 24, mh + 24);
    g.strokeStyle = '#15110e';
    g.lineWidth = 5;
    g.strokeRect(W / 2 - mw / 2 - 12, y0 + 430, mw + 24, mh + 24);
    g.drawImage(mapCanvas, W / 2 - mw / 2, y0 + 442, mw, mh);
  }
  // stats row
  const sy = y0 + ch - 120;
  g.strokeStyle = '#15110e';
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(x0 + 60, sy - 70);
  g.lineTo(x0 + cw - 60, sy - 70);
  g.stroke();
  [['RANK', rankText, W / 2 - 230], ['BEST DRIFT', driftText, W / 2 + 230]].forEach(([k, v, x]) => {
    g.fillStyle = '#15110e';
    g.globalAlpha = 0.6;
    g.font = `800 30px ${font}`;
    g.fillText(k, x, sy - 15);
    g.globalAlpha = 1;
    g.font = `900 78px ${font}`;
    g.fillText(v, x, sy + 70);
  });
  // call to action
  g.fillStyle = '#fff';
  g.font = `900 70px ${font}`;
  g.fillText('CAN YOU BEAT IT?', W / 2, 1560);
  g.font = `800 54px ${font}`;
  g.fillText('driftle.vercel.app', W / 2, 1650);
  g.fillStyle = 'rgba(255,255,255,.85)';
  g.font = `800 42px ${font}`;
  g.fillText('@playdriftle', W / 2, 1725);
  return new Promise((res) => cv.toBlob((b) => res(b), 'image/png'));
}

export async function shareBlob(blob, filename, text) {
  const file = new File([blob], filename, { type: 'image/png' });
  try {
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      await navigator.share({ files: [file], text });
      return 'shared';
    }
  } catch (err) {
    if (err && err.name === 'AbortError') return 'cancelled';
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return 'downloaded';
}
