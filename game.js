'use strict';

// ================================================================
//  NOVA SWARM — a retro fixed shooter in the spirit of Galaga
// ================================================================

const W = 480, H = 640;
const cvs = document.getElementById('c');
const ctx = cvs.getContext('2d');
ctx.imageSmoothingEnabled = false;

const TAU = Math.PI * 2;
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const angDiff = (t, a) => ((t - a + Math.PI * 3) % TAU) - Math.PI;

function bez(p0, p1, p2, p3, t) {
  const u = 1 - t;
  return {
    x: u*u*u*p0.x + 3*u*u*t*p1.x + 3*u*t*t*p2.x + t*t*t*p3.x,
    y: u*u*u*p0.y + 3*u*u*t*p1.y + 3*u*t*t*p2.y + t*t*t*p3.y,
  };
}

// ---------------- input ----------------
const keys = {};
window.addEventListener('keydown', e => {
  if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown',' '].includes(e.key)) e.preventDefault();
  keys[e.key] = true;
  onKey(e.key);
});
window.addEventListener('keyup', e => { keys[e.key] = false; });
window.addEventListener('blur', () => { if (G.mode === 'play') G.paused = true; });

// ---------------- audio ----------------
let actx = null;
function ac() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  if (!actx) actx = new AC();
  if (actx.state === 'suspended') actx.resume();
  return actx;
}
function tone(f0, f1, dur, type = 'square', vol = 0.12, delay = 0) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + delay;
  const o = a.createOscillator(), g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(Math.max(f0, 1), t);
  o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t); o.stop(t + dur + 0.05);
}
function noiseBurst(dur = 0.3, vol = 0.2, cut = 1000) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime;
  const len = Math.floor(a.sampleRate * dur);
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource(); src.buffer = buf;
  const f = a.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut;
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f); f.connect(g); g.connect(a.destination);
  src.start();
}
const sfx = {
  shoot()  { tone(950, 220, 0.11, 'square', 0.09); },
  hit()    { tone(620, 140, 0.16, 'sawtooth', 0.11); noiseBurst(0.14, 0.08, 2400); },
  clink()  { tone(1400, 900, 0.08, 'square', 0.08); },
  boom()   { noiseBurst(0.45, 0.22, 900); tone(200, 35, 0.45, 'triangle', 0.18); },
  bigBoom(){ noiseBurst(0.8, 0.3, 600); tone(160, 28, 0.8, 'triangle', 0.22); tone(90, 20, 0.9, 'sawtooth', 0.1); },
  dive()   { tone(1500, 500, 0.45, 'sine', 0.05); tone(1480, 520, 0.45, 'sine', 0.04, 0.04); },
  extra()  { [880, 1109, 1319, 1760].forEach((f, i) => tone(f, f, 0.13, 'square', 0.1, i * 0.1)); },
  jingle() { [523, 659, 784, 1047, 784, 1319].forEach((f, i) => tone(f, f, 0.11, 'square', 0.09, i * 0.1)); },
  over()   { [523, 494, 440, 392, 330, 262].forEach((f, i) => tone(f, f, 0.18, 'triangle', 0.1, i * 0.15)); },
};
function play(name) { if (G.muted) return; try { sfx[name](); } catch (e) {} }

// ---------------- pixel sprites ----------------
function mirror(rows) { return rows.map(r => r + [...r].reverse().join('')); }
function makeSprite(rows, pal, px = 3) {
  const c = document.createElement('canvas');
  c.width = rows[0].length * px; c.height = rows.length * px;
  const g = c.getContext('2d');
  rows.forEach((row, y) => [...row].forEach((ch, x) => {
    if (pal[ch]) { g.fillStyle = pal[ch]; g.fillRect(x * px, y * px, px, px); }
  }));
  return c;
}

