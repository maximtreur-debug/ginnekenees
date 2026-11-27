'use strict';
/* =========================================================
   FLAPPY BIRD – game.js
   Onderwerpen:
    1. Instellingen
    2. Hulpfuncties
    3. Canvas & schaal
    4. Geluid
    5. Kleurenpaletten (dag / schemering / nacht)
    6. Spelstatus
    7. Spelverloop (start, vliegen, game over, pauze)
    8. Invoer
    9. Update-logica
   10. Tekenen: lucht, zon, sterren, vogels, wolken
   11. Tekenen: bergen, heuvels, bomen, struiken
   12. Tekenen: buizen
   13. Tekenen: grond
   14. Tekenen: de vogel
   15. Tekenen: deeltjes en HUD
   16. Render & game-loop
   ========================================================= */

/* ---------- 1. Instellingen ---------- */
const W = 400, H = 640;
const GROUND_H = 96;
const GROUND_Y = H - GROUND_H;
const CFG = {
  gravity: 1450,
  flap: -440,
  pipeW: 76,
  capH: 30,
  birdX: 110,
  birdR: 14,
  pipeSpacing: 215,
  stageEvery: 8,          // punten per dagdeel
  movingFrom: 10,         // vanaf deze score bewegen sommige buizen
};
const STAGES = ['Dag', 'Schemering', 'Nacht'];
const STAGE_ICONS = ['☀', '🌇', '🌙'];

/* ---------- 2. Hulpfuncties ---------- */
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => t * t * (3 - 2 * t);
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], t)));
const rgb = (c, a) => (a === undefined ? `rgb(${c[0]},${c[1]},${c[2]})` : `rgba(${c[0]},${c[1]},${c[2]},${a})`);
const hash = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
const rand = (a, b) => a + Math.random() * (b - a);

function roundRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function outlinedText(text, x, y, size, fill, stroke, lw) {
  ctx.font = `700 ${size}px Fredoka, "Trebuchet MS", sans-serif`;
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = lw;
  ctx.strokeStyle = stroke;
  ctx.strokeText(text, x, y);
  ctx.fillStyle = fill;
  ctx.fillText(text, x, y);
}

/* ---------- 3. Canvas & schaal ---------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(W * dpr);
  canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener('resize', resize);

/* ---------- 4. Geluid ---------- */
let muted = false;
let audio = null;
function tone(freq, dur, type, vol, slideTo) {
  if (muted) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    audio = audio || new AC();
    if (audio.state === 'suspended') audio.resume();
    const o = audio.createOscillator();
    const g = audio.createGain();
    const t0 = audio.currentTime;
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(vol || 0.12, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    o.connect(g);
    g.connect(audio.destination);
    o.start(t0);
    o.stop(t0 + dur);
  } catch (e) { /* geluid niet beschikbaar */ }
}
const sfx = {
  flap:  () => tone(420, 0.12, 'square', 0.06, 720),
  score: () => { tone(880, 0.09, 'triangle', 0.12); setTimeout(() => tone(1320, 0.14, 'triangle', 0.12), 80); },
  level: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone(f, 0.18, 'triangle', 0.12), i * 90)); },
  hit:   () => tone(220, 0.3, 'sawtooth', 0.14, 60),
  die:   () => setTimeout(() => tone(300, 0.5, 'triangle', 0.12, 80), 150),
};

/* ---------- 5. Kleurenpaletten ---------- */
const PALETTES = [
  { top: [70, 180, 232],  bottom: [205, 240, 247], sun: [255, 240, 150], dark: 0 },    // dag
  { top: [250, 112, 100], bottom: [255, 205, 130], sun: [255, 190, 130], dark: 0.3 },  // schemering
  { top: [10, 18, 48],    bottom: [40, 78, 120],   sun: [232, 238, 255], dark: 1 },    // nacht
];

/* ---------- 6. Spelstatus ---------- */
const $ = (id) => document.getElementById(id);

let state = 'ready';     // ready | playing | dead
let paused = false;
let score = 0;
let best = 0;
try { best = Number(localStorage.getItem('flappy-best') || 0); } catch (e) { best = 0; }

let time = 0;
let scrollX = 0;
let shake = 0;
let flash = 0;
let scorePop = 0;
let skyPhase = 0;
let night = 0;
let stageIdx = 0;
let pipes = [];
let particles = [];
let popups = [];
let trail = [];
let toast = null;
let shooting = null;
let shootTimer = 4;

const bird = { x: CFG.birdX, y: H / 2 - 30, vy: 0, rot: 0, wing: 0 };

const clouds = Array.from({ length: 8 }, (_, i) => ({
  x: Math.random() * W, y: 30 + Math.random() * 240,
  s: 0.55 + Math.random() * 0.9, v: 5 + Math.random() * 11, i,
}));
const stars = Array.from({ length: 70 }, () => ({
  x: Math.random() * W, y: Math.random() * (GROUND_Y - 160),
  r: Math.random() * 1.4 + 0.3, t: Math.random() * 6,
}));
const flies = Array.from({ length: 16 }, () => ({
  x: Math.random() * W, y: GROUND_Y - 30 - Math.random() * 190,
  p: Math.random() * TAU, sp: 0.4 + Math.random() * 0.8,
}));
const flocks = [
  { x: -60, y: 120, v: 26, n: 3, p: 0 },
  { x: -320, y: 190, v: 20, n: 4, p: 2 },
];

