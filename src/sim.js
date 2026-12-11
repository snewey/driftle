// Fixed-timestep driving simulation. No DOM in here, so it can be tested in Node and,
// later, replayed on a server to sanity-check leaderboard times.

export const TICK_RATE = 120;
export const DT = 1 / TICK_RATE;
export const SAMPLE_STRIDE = 3; // one ghost sample every 3 ticks (40 per second)
export const POS_SCALE = 5; // ghost positions stored in 0.2px steps
export const ANG_SCALE = 1000;

export const PHYS = {
  maxSpeed: 780,
  accel: 560,
  brake: 520,
  reverseAccel: 360,
  reverseMax: 220,
  drag: 0.12,
  coast: 150,
  steerRate: 2.25,
  steerResponse: 6.5,
  steerFullSpeed: 160,
  highSpeedSteerLoss: 0.4,
  driftYawBonus: 1.8,
  handbrakeYaw: 1.2,
  handbrakeDrag: 0.45,
  overSlip: 0.8,
  gripNormal: 10,
  gripDrift: 5,
  gripHandbrake: 1.2,
  scrub: 0.9,
  slipDrag: 0.9,
  driftMinSpeed: 260,
  driftExitSpeed: 140,
  driftEnterSlip: 0.36,
  driftExitSlip: 0.12,
  maxCharge: 2.2,
  minCharge: 0.5,
  maxBoostTime: 1.7,
  boostSpeedMul: 1.25,
  boostAccelMul: 1.8,
  boostImpulse: 55,
  grassDrag: 2.2,
  offMapMargin: 300,
  kerb: 8,
};

// Slide days have a wall at the edge of the kerb. Hitting it bounces you back and costs speed.
const WALL_OFFSET = 14 + 6;
const CAR_HALF_W = 13; // the car's body, used so the whole car stops at the wall
const CAR_HALF_L = 26;
const WALL_BOUNCE = 0.15;
const WALL_SCRAPE = 0.004; // per tick while touching the wall (about 40% a second)
const WALL_HIT = 0.25;

// "Auto-slide" handling (from SLIDE_CUTOVER on, see track.js): no button needed. Steer hard at speed with the
// throttle down and the car breaks into a slide by itself; how deep it goes follows how hard you steer, lifting
// off the throttle makes the tyres bite again, and braking grips it up. Days before the cutover are untouched.
export const SLIDE = {
  minSpeed: 300, // below this the car just grips
  enterSteer: 0.62, // steering past this (with throttle) starts a slide
  holdSteer: 0.25, // steering below this (and little slip) ends it
  gripSlide: 2.3, // tyre grip while sliding on the throttle (normal is 10): low, so the car floats sideways
  gripLift: 6.5, // lifting the throttle: the tyres come back
  gripBrake: 10,
  maxAngle: 1.15, // slip angle (rad, about 66 degrees) asked for at full steering and full speed
  hold: 3.8, // how strongly the car settles to the asked-for angle
  yawGain: 0.5, // less plain turning while sliding: the angle does the work
  slipDrag: 1.6, // a deep slide bleeds speed: sliding wide is not free
  kick: 0.34, // the tail swings out by this much (rad) when the slide breaks
  kickTime: 0.2,
};

// Rally Run feel: looser, longer, throttle-driven slides. Easing off straightens the car.
export const SLIDE_RALLY = { ...SLIDE, minSpeed: 240, enterSteer: 0.35, gripSlide: 2.6, maxAngle: 0.62, hold: 2.4, yawGain: 1.4, slipDrag: 2.6, kick: 0.2, kickTime: 0.5, enterDelay: 0.4, liftKeep: 0.2, yawEase: 3.5, wantEase: 4.5, speedMul: 1.15, accelMul: 1.2, brakeKeep: 0.75, brakeSlide: 1.4, brake: 460, brakeRamp: 0.35, gripBrake: 3.2, steerResponse: 5, gripLoose: 4.5, preGrip: 1.9, driftScrub: 0.3, gripRecover: 4.5 };