const PLAYER_ROWS = mirror([
  '......1',
  '......1',
  '.....11',
  '.....13',
  '..2..13',
  '..2..11',
  '..2.111',
  '..22111',
  '.221111',
  '2211111',
  '1111111',
  '11..111',
  '.1...11',
  '.....1.',
]);
const BEE_A = mirror([
  '2.....',
  '.2....',
  '..211.',
  '.21111',
  '211311',
  '211311',
  '.21111',
  '..211.',
  '.2....',
  '2.....',
]);
const BEE_B = mirror([
  '......',
  '..2...',
  '..211.',
  '..2111',
  '.21311',
  '.21311',
  '..2111',
  '..211.',
  '..2...',
  '......',
]);
const FLY_A = mirror([
  '1.....',
  '.1....',
  '..122.',
  '.12222',
  '112322',
  '112322',
  '.12222',
  '..122.',
  '.1....',
  '1.....',
]);
const FLY_B = mirror([
  '......',
  '..1...',
  '..122.',
  '..1222',
  '.12322',
  '.12322',
  '..1222',
  '..122.',
  '..1...',
  '......',
]);
const BOSS_A = mirror([
  '1.......',
  '.1......',
  '.11.....',
  '..11..22',
  '..111222',
  '.1112222',
  '11122332',
  '11122332',
  '.1112222',
  '..111222',
  '..11..22',
  '.11.....',
]);
const BOSS_B = mirror([
  '........',
  '..1.....',
  '..11....',
  '...11.22',
  '..111222',
  '..112222',
  '.1122332',
  '.1122332',
  '..112222',
  '..111222',
  '...11.22',
  '..11....',
]);

const SPR = {
  player: makeSprite(PLAYER_ROWS, { 1: '#e8f0ff', 2: '#ff3b30', 3: '#36c5ff' }),
  bee:  [BEE_A, BEE_B].map(r => makeSprite(r, { 1: '#ffd23f', 2: '#4f7cff', 3: '#ff3b30' })),
  fly:  [FLY_A, FLY_B].map(r => makeSprite(r, { 1: '#ff4f6d', 2: '#f5f6ff', 3: '#3b6cff' })),
  boss: [BOSS_A, BOSS_B].map(r => makeSprite(r, { 1: '#41d97e', 2: '#7d6cff', 3: '#ffd23f' })),
  boss2:[BOSS_A, BOSS_B].map(r => makeSprite(r, { 1: '#b06cff', 2: '#4f9cff', 3: '#ffd23f' })),
};

const TYPES = {
  bee:  { score: 50,  dive: 100, r: 14, hp: 1, colors: ['#ffd23f', '#4f7cff', '#fff'] },
  fly:  { score: 80,  dive: 160, r: 14, hp: 1, colors: ['#ff4f6d', '#f5f6ff', '#3b6cff'] },
  boss: { score: 150, dive: 400, r: 18, hp: 2, colors: ['#41d97e', '#b06cff', '#fff'] },
};

// ---------------- starfield ----------------
const STAR_COLORS = ['#9fb4ff', '#ffd9a0', '#a0ffd9', '#ffffff', '#ff9fd0', '#7d8cff'];
const stars = Array.from({ length: 110 }, () => ({
  x: Math.random() * W, y: Math.random() * H,
  s: rnd(0.35, 1.8), tw: Math.random() * TAU,
  c: STAR_COLORS[Math.floor(Math.random() * STAR_COLORS.length)],
}));

// ---------------- game state ----------------
const G = {
  mode: 'title',          // title | play | over
  paused: false, muted: false,
  time: 0, phase: 'intro', phaseT: 0,
  score: 0, hi: +(localStorage.getItem('novaSwarmHi') || 20000),
  lives: 3, stage: 1, nextLife: 20000,
  shots: 0, hits: 0,
  player: { x: W / 2, y: H - 58, r: 11, alive: true, cd: 0, inv: 0, respawn: 0 },
  enemies: [], pb: [], eb: [], parts: [], pops: [],
  sway: 0, breathe: 1, diveT: 2.5, shake: 0, overT: 0,
};

function makeEnemy(type, row, col, group, idx) {
  return {
    type, row, col, group, idx,
    hp: TYPES[type].hp, r: TYPES[type].r,
    state: 'wait', delay: group * 1.5 + idx * 0.14 + 0.6,
    t: 0, x: -100, y: -100, px: -100, py: -100, ang: 0,
    p0: null, p1: null, p2: null, path: null, fired: 0,
  };
}