$('startBest').textContent = best;

function currentSpeed() { return 150 + Math.min(70, score * 2.2); }
function currentGap() { return Math.max(132, 166 - score * 1.0); }

/* ---------- 7. Spelverloop ---------- */
function reset() {
  state = 'ready';
  score = 0;
  pipes = [];
  particles = [];
  popups = [];
  trail = [];
  toast = null;
  bird.y = H / 2 - 30;
  bird.vy = 0;
  bird.rot = 0;
  shake = 0;
  flash = 0;
  skyPhase = 0;
  stageIdx = 0;
}

function showOverlay(id, visible) { $(id).classList.toggle('hidden', !visible); }

function start() {
  showOverlay('startScreen', false);
  showOverlay('overScreen', false);
  reset();
  paused = false;
  $('pauseBtn').textContent = '⏸';
  [$('playBtn'), $('retryBtn')].forEach((b) => b.blur());
}

function beginRun() {
  state = 'playing';
  flap();
}

function flap() {
  if (state !== 'playing') return;
  bird.vy = CFG.flap;
  bird.wing = 1;
  sfx.flap();
  for (let i = 0; i < 6; i++) {
    particles.push({
      x: bird.x - 12, y: bird.y + 8,
      vx: rand(-90, -30), vy: rand(10, 70),
      life: 0.5, max: 0.5, r: rand(2, 4.5), color: '255,255,255', g: 120,
    });
  }
}

function die() {
  if (state === 'dead') return;
  state = 'dead';
  sfx.hit(); sfx.die();
  shake = 0.35;
  flash = 1;
  for (let i = 0; i < 24; i++) {
    const a = Math.random() * TAU, sp = rand(80, 260);
    particles.push({
      x: bird.x, y: bird.y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 70,
      life: 1, max: 1, r: rand(2, 4.5), g: 320,
      color: Math.random() < 0.5 ? '255,214,64' : '255,140,40',
    });
  }
  for (let i = 0; i < 10; i++) { // veertjes
    particles.push({
      x: bird.x, y: bird.y, vx: rand(-120, 120), vy: rand(-180, -40),
      life: 1.4, max: 1.4, r: rand(3, 5), g: 60, color: '255,246,208', feather: true,
    });
  }
  const isNew = score > best;
  if (isNew) {
    best = score;
    try { localStorage.setItem('flappy-best', String(best)); } catch (e) { /* negeren */ }
  }
  setTimeout(() => {
    if (state !== 'dead') return;
    $('finalScore').textContent = score;
    $('finalBest').textContent = best;
    $('startBest').textContent = best;
    $('newBest').classList.toggle('hidden', !isNew);
    const tiers = [[40, 'plat', '💎'], [30, 'gold', '🥇'], [20, 'silver', '🥈'], [10, 'bronze', '🥉']];
    const t = tiers.find((x) => score >= x[0]);
    $('medal').className = 'medal ' + (t ? t[1] : 'none');
    $('medal').textContent = t ? t[2] : '·';
    showOverlay('overScreen', true);
  }, 750);
}

function togglePause() {
  if (state !== 'playing' && !(state === 'ready' && $('startScreen').classList.contains('hidden'))) return;
  paused = !paused;
  $('pauseBtn').textContent = paused ? '▶' : '⏸';
  $('pauseBtn').blur();
}

/* ---------- 8. Invoer ---------- */
function isVisible(id) { return !$(id).classList.contains('hidden'); }

function action() {
  if (paused) { togglePause(); return; }
  if (isVisible('startScreen')) { start(); return; }
  if (state === 'dead') { if (isVisible('overScreen')) start(); return; }
  if (state === 'ready') beginRun();
  else flap();
}

window.addEventListener('keydown', (e) => {
  if (e.repeat) { if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) e.preventDefault(); return; }
  if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) { e.preventDefault(); action(); }
  else if (e.code === 'Enter' && (state === 'dead' || isVisible('startScreen'))) { e.preventDefault(); if (state !== 'dead' || isVisible('overScreen')) start(); }
  else if (e.code === 'KeyP' || e.code === 'Escape') togglePause();
  else if (e.code === 'KeyM') $('muteBtn').click();
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space') e.preventDefault(); });

canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); action(); });
$('playBtn').addEventListener('click', start);
$('retryBtn').addEventListener('click', start);
$('pauseBtn').addEventListener('click', togglePause);
$('muteBtn').addEventListener('click', () => {
  muted = !muted;
  $('muteBtn').textContent = muted ? '🔇' : '🔊';
  $('muteBtn').blur();
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && state === 'playing' && !paused) togglePause();
});

/* ---------- 9. Update-logica ---------- */
function spawnPipe() {
  const gap = currentGap();
  const minTop = 78, maxTop = GROUND_Y - gap - 78;
  const moving = score >= CFG.movingFrom && Math.random() < 0.55;
  const amp = moving ? rand(14, 30) : 0;
  const base = minTop + amp + Math.random() * Math.max(1, (maxTop - minTop - amp * 2));
  pipes.push({ x: W + 40, base, top: base, amp, phase: rand(0, TAU), gap, passed: false });
}

function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = clamp(cx, rx, rx + rw), ny = clamp(cy, ry, ry + rh);
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

