/* =========================================================
   FLAPPY BIRD – game.js
   Onderwerpen:
   1. Instellingen
   2. Canvas & schaal
   3. Geluid
   4. Kleurenpaletten (dag/schemering/nacht)
   5. Spelstatus
   6. Invoer
   7. Update-logica
   8. Tekenen
   9. Game-loop
   ========================================================= */

/* ---------- 1. Instellingen ---------- */
const W = 400, H = 640;
const GROUND_H = 90;
const CFG = {
  gravity: 1500,
  flap: -450,
  speed: 150,
  pipeW: 72,
  gap: 160,
  spawnEvery: 1.55,
  birdX: 110,
  birdR: 14,
};

/* ---------- 2. Canvas & schaal ---------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');

function resize() {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener('resize', resize);

/* ---------- 3. Geluid ---------- */
let muted = false;
let audio = null;
function tone(freq, dur, type = 'sine', vol = 0.15, slideTo = null) {
  if (muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator();
    const g = audio.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, audio.currentTime);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, audio.currentTime + dur);
    g.gain.setValueAtTime(vol, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination);
    o.start();
    o.stop(audio.currentTime + dur);
  } catch (e) { /* geluid niet beschikbaar */ }
}
const sfx = {
  flap:  () => tone(420, 0.12, 'square', 0.07, 700),
  score: () => { tone(880, 0.09, 'triangle', 0.12); setTimeout(() => tone(1320, 0.12, 'triangle', 0.12), 80); },
  hit:   () => tone(220, 0.3, 'sawtooth', 0.15, 60),
  die:   () => setTimeout(() => tone(300, 0.5, 'triangle', 0.12, 80), 150),
};

document.getElementById('muteBtn').addEventListener('click', (e) => {
  muted = !muted;
  e.currentTarget.textContent = muted ? '🔇' : '🔊';
  e.currentTarget.blur();
});