function spawnStage() {
  G.enemies = []; G.pb = []; G.eb = [];
  G.phase = 'intro'; G.phaseT = 0; G.diveT = 2.5;
  const add = (type, row, cols) =>
    cols.forEach((c, i) => G.enemies.push(makeEnemy(type, row, c, row, i)));
  add('boss', 0, [2, 3, 4, 5]);
  add('fly', 1, [0, 1, 2, 3, 4, 5, 6, 7]);
  add('fly', 2, [0, 1, 2, 3, 4, 5, 6, 7]);
  add('bee', 3, [0, 1, 2, 3, 4, 5, 6, 7]);
  add('bee', 4, [0, 1, 2, 3, 4, 5, 6, 7]);
}

function startGame() {
  G.mode = 'play'; G.score = 0; G.lives = 3; G.stage = 1;
  G.shots = 0; G.hits = 0; G.nextLife = 20000;
  G.player.alive = true; G.player.x = W / 2; G.player.inv = 0; G.player.cd = 0;
  G.parts = []; G.pops = []; G.paused = false;
  spawnStage();
  play('jingle');
}

function slotPos(e) {
  return {
    x: W / 2 + (e.col - 3.5) * 44 * G.breathe + G.sway,
    y: 88 + e.row * 42 * G.breathe,
  };
}

function startEntry(e) {
  const side = e.group % 2 === 0 ? -1 : 1;
  e.p0 = { x: W / 2 + side * (W / 2 + 50), y: H * 0.55 + e.idx * 5 };
  e.p1 = { x: W / 2 - side * W * 0.55, y: H * 0.95 };
  e.p2 = { x: W / 2 + side * W * 0.5, y: H * 0.1 };
  e.x = e.p0.x; e.y = e.p0.y;
  e.state = 'enter'; e.t = 0;
}

function startDive(e) {
  const p = G.player;
  const dir = e.x < W / 2 ? 1 : -1;
  e.path = [
    { x: e.x, y: e.y },
    { x: e.x + dir * 150, y: e.y - 100 },
    { x: p.x - dir * 90, y: H * 0.55 },
    { x: clamp(p.x + rnd(-70, 70), 30, W - 30), y: H + 60 },
  ];
  e.state = 'dive'; e.t = 0; e.fired = 0;
}

// ---------------- fx ----------------
function explosion(x, y, colors, n = 22, spd = 170) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * TAU, v = rnd(0.2, 1) * spd;
    G.parts.push({
      x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      life: rnd(0.3, 0.75), max: 0.75,
      c: colors[Math.floor(Math.random() * colors.length)],
      s: rnd(2, 5),
    });
  }
}
function popup(x, y, text, c = '#36c5ff') {
  G.pops.push({ x, y, text, c, life: 0.9 });
}

function addScore(n) {
  G.score += n;
  if (G.score > G.hi) { G.hi = G.score; localStorage.setItem('novaSwarmHi', G.hi); }
  if (G.score >= G.nextLife) {
    G.lives++; G.nextLife += 60000;
    popup(G.player.x, G.player.y - 30, '1UP!', '#ff3b30');
    play('extra');
  }
}

function killPlayer() {
  const p = G.player;
  p.alive = false; p.respawn = 2.2;
  G.lives--; G.shake = 0.45;
  explosion(p.x, p.y, ['#fff', '#ff3b30', '#ffd23f', '#36c5ff'], 46, 240);
  play('bigBoom');
  if (G.lives <= 0) {
    G.mode = 'over'; G.overT = 0;
    play('over');
  }
}

function killEnemy(e, i) {
  const T = TYPES[e.type];
  const diving = e.state !== 'form';
  const pts = diving ? T.dive : T.score;
  addScore(pts);
  if (diving && pts >= 100) popup(e.x, e.y, '' + pts);
  explosion(e.x, e.y, T.colors, e.type === 'boss' ? 34 : 22);
  play('boom');
  G.enemies.splice(i, 1);
}