function update(dt) {
  time += dt;

  // dagdeel: vloeiende overgang
  const target = score / CFG.stageEvery;
  skyPhase += (target - skyPhase) * Math.min(1, dt * 1.1);
  const p = skyPhase % 3, idx = Math.floor(p), f = smooth(p - idx);
  night = lerp(PALETTES[idx].dark, PALETTES[(idx + 1) % 3].dark, f);

  clouds.forEach((c) => {
    c.x -= c.v * dt * (state === 'dead' ? 0.25 : 1);
    if (c.x < -140) { c.x = W + 90; c.y = 30 + Math.random() * 240; c.s = 0.55 + Math.random() * 0.9; }
  });
  flocks.forEach((fl) => {
    fl.x += fl.v * dt;
    if (fl.x > W + 120) { fl.x = -rand(80, 360); fl.y = rand(80, 230); }
  });
  flies.forEach((fl) => { fl.p += fl.sp * dt; fl.x += Math.sin(fl.p) * 10 * dt - 8 * dt; if (fl.x < -10) fl.x = W + 10; });

  // vallende ster
  if (night > 0.55) {
    shootTimer -= dt;
    if (shootTimer <= 0 && !shooting) {
      shooting = { x: rand(120, W), y: rand(20, 160), life: 0.9 };
      shootTimer = rand(4, 9);
    }
  }
  if (shooting) {
    shooting.x -= 380 * dt; shooting.y += 190 * dt; shooting.life -= dt;
    if (shooting.life <= 0) shooting = null;
  }

  particles.forEach((q) => { q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += (q.g || 300) * dt; });
  particles = particles.filter((q) => q.life > 0);
  popups.forEach((q) => { q.life -= dt; q.y -= 42 * dt; });
  popups = popups.filter((q) => q.life > 0);
  trail.forEach((q) => { q.life -= dt; q.x -= currentSpeed() * dt; });
  trail = trail.filter((q) => q.life > 0);
  if (toast) { toast.life -= dt; if (toast.life <= 0) toast = null; }

  shake = Math.max(0, shake - dt);
  flash = Math.max(0, flash - dt * 3);
  scorePop = Math.max(0, scorePop - dt * 4);
  bird.wing = Math.max(0, bird.wing - dt * 3.2);

  if (state === 'ready') {
    bird.y = H / 2 - 30 + Math.sin(time * 4) * 9;
    bird.rot = Math.sin(time * 4) * 0.08;
    scrollX += 90 * dt;
    return;
  }

  const speed = currentSpeed();
  if (state === 'playing') scrollX += speed * dt;

  // vogel
  bird.vy += CFG.gravity * dt;
  bird.y += bird.vy * dt;
  const targetRot = clamp(bird.vy / 520, -0.5, 1.4);
  bird.rot += (targetRot - bird.rot) * Math.min(1, dt * 12);

  if (state === 'playing') {
    trail.push({ x: bird.x - 10, y: bird.y, life: 0.35 });
  }

  const floorY = GROUND_Y - CFG.birdR + 2;
  if (bird.y > floorY) { bird.y = floorY; die(); bird.vy = 0; }
  if (bird.y < CFG.birdR) { bird.y = CFG.birdR; bird.vy = Math.max(bird.vy, 0); }

  if (state !== 'playing') return;

  // buizen
  const last = pipes[pipes.length - 1];
  if (!last || last.x <= W + 40 - CFG.pipeSpacing) spawnPipe();

  pipes.forEach((pp) => {
    pp.x -= speed * dt;
    pp.top = pp.base + Math.sin(time * 1.8 + pp.phase) * pp.amp;
    if (!pp.passed && pp.x + CFG.pipeW < bird.x - CFG.birdR) {
      pp.passed = true;
      score++;
      scorePop = 1;
      sfx.score();
      popups.push({ x: bird.x + 26, y: bird.y - 22, text: '+1', life: 0.8 });
      for (let i = 0; i < 8; i++) {
        particles.push({
          x: pp.x + CFG.pipeW / 2, y: pp.top + pp.gap / 2,
          vx: rand(-60, 60), vy: rand(-90, 30), life: 0.7, max: 0.7, r: rand(1.5, 3.2),
          g: 80, color: '255,236,120',
        });
      }
      if (score % CFG.stageEvery === 0) {
        const ni = Math.floor(score / CFG.stageEvery) % 3;
        stageIdx = ni;
        toast = { text: `${STAGE_ICONS[ni]} ${STAGES[ni]}`, life: 2 };
        sfx.level();
      }
    }
    const rr = CFG.birdR - 2;
    const hitTop = circleRect(bird.x, bird.y, rr, pp.x, -20, CFG.pipeW, pp.top + 20);
    const hitBot = circleRect(bird.x, bird.y, rr, pp.x, pp.top + pp.gap, CFG.pipeW, H);
    const hitCapT = circleRect(bird.x, bird.y, rr, pp.x - 5, pp.top - CFG.capH, CFG.pipeW + 10, CFG.capH);
    const hitCapB = circleRect(bird.x, bird.y, rr, pp.x - 5, pp.top + pp.gap, CFG.pipeW + 10, CFG.capH);
    if (hitTop || hitBot || hitCapT || hitCapB) die();
  });
  pipes = pipes.filter((pp) => pp.x > -CFG.pipeW - 30);
}