// Rally handling (from RALLY_CUTOVER, see track.js): a grip-limited car like a dirt-rally game. Days before the
// cutover use the old handling, so past leaderboards, ghosts and replays are unchanged.
export const RALLY = {
  G: 1250, // total grip (px/s^2) on the road
  offRoadGrip: 0.6,
  rearMu: 0.65, // rear tyres grip relative to the front: below 1 the tail lets go first (oversteer)
  a: 17, // centre of gravity to the front axle
  b: 17, // and to the rear axle
  kz: 19, // how hard the car is to rotate
  hL: 0.15, // weight transfer
  B: 5, // tyre stiffness
  C: 1.3, // after the peak the tyre keeps about 85% of its grip, so a slide can be held
  maxSteer: 0.52,
  steerBuild: 2.2, // wheel angle per second while a key is held (full lock in about 0.45 s)
  steerReturn: 4.5, // and when you let go
  steerCross: 6, // and when you swing to the other side
  maxLock: 0.9, // most the front wheels can turn, counter-steer included
  steerFade: 380, // less steering lock as speed rises
  slideMinSpeed: 240,
  slideRamp: 260,
  slideAngle: 0, // slip angle (rad) the steering asks for at full lock on the throttle
  cs: 0.6, // automatic counter-steer strength for small slides
  csHigh: 2.4, // and for big ones
  csKnee: 0.6, // slide angle (rad) where it reaches the strong value
  powerSlip: 0, // how much steering on the throttle unloads the rear tyres
  slipFloor: 120,
  brake: 600, // brake force (px/s^2), much lighter than the old handling
  coast: 90,
  brakeFront: 0.7,
  handbrakeRear: 0.35,
  yawDamp: 1.6,
  axSmooth: 0.25,
  driftEnter: 0.13, // rear tyre slip (rad) that counts as a drift
  driftExit: 0.07,
  minSpeed: 100, // below this forward speed the old low-speed handling takes over (tyre maths is unreliable when crawling)
};

import { cellKey } from './scenery.js';
import { GRAVITY } from './terrain.js';

// Collisions: the car is three circles along its length, trees and buildings are circles.
const CAR_OFFSETS = [-15, 0, 15];
const CAR_RADIUS = 14.5;
const BOUNCE = 0.05; // almost no rebound, so a head-on hit stops you dead
const SCRAPE = 0.985; // speed kept per tick while rubbing along something
const SEARCH = 40; // points searched either side of the last known position