// ---------------- update ----------------
function update(dt) {
  G.time += dt;
  G.shake = Math.max(0, G.shake - dt);

  const starSpd = G.mode === 'play' ? 1 : 0.4;
  for (const s of stars) {
    s.y += s.s * 55 * dt * starSpd;
    if (s.y > H) { s.y = -2; s.x = Math.random() * W; }
  }

  // particles & popups run in every mode
  for (let i = G.parts.length - 1; i >= 0; i--) {
    const p = G.parts[i];
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vx *= 1 - 2.5 * dt; p.vy *= 1 - 2.5 * dt;
    p.life -= dt;
    if (p.life <= 0) G.parts.splice(i, 1);
  }
  for (let i = G.pops.length - 1; i >= 0; i--) {
    const p = G.pops[i];
    p.y -= 28 * dt; p.life -= dt;
    if (p.life <= 0) G.pops.splice(i, 1);
  }

  if (G.mode === 'over') { G.overT += dt; updateEnemies(dt, false); updateBullets(dt); return; }
  if (G.mode !== 'play' || G.paused) return;

  G.phaseT += dt;
  G.sway = Math.sin(G.time * 0.9) * 24;
  const settled = G.phase === 'battle' &&
    !G.enemies.some(e => e.state === 'enter' || e.state === 'wait');
  const target = settled ? 1 + 0.055 * Math.sin(G.time * 1.7) : 1;
  G.breathe = lerp(G.breathe, target, Math.min(1, dt * 2));

  // phase machine
  if (G.phase === 'intro' && G.phaseT > 1.7) { G.phase = 'spawn'; G.phaseT = 0; }
  if (G.phase === 'spawn' && !G.enemies.some(e => e.state === 'wait' || e.state === 'enter'))
    G.phase = 'battle';
  if (G.enemies.length === 0 && G.phase !== 'clear' && G.phase !== 'intro') {
    G.phase = 'clear'; G.phaseT = 0;
  }
  if (G.phase === 'clear' && G.phaseT > 1.6) {
    G.stage++; spawnStage(); play('jingle');
  }

  updatePlayer(dt);
  updateEnemies(dt, true);
  updateBullets(dt);
  collide();
}

function updatePlayer(dt) {
  const p = G.player;
  if (!p.alive) {
    p.respawn -= dt;
    if (p.respawn <= 0 && G.lives > 0) {
      p.alive = true; p.x = W / 2; p.inv = 2.5;
      G.eb = [];
    }
    return;
  }
  p.inv = Math.max(0, p.inv - dt);
  p.cd = Math.max(0, p.cd - dt);
  const v = 290;
  if (keys.ArrowLeft || keys.a) p.x -= v * dt;
  if (keys.ArrowRight || keys.d) p.x += v * dt;
  p.x = clamp(p.x, 24, W - 24);
  if ((keys[' '] || keys.z) && p.cd <= 0 && G.pb.length < 2) {
    G.pb.push({ x: p.x, y: p.y - 22 });
    p.cd = 0.17; G.shots++;
    play('shoot');
  }
}