/* ---------- 10. Tekenen: lucht, zon, sterren, vogels, wolken ---------- */
function drawSky() {
  const p = skyPhase % 3, idx = Math.floor(p), f = smooth(p - idx);
  const A = PALETTES[idx], B = PALETTES[(idx + 1) % 3];
  const top = mix(A.top, B.top, f), bottom = mix(A.bottom, B.bottom, f), sun = mix(A.sun, B.sun, f);

  const g = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
  g.addColorStop(0, rgb(top));
  g.addColorStop(1, rgb(bottom));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // sterren
  if (night > 0.12) {
    stars.forEach((s) => {
      const tw = 0.5 + 0.5 * Math.sin(time * 2 + s.t);
      ctx.globalAlpha = clamp(night * 1.2 - 0.1, 0, 1) * (0.35 + tw * 0.65);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, TAU); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }
  if (shooting) {
    const a = clamp(shooting.life, 0, 1);
    const grad = ctx.createLinearGradient(shooting.x, shooting.y, shooting.x + 60, shooting.y - 30);
    grad.addColorStop(0, `rgba(255,255,255,${a})`);
    grad.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = grad; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(shooting.x, shooting.y); ctx.lineTo(shooting.x + 60, shooting.y - 30); ctx.stroke();
  }

  // zon / maan met gloed en stralen
  const sx = 300, sy = 118 + night * 18;
  if (night < 0.75) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(time * 0.05);
    ctx.fillStyle = rgb(sun, 0.1 * (1 - night));
    for (let i = 0; i < 12; i++) {
      ctx.rotate(TAU / 12);
      ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-12, -150); ctx.lineTo(12, -150); ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }
  const glow = ctx.createRadialGradient(sx, sy, 6, sx, sy, 120);
  glow.addColorStop(0, rgb(sun, 0.85));
  glow.addColorStop(1, rgb(sun, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 125, sy - 125, 250, 250);
  const body = ctx.createRadialGradient(sx - 8, sy - 8, 3, sx, sy, 32);
  body.addColorStop(0, '#fff');
  body.addColorStop(1, rgb(sun));
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.arc(sx, sy, 30, 0, TAU); ctx.fill();
  if (night > 0.5) {
    ctx.fillStyle = `rgba(140,152,190,${(night - 0.5) * 0.9})`;
    [[-9, -6, 6], [9, 8, 5], [4, -13, 3.2], [-5, 12, 3]].forEach((c) => {
      ctx.beginPath(); ctx.arc(sx + c[0], sy + c[1], c[2], 0, TAU); ctx.fill();
    });
  }
}

function drawFlocks() {
  const col = night > 0.4 ? 'rgba(20,30,60,.7)' : 'rgba(50,70,90,.65)';
  ctx.strokeStyle = col; ctx.lineWidth = 2; ctx.lineCap = 'round';
  flocks.forEach((fl) => {
    for (let i = 0; i < fl.n; i++) {
      const bx = fl.x - i * 22, by = fl.y + (i % 2 ? 9 : -4) * (i ? 1 : 0) + Math.sin(time * 1.3 + fl.p) * 4;
      const w = Math.sin(time * 8 + i + fl.p) * 5;
      ctx.beginPath();
      ctx.moveTo(bx - 8, by - w); ctx.quadraticCurveTo(bx - 3, by - 5 - w * 0.2, bx, by);
      ctx.quadraticCurveTo(bx + 3, by - 5 - w * 0.2, bx + 8, by - w);
      ctx.stroke();
    }
  });
}

function drawCloud(c) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(c.s, c.s);
  const a = 0.9 - night * 0.55;
  const shade = night > 0.5 ? '120,135,175' : '190,215,235';
  ctx.fillStyle = `rgba(${shade},${a})`;
  ctx.beginPath(); ctx.ellipse(28, 18, 52, 14, 0, 0, TAU); ctx.fill(); // schaduwdeel
  ctx.fillStyle = `rgba(255,255,255,${a})`;
  ctx.beginPath();
  ctx.arc(0, 8, 20, 0, TAU);
  ctx.arc(24, -6, 27, 0, TAU);
  ctx.arc(52, 4, 22, 0, TAU);
  ctx.arc(74, 12, 14, 0, TAU);
  ctx.rect(0, 8, 74, 14);
  ctx.fill();
  ctx.restore();
}

/* ---------- 11. Tekenen: bergen, heuvels, bomen, struiken ---------- */
function drawMountains() {
  const off = scrollX * 0.05;
  const base = GROUND_Y - 100;
  const body = mix([140, 160, 200], [40, 54, 96], night);
  ctx.fillStyle = rgb(body, 0.9);
  ctx.beginPath(); ctx.moveTo(0, H);
  const hs = [];
  for (let x = 0; x <= W; x += 4) {
    const wx = x + off;
    const h = Math.abs(Math.sin(wx * 0.011)) * 80 + Math.abs(Math.sin(wx * 0.027 + 1.3)) * 30 + 20;
    hs.push(h);
    ctx.lineTo(x, base - h);
  }
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
  // sneeuwtoppen
  ctx.fillStyle = `rgba(255,255,255,${0.9 - night * 0.35})`;
  hs.forEach((h, i) => {
    if (h > 92) ctx.fillRect(i * 4, base - h, 4, (h - 92) * 0.9 + 2);
  });
}