/** Nearest point on the centreline, searched near `hint` only so the car can never "jump" across the infield. */
export function locate(track, x, y, hint) {
  const { xs, ys, n } = track;
  let best = Infinity;
  let bj = hint;
  let bt = 0;
  for (let k = -SEARCH; k <= SEARCH; k++) {
    const j = (hint + k + n) % n;
    const j2 = (j + 1) % n;
    const ax = xs[j];
    const ay = ys[j];
    const bx = xs[j2] - ax;
    const by = ys[j2] - ay;
    let t = ((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    const dx = x - (ax + bx * t);
    const dy = y - (ay + by * t);
    const d = dx * dx + dy * dy;
    if (d < best) {
      best = d;
      bj = j;
      bt = t;
    }
  }
  return { j: bj, t: bt, dist: Math.sqrt(best) };
}

export class Sim {
  constructor(track, laps = 3) {
    this.track = track;
    this.slide = track.slide || false; // false, 'slide' or 'rally'
    this.laps = laps;
    this.reset();
  }

  reset() {
    const t = this.track;
    const si = t.startIdx;
    this.car = {
      x: t.xs[si],
      y: t.ys[si],
      a: t.ang[si],
      vx: 0,
      vy: 0,
      steer: 0,
      beta: 0,
      drifting: false,
      charge: 0,
      boostT: 0,
      kickT: 0,
      kickDir: 0,
      r: 0,
      ax: 0,
    };
    this.idx = si;
    this.dist = 0;
    this.lastP = si;
    this.prog = si - t.n;
    this.progMax = this.prog;
    this.tick = 0;
    this.lapsDone = 0;
    this.lapTimes = [];
    this.finished = false;
    this.finishTime = null;
    this.respawns = 0;
    this.crashes = 0;
    this.crashCool = 0;
    this.wrongWayT = 0;
    this.events = [];
    this.samples = [];
    this.inputRuns = []; // run-length encoded key presses: [mask, ticks, mask, ticks, ...]
    this.recordSample();
  }

  get time() {
    return this.tick * DT;
  }

  recordSample() {
    const c = this.car;
    const a = Math.atan2(Math.sin(c.a), Math.cos(c.a));
    this.samples.push(
      Math.round(c.x * POS_SCALE),
      Math.round(c.y * POS_SCALE),
      Math.round(a * ANG_SCALE),
      Math.round(this.progMax * POS_SCALE),
    );
  }

  /** Pushes the car out of trees and buildings and kills the speed going into them. */
  collide(c) {
    const sc = this.track.scenery;
    if (!sc) return;
    if (this.crashCool > 0) this.crashCool--;
    const cos = Math.cos(c.a);
    const sin = Math.sin(c.a);
    const S = sc.solids;
    let impact = 0;
    let touched = false;
    for (const off of CAR_OFFSETS) {
      let px = c.x + cos * off;
      let py = c.y + sin * off;
      const cx = Math.floor(px / sc.cell);
      const cy = Math.floor(py / sc.cell);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gy = cy - 1; gy <= cy + 1; gy++) {
          const list = sc.grid.get(cellKey(gx, gy));
          if (!list) continue;
          for (let q = 0; q < list.length; q++) {
            const i = list[q];
            const dx = px - S.x[i];
            const dy = py - S.y[i];
            const rr = S.r[i] + CAR_RADIUS;
            const d2 = dx * dx + dy * dy;
            if (d2 >= rr * rr) continue;
            const d = Math.sqrt(d2) || 0.001;
            const nx = dx / d;
            const ny = dy / d;
            const pen = rr - d;
            c.x += nx * pen;
            c.y += ny * pen;
            px += nx * pen;
            py += ny * pen;
            const vn = c.vx * nx + c.vy * ny;
            if (vn < 0) {
              c.vx -= (1 + BOUNCE) * vn * nx;
              c.vy -= (1 + BOUNCE) * vn * ny;
              if (-vn > impact) impact = -vn;
            }
            touched = true;
          }
        }
      }
    }
    if (!touched) return;
    c.vx *= SCRAPE;
    c.vy *= SCRAPE;
    if (impact > 40) {
      c.boostT = 0;
      c.charge = 0;
    }
    if (impact > 120) {
      c.drifting = false;
      c.steer *= 0.5;
    }
    if (impact > 60 && this.crashCool === 0) {
      this.crashes++;
      this.crashCool = 30;
      this.events.push({ type: 'crash', impact });
    }
  }

  recordInput(inp) {
    const mask = (inp.throttle ? 1 : 0) | (inp.brake ? 2 : 0) | (inp.left ? 4 : 0) | (inp.right ? 8 : 0) | (inp.handbrake ? 16 : 0);
    const r = this.inputRuns;
    const n = r.length;
    if (n && r[n - 2] === mask && r[n - 1] < 255) r[n - 1]++;
    else r.push(mask, 1);
  }

  step(inp) {
    if (this.finished) return;
    const t = this.track;
    const c = this.car;
    const P = PHYS;
    this.recordInput(inp);
    this.tick++;

    const onRoad = this.dist <= t.halfWidth + P.kerb;

    let cos;
    let sin;
    let vf;
    let vl;
    const rally = this.slide === 'tyre' && c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a) > RALLY.minSpeed;
    if (!rally) {
      c.r = 0;
      // ---- steering -------------------------------------------------------
      cos = Math.cos(c.a);
      sin = Math.sin(c.a);
      vf = c.vx * cos + c.vy * sin;
      const speed0 = Math.hypot(c.vx, c.vy);

      const target = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      c.steer += (target - c.steer) * Math.min(1, DT * (this.slide === 'rally' ? SLIDE_RALLY.steerResponse : P.steerResponse));
      const lowSpeed = Math.min(1, speed0 / P.steerFullSpeed);
      const highSpeed = 1 - P.highSpeedSteerLoss * Math.min(1, speed0 / P.maxSpeed);
      const rallyFeel = this.slide === 'rally';
      const Q = rallyFeel ? SLIDE_RALLY : SLIDE;
      const autoSlide = this.slide === 'slide' || rallyFeel;
      let yawGain = c.drifting ? (autoSlide ? Q.yawGain : P.driftYawBonus) : 1;
      if (rallyFeel) {
        // ease the turn rate between grip and slide so entering or leaving a slide never snaps the car round
        if (c.yawS === undefined) c.yawS = yawGain;
        c.yawS += (yawGain - c.yawS) * Math.min(1, DT * Q.yawEase);
        yawGain = c.yawS;
      }
      if (!autoSlide && c.steer * c.beta < 0) {
        // steering deeper into the slide: fade out the rotation so the car doesn't spin
        yawGain *= 1 - Math.min(1, Math.max(0, (Math.abs(c.beta) - P.overSlip) / 0.5)) * 0.9;
      }
      const dir = vf >= -10 ? 1 : -1;
      c.a += c.steer * P.steerRate * lowSpeed * highSpeed * yawGain * dir * DT;
      if (autoSlide && c.kickT > 0) {
        const kp = rallyFeel ? Math.sin(Math.PI * (1 - c.kickT / Q.kickTime)) * (Math.PI / 2) : 1; // bell-shaped swing in Rally feel
        c.a += c.kickDir * (Q.kick / Q.kickTime) * kp * DT;
        c.kickT = Math.max(0, c.kickT - DT);
      }
      if (autoSlide && c.drifting && !inp.handbrake && dir > 0) {
        // settle toward the slip angle the steering asks for: more lock = deeper slide, centred = straightens out
        let want = -c.steer * Q.maxAngle * (0.4 + 0.6 * Math.min(1, speed0 / P.maxSpeed));
        if (rallyFeel && inp.brake) want *= Q.brakeSlide; // brake while steering: the car slides out wider (Rally Run)
        else if (rallyFeel && !inp.throttle) want *= Q.liftKeep; // ease off the gas and the tail comes back
        if (rallyFeel) {
          // the asked-for angle changes smoothly, so lifting or turning the wheel never yanks the car to a new angle
          if (c.wantS === undefined) c.wantS = c.beta;
          c.wantS += (want - c.wantS) * Math.min(1, DT * Q.wantEase);
          want = c.wantS;
        }
        c.a += Q.hold * (c.beta - want) * DT;
      }
      if (inp.handbrake && speed0 > 150) c.a += c.steer * P.handbrakeYaw * DT;

      // ---- velocity in the car's new frame -------------------------------
      cos = Math.cos(c.a);
      sin = Math.sin(c.a);
      vf = c.vx * cos + c.vy * sin;
      vl = -c.vx * sin + c.vy * cos;
      const sp = Math.hypot(vf, vl);
      const beta = vf >= 0 && sp > 30 ? Math.atan2(vl, vf) : 0;
      const slip = Math.abs(beta);
      c.beta = beta;

      // ---- drift state and boost -----------------------------------------
      const wasDrifting = c.drifting;
      // breaks into a slide on the throttle, or by lifting off mid-corner (the tail comes round either way)
      // Rally feel: the car turns on its tyres first and only lets go after the wheel has been held over for a moment
      if (rallyFeel) c.enterT = sp > Q.minSpeed && Math.abs(c.steer) > Q.enterSteer ? (c.enterT || 0) + DT : 0;
      const kick = autoSlide && (rallyFeel || !inp.brake) && sp > Q.minSpeed && Math.abs(c.steer) > Q.enterSteer && (!rallyFeel || c.enterT >= Q.enterDelay || (inp.brake && Math.abs(c.steer) > Q.enterSteer)); // braking while steering throws the tail out at once
      if (!c.drifting) {
        if (
          sp > P.driftMinSpeed &&
          (slip > P.driftEnterSlip || kick || (inp.handbrake && Math.abs(c.steer) > 0.3))
        ) {
          c.drifting = true;
          if (autoSlide && Math.abs(c.steer) > 0.3) {
            c.kickT = Q.kickTime; // the tail swings out
            c.kickDir = c.steer > 0 ? 1 : -1;
          }
        }
      } else if (autoSlide) {
        if (sp < P.driftExitSpeed || (slip < P.driftExitSlip && Math.abs(c.steer) < Q.holdSteer && !inp.handbrake)) c.drifting = false;
      } else if (sp < P.driftExitSpeed || (slip < P.driftExitSlip && !inp.handbrake)) {
        c.drifting = false;
      }
      if (wasDrifting && !c.drifting) {
        if (!this.slide && c.charge >= P.minCharge && onRoad) {
          c.boostT = Math.min(P.maxBoostTime, 0.5 + c.charge * 0.55);
          vf += P.boostImpulse * Math.min(1, c.charge / P.maxCharge);
          this.events.push({ type: 'boost', power: c.charge });
        }
        c.charge = 0;
      }
      if (c.drifting && onRoad && !this.slide) {
        c.charge = Math.min(P.maxCharge, c.charge + DT * (0.5 + slip * 1.5));
      }

      // ---- slopes: downhill pulls the car forward, uphill holds it back (hilly days only) ----
      if (t.terrain) vf -= GRAVITY * t.terrain.grade[this.idx] * Math.cos(c.a - t.ang[this.idx]) * DT;

      // ---- engine, brakes, drag ------------------------------------------
      const boosting = c.boostT > 0;
      const maxV = P.maxSpeed * (boosting ? P.boostSpeedMul : 1) * (rallyFeel ? Q.speedMul : 1);
      if (inp.throttle && !inp.brake) {
        c.brakeP = 0;
        const k = Math.max(0, 1 - Math.max(vf, 0) / maxV);
        vf += P.accel * (boosting ? P.boostAccelMul : 1) * (rallyFeel ? Q.accelMul : 1) * k * DT;
      } else if (inp.brake) {
        // rally feel: a progressive, lighter brake (it builds up over a moment instead of slamming on)
        let bk = P.brake;
        if (rallyFeel) {
          c.brakeP = Math.min(1, (c.brakeP || 0) + DT / Q.brakeRamp);
          bk = Q.brake * (0.35 + 0.65 * c.brakeP);
        }
        if (vf > 15) vf = Math.max(0, vf - bk * DT);
        else vf = Math.max(-P.reverseMax, vf - P.reverseAccel * DT);
      } else {
        c.brakeP = 0;
        const co = P.coast * DT;
        vf = Math.abs(vf) <= co ? 0 : vf - Math.sign(vf) * co;
      }
      vf -= vf * P.drag * DT;
      if (inp.handbrake) vf -= vf * P.handbrakeDrag * DT;
      if (!c.drifting && !inp.handbrake) {
        // cornering without drifting scrubs speed: sliding is the fast way round
        vf -= Math.max(vf, 0) * Math.abs(c.steer) * Math.min(1, speed0 / P.maxSpeed) * P.scrub * DT;
      } else if (rallyFeel && c.drifting && !inp.brake) {
        // Rally Run feel: a slide costs real speed (about 40% over a one-second slide) and the car gets it back on the straight
        vf -= Math.max(vf, 0) * Q.driftScrub * DT;
      }

      // ---- tyre grip: rotate the velocity toward where the car is pointing ----
      let grip = c.drifting ? P.gripDrift : P.gripNormal;
      if (autoSlide && c.drifting) grip = inp.brake ? Q.gripBrake : inp.throttle ? Q.gripSlide : Q.gripLift;
      if (inp.handbrake) grip = P.gripHandbrake;
      // Rally feel: the tyres start to give a little while the wheel is held over, before the slide proper begins
      if (rallyFeel && !c.drifting && c.enterT > 0) grip += (Q.gripSlide * Q.preGrip - grip) * Math.min(1, c.enterT / Q.enterDelay);
      if (rallyFeel) {
        // ease the tyres between grip and slide instead of snapping: no jolt when a slide starts or ends
        if (c.gripS === undefined) c.gripS = grip;
        c.gripS += (grip - c.gripS) * Math.min(1, DT * (grip > c.gripS ? Q.gripRecover : Q.gripLoose));
        grip = c.gripS;
      }
      if (vf >= 0 && Math.hypot(vf, vl) > 30) {
        const b = Math.atan2(vl, vf);
        const s = Math.hypot(vf, vl);
        const b2 = b * Math.exp(-grip * DT);
        const s2 = s * (1 - (autoSlide ? Q.slipDrag * (rallyFeel && inp.brake ? 0.35 : 1) : P.slipDrag) * Math.sin(b) * Math.sin(b) * DT);
        vf = s2 * Math.cos(b2);
        vl = s2 * Math.sin(b2);
      } else {
        vl *= Math.exp(-grip * DT);
      }

    } else {
      // ---- rally handling: a grip-limited car (front and rear tyres, weight transfer, rear drive). There is no
      // separate "drift" state: the tail goes when the rear tyres run out of grip, and you catch it with the steering.
      const R = RALLY;
      const target = (inp.right ? 1 : 0) - (inp.left ? 1 : 0);
      // analog steering from the keys: holding a key winds the wheel on gradually (a tap is a small correction),
      // letting go brings it back to centre, and the opposite key swings it across quickly
      if (target === 0) c.steer += Math.sign(-c.steer) * Math.min(Math.abs(c.steer), R.steerReturn * DT);
      else if (target * c.steer < 0) c.steer += target * R.steerCross * DT;
      else c.steer += target * R.steerBuild * DT;
      c.steer = Math.max(-1, Math.min(1, c.steer));
      cos = Math.cos(c.a);
      sin = Math.sin(c.a);
      vf = c.vx * cos + c.vy * sin;
      vl = -c.vx * sin + c.vy * cos;
      const v = Math.hypot(vf, vl);
      const vfe = Math.max(vf, R.slipFloor);
      const mu = onRoad ? 1 : R.offRoadGrip;
      // front wheel angle: speed sensitive, and the front wheels help point along the way you are travelling
      const dmax = R.maxSteer / (1 + (v / R.steerFade) * (v / R.steerFade));
      let delta = c.steer * dmax;
      const frontDir = Math.atan2(vl + R.a * c.r, vfe);
      // power slide: with the throttle down and steering on, the rear lets go and the car aims for a slide angle that
      // follows the steering; the front wheels counter-steer by themselves to hold it (keys can't do fine counter-steer)
      const powerOn = inp.throttle && !inp.brake && v > R.slideMinSpeed;
      const sf = powerOn ? Math.min(1, (v - R.slideMinSpeed) / R.slideRamp) : 0;
      const want = -c.steer * R.slideAngle * sf;
      const bv = Math.atan2(vl, vfe);
      // counter-steer: gentle while the slide is small (so the tail can swing), strong once it gets big (so it can't spin)
      const kk = Math.min(1, (bv * bv) / (R.csKnee * R.csKnee));
      delta += (R.cs + (R.csHigh - R.cs) * kk) * (bv - want);
      delta = Math.max(-R.maxLock, Math.min(R.maxLock, delta));
      const alphaF = frontDir - delta;
      const alphaR = Math.atan2(vl - R.b * c.r, vfe);
      // tyre loads: acceleration loads the rear, braking loads the front
      const L2 = R.a + R.b;
      const n0f = (R.G * R.b) / L2;
      const n0r = (R.G * R.a) / L2;
      const nf = Math.max(0.3 * n0f, n0f - R.hL * c.ax) * mu;
      const nr = Math.max(0.3 * n0r, n0r + R.hL * c.ax) * mu * R.rearMu * (1 - R.powerSlip * Math.abs(c.steer) * sf);
      // longitudinal forces: engine on the rear axle, brakes on both
      const boosting = c.boostT > 0;
      const maxV = P.maxSpeed * (boosting ? P.boostSpeedMul : 1);
      let fxr = 0;
      let fxf = 0;
      if (inp.throttle && !inp.brake) fxr = P.accel * (boosting ? P.boostAccelMul : 1) * Math.max(0, 1 - Math.max(vf, 0) / maxV);
      else if (inp.brake) {
        fxf = -R.brake * R.brakeFront;
        fxr = -R.brake * (1 - R.brakeFront);
      } else fxr = -R.coast;
      if (inp.handbrake) fxr -= vf * P.handbrakeDrag * 4;
      const capF = nf;
      const capR = nr * (inp.handbrake ? 1 : 1);
      fxf = Math.max(-capF, Math.min(capF, fxf));
      fxr = Math.max(-capR, Math.min(capR, fxr));
      const fyMaxF = Math.sqrt(Math.max(0, capF * capF - fxf * fxf));
      let fyMaxR = Math.sqrt(Math.max(0, capR * capR - fxr * fxr));
      if (inp.handbrake) fyMaxR *= R.handbrakeRear;
      const curve = (al) => Math.sin(R.C * Math.atan(R.B * al));
      const fyf = -fyMaxF * curve(alphaF);
      const fyr = -fyMaxR * curve(alphaR);
      const cd = Math.cos(delta);
      const sd = Math.sin(delta);
      const vf0 = vf;
      vf += (fxr + fxf * cd - fyf * sd + c.r * vl) * DT;
      vl += (fyf * cd + fxf * sd + fyr - c.r * vf0) * DT;
      c.r += ((R.a * (fyf * cd + fxf * sd) - R.b * fyr) / (R.kz * R.kz) - R.yawDamp * c.r) * DT;
      c.a += c.r * DT;
      vf -= vf * P.drag * DT;
      c.ax += ((vf - vf0) / DT - c.ax) * R.axSmooth;
      cos = Math.cos(c.a);
      sin = Math.sin(c.a);
      const sp = Math.hypot(vf, vl);
      const beta = vf >= 0 && sp > 30 ? Math.atan2(vl, vf) : 0;
      const slip = Math.abs(beta);
      c.beta = beta;
      // drift flag (for smoke, skid marks, boost charge): the rear is properly sliding
      const wasDrifting = c.drifting;
      if (!c.drifting) {
        if (sp > P.driftMinSpeed && (Math.abs(alphaR) > R.driftEnter || (inp.handbrake && Math.abs(c.steer) > 0.3))) c.drifting = true;
      } else if (sp < P.driftExitSpeed || (Math.abs(alphaR) < R.driftExit && !inp.handbrake)) {
        c.drifting = false;
      }
      if (wasDrifting && !c.drifting) {
        c.charge = 0; // no drift boost in the slide handling
      }
      if (c.drifting && onRoad && !this.slide) c.charge = Math.min(P.maxCharge, c.charge + DT * (0.5 + slip * 1.5));
      if (t.terrain) vf -= GRAVITY * t.terrain.grade[this.idx] * Math.cos(c.a - t.ang[this.idx]) * DT;
    }
    // ---- grass ----------------------------------------------------------
    if (!onRoad) {
      const g = Math.exp(-P.grassDrag * DT);
      vf *= g;
      vl *= g;
      c.charge = 0;
      c.boostT = Math.max(0, c.boostT - 2 * DT);
    }
    if (c.boostT > 0) c.boostT = Math.max(0, c.boostT - DT);

    // ---- integrate ------------------------------------------------------
    c.vx = vf * cos - vl * sin;
    c.vy = vf * sin + vl * cos;
    c.x += c.vx * DT;
    c.y += c.vy * DT;
    this.collide(c);

    // ---- where are we on the track? ------------------------------------
    const loc = locate(t, c.x, c.y, this.idx);
    if (loc.dist > t.halfWidth + P.offMapMargin) {
      const j = loc.j;
      c.x = t.xs[j];
      c.y = t.ys[j];
      c.a = t.ang[j];
      c.vx = 0;
      c.vy = 0;
      c.steer = 0;
      c.beta = 0;
      c.r = 0;
      c.ax = 0;
      c.drifting = false;
      c.kickT = 0;
      c.charge = 0;
      c.boostT = 0;
      this.idx = j;
      this.dist = 0;
      this.lastP = j;
      this.respawns++;
      this.events.push({ type: 'respawn' });
      return;
    }
    // the car is a box, not a point: how far its nearest corner reaches towards the wall depends on how it is angled to the road
    const rel = c.a - t.ang[loc.j];
    const reach = CAR_HALF_W * Math.abs(Math.cos(rel)) + CAR_HALF_L * Math.abs(Math.sin(rel));
    if (this.slide && loc.dist + reach > t.halfWidth + WALL_OFFSET) {
      // wall: push the car back inside, bounce a little and scrub speed
      const j = loc.j;
      const j2 = (j + 1) % t.n;
      const px = t.xs[j] + (t.xs[j2] - t.xs[j]) * loc.t;
      const py = t.ys[j] + (t.ys[j2] - t.ys[j]) * loc.t;
      const nx = (c.x - px) / loc.dist;
      const ny = (c.y - py) / loc.dist;
      const lim = t.halfWidth + WALL_OFFSET - reach;
      c.x = px + nx * lim;
      c.y = py + ny * lim;
      const vn = c.vx * nx + c.vy * ny;
      const sp0 = Math.hypot(c.vx, c.vy);
      if (vn > 0) {
        c.vx -= (1 + WALL_BOUNCE) * vn * nx;
        c.vy -= (1 + WALL_BOUNCE) * vn * ny;
      }
      // scraping along the wall bleeds speed too, harder for a bigger hit
      const hit = Math.min(1, Math.max(0, vn) / 400);
      const keep = 1 - (WALL_SCRAPE + WALL_HIT * hit);
      c.vx *= keep;
      c.vy *= keep;
      c.charge = 0;
      if (sp0 > 120 && this.tick - (this.lastWall || -999) > 30) this.events.push({ type: 'crash', impact: Math.max(0, vn) });
      this.lastWall = this.tick;
      loc.dist = Math.max(0, lim);
    }
    this.idx = loc.j;
    this.dist = loc.dist;
    const p = loc.j + loc.t;
    let d = p - this.lastP;
    if (d > t.n / 2) d -= t.n;
    else if (d < -t.n / 2) d += t.n;
    this.lastP = p;
    const prevProg = this.prog;
    this.prog += d;
    if (this.prog > this.progMax) this.progMax = this.prog;

    // wrong way detection (for the HUD only)
    const tx = Math.cos(t.ang[this.idx]);
    const ty = Math.sin(t.ang[this.idx]);
    if (c.vx * tx + c.vy * ty < -60) this.wrongWayT += DT;
    else this.wrongWayT = 0;

    // ---- laps and finish ------------------------------------------------
    const done = Math.floor(this.prog / t.n);
    while (done > this.lapsDone && !this.finished) {
      this.lapsDone++;
      const goal = this.lapsDone * t.n;
      let frac = (goal - prevProg) / (this.prog - prevProg);
      frac = Math.min(1, Math.max(0, frac));
      const tm = (this.tick - 1 + frac) * DT;
      this.lapTimes.push(tm);
      this.events.push({ type: 'lap', lap: this.lapsDone, time: tm });
      if (this.lapsDone >= this.laps) {
        this.finished = true;
        this.finishTime = tm;
        this.events.push({ type: 'finish', time: tm });
      }
    }

    if (this.tick % SAMPLE_STRIDE === 0 || this.finished) this.recordSample();
  }
}