function updateEnemies(dt, active) {
  // dive scheduling
  if (active && G.phase === 'battle' && G.player.alive) {
    G.diveT -= dt;
    if (G.diveT <= 0) {
      const cand = G.enemies.filter(e => e.state === 'form');
      if (cand.length) {
        const n = (G.stage >= 3 && Math.random() < 0.45 && cand.length > 1) ? 2 : 1;
        for (let k = 0; k < n; k++) {
          const e = cand.splice(Math.floor(Math.random() * cand.length), 1)[0];
          if (e) startDive(e);
        }
        play('dive');
      }
      let base = Math.max(0.7, 2.4 - G.stage * 0.16);
      if (G.enemies.length <= 6) base *= 0.55;
      G.diveT = base * rnd(0.7, 1.3);
    }
  }

  const eBulletSpd = Math.min(340, 170 + G.stage * 14);
  for (const e of G.enemies) {
    e.px = e.x; e.py = e.y;
    const sp = slotPos(e);

    if (e.state === 'wait') {
      if (G.phase === 'spawn' && G.phaseT >= e.delay) startEntry(e);
      continue;
    }
    if (e.state === 'enter') {
      e.t += dt * 0.5;
      if (e.t >= 1) { e.state = 'form'; e.x = sp.x; e.y = sp.y; }
      else { const q = bez(e.p0, e.p1, e.p2, sp, e.t); e.x = q.x; e.y = q.y; }
    } else if (e.state === 'form') {
      e.x = sp.x; e.y = sp.y;
    } else if (e.state === 'dive') {
      const ot = e.t;
      e.t += dt * Math.min(0.62, 0.42 + G.stage * 0.025);
      if (e.t >= 1) {
        e.state = 'return'; e.x = sp.x; e.y = -50;
      } else {
        const q = bez(e.path[0], e.path[1], e.path[2], e.path[3], e.t);
        e.x = q.x; e.y = q.y;
        // fire at fixed points along the dive
        if (active && G.player.alive && G.eb.length < 10) {
          for (const m of [0.32, 0.5, 0.66]) {
            if (ot < m && e.t >= m && Math.random() < 0.85) {
              const dx = G.player.x - e.x, dy = G.player.y - e.y;
              const len = Math.hypot(dx, dy) || 1;
              G.eb.push({
                x: e.x, y: e.y,
                vx: dx / len * eBulletSpd + rnd(-35, 35),
                vy: Math.max(80, dy / len * eBulletSpd),
              });
            }
          }
        }
      }
    } else if (e.state === 'return') {
      const dx = sp.x - e.x, dy = sp.y - e.y;
      const d = Math.hypot(dx, dy);
      if (d < 6) { e.state = 'form'; e.x = sp.x; e.y = sp.y; }
      else { const v = 230 * dt; e.x += dx / d * v; e.y += dy / d * v; }
    }

    // rotate to face direction of travel (sprites face down)
    const vx = e.x - e.px, vy = e.y - e.py;
    const tgt = (e.state === 'form' || Math.hypot(vx, vy) < 0.2)
      ? 0 : Math.atan2(-vx, vy);
    e.ang += angDiff(tgt, e.ang) * Math.min(1, dt * 10);
  }
}

function updateBullets(dt) {
  for (let i = G.pb.length - 1; i >= 0; i--) {
    G.pb[i].y -= 560 * dt;
    if (G.pb[i].y < -20) G.pb.splice(i, 1);
  }
  for (let i = G.eb.length - 1; i >= 0; i--) {
    const b = G.eb[i];
    b.x += b.vx * dt; b.y += b.vy * dt;
    if (b.y > H + 20 || b.x < -20 || b.x > W + 20) G.eb.splice(i, 1);
  }
}

function collide() {
  // player bullets vs enemies
  for (let i = G.pb.length - 1; i >= 0; i--) {
    const b = G.pb[i];
    for (let j = G.enemies.length - 1; j >= 0; j--) {
      const e = G.enemies[j];
      if (e.state === 'wait') continue;
      if (Math.hypot(b.x - e.x, b.y - e.y) < e.r + 5) {
        G.pb.splice(i, 1); G.hits++;
        e.hp--;
        if (e.hp <= 0) killEnemy(e, j);
        else { play('clink'); explosion(e.x, e.y, ['#41d97e', '#fff'], 8, 90); }
        break;
      }
    }
  }
  const p = G.player;
  if (!p.alive || p.inv > 0) return;
  // enemy bullets vs player
  for (const b of G.eb) {
    if (Math.hypot(b.x - p.x, b.y - p.y) < p.r + 4) { killPlayer(); return; }
  }
  // diving enemies vs player
  for (let j = G.enemies.length - 1; j >= 0; j--) {
    const e = G.enemies[j];
    if (e.state === 'wait' || e.state === 'form') continue;
    if (Math.hypot(e.x - p.x, e.y - p.y) < e.r + p.r - 4) {
      killEnemy(e, j); killPlayer(); return;
    }
  }
}

// ---------------- render ----------------
const FONT = '"Press Start 2P", monospace';
function text(str, x, y, size, color, align = 'center') {
  ctx.font = size + 'px ' + FONT;
  ctx.textAlign = align;
  ctx.fillStyle = color;
  ctx.fillText(str, x, y);
}

function drawSprite(img, x, y, ang = 0, scale = 1) {
  ctx.save();
  ctx.translate(x, y);
  if (ang) ctx.rotate(ang);
  ctx.drawImage(img, -img.width * scale / 2, -img.height * scale / 2,
    img.width * scale, img.height * scale);
  ctx.restore();
}