function hillY(wx, base, amp, freq, seed) {
  return base + Math.sin(wx * freq + seed) * amp + Math.sin(wx * freq * 2.3 + seed * 2) * amp * 0.4;
}

function drawHills(speed, base, amp, freq, color, seed) {
  const off = scrollX * speed;
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 5) ctx.lineTo(x, hillY(x + off, base, amp, freq, seed));
  ctx.lineTo(W, H); ctx.closePath(); ctx.fill();
}

function drawTrees(speed, spacing, base, amp, freq, seed, scale, dark) {
  const off = scrollX * speed;
  const i0 = Math.floor(off / spacing) - 1;
  const n = Math.ceil(W / spacing) + 3;
  for (let i = i0; i < i0 + n; i++) {
    const h = hash(i + seed * 7);
    if (h < 0.25) continue;
    const wx = i * spacing + h * spacing * 0.6;
    const x = wx - off;
    const y = hillY(wx, base, amp, freq, seed) + 3;
    const s = scale * (0.8 + h * 0.6);
    const trunk = rgb(mix([105, 74, 44], [40, 32, 40], night));
    const leaf = rgb(mix([46, 140, 78].map((v) => Math.round(v * dark)), [18, 50, 50], night));
    const leaf2 = rgb(mix([70, 175, 98].map((v) => Math.round(v * dark)), [28, 72, 70], night));
    ctx.fillStyle = trunk;
    ctx.fillRect(x - 2 * s, y - 10 * s, 4 * s, 10 * s);
    if (h > 0.62) { // ronde boom
      ctx.fillStyle = leaf;
      ctx.beginPath(); ctx.arc(x, y - 22 * s, 13 * s, 0, TAU); ctx.fill();
      ctx.fillStyle = leaf2;
      ctx.beginPath(); ctx.arc(x - 4 * s, y - 26 * s, 8 * s, 0, TAU); ctx.fill();
    } else { // dennenboom
      for (let k = 0; k < 3; k++) {
        ctx.fillStyle = k % 2 ? leaf2 : leaf;
        const yy = y - 8 * s - k * 11 * s, w = (16 - k * 3.5) * s;
        ctx.beginPath(); ctx.moveTo(x - w, yy); ctx.lineTo(x, yy - 20 * s); ctx.lineTo(x + w, yy); ctx.closePath(); ctx.fill();
      }
    }
  }
}

function drawBushes() {
  const spacing = 118, off = scrollX * 0.85;
  const i0 = Math.floor(off / spacing) - 1;
  for (let i = i0; i < i0 + Math.ceil(W / spacing) + 3; i++) {
    const h = hash(i * 3.3);
    const x = i * spacing + h * 60 - off;
    const s = 0.8 + h * 0.7;
    const c1 = rgb(mix([62, 160, 60], [22, 70, 56], night));
    const c2 = rgb(mix([92, 195, 80], [34, 96, 72], night));
    ctx.fillStyle = c1;
    ctx.beginPath(); ctx.arc(x, GROUND_Y + 2, 15 * s, Math.PI, 0); ctx.arc(x + 16 * s, GROUND_Y + 2, 11 * s, Math.PI, 0); ctx.arc(x - 15 * s, GROUND_Y + 2, 10 * s, Math.PI, 0); ctx.fill();
    ctx.fillStyle = c2;
    ctx.beginPath(); ctx.arc(x - 3 * s, GROUND_Y - 4 * s, 8 * s, Math.PI, 0); ctx.fill();
    if (h > 0.5) { // bessen
      ctx.fillStyle = '#ff4d6a';
      [[-6, -8], [5, -4], [12, -9]].forEach((b) => { ctx.beginPath(); ctx.arc(x + b[0] * s, GROUND_Y + b[1] * s, 2.2, 0, TAU); ctx.fill(); });
    }
  }
}

function drawFireflies() {
  if (night < 0.45) return;
  flies.forEach((fl) => {
    const a = (night - 0.45) * 1.8 * (0.5 + 0.5 * Math.sin(time * 3 + fl.p * 4));
    const y = fl.y + Math.sin(fl.p * 1.7) * 14;
    const g = ctx.createRadialGradient(fl.x, y, 0, fl.x, y, 9);
    g.addColorStop(0, `rgba(255,255,160,${a})`);
    g.addColorStop(1, 'rgba(255,255,160,0)');
    ctx.fillStyle = g;
    ctx.fillRect(fl.x - 9, y - 9, 18, 18);
  });
}