/* ---------- 4. Kleurenpaletten ---------- */
const PALETTES = [
  { top: [78, 192, 230],  bottom: [200, 240, 245], sun: [255, 240, 150] }, // dag
  { top: [255, 126, 95],  bottom: [254, 200, 130], sun: [255, 220, 160] }, // schemering
  { top: [12, 22, 50],    bottom: [44, 83, 120],   sun: [230, 235, 255] }, // nacht
];
const lerp = (a, b, t) => a + (b - a) * t;
const mix = (c1, c2, t) => c1.map((v, i) => Math.round(lerp(v, c2[i], t)));
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`;
const smooth = (t) => t * t * (3 - 2 * t);

let skyPhase = 0;      // vloeiend aflopend naar doel
let night = 0;         // 0 = dag, 1 = diepe nacht

/* ---------- 5. Spelstatus ---------- */
let state = 'ready';   // ready | playing | dead
let score = 0;
let best = Number(localStorage.getItem('flappy-best') || 0);
let time = 0;
let scrollX = 0;
let shake = 0;
let flash = 0;
let spawnTimer = 0;
let pipes = [];
let particles = [];
let popups = [];

const bird = { x: CFG.birdX, y: H / 2 - 30, vy: 0, rot: 0, wing: 0 };

// Decoratie
const clouds = Array.from({ length: 7 }, () => ({
  x: Math.random() * W,
  y: 40 + Math.random() * 230,
  s: 0.6 + Math.random() * 0.9,
  v: 6 + Math.random() * 10,
}));
const stars = Array.from({ length: 60 }, () => ({
  x: Math.random() * W,
  y: Math.random() * (H - GROUND_H - 120),
  r: Math.random() * 1.4 + 0.3,
  t: Math.random() * 6,
}));

const $ = (id) => document.getElementById(id);
$('startBest').textContent = best;

function reset() {
  state = 'ready';
  score = 0;
  pipes = [];
  particles = [];
  popups = [];
  spawnTimer = 0;
  bird.y = H / 2 - 30;
  bird.vy = 0;
  bird.rot = 0;
  shake = 0;
}

function start() {
  $('startScreen').classList.add('hidden');
  $('overScreen').classList.add('hidden');
  reset();
  state = 'playing';
  flap();
}

function flap() {
  if (state !== 'playing') return;
  bird.vy = CFG.flap;
  bird.wing = 1;
  sfx.flap();
  for (let i = 0; i < 5; i++) {
    particles.push({
      x: bird.x - 10, y: bird.y + 6,
      vx: -40 - Math.random() * 60, vy: 20 + Math.random() * 60,
      life: 0.5, max: 0.5, r: 2 + Math.random() * 3, color: '255,255,255',
    });
  }
}

function die() {
  if (state === 'dead') return;
  state = 'dead';
  sfx.hit(); sfx.die();
  shake = 0.35;
  flash = 1;
  for (let i = 0; i < 26; i++) {
    const a = Math.random() * Math.PI * 2;
    const sp = 80 + Math.random() * 220;
    particles.push({
      x: bird.x, y: bird.y,
      vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 60,
      life: 0.9, max: 0.9, r: 2 + Math.random() * 4,
      color: Math.random() < 0.5 ? '255,214,64' : '255,140,40',
    });
  }
  const isNew = score > best;
  if (isNew) { best = score; localStorage.setItem('flappy-best', best); }

  setTimeout(() => {
    $('finalScore').textContent = score;
    $('finalBest').textContent = best;
    $('startBest').textContent = best;
    $('newBest').classList.toggle('hidden', !isNew);
    const medal = $('medal');
    const tiers = [[40, 'plat', '💎'], [30, 'gold', '🥇'], [20, 'silver', '🥈'], [10, 'bronze', '🥉']];
    const t = tiers.find(([min]) => score >= min);
    medal.className = 'medal ' + (t ? t[1] : 'none');
    medal.textContent = t ? t[2] : '·';
    $('overScreen').classList.remove('hidden');
  }, 700);
}

/* ---------- 6. Invoer ---------- */
function action() {
  if (state === 'ready') return start();
  if (state === 'playing') return flap();
}
window.addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'KeyW'].includes(e.code)) {
    e.preventDefault();
    if (state === 'dead' && !$('overScreen').classList.contains('hidden')) return start();
    action();
  }
  if (e.code === 'Enter' && state === 'dead') start();
});
canvas.addEventListener('pointerdown', (e) => { e.preventDefault(); action(); });
$('playBtn').addEventListener('click', start);
$('retryBtn').addEventListener('click', start);

/* ---------- 7. Update-logica ---------- */
function spawnPipe() {
  const margin = 70;
  const top = margin + Math.random() * (H - GROUND_H - CFG.gap - margin * 2);
  pipes.push({ x: W + 20, top, passed: false });
}

function circleRect(cx, cy, r, rx, ry, rw, rh) {
  const nx = Math.max(rx, Math.min(cx, rx + rw));
  const ny = Math.max(ry, Math.min(cy, ry + rh));
  const dx = cx - nx, dy = cy - ny;
  return dx * dx + dy * dy < r * r;
}

function update(dt) {
  time += dt;

  // Lucht-fase: elke 8 punten naar volgende dagdeel
  const target = score / 8;
  skyPhase += (target - skyPhase) * Math.min(1, dt * 1.2);
  const p = skyPhase % 3;
  const idx = Math.floor(p);
  const f = smooth(p - idx);
  night = idx === 2 ? 1 - f : idx === 1 ? f * 0.7 : 0;
  if (idx === 1) night = f * 0.7;

  // Wolken
  clouds.forEach((c) => {
    c.x -= c.v * dt * (state === 'dead' ? 0.2 : 1);
    if (c.x < -120) { c.x = W + 80; c.y = 40 + Math.random() * 230; }
  });

  // Deeltjes
  particles.forEach((q) => {
    q.life -= dt; q.x += q.vx * dt; q.y += q.vy * dt; q.vy += 300 * dt;
  });
  particles = particles.filter((q) => q.life > 0);
  popups.forEach((q) => { q.life -= dt; q.y -= 40 * dt; });
  popups = popups.filter((q) => q.life > 0);

  shake = Math.max(0, shake - dt);
  flash = Math.max(0, flash - dt * 3);
  bird.wing = Math.max(0, bird.wing - dt * 3);

  if (state === 'ready') {
    bird.y = H / 2 - 30 + Math.sin(time * 4) * 8;
    bird.rot = 0;
    scrollX += CFG.speed * dt * 0.6;
    return;
  }

  if (state === 'playing') scrollX += CFG.speed * dt;

  // Vogel
  bird.vy += CFG.gravity * dt;
  bird.y += bird.vy * dt;
  const targetRot = Math.max(-0.45, Math.min(1.35, bird.vy / 520));
  bird.rot += (targetRot - bird.rot) * Math.min(1, dt * 12);

  const floorY = H - GROUND_H - CFG.birdR;
  if (bird.y > floorY) {
    bird.y = floorY;
    die();
    bird.vy = 0;
  }
  if (bird.y < CFG.birdR) { bird.y = CFG.birdR; bird.vy = Math.max(bird.vy, 0); }

  if (state !== 'playing') return;

  // Buizen
  spawnTimer -= dt;
  if (spawnTimer <= 0) { spawnPipe(); spawnTimer = CFG.spawnEvery; }

  pipes.forEach((pp) => {
    pp.x -= CFG.speed * dt;
    if (!pp.passed && pp.x + CFG.pipeW < bird.x) {
      pp.passed = true;
      score++;
      sfx.score();
      popups.push({ x: bird.x + 20, y: bird.y - 20, text: '+1', life: 0.8 });
    }
    const hitTop = circleRect(bird.x, bird.y, CFG.birdR - 2, pp.x, -10, CFG.pipeW, pp.top + 10);
    const hitBot = circleRect(bird.x, bird.y, CFG.birdR - 2, pp.x, pp.top + CFG.gap, CFG.pipeW, H);
    if (hitTop || hitBot) die();
  });
  pipes = pipes.filter((pp) => pp.x > -CFG.pipeW - 20);
}

/* ---------- 8. Tekenen ---------- */
function drawSky() {
  const p = skyPhase % 3;
  const idx = Math.floor(p);
  const f = smooth(p - idx);
  const A = PALETTES[idx], B = PALETTES[(idx + 1) % 3];
  const top = mix(A.top, B.top, f);
  const bottom = mix(A.bottom, B.bottom, f);
  const sun = mix(A.sun, B.sun, f);

  const g = ctx.createLinearGradient(0, 0, 0, H - GROUND_H);
  g.addColorStop(0, rgb(top));
  g.addColorStop(1, rgb(bottom));
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);

  // Sterren
  if (night > 0.05) {
    stars.forEach((s) => {
      const tw = 0.5 + 0.5 * Math.sin(time * 2 + s.t);
      ctx.globalAlpha = night * (0.4 + tw * 0.6);
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(s.x, s.y, s.r, 0, 7); ctx.fill();
    });
    ctx.globalAlpha = 1;
  }

  // Zon / maan
  const sx = 300, sy = 110 + night * 20;
  const glow = ctx.createRadialGradient(sx, sy, 8, sx, sy, 110);
  glow.addColorStop(0, `rgba(${sun[0]},${sun[1]},${sun[2]},.8)`);
  glow.addColorStop(1, `rgba(${sun[0]},${sun[1]},${sun[2]},0)`);
  ctx.fillStyle = glow;
  ctx.fillRect(sx - 120, sy - 120, 240, 240);
  ctx.fillStyle = rgb(sun);
  ctx.beginPath(); ctx.arc(sx, sy, 30, 0, 7); ctx.fill();
  if (night > 0.5) { // maankraters
    ctx.fillStyle = `rgba(150,160,190,${(night - 0.5) * 0.8})`;
    [[-8, -6, 6], [8, 8, 5], [4, -12, 3]].forEach(([dx, dy, r]) => {
      ctx.beginPath(); ctx.arc(sx + dx, sy + dy, r, 0, 7); ctx.fill();
    });
  }
}

function drawCloud(c) {
  ctx.save();
  ctx.translate(c.x, c.y);
  ctx.scale(c.s, c.s);
  ctx.fillStyle = `rgba(255,255,255,${0.85 - night * 0.55})`;
  ctx.beginPath();
  ctx.arc(0, 0, 22, 0, 7);
  ctx.arc(26, -10, 28, 0, 7);
  ctx.arc(56, 0, 22, 0, 7);
  ctx.rect(0, 0, 56, 22);
  ctx.fill();
  ctx.restore();
}

function drawHills(speed, base, amp, freq, color, seed) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) {
    const y = base + Math.sin((x + scrollX * speed) * freq + seed) * amp
                   + Math.sin((x + scrollX * speed) * freq * 2.3 + seed * 2) * amp * 0.4;
    ctx.lineTo(x, y);
  }
  ctx.lineTo(W, H);
  ctx.closePath();
  ctx.fill();
}

function drawCity() {
  // skyline-silhouet
  ctx.fillStyle = `rgba(${Math.round(70 - night * 40)},${Math.round(110 - night * 60)},${Math.round(140 - night * 60)},.55)`;
  const off = (scrollX * 0.15) % 160;
  for (let i = -1; i < 4; i++) {
    const bx = i * 160 - off;
    [[0, 70, 30], [34, 110, 26], [64, 85, 34], [102, 130, 28], [134, 60, 24]].forEach(([dx, h, w]) => {
      ctx.fillRect(bx + dx, H - GROUND_H - h, w, h + 2);
    });
  }
}

function drawPipe(pp) {
  const capH = 28, capExtra = 5;
  const bodyGrad = ctx.createLinearGradient(pp.x, 0, pp.x + CFG.pipeW, 0);
  bodyGrad.addColorStop(0, '#4a9a1c');
  bodyGrad.addColorStop(0.3, '#8fe04a');
  bodyGrad.addColorStop(0.6, '#6cc02f');
  bodyGrad.addColorStop(1, '#3d8216');

  const draw = (y, h, capY) => {
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(pp.x + 4, y, CFG.pipeW - 8, h);
    ctx.strokeStyle = '#2b5a0c'; ctx.lineWidth = 2.5;
    ctx.strokeRect(pp.x + 4, y, CFG.pipeW - 8, h);
    ctx.fillStyle = bodyGrad;
    ctx.fillRect(pp.x - capExtra, capY, CFG.pipeW + capExtra * 2, capH);
    ctx.strokeRect(pp.x - capExtra, capY, CFG.pipeW + capExtra * 2, capH);
    ctx.fillStyle = 'rgba(255,255,255,.28)';
    ctx.fillRect(pp.x + 10, y, 6, h);
    ctx.fillRect(pp.x - capExtra + 5, capY + 3, 6, capH - 6);
  };
  draw(-10, pp.top + 10, pp.top - capH);
  const by = pp.top + CFG.gap;
  draw(by, H, by);
}

function drawGround() {
  const y = H - GROUND_H;
  const g = ctx.createLinearGradient(0, y, 0, H);
  g.addColorStop(0, '#e8d98a');
  g.addColorStop(1, '#c8a95a');
  ctx.fillStyle = g;
  ctx.fillRect(0, y, W, GROUND_H);

  // gras
  ctx.fillStyle = '#7ed23a';
  ctx.fillRect(0, y, W, 16);
  ctx.fillStyle = '#5aa826';
  ctx.fillRect(0, y + 16, W, 4);
  const off = scrollX % 24;
  ctx.fillStyle = '#6dbb2e';
  for (let x = -24; x < W + 24; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x - off, y + 16);
    ctx.lineTo(x - off + 12, y);
    ctx.lineTo(x - off + 24, y + 16);
    ctx.fill();
  }
  // zand-details
  ctx.fillStyle = 'rgba(160,120,50,.25)';
  for (let x = -40; x < W + 40; x += 40) {
    ctx.fillRect(x - (scrollX % 40), y + 38, 18, 4);
    ctx.fillRect(x - (scrollX % 40) + 20, y + 58, 12, 4);
  }
  ctx.fillStyle = 'rgba(0,0,0,.12)';
  ctx.fillRect(0, y + 20, W, 3);
}

function drawBird() {
  ctx.save();
  ctx.translate(bird.x, bird.y);
  ctx.rotate(bird.rot);

  // schaduw
  ctx.fillStyle = 'rgba(0,0,0,.18)';
  ctx.beginPath(); ctx.ellipse(2, 6, 17, 14, 0, 0, 7); ctx.fill();

  // staart
  ctx.fillStyle = '#e8a410';
  ctx.beginPath();
  ctx.moveTo(-14, -2); ctx.lineTo(-26, -8); ctx.lineTo(-24, 0); ctx.lineTo(-26, 6); ctx.lineTo(-14, 4);
  ctx.fill();

  // lichaam
  const bg = ctx.createRadialGradient(-4, -6, 2, 0, 0, 20);
  bg.addColorStop(0, '#fff09a');
  bg.addColorStop(0.6, '#ffd23c');
  bg.addColorStop(1, '#f0a410');
  ctx.fillStyle = bg;
  ctx.strokeStyle = '#6b4208'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.ellipse(0, 0, 18, 15, 0, 0, 7); ctx.fill(); ctx.stroke();

  // buik
  ctx.fillStyle = '#fff6d0';
  ctx.beginPath(); ctx.ellipse(4, 7, 10, 6, 0.1, 0, 7); ctx.fill();

  // vleugel (klapt)
  const flapAngle = Math.sin(time * 25) * 0.5 * (state === 'dead' ? 0 : 1) + bird.wing * -0.9;
  ctx.save();
  ctx.translate(-5, 3);
  ctx.rotate(flapAngle);
  ctx.fillStyle = '#ffc02a';
  ctx.strokeStyle = '#6b4208'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.ellipse(-3, 0, 11, 6.5, -0.2, 0, 7); ctx.fill(); ctx.stroke();
  ctx.restore();

  // oog
  ctx.fillStyle = '#fff';
  ctx.beginPath(); ctx.arc(8, -6, 6.2, 0, 7); ctx.fill();
  ctx.strokeStyle = '#6b4208'; ctx.lineWidth = 1.6; ctx.stroke();
  ctx.fillStyle = '#1b1b1b';
  const dead = state === 'dead';
  if (dead) {
    ctx.lineWidth = 1.8; ctx.beginPath();
    ctx.moveTo(6, -8); ctx.lineTo(11, -3); ctx.moveTo(11, -8); ctx.lineTo(6, -3); ctx.stroke();
  } else {
    ctx.beginPath(); ctx.arc(10, -6, 2.8, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(11, -7, 1, 0, 7); ctx.fill();
  }

  // snavel
  ctx.fillStyle = '#ff7a2a';
  ctx.strokeStyle = '#6b4208'; ctx.lineWidth = 1.8;
  ctx.beginPath(); ctx.moveTo(12, 0); ctx.quadraticCurveTo(26, -2, 24, 3); ctx.quadraticCurveTo(26, 8, 11, 7); ctx.closePath();
  ctx.fill(); ctx.stroke();
  ctx.strokeStyle = '#a63e08'; ctx.beginPath(); ctx.moveTo(13, 3.5); ctx.lineTo(23, 3.5); ctx.stroke();

  ctx.restore();
}

function drawParticles() {
  particles.forEach((q) => {
    ctx.fillStyle = `rgba(${q.color},${Math.max(0, q.life / q.max)})`;
    ctx.beginPath(); ctx.arc(q.x, q.y, q.r * (q.life / q.max + 0.3), 0, 7); ctx.fill();
  });
  popups.forEach((q) => {
    ctx.globalAlpha = Math.min(1, q.life * 2);
    ctx.font = '700 22px Fredoka, sans-serif';
    ctx.textAlign = 'center';
    ctx.lineWidth = 4; ctx.strokeStyle = '#2a2a2a';
    ctx.strokeText(q.text, q.x, q.y);
    ctx.fillStyle = '#ffe45e';
    ctx.fillText(q.text, q.x, q.y);
    ctx.globalAlpha = 1;
  });
}

function drawScore() {
  if (state === 'ready') return;
  const pop = 1 + Math.max(0, 0.25 - (time % 1000) * 0) ; // basisschaal
  ctx.save();
  ctx.font = '700 64px Fredoka, sans-serif';
  ctx.textAlign = 'center';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 9;
  ctx.strokeStyle = 'rgba(30,30,40,.9)';
  ctx.translate(W / 2, 92);
  ctx.scale(pop, pop);
  ctx.strokeText(score, 0, 0);
  ctx.fillStyle = '#fff';
  ctx.fillText(score, 0, 0);
  ctx.restore();
}

function render() {
  ctx.save();
  if (shake > 0) {
    const m = shake * 30;
    ctx.translate((Math.random() - 0.5) * m, (Math.random() - 0.5) * m);
  }

  drawSky();
  clouds.forEach(drawCloud);

  const hillDark = 1 - night * 0.6;
  const c = (r, g, b) => `rgb(${Math.round(r * hillDark)},${Math.round(g * hillDark)},${Math.round(b * hillDark)})`;
  drawHills(0.12, H - GROUND_H - 120, 24, 0.012, c(120, 190, 150), 1);
  drawCity();
  drawHills(0.3, H - GROUND_H - 60, 20, 0.02, c(80, 170, 100), 4);
  drawHills(0.5, H - GROUND_H - 24, 12, 0.03, c(60, 150, 70), 9);

  pipes.forEach(drawPipe);
  drawGround();
  drawBird();
  drawParticles();
  drawScore();

  // nacht-sfeer
  if (night > 0) {
    ctx.fillStyle = `rgba(10,15,40,${night * 0.22})`;
    ctx.fillRect(0, 0, W, H);
  }
  // klap-flits
  if (flash > 0) {
    ctx.fillStyle = `rgba(255,255,255,${flash * 0.7})`;
    ctx.fillRect(0, 0, W, H);
  }
  ctx.restore();
}

/* ---------- 9. Game-loop ---------- */
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.033, (now - last) / 1000);
  last = now;
  update(dt);
  render();
  requestAnimationFrame(loop);
}
reset();
requestAnimationFrame(loop);