function enemySprite(e) {
  const f = Math.floor(G.time * 6 + e.col * 0.7) % 2;
  if (e.type === 'boss' && e.hp === 1) return SPR.boss2[f];
  return SPR[e.type][f];
}

function render() {
  ctx.fillStyle = '#05060f';
  ctx.fillRect(0, 0, W, H);

  ctx.save();
  if (G.shake > 0) ctx.translate(rnd(-1, 1) * G.shake * 14, rnd(-1, 1) * G.shake * 14);

  // stars
  for (const s of stars) {
    const a = 0.35 + 0.65 * Math.abs(Math.sin(G.time * 3 + s.tw));
    if (Math.sin(G.time * 1.5 + s.tw * 3) < -0.92) continue; // blink off
    ctx.globalAlpha = a;
    ctx.fillStyle = s.c;
    ctx.fillRect(s.x, s.y, s.s > 1.2 ? 2 : 1.5, s.s > 1.2 ? 2 : 1.5);
  }
  ctx.globalAlpha = 1;

  if (G.mode === 'title') drawTitle();
  else drawGame();

  ctx.restore();
}

function drawGame() {
  // enemy bullets
  for (const b of G.eb) {
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(Math.atan2(-b.vx, b.vy));
    ctx.fillStyle = '#ff4fd8';
    ctx.fillRect(-2, -6, 4, 12);
    ctx.fillStyle = '#fff';
    ctx.fillRect(-1, -3, 2, 6);
    ctx.restore();
  }

  // enemies
  for (const e of G.enemies) {
    if (e.state === 'wait') continue;
    drawSprite(enemySprite(e), e.x, e.y, e.ang);
  }

  // player
  const p = G.player;
  if (p.alive && (p.inv <= 0 || Math.floor(G.time * 12) % 2 === 0))
    drawSprite(SPR.player, p.x, p.y);

  // player bullets
  for (const b of G.pb) {
    ctx.fillStyle = '#36c5ff';
    ctx.fillRect(b.x - 2, b.y - 7, 4, 14);
    ctx.fillStyle = '#fff';
    ctx.fillRect(b.x - 1, b.y - 7, 2, 7);
  }

  // particles (additive glow)
  ctx.globalCompositeOperation = 'lighter';
  for (const q of G.parts) {
    ctx.globalAlpha = clamp(q.life / q.max, 0, 1);
    ctx.fillStyle = q.c;
    ctx.fillRect(q.x - q.s / 2, q.y - q.s / 2, q.s, q.s);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';

  // popups
  for (const q of G.pops) {
    ctx.globalAlpha = clamp(q.life / 0.9, 0, 1);
    text(q.text, q.x, q.y, 10, q.c);
  }
  ctx.globalAlpha = 1;

  drawHUD();

  // phase messages
  if (G.mode === 'play') {
    if (G.phase === 'intro') {
      text('STAGE ' + G.stage, W / 2, H / 2 - 10, 16, '#36c5ff');
      text('READY', W / 2, H / 2 + 24, 12, '#ffd23f');
    } else if (G.phase === 'clear') {
      text('STAGE CLEAR', W / 2, H / 2, 16, '#41d97e');
    }
    if (!G.player.alive && G.lives > 0)
      text('READY', W / 2, H / 2 + 24, 12, '#ffd23f');
    if (G.paused) {
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.fillRect(0, 0, W, H);
      text('PAUSED', W / 2, H / 2, 18, '#fff');
      text('PRESS P TO RESUME', W / 2, H / 2 + 30, 9, '#9fb4ff');
    }
  }

  if (G.mode === 'over') {
    text('GAME OVER', W / 2, H / 2 - 70, 22, '#ff3b30');
    if (G.overT > 1) {
      const ratio = G.shots ? (G.hits / G.shots * 100).toFixed(1) : '0.0';
      text('- RESULTS -', W / 2, H / 2 - 14, 11, '#36c5ff');
      text('SHOTS FIRED      ' + String(G.shots).padStart(5, ' '), W / 2, H / 2 + 16, 10, '#ffd23f');
      text('NUMBER OF HITS   ' + String(G.hits).padStart(5, ' '), W / 2, H / 2 + 40, 10, '#ffd23f');
      text('HIT-MISS RATIO   ' + (ratio + ' %').padStart(7, ' '), W / 2, H / 2 + 64, 10, '#fff');
    }
    if (G.overT > 2 && Math.floor(G.time * 2) % 2 === 0)
      text('PUSH SPACE KEY', W / 2, H / 2 + 120, 11, '#36c5ff');
  }
}

function drawHUD() {
  text('1UP', 56, 22, 10, Math.floor(G.time * 3) % 2 ? '#ff3b30' : '#a00');
  text(String(G.score), 90, 40, 11, '#fff', 'right');
  text('HIGH SCORE', W / 2, 22, 10, '#ff3b30');
  text(String(G.hi), W / 2 + 36, 40, 11, '#fff', 'right');
  if (G.muted) text('MUTED', W - 14, 22, 8, '#666', 'right');

  // reserve ships
  const s = SPR.player;
  for (let i = 0; i < Math.min(G.lives - 1, 6); i++)
    ctx.drawImage(s, 10 + i * 26, H - 34, s.width * 0.6, s.height * 0.6);

  // stage flags
  const n = Math.min(G.stage, 8);
  for (let i = 0; i < n; i++) {
    const x = W - 18 - i * 16;
    ctx.fillStyle = '#9fb4ff'; ctx.fillRect(x, H - 32, 2, 22);
    ctx.fillStyle = i === 0 ? '#ffd23f' : '#ff3b30';
    ctx.beginPath();
    ctx.moveTo(x + 2, H - 32); ctx.lineTo(x + 14, H - 27); ctx.lineTo(x + 2, H - 22);
    ctx.fill();
  }
}

function drawTitle() {
  const grad = ctx.createLinearGradient(0, 150, 0, 220);
  grad.addColorStop(0, '#36c5ff');
  grad.addColorStop(0.5, '#fff');
  grad.addColorStop(1, '#ff4fd8');
  ctx.font = '38px ' + FONT;
  ctx.textAlign = 'center';
  ctx.fillStyle = grad;
  ctx.fillText('NOVA', W / 2, 180);
  ctx.fillText('SWARM', W / 2, 232);
  text('A RETRO TRIBUTE', W / 2, 268, 9, '#9fb4ff');

  text('HIGH SCORE  ' + G.hi, W / 2, 60, 10, '#ff3b30');

  // score table
  const rows = [
    [SPR.boss[0], 'BOSS', '150 PTS'],
    [SPR.fly[0],  'RAIDER', ' 80 PTS'],
    [SPR.bee[0],  'DRONE', ' 50 PTS'],
  ];
  rows.forEach(([img, name, pts], i) => {
    const y = 330 + i * 46;
    ctx.drawImage(img, W / 2 - 120 - img.width / 2, y - img.height / 2);
    text(name, W / 2 - 30, y + 5, 10, '#fff', 'left');
    text(pts, W / 2 + 120, y + 5, 10, '#ffd23f', 'right');
  });
  text('DIVING ENEMY = DOUBLE PTS', W / 2, 330 + 3 * 46, 8, '#9fb4ff');

  if (Math.floor(G.time * 2) % 2 === 0)
    text('PUSH SPACE KEY', W / 2, 540, 13, '#36c5ff');
  text('← → MOVE   SPACE FIRE   P PAUSE   M MUTE', W / 2, 580, 8, '#667');
  text('MADE WITH ♥ BY CLAUDE', W / 2, 614, 7, '#445');
}

// ---------------- control ----------------
function onKey(k) {
  if (k === 'm' || k === 'M') { G.muted = !G.muted; return; }
  if ((k === 'p' || k === 'P') && G.mode === 'play') { G.paused = !G.paused; return; }
  if (k === ' ' || k === 'Enter') {
    ac(); // unlock audio on first gesture
    if (G.mode === 'title') startGame();
    else if (G.mode === 'over' && G.overT > 2) G.mode = 'title';
  }
}

// ---------------- main loop ----------------
let last = 0;
function frame(t) {
  const dt = Math.min((t - last) / 1000, 0.033);
  last = t;
  update(dt);
  render();
  requestAnimationFrame(frame);
}
requestAnimationFrame(t => { last = t; requestAnimationFrame(frame); });