/* ---------- 12. Tekenen: buizen ---------- */
function drawPipe(pp) {
  const w = CFG.pipeW, capH = CFG.capH, ex = 6;
  const body = ctx.createLinearGradient(pp.x, 0, pp.x + w, 0);
  body.addColorStop(0, '#3f8c1a');
  body.addColorStop(0.22, '#8be04a');
  body.addColorStop(0.55, '#6cc02f');
  body.addColorStop(1, '#357614');

  const draw = (y, h, capY) => {
    // schaduw
    ctx.fillStyle = 'rgba(0,0,0,.14)';
    ctx.fillRect(pp.x + 9, y, w - 6, h);
    // lichaam
    ctx.fillStyle = body;
    ctx.fillRect(pp.x + 4, y, w - 8, h);
    // ringen / textuur
    ctx.save();
    ctx.beginPath(); ctx.rect(pp.x + 4, y, w - 8, h); ctx.clip();
    ctx.fillStyle = 'rgba(0,50,0,.07)';
    for (let k = Math.floor(y / 22) * 22; k < y + h; k += 22) ctx.fillRect(pp.x + 4, k, w - 8, 3);
    ctx.fillStyle = 'rgba(255,255,255,.3)';
    ctx.fillRect(pp.x + 11, y, 6, h);
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(pp.x + 20, y, 3, h);
    // mos
    ctx.fillStyle = 'rgba(40,110,20,.35)';
    const seed = Math.floor(pp.base * 3 + (y > pp.top ? 1 : 0));
    for (let k = 0; k < 4; k++) {
      const my = y + hash(seed + k) * h, mx = pp.x + 8 + hash(seed + k * 5) * (w - 24);
      ctx.beginPath(); ctx.ellipse(mx, my, 6 + hash(k + seed) * 6, 3, 0, 0, TAU); ctx.fill();
    }
    ctx.restore();
    ctx.strokeStyle = '#27530b'; ctx.lineWidth = 2.5;
    ctx.strokeRect(pp.x + 4, y, w - 8, h);

    // rand (kap)
    ctx.fillStyle = 'rgba(0,0,0,.18)';
    ctx.fillRect(pp.x - ex + 5, capY + 4, w + ex * 2, capH);
    ctx.fillStyle = body;
    roundRect(pp.x - ex, capY, w + ex * 2, capH, 5); ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.34)';
    ctx.fillRect(pp.x - ex + 7, capY + 4, 6, capH - 8);
    ctx.fillStyle = 'rgba(0,40,0,.2)';
    ctx.fillRect(pp.x - ex + 3, capY + capH - 6, w + ex * 2 - 6, 3);
  };

  draw(-10, pp.top + 10 - capH, pp.top - capH);               // bovenste buis
  const by = pp.top + pp.gap;
  draw(by + capH, GROUND_Y - by - capH + 8, by);              // onderste buis
}

/* ---------- 13. Tekenen: grond ---------- */
function drawGround() {
  const y = GROUND_Y;
  const g = ctx.createLinearGradient(0, y, 0, H);
  g.addColorStop(0, rgb(mix([226, 205, 130], [90, 80, 80], night * 0.8)));
  g.addColorStop(1, rgb(mix([188, 150, 82], [60, 52, 60], night * 0.8)));
  ctx.fillStyle = g;
  ctx.fillRect(0, y, W, GROUND_H);

  // aarde: diagonale strepen
  const o = scrollX % 28;
  ctx.save();
  ctx.beginPath(); ctx.rect(0, y + 18, W, GROUND_H - 18); ctx.clip();
  ctx.strokeStyle = 'rgba(120,80,30,.18)'; ctx.lineWidth = 6;
  for (let x = -60; x < W + 60; x += 28) {
    ctx.beginPath(); ctx.moveTo(x - o, y + 18); ctx.lineTo(x - o - 36, y + GROUND_H); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(110,80,40,.35)';
  const o2 = scrollX % 70;
  for (let x = -70; x < W + 70; x += 70) {
    ctx.beginPath(); ctx.ellipse(x - o2 + 20, y + 46, 5, 3, 0, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.ellipse(x - o2 + 52, y + 68, 4, 2.5, 0, 0, TAU); ctx.fill();
  }
  ctx.restore();

  // gras
  const gl = rgb(mix([126, 210, 58], [48, 110, 60], night));
  const gd = rgb(mix([88, 168, 38], [32, 80, 48], night));
  ctx.fillStyle = gl; ctx.fillRect(0, y, W, 14);
  ctx.fillStyle = gd; ctx.fillRect(0, y + 14, W, 5);
  const go = scrollX % 20;
  ctx.fillStyle = gl;
  for (let x = -20; x < W + 20; x += 20) {
    ctx.beginPath(); ctx.moveTo(x - go, y + 14); ctx.lineTo(x - go + 4, y - 5); ctx.lineTo(x - go + 9, y + 14); ctx.lineTo(x - go + 14, y - 3); ctx.lineTo(x - go + 19, y + 14); ctx.fill();
  }
  // bloemetjes
  const fo = scrollX % 96;
  const cols = ['#ff5d8f', '#ffd23c', '#ffffff', '#b28dff'];
  for (let k = 0, x = -96; x < W + 96; x += 96, k++) {
    const fx = x - fo + 30 + (k % 3) * 22;
    ctx.fillStyle = cols[(k + Math.floor(scrollX / 96)) & 3];
    for (let q = 0; q < 5; q++) { ctx.beginPath(); ctx.arc(fx + Math.cos(q * 1.256) * 3, y + 6 + Math.sin(q * 1.256) * 3, 2, 0, TAU); ctx.fill(); }
    ctx.fillStyle = '#ffb300'; ctx.beginPath(); ctx.arc(fx, y + 6, 1.6, 0, TAU); ctx.fill();
  }
  ctx.fillStyle = 'rgba(0,0,0,.14)';
  ctx.fillRect(0, y + 19, W, 3);
}

/* ---------- 14. Tekenen: de vogel ---------- */
function drawBird() {
  ctx.save();
  ctx.translate(bird.x, bird.y);
  ctx.rotate(bird.rot);
  const dead = state === 'dead';
  const flapSpeed = state === 'ready' ? 10 : 24;
  const wingSwing = dead ? 0.6 : Math.sin(time * flapSpeed) * 0.55 - bird.wing * 0.9;
  const outline = '#5e3a06';

  // zachte schaduw
  ctx.fillStyle = 'rgba(0,0,0,.16)';
  ctx.beginPath(); ctx.ellipse(2, 7, 18, 14, 0, 0, TAU); ctx.fill();

  // staartveren
  ctx.fillStyle = '#e59a0c'; ctx.strokeStyle = outline; ctx.lineWidth = 2;
  [[-9, -6], [0, 0], [9, 6]].forEach((t) => {
    ctx.beginPath();
    ctx.moveTo(-13, t[0] * 0.3);
    ctx.lineTo(-28, t[0] + t[1] * 0.5 - 2);
    ctx.lineTo(-26, t[0] + t[1] * 0.5 + 4);
    ctx.lineTo(-12, t[0] * 0.3 + 5);
    ctx.closePath(); ctx.fill(); ctx.stroke();
  });

  // kuifje
  ctx.fillStyle = '#ff9d1a';
  ctx.beginPath();
  ctx.moveTo(0, -13); ctx.quadraticCurveTo(-3 + Math.sin(time * 6) * 2, -24, 5, -22);
  ctx.quadraticCurveTo(3, -17, 7, -12); ctx.closePath(); ctx.fill(); ctx.stroke();

  // lichaam
  const bg = ctx.createRadialGradient(-5, -7, 2, 0, 0, 22);
  bg.addColorStop(0, '#fff3a6'); bg.addColorStop(0.55, '#ffd43a'); bg.addColorStop(1, '#f0a30e');
  ctx.fillStyle = bg; ctx.lineWidth = 2.3;
  ctx.beginPath(); ctx.ellipse(0, 0, 18.5, 15, 0, 0, TAU); ctx.fill(); ctx.stroke();

  // buik
  ctx.fillStyle = '#fff7d6';
  ctx.beginPath(); ctx.ellipse(4, 7.5, 10.5, 6, 0.12, 0, TAU); ctx.fill();
  ctx.strokeStyle = 'rgba(200,140,40,.5)'; ctx.lineWidth = 1;
  for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(-1 + k * 6, 9, 3, 0.2, Math.PI - 0.2); ctx.stroke(); }

  // vleugel met veren
  ctx.save();
  ctx.translate(-6, 3);
  ctx.rotate(wingSwing);
  ctx.fillStyle = '#ffbf26'; ctx.strokeStyle = outline; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(-4, 0, 13, 7, -0.15, 0, TAU); ctx.fill(); ctx.stroke();
  ctx.strokeStyle = 'rgba(150,90,10,.7)'; ctx.lineWidth = 1.2;
  for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.moveTo(-14 + k * 4, 1.5 - k * 0.3); ctx.lineTo(-5 + k * 3, -3 + k); ctx.stroke(); }
  ctx.restore();

  // wang
  ctx.fillStyle = 'rgba(255,110,110,.55)';
  ctx.beginPath(); ctx.ellipse(7, 2, 4.2, 2.8, 0, 0, TAU); ctx.fill();

  // oog
  ctx.fillStyle = '#fff'; ctx.strokeStyle = outline; ctx.lineWidth = 1.7;
  ctx.beginPath(); ctx.arc(8, -6, 6.6, 0, TAU); ctx.fill(); ctx.stroke();
  if (dead) {
    ctx.lineWidth = 2; ctx.beginPath();
    ctx.moveTo(5.5, -8.5); ctx.lineTo(10.5, -3.5); ctx.moveTo(10.5, -8.5); ctx.lineTo(5.5, -3.5); ctx.stroke();
  } else {
    const look = clamp(bird.vy / 900, -0.4, 0.8);
    ctx.fillStyle = '#1a1a1a';
    ctx.beginPath(); ctx.arc(10, -6 + look * 2.5, 3, 0, TAU); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.beginPath(); ctx.arc(11, -7 + look * 2.5, 1.1, 0, TAU); ctx.fill();
    ctx.strokeStyle = outline; ctx.lineWidth = 2; // wenkbrauw
    ctx.beginPath(); ctx.moveTo(4, -13 + (bird.vy < -100 ? -1 : 0)); ctx.lineTo(13, -11 + (bird.vy > 250 ? -2 : 0)); ctx.stroke();
  }

  // snavel
  ctx.fillStyle = '#ff7b2b'; ctx.strokeStyle = outline; ctx.lineWidth = 1.9;
  const mouth = dead ? 4 : 0;
  ctx.beginPath(); ctx.moveTo(12, -1); ctx.quadraticCurveTo(27, -3, 25, 2 - mouth * 0.2);
  ctx.quadraticCurveTo(24, 3, 12, 3); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#ff9b4d';
  ctx.beginPath(); ctx.moveTo(12, 3.5 + mouth); ctx.quadraticCurveTo(25, 3 + mouth, 23, 7 + mouth); ctx.quadraticCurveTo(18, 9 + mouth, 12, 7 + mouth); ctx.closePath(); ctx.fill(); ctx.stroke();

  ctx.restore();
}

/* ---------- 15. Tekenen: deeltjes en HUD ---------- */
function drawTrail() {
  trail.forEach((q) => {
    const a = q.life / 0.35;
    ctx.fillStyle = `rgba(255,236,150,${a * 0.28})`;
    ctx.beginPath(); ctx.arc(q.x, q.y, 11 * a + 2, 0, TAU); ctx.fill();
  });
}

function drawParticles() {
  particles.forEach((q) => {
    const a = Math.max(0, q.life / q.max);
    if (q.feather) {
      ctx.save(); ctx.translate(q.x, q.y); ctx.rotate(q.life * 6);
      ctx.fillStyle = `rgba(${q.color},${a})`;
      ctx.beginPath(); ctx.ellipse(0, 0, q.r * 1.8, q.r * 0.7, 0, 0, TAU); ctx.fill();
      ctx.restore();
    } else {
      ctx.fillStyle = `rgba(${q.color},${a})`;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (a * 0.7 + 0.3), 0, TAU); ctx.fill();
    }
  });
  popups.forEach((q) => {
    ctx.globalAlpha = clamp(q.life * 2, 0, 1);
    outlinedText(q.text, q.x, q.y, 24, '#ffe45e', '#2a2a2a', 5);
    ctx.globalAlpha = 1;
  });
}

function drawHUD() {
  // score
  if (state !== 'ready') {
    const sc = 1 + scorePop * 0.35;
    ctx.save();
    ctx.translate(W / 2, 96);
    ctx.scale(sc, sc);
    outlinedText(String(score), 0, 0, 68, '#fff', 'rgba(30,30,45,.92)', 10);
    ctx.restore();
  }

  // pillen linksboven
  const pill = (txt, y, w) => {
    ctx.fillStyle = 'rgba(0,0,0,.32)';
    roundRect(12, y, w, 28, 14); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '600 14px Fredoka, "Trebuchet MS", sans-serif';
    ctx.textAlign = 'left'; ctx.fillText(txt, 24, y + 19);
  };
  pill(`★ Beste ${best}`, 12, 104);
  pill(`${STAGE_ICONS[stageIdx]} ${STAGES[stageIdx]}`, 46, 118);
  if (state === 'playing') pill(`⚡ Snelheid ${Math.round(currentSpeed())}`, 80, 140);

  // klaar-om-te-starten
  if (state === 'ready' && !isVisible('startScreen')) {
    const b = Math.sin(time * 5) * 4;
    outlinedText('Klaar?', W / 2, 190, 52, '#ffe45e', '#7a3d00', 9);
    outlinedText('Tik om te vliegen', W / 2, 232 + b * 0.3, 22, '#fff', 'rgba(30,30,45,.9)', 6);
    const r = (time * 1.4) % 1;
    ctx.strokeStyle = `rgba(255,255,255,${1 - r})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(W / 2, 330, 14 + r * 26, 0, TAU); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.9)';
    ctx.beginPath(); ctx.arc(W / 2, 330 + b, 10, 0, TAU); ctx.fill();
  }

  // dagdeel-melding
  if (toast) {
    const a = clamp(Math.min(toast.life, 2 - toast.life + 0.3) * 2, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(0,0,0,.45)';
    roundRect(W / 2 - 100, 150, 200, 44, 22); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '700 22px Fredoka, "Trebuchet MS", sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(toast.text, W / 2, 180);
    ctx.globalAlpha = 1;
  }

  // pauze
  if (paused) {
    ctx.fillStyle = 'rgba(8,14,40,.55)';
    ctx.fillRect(0, 0, W, H);
    outlinedText('Pauze', W / 2, H / 2 - 10, 56, '#fff', '#2a3a70', 10);
    outlinedText('Tik of druk op P om verder te gaan', W / 2, H / 2 + 34, 18, '#ffe45e', 'rgba(20,20,40,.9)', 5);
  }
}

/* ---------- 16. Render & game-loop ---------- */
function render() {
  ctx.save();
  if (shake > 0) {
    const m = shake * 26;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }

  drawSky();
  drawFlocks();
  clouds.forEach(drawCloud);
  drawMountains();

  const dk = 1 - night * 0.55;
  const hc = (r, g, b, k) => rgb(mix([r, g, b].map((v) => Math.round(v * dk)), [20, 48, 56], night * k));
  drawHills(0.12, GROUND_Y - 110, 22, 0.012, hc(122, 196, 150, 0.6), 1);
  drawTrees(0.12, 46, GROUND_Y - 110, 22, 0.012, 1, 0.7, 0.9);
  drawHills(0.3, GROUND_Y - 58, 18, 0.02, hc(86, 176, 104, 0.7), 4);
  drawTrees(0.3, 62, GROUND_Y - 58, 18, 0.02, 4, 1, 1);
  drawHills(0.55, GROUND_Y - 22, 10, 0.03, hc(64, 154, 74, 0.8), 9);
  drawFireflies();

  drawBushes();
  pipes.forEach(drawPipe);
  drawGround();
  drawTrail();
  drawBird();
  drawParticles();

  if (night > 0) { // sfeer-laag
    ctx.fillStyle = `rgba(10,15,45,${night * 0.2})`;
    ctx.fillRect(0, 0, W, H);
  }
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${flash * 0.7})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
  drawHUD();
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.033, Math.max(0, (now - last) / 1000));
  last = now;
  if (!paused) update(dt);
  render();
  requestAnimationFrame(loop);
}
reset();
requestAnimationFrame(loop);
