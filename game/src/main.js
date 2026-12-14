// Lantern Tide — cast, hook and reel fish at dusk before the light runs out.
// Earn 500 coins or land the legendary Moon Koi to win the evening.
import { SPECIES, GOAL_COINS, SESSION_SECONDS, UPGRADES } from './config.js';
import { sfx, setMuted, isMuted } from './audio.js';

const W = 1280, H = 800, WATER_Y = 330, FLOOR_Y = 764;
const PLAY_R = 962; // right edge of the water, panel sits beyond it
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const el = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
let seed = Number(params.get('seed') || 7);
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;

const S = {
  state: 'title', t: 0, timeLeft: SESSION_SECONDS,
  coins: 0, caught: 0, best: null,
  upgrades: { rod: false, lure: false, line: false },
  power: 0, powerDir: 1, angle: -0.9,
  lure: { x: 300, y: WATER_Y - 120, vx: 0, vy: 0, depth: 0.3, jig: 0 },
  fish: [], particles: [], bubbles: [], ripples: [], floaters: [],
  hooked: null, biteTimer: 0, biteWindow: 0, interested: null,
  tension: 0, distance: 0, fishPull: 0, pullTimer: 0, reelHeld: false,
  message: '', messageT: 0, shake: 0, ended: false,
};

function spawnFish() {
  const total = SPECIES.reduce((s, f) => s + f.rarity, 0);
  let roll = rnd() * total, sp = SPECIES[0];
  for (const f of SPECIES) { roll -= f.rarity; if (roll <= 0) { sp = f; break; } }
  const dir = rnd() < 0.5 ? 1 : -1;
  return {
    sp, dir, x: 340 + rnd() * 580, phase: rnd() * Math.PI * 2,
    y: WATER_Y + 40 + sp.depth * (FLOOR_Y - WATER_Y - 90) + (rnd() - 0.5) * 46,
    speed: (14 + rnd() * 22) * (1.15 - sp.size * 0.25),
    curiosity: 0, state: 'cruise',
  };
}
for (let i = 0; i < 11; i++) S.fish.push(spawnFish());
for (let i = 0; i < 40; i++) S.bubbles.push({ x: 300 + rnd() * 640, y: WATER_Y + rnd() * 420, r: 1 + rnd() * 3, v: 12 + rnd() * 26 });

function hint(text) { el('hint').innerHTML = text; }
function say(text) { S.message = text; S.messageT = 2.6; }

function refreshHud() {
  el('coins').textContent = `🪙 ${S.coins}`;
  const m = Math.floor(Math.max(0, S.timeLeft) / 60), s = Math.floor(Math.max(0, S.timeLeft) % 60);
  el('timer').textContent = `🌆 ${m}:${String(s).padStart(2, '0')}`;
  el('caught').textContent = `🎣 ${S.caught} caught`;
  for (const key of Object.keys(UPGRADES)) {
    const btn = el(`buy-${key}`);
    btn.disabled = S.upgrades[key] || S.coins < UPGRADES[key].cost;
    if (S.upgrades[key]) btn.firstChild.textContent = `${UPGRADES[key].label} · owned ✓`;
  }
}

for (const key of Object.keys(UPGRADES)) {
  el(`buy-${key}`).addEventListener('click', () => {
    if (S.upgrades[key] || S.coins < UPGRADES[key].cost) return;
    S.coins -= UPGRADES[key].cost; S.upgrades[key] = true;
    sfx.buy(); say(`${UPGRADES[key].label} ready!`); refreshHud();
  });
}

function reset() {
  Object.assign(S, {
    state: 'aim', timeLeft: SESSION_SECONDS, coins: 0, caught: 0, best: null,
    upgrades: { rod: false, lure: false, line: false }, hooked: null, ended: false,
  });
  el('log').innerHTML = ''; el('card').hidden = true;
  for (const key of Object.keys(UPGRADES)) {
    el(`buy-${key}`).firstChild.textContent = `${UPGRADES[key].label} · ${UPGRADES[key].cost}🪙`;
  }
  hint('Press <b>Space</b> or click to start the cast meter, again to cast. Aim for deep water — the big ones cruise low.');
  refreshHud();
}

function startCastMeter() {
  S.state = 'power'; S.power = 0; S.powerDir = 1;
  hint('Press again to cast! The gold zone throws farthest.');
}

function cast() {
  const reach = S.upgrades.rod ? 1.18 : 1;
  const sweet = 1 - Math.abs(S.power - 0.82) * 0.55;
  const speed = (520 + S.power * 560) * reach * sweet;
  S.lure.x = 292; S.lure.y = WATER_Y - 168;
  S.lure.vx = Math.cos(-0.72) * speed; S.lure.vy = Math.sin(-0.72) * speed;
  S.state = 'cast'; sfx.cast();
  hint('The lure flies… then use <b>↑ ↓</b> to set its depth and tap <b>Space</b> to jig it.');
}

function splash(x, y, n = 16) {
  for (let i = 0; i < n; i++) {
    S.particles.push({ x, y, vx: (rnd() - 0.5) * 170, vy: -50 - rnd() * 150, life: 0.75, kind: 'drop' });
  }
  S.ripples.push({ x, y: WATER_Y + 4, r: 6, life: 1 });
  S.ripples.push({ x, y: WATER_Y + 4, r: 2, life: 1.25 });
}

// Golden celebration burst for the catch moment: sparks, rings, rising coins.
function celebrate(x, y, big) {
  const n = big ? 90 : 52;
  for (let i = 0; i < n; i++) {
    const a = rnd() * Math.PI * 2, sp = 60 + rnd() * (big ? 340 : 230);
    S.particles.push({
      x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 130,
      life: 0.9 + rnd() * 0.7, kind: rnd() < 0.3 ? 'coin' : 'spark',
    });
  }
  for (let i = 0; i < 3; i++) S.ripples.push({ x, y: WATER_Y + 5, r: 8 + i * 14, life: 1.3 });
}

function beginWait() {
  S.state = 'wait'; S.lure.depth = 0.12; S.biteTimer = 0; S.interested = null;
  sfx.splash();
}

function hookFish(fish) {
  S.hooked = fish; fish.state = 'hooked';
  S.state = 'reel'; S.tension = 0.35;
  S.distance = clamp((fish.x - 300) / 620, 0.35, 1);
  S.pullTimer = 0.6; S.fishPull = 0;
  sfx.hook(); splash(fish.x, WATER_Y + 6, 22);
  hint('<b>Hold</b> Space/click to reel. Keep the tension needle in the green — ease off when the fish surges!');
}

function loseFish(why) {
  if (S.hooked) { S.hooked.state = 'cruise'; S.hooked.curiosity = 0; }
  S.hooked = null; S.state = 'aim'; S.shake = 0.35;
  sfx.snap(); say(why);
  hint('Cast again — the tide is still kind. Deep water, slow jig.');
}

function landFish() {
  const fish = S.hooked, sp = fish.sp;
  const kg = (sp.size * (0.7 + rnd() * 0.9)).toFixed(1);
  const value = Math.round(sp.value * (0.8 + rnd() * 0.5));
  S.coins += value; S.caught += 1;
  if (!S.best || value > S.best.value) S.best = { name: sp.name, value };
  const li = document.createElement('li');
  li.innerHTML = `${sp.emoji} <b>${sp.name}</b> ${kg}kg · +${value}🪙`;
  el('log').prepend(li);
  while (el('log').children.length > 7) el('log').lastChild.remove();
  S.fish = S.fish.filter((f) => f !== fish);
  S.fish.push(spawnFish());
  S.hooked = null;
  celebrate(212, WATER_Y - 44, sp.value >= 130);
  splash(330, WATER_Y + 4, 30);
  S.floaters.push({ x: 170, y: WATER_Y - 118, text: `+${value} 🪙`, life: 1.8, size: sp.value >= 130 ? 42 : 33 });
  sfx.catchJingle(sp.value >= 130); sfx.coin();
  const stars = '⭐'.repeat(sp.value >= 130 ? 5 : sp.value >= 55 ? 4 : sp.value >= 30 ? 3 : sp.value >= 15 ? 2 : 1);
  showCard(`${sp.emoji} ${sp.name}!`, `${stars}<br>${kg} kg · sold for <b>${value} coins</b>.<br>${sp.name === 'Moon Koi' ? 'The legend of Lantern Tide is yours!' : 'The lantern glows a little brighter.'}`);
  S.state = 'card';
  refreshHud();
  if (sp.name === 'Moon Koi' || S.coins >= GOAL_COINS) endGame(true);
}

function showCard(title, body) {
  const card = el('card');
  card.innerHTML = `<div class="big">🎣</div><h2>${title}</h2><p>${body}</p><p class="keep">Click or press Space to keep fishing</p>`;
  card.hidden = false;
  card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
}

function endGame(won) {
  if (S.ended) return;
  S.ended = true; S.state = 'over';
  const card = el('card');
  card.innerHTML = won
    ? `<div class="big">🏮</div><h2>The tide provides!</h2><p>You earned <b>${S.coins} coins</b> and caught ${S.caught} fish${S.best ? `, best a ${S.best.name} worth ${S.best.value}` : ''}.</p><p>Press <b>R</b> to fish another evening.</p>`
    : `<div class="big">🌙</div><h2>Night falls</h2><p>The lantern dims with <b>${S.coins} coins</b> and ${S.caught} fish caught. The Moon Koi slips away… this time.</p><p>Press <b>R</b> to try again.</p>`;
  card.hidden = false;
  if (won) sfx.win(); else sfx.lose();
}

function press() {
  if (S.state === 'title') { reset(); return; }
  if (S.state === 'card') { el('card').hidden = true; S.state = 'aim'; hint('Cast again! <b>Space</b> starts the meter.'); return; }
  if (S.state === 'aim') startCastMeter();
  else if (S.state === 'power') cast();
  else if (S.state === 'wait') {
    S.lure.jig = 1;
    if (S.interested && S.biteWindow > 0) hookFish(S.interested);
  }
}
canvas.addEventListener('pointerdown', () => { S.reelHeld = true; press(); });
window.addEventListener('pointerup', () => { S.reelHeld = false; });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { S.reelHeld = true; press(); } }
  if (e.code === 'KeyR') reset();
  if (e.code === 'KeyM') { setMuted(!isMuted()); say(isMuted() ? 'Sound off' : 'Sound on'); }
  S.keys = S.keys || {}; S.keys[e.code] = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') S.reelHeld = false;
  if (S.keys) S.keys[e.code] = false;
});

function update(dt) {
  S.t += dt;
  if (S.messageT > 0) S.messageT -= dt;
  if (S.shake > 0) S.shake -= dt;
  if (!['title', 'over', 'card'].includes(S.state)) {
    S.timeLeft -= dt;
    if (S.timeLeft <= 0) { S.timeLeft = 0; endGame(S.coins >= GOAL_COINS); }
    refreshHud();
  }
  for (const b of S.bubbles) {
    b.y -= b.v * dt; b.x += Math.sin(S.t * 2 + b.y * 0.05) * 6 * dt;
    if (b.y < WATER_Y + 8) { b.y = FLOOR_Y - 10; b.x = 300 + rnd() * 640; }
  }
  S.particles = S.particles.filter((p) => (p.life -= dt) > 0);
  for (const p of S.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += (p.kind === 'spark' ? 300 : p.kind === 'coin' ? 430 : 520) * dt;
    if (p.kind !== 'drop') p.vx *= (1 - dt * 1.4);
  }
  S.floaters = S.floaters.filter((f) => (f.life -= dt) > 0);
  for (const f of S.floaters) f.y -= 42 * dt;
  S.ripples = S.ripples.filter((r) => (r.life -= dt * 0.7) > 0);
  for (const r of S.ripples) r.r += 46 * dt;
  if (rnd() < dt * 0.7) S.ripples.push({ x: 340 + rnd() * 580, y: WATER_Y + 6 + rnd() * 26, r: 4, life: 0.8 });

  // Fish cruising and curiosity toward the lure.
  const lureY = WATER_Y + 30 + S.lure.depth * (FLOOR_Y - WATER_Y - 80);
  for (const f of S.fish) {
    if (f.state === 'hooked') continue;
    const homeY = WATER_Y + 40 + f.sp.depth * (FLOOR_Y - WATER_Y - 90);
    let tx = null, ty = homeY + Math.sin(S.t * 0.9 + f.phase) * 14;
    if (S.state === 'wait') {
      const dx = S.lure.x - f.x, dy = lureY - f.y;
      const dist = Math.hypot(dx, dy);
      const notice = (S.upgrades.lure ? 300 : 210) * (0.7 + S.lure.jig * 0.7);
      if (dist < notice) {
        f.curiosity = clamp(f.curiosity + dt * (S.lure.jig > 0.25 ? 0.55 : 0.22) * (1.25 - f.sp.fight * 0.3), 0, 1);
        tx = S.lure.x - f.dir * 34; ty = lureY + Math.sin(S.t * 3 + f.phase) * 5;
        if (f.curiosity >= 1 && !S.interested) {
          S.interested = f; S.biteWindow = 1.15; sfx.bite();
          hint('❗ A bite! Press <b>Space</b> now to set the hook!');
        }
      } else f.curiosity = clamp(f.curiosity - dt * 0.12, 0, 1);
    }
    if (tx !== null && f.curiosity > 0.25) {
      f.x += clamp(tx - f.x, -1, 1) * (46 + f.curiosity * 66) * dt;
      f.dir = tx >= f.x ? 1 : -1;
    } else {
      f.x += f.dir * f.speed * dt;
      if (f.x > PLAY_R - 30) f.dir = -1;
      if (f.x < 322) f.dir = 1;
    }
    f.y += (ty - f.y) * Math.min(1, dt * 1.6);
  }
  if (S.lure.jig > 0) S.lure.jig = Math.max(0, S.lure.jig - dt * 1.4);

  if (S.state === 'power') {
    S.power += S.powerDir * dt * 1.15;
    if (S.power > 1) { S.power = 1; S.powerDir = -1; }
    if (S.power < 0) { S.power = 0; S.powerDir = 1; }
  } else if (S.state === 'cast') {
    S.lure.vy += 900 * dt;
    S.lure.x += S.lure.vx * dt; S.lure.y += S.lure.vy * dt;
    if (S.lure.y >= WATER_Y + 6) {
      S.lure.x = clamp(S.lure.x, 360, PLAY_R - 40);
      splash(S.lure.x, WATER_Y + 4, 20); beginWait();
    }
  } else if (S.state === 'wait') {
    const keys = S.keys || {};
    if (keys.ArrowDown || keys.KeyS) S.lure.depth = clamp(S.lure.depth + dt * 0.42, 0.04, 0.97);
    if (keys.ArrowUp || keys.KeyW) S.lure.depth = clamp(S.lure.depth - dt * 0.42, 0.04, 0.97);
    if (S.biteWindow > 0) {
      S.biteWindow -= dt;
      if (S.biteWindow <= 0 && S.interested) {
        S.interested.curiosity = 0.35; S.interested = null;
        say('It slipped away…'); hint('Too slow! Jig the lure (<b>Space</b>) and strike the instant you see ❗.');
      }
    }
  } else if (S.state === 'reel' && S.hooked) {
    const f = S.hooked;
    S.pullTimer -= dt;
    if (S.pullTimer <= 0) {
      S.pullTimer = 0.7 + rnd() * 1.1;
      S.fishPull = rnd() < 0.42 ? f.sp.fight * (0.8 + rnd() * 0.7) : f.sp.fight * 0.22;
      if (S.fishPull > f.sp.fight * 0.75) say('It surges — ease off!');
    }
    const lineFactor = S.upgrades.line ? 0.68 : 1;
    if (S.reelHeld) {
      S.tension += dt * (0.34 + S.fishPull * 0.5) * lineFactor;
      S.distance -= dt * (S.upgrades.rod ? 0.21 : 0.16) * (1.15 - f.sp.fight * 0.22);
      if (rnd() < dt * 14) sfx.reelTick();
    } else {
      S.tension -= dt * 0.55;
      S.distance += dt * S.fishPull * 0.045;
    }
    S.tension = clamp(S.tension, 0, 1.15);
    f.x = 330 + S.distance * 600 + Math.sin(S.t * 7) * 9;
    f.y = WATER_Y + 46 + f.sp.depth * 300 + Math.sin(S.t * 5.2) * 16;
    f.dir = -1;
    if (rnd() < dt * 6) splash(f.x, WATER_Y + 5, 5);
    if (S.tension >= 1) loseFish('Snap! The line gave way.');
    else if (S.distance <= 0.02) landFish();
    else if (S.distance > 1.12) loseFish('It shook the hook and vanished.');
  }
}

// ---------- rendering ----------
function rounded(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawSky() {
  const dusk = clamp(1 - S.timeLeft / SESSION_SECONDS, 0, 1);
  const g = ctx.createLinearGradient(0, 0, 0, WATER_Y);
  g.addColorStop(0, dusk > 0.6 ? '#1d1647' : '#2e2266');
  g.addColorStop(0.38, '#6d3a78'); g.addColorStop(0.68, '#c65a72');
  g.addColorStop(0.88, '#f28a52'); g.addColorStop(1, '#ffc46b');
  ctx.fillStyle = g; ctx.fillRect(0, 0, PLAY_R + 40, WATER_Y);
  // stars fade in as night falls
  ctx.fillStyle = 'rgba(255,244,214,.85)';
  for (let i = 0; i < 70; i++) {
    const x = (i * 173) % 960, y = (i * 97) % 190;
    ctx.globalAlpha = (0.25 + dusk * 0.75) * (0.5 + 0.5 * Math.sin(S.t * 2 + i));
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.globalAlpha = 1;
  // low sun with halo, sinking as time passes
  const sunY = 250 + dusk * 66;
  const halo = ctx.createRadialGradient(740, sunY, 8, 740, sunY, 190);
  halo.addColorStop(0, 'rgba(255,205,120,.85)'); halo.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = halo; ctx.fillRect(500, 20, 480, 320);
  const sunG = ctx.createRadialGradient(740, sunY - 12, 6, 740, sunY, 54);
  sunG.addColorStop(0, '#fff3c4'); sunG.addColorStop(0.7, '#ffd98a'); sunG.addColorStop(1, '#ffab5e');
  ctx.fillStyle = sunG; ctx.beginPath(); ctx.arc(740, sunY, 52, 0, 7); ctx.fill();
  // crescent moon rising opposite the sun
  ctx.save(); ctx.globalAlpha = 0.35 + dusk * 0.65;
  ctx.fillStyle = '#f4f7ff'; ctx.shadowColor = '#cdd9ff'; ctx.shadowBlur = 18;
  ctx.beginPath();
  ctx.arc(150, 82, 24, Math.PI * 0.42, Math.PI * 1.58);
  ctx.arc(166, 82, 19, Math.PI * 1.5, Math.PI * 0.5, true);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  // birds heading home, little ink chevrons
  ctx.strokeStyle = 'rgba(28,18,54,.8)'; ctx.lineWidth = 2.4; ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const bx = ((i * 137 + S.t * 22) % 1080) - 60, by = 92 + (i % 3) * 30 + Math.sin(S.t * 2 + i) * 5;
    const flap = Math.sin(S.t * 7 + i * 1.6) * 5;
    ctx.beginPath();
    ctx.moveTo(bx - 11, by + flap); ctx.quadraticCurveTo(bx - 3, by - 4, bx, by);
    ctx.quadraticCurveTo(bx + 3, by - 4, bx + 11, by + flap); ctx.stroke();
  }
  // mountain silhouettes, two parallax layers
  for (const [base, amp, color] of [[WATER_Y, 120, '#4a356e'], [WATER_Y, 74, '#33255c']]) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, base);
    for (let x = 0; x <= PLAY_R + 40; x += 40) {
      ctx.lineTo(x, base - amp * (0.45 + 0.55 * Math.abs(Math.sin(x * 0.011 + amp))));
    }
    ctx.lineTo(PLAY_R + 40, base); ctx.closePath(); ctx.fill();
  }
  // lighthouse on the far point, sweeping its beam as dusk deepens
  const lhX = 922, lhBase = WATER_Y - 6;
  ctx.fillStyle = '#241a4a';
  ctx.beginPath(); ctx.moveTo(lhX - 34, lhBase); ctx.lineTo(lhX + 40, lhBase);
  ctx.lineTo(lhX + 18, lhBase - 34); ctx.lineTo(lhX - 14, lhBase - 34); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f2e7d5'; ctx.fillRect(lhX - 9, lhBase - 108, 18, 76);
  ctx.fillStyle = '#c64b4b';
  ctx.fillRect(lhX - 9, lhBase - 92, 18, 13); ctx.fillRect(lhX - 9, lhBase - 62, 18, 13);
  ctx.fillStyle = '#241a4a'; ctx.fillRect(lhX - 12, lhBase - 122, 24, 15);
  ctx.beginPath(); ctx.moveTo(lhX - 14, lhBase - 122); ctx.lineTo(lhX, lhBase - 140);
  ctx.lineTo(lhX + 14, lhBase - 122); ctx.closePath(); ctx.fill();
  const lampOn = 0.35 + dusk * 0.65;
  ctx.fillStyle = `rgba(255,220,140,${lampOn})`;
  ctx.fillRect(lhX - 6, lhBase - 119, 12, 10);
  const beamA = Math.sin(S.t * 0.45) * 0.5 - 2.55;
  const beam = ctx.createLinearGradient(lhX, lhBase - 114, lhX + Math.cos(beamA) * 340, lhBase - 114 + Math.sin(beamA) * 340);
  beam.addColorStop(0, `rgba(255,224,150,${0.34 * lampOn})`); beam.addColorStop(1, 'rgba(255,224,150,0)');
  ctx.fillStyle = beam; ctx.beginPath(); ctx.moveTo(lhX, lhBase - 114);
  ctx.lineTo(lhX + Math.cos(beamA - 0.09) * 350, lhBase - 114 + Math.sin(beamA - 0.09) * 350);
  ctx.lineTo(lhX + Math.cos(beamA + 0.09) * 350, lhBase - 114 + Math.sin(beamA + 0.09) * 350);
  ctx.closePath(); ctx.fill();
  // drifting clouds
  ctx.fillStyle = 'rgba(255,190,170,.35)';
  for (let i = 0; i < 5; i++) {
    const x = ((i * 260 + S.t * (6 + i * 2)) % 1120) - 80, y = 56 + i * 34;
    ctx.beginPath(); ctx.ellipse(x, y, 74, 15, 0, 0, 7); ctx.ellipse(x + 44, y + 5, 52, 12, 0, 0, 7); ctx.fill();
  }
}

function drawWater() {
  const g = ctx.createLinearGradient(0, WATER_Y, 0, H);
  g.addColorStop(0, '#3d87a3'); g.addColorStop(0.3, '#25607f');
  g.addColorStop(0.65, '#173d63'); g.addColorStop(1, '#0b1e3d');
  ctx.fillStyle = g; ctx.fillRect(0, WATER_Y, PLAY_R + 40, H - WATER_Y);
  // warm sunset wash bleeding into the top of the water
  const wash = ctx.createLinearGradient(0, WATER_Y, 0, WATER_Y + 130);
  wash.addColorStop(0, 'rgba(255,160,90,.34)'); wash.addColorStop(1, 'rgba(255,160,90,0)');
  ctx.fillStyle = wash; ctx.fillRect(0, WATER_Y, PLAY_R + 40, 130);
  // sun glitter path, brighter and wider
  for (let i = 0; i < 52; i++) {
    const y = WATER_Y + 7 + i * 8.4;
    const w = 34 + i * 3.1 + Math.sin(S.t * 3.2 + i * 1.7) * 26;
    ctx.fillStyle = i % 3 ? 'rgba(255,205,120,.55)' : 'rgba(255,240,200,.8)';
    ctx.globalAlpha = Math.max(0, 0.5 - i * 0.0085);
    rounded(740 - w / 2 + Math.sin(i * 7.3 + S.t * 0.8) * 26, y, w, 3.4, 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // animated surface wavelets catching the light
  ctx.strokeStyle = 'rgba(190,235,255,.5)'; ctx.lineWidth = 2; ctx.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const wx = 320 + ((i * 173 + S.t * (14 + (i % 4) * 5)) % 640);
    const wy = WATER_Y + 10 + (i % 6) * 15;
    ctx.globalAlpha = 0.16 + 0.2 * Math.abs(Math.sin(S.t * 1.8 + i * 2.1));
    ctx.beginPath(); ctx.moveTo(wx, wy);
    ctx.quadraticCurveTo(wx + 13, wy - 3.5, wx + 27, wy); ctx.stroke();
  }
  ctx.globalAlpha = 1;
  // drifting plankton sparkles deep down
  ctx.fillStyle = 'rgba(160,255,230,.75)';
  for (let i = 0; i < 42; i++) {
    const px = 320 + ((i * 211) % 630), py = WATER_Y + 130 + ((i * 149) % 300);
    ctx.globalAlpha = 0.12 + 0.3 * Math.abs(Math.sin(S.t * 1.3 + i * 1.9));
    ctx.beginPath(); ctx.arc(px + Math.sin(S.t * 0.6 + i) * 7, py, 1.7, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // god rays under the surface
  ctx.fillStyle = 'rgba(160,220,255,.07)';
  for (let i = 0; i < 5; i++) {
    const x = 420 + i * 120 + Math.sin(S.t * 0.4 + i) * 16;
    ctx.beginPath(); ctx.moveTo(x, WATER_Y); ctx.lineTo(x + 52, WATER_Y);
    ctx.lineTo(x + 130, FLOOR_Y); ctx.lineTo(x + 30, FLOOR_Y); ctx.closePath(); ctx.fill();
  }
  // sandy floor, rocks and weeds
  ctx.fillStyle = '#173a52'; ctx.beginPath(); ctx.moveTo(0, FLOOR_Y);
  for (let x = 0; x <= PLAY_R + 40; x += 60) ctx.lineTo(x, FLOOR_Y + Math.sin(x * 0.02) * 9);
  ctx.lineTo(PLAY_R + 40, H); ctx.lineTo(0, H); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = 'rgba(90,200,160,.55)'; ctx.lineWidth = 4; ctx.lineCap = 'round';
  for (let i = 0; i < 16; i++) {
    const x = 330 + i * 40 + (i % 3) * 9;
    ctx.beginPath(); ctx.moveTo(x, FLOOR_Y + 16);
    ctx.quadraticCurveTo(x + Math.sin(S.t * 1.6 + i) * 12, FLOOR_Y - 34, x + Math.sin(S.t * 1.6 + i + 1) * 18, FLOOR_Y - 62 - (i % 4) * 13);
    ctx.stroke();
  }
  for (const b of S.bubbles) {
    ctx.strokeStyle = 'rgba(200,240,255,.5)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 7); ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(255,255,255,.55)';
  for (const r of S.ripples) {
    ctx.globalAlpha = r.life * 0.6; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.ellipse(r.x, r.y, r.r, r.r * 0.24, 0, 0, 7); ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

function drawFish(f) {
  const s = f.sp.size * 1.22, wig = Math.sin(S.t * (f.state === 'hooked' ? 16 : 6) + f.phase);
  ctx.save(); ctx.translate(f.x, f.y); ctx.scale(f.dir * s, s);
  const glow = f.sp.name === 'Moon Koi' || f.sp.name === 'Golden Carp';
  if (glow) { ctx.shadowColor = f.sp.hue; ctx.shadowBlur = 26; }
  // tail
  ctx.fillStyle = f.sp.hue;
  ctx.beginPath(); ctx.moveTo(-26, 0);
  ctx.lineTo(-46, -15 + wig * 6); ctx.lineTo(-42, 0); ctx.lineTo(-46, 15 + wig * 6);
  ctx.closePath(); ctx.fill();
  // body
  const body = ctx.createLinearGradient(0, -18, 0, 18);
  body.addColorStop(0, f.sp.hue); body.addColorStop(1, f.sp.belly);
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, 34, 17, 0, 0, 7); ctx.fill();
  // fin + stripes
  ctx.fillStyle = 'rgba(255,255,255,.45)';
  ctx.beginPath(); ctx.ellipse(-2, -15, 13, 7, -0.5, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(30,30,70,.28)'; ctx.lineWidth = 4;
  for (const x of [-14, -2, 10]) { ctx.beginPath(); ctx.moveTo(x, -14); ctx.quadraticCurveTo(x + 5, 0, x, 14); ctx.stroke(); }
  // scale shimmer + glossy back highlight
  ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.6;
  for (const [sx, sy] of [[-18, -6], [-8, 2], [2, -7], [12, 1], [-13, 7], [6, 8]]) {
    ctx.beginPath(); ctx.arc(sx, sy, 5, 0.3, 2.6); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,255,255,.38)';
  ctx.beginPath(); ctx.ellipse(2, -10, 20, 5, -0.12, 0, 7); ctx.fill();
  // pectoral fin, paddling
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.save(); ctx.translate(8, 7); ctx.rotate(0.6 + wig * 0.35);
  ctx.beginPath(); ctx.ellipse(0, 6, 5, 10, 0, 0, 7); ctx.fill(); ctx.restore();
  // eye and mouth
  ctx.fillStyle = '#16213c'; ctx.beginPath(); ctx.arc(22, -5, 3.4, 0, 7); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(23, -6, 1.2, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(22,33,60,.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(30, 3, 4.5, 0.4, 2.4); ctx.stroke();
  ctx.restore();
  if (S.interested === f && S.biteWindow > 0) {
    const bob = Math.sin(S.t * 14) * 5;
    const bx = f.x, by = f.y - 62 + bob;
    // pulsing alert rings on the water around the striking fish
    for (let i = 0; i < 2; i++) {
      const rr = 26 + ((S.t * 90 + i * 34) % 68);
      ctx.strokeStyle = `rgba(255,210,77,${0.75 - rr / 130})`; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.ellipse(f.x, WATER_Y + 6, rr, rr * 0.22, 0, 0, 7); ctx.stroke();
    }
    ctx.save(); ctx.shadowColor = '#ffd24d'; ctx.shadowBlur = 22;
    ctx.fillStyle = '#e2543e'; ctx.beginPath(); ctx.arc(bx, by, 25, 0, 7); ctx.fill();
    ctx.restore();
    ctx.strokeStyle = '#ffd996'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(bx, by, 25, 0, 7); ctx.stroke();
    ctx.font = 'bold 38px Georgia'; ctx.textAlign = 'center';
    ctx.fillStyle = '#fff7e0'; ctx.fillText('!', bx, by + 13);
    ctx.beginPath(); ctx.moveTo(bx - 8, by + 22); ctx.lineTo(bx + 8, by + 22);
    ctx.lineTo(bx, by + 36); ctx.closePath(); ctx.fillStyle = '#e2543e'; ctx.fill();
  } else if (f.curiosity > 0.3 && S.state === 'wait') {
    ctx.font = '20px Georgia'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,240,200,.9)';
    ctx.fillText('?', f.x, f.y - 34);
  }
}

function drawDockAndFisher() {
  // dock planks and posts
  ctx.fillStyle = '#5a3d2b'; ctx.fillRect(0, WATER_Y - 14, 322, 16);
  ctx.fillStyle = '#6e4c34';
  for (let x = 6; x < 316; x += 42) ctx.fillRect(x, WATER_Y - 14, 36, 5);
  ctx.fillStyle = '#46301f';
  for (const x of [36, 150, 286]) ctx.fillRect(x, WATER_Y, 14, 120);
  // reeds at the bank
  ctx.strokeStyle = '#2f7a5c'; ctx.lineWidth = 4;
  for (let i = 0; i < 9; i++) {
    const x = 14 + i * 12;
    ctx.beginPath(); ctx.moveTo(x, WATER_Y + 26);
    ctx.quadraticCurveTo(x + Math.sin(S.t * 1.4 + i) * 8, WATER_Y - 40, x + Math.sin(S.t * 1.4 + i + 1) * 13, WATER_Y - 76 - (i % 3) * 16);
    ctx.stroke();
  }
  // fisher silhouette with lantern
  const fx = 238, fy = WATER_Y - 14;
  const lean = S.state === 'reel' ? -0.16 - S.tension * 0.12 : S.state === 'power' ? 0.14 : 0.03;
  ctx.save(); ctx.translate(fx, fy); ctx.rotate(lean);
  ctx.strokeStyle = '#1c1638'; ctx.lineCap = 'round';
  ctx.lineWidth = 13; // legs
  ctx.beginPath(); ctx.moveTo(0, -58); ctx.lineTo(-14, 0); ctx.moveTo(0, -58); ctx.lineTo(16, 0); ctx.stroke();
  ctx.lineWidth = 17; // coat
  ctx.beginPath(); ctx.moveTo(0, -58); ctx.lineTo(4, -112); ctx.stroke();
  ctx.fillStyle = '#1c1638'; ctx.beginPath(); ctx.arc(7, -128, 14, 0, 7); ctx.fill(); // head
  ctx.fillRect(-14, -140, 44, 6); // hat brim
  ctx.fillRect(-4, -156, 24, 17); // hat top
  ctx.lineWidth = 10; // arms toward the rod grip
  ctx.beginPath(); ctx.moveTo(4, -104); ctx.lineTo(38, -88); ctx.moveTo(4, -96); ctx.lineTo(30, -76); ctx.stroke();
  // scarf flutter
  ctx.strokeStyle = '#e2543e'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-2, -116);
  ctx.quadraticCurveTo(-26, -110 + Math.sin(S.t * 5) * 5, -40, -98 + Math.sin(S.t * 5 + 1) * 7); ctx.stroke();
  ctx.restore();
  // lantern on a post, warm glow over the dock
  const lx = 120, ly = WATER_Y - 92;
  ctx.strokeStyle = '#2a1f3d'; ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(lx, WATER_Y - 12); ctx.lineTo(lx, ly - 16); ctx.lineTo(lx + 26, ly - 16); ctx.stroke();
  const flicker = 0.9 + Math.sin(S.t * 11) * 0.06 + Math.sin(S.t * 23) * 0.04;
  const glow = ctx.createRadialGradient(lx + 26, ly + 6, 4, lx + 26, ly + 6, 150 * flicker);
  glow.addColorStop(0, 'rgba(255,190,90,.75)'); glow.addColorStop(1, 'rgba(255,150,60,0)');
  ctx.fillStyle = glow; ctx.fillRect(lx - 130, ly - 150, 320, 320);
  ctx.fillStyle = '#3a2a18'; rounded(lx + 14, ly - 12, 24, 34, 5); ctx.fill();
  ctx.fillStyle = '#ffcf7a'; rounded(lx + 18, ly - 7, 16, 24, 4); ctx.fill();
  return { rodBase: { x: fx + 34, y: fy - 86 } };
}

function rodTip(base) {
  const bend = S.state === 'reel' ? S.tension * 46 : S.state === 'power' ? -S.power * 30 : 6;
  return { x: base.x + 118, y: base.y - 96 + bend };
}

function drawRodAndLine(base) {
  const tip = rodTip(base);
  ctx.strokeStyle = '#2e2138'; ctx.lineWidth = 5; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(base.x - 16, base.y + 12);
  ctx.quadraticCurveTo(base.x + 62, base.y - 66, tip.x, tip.y); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,240,210,.85)'; ctx.lineWidth = 1.6;
  const lureY = WATER_Y + 30 + S.lure.depth * (FLOOR_Y - WATER_Y - 80);
  let target = null;
  if (S.state === 'cast') target = { x: S.lure.x, y: S.lure.y };
  else if (S.state === 'wait') target = { x: S.lure.x, y: lureY + Math.sin(S.t * 2.4) * 4 - S.lure.jig * 16 };
  else if (S.state === 'reel' && S.hooked) target = { x: S.hooked.x - 30, y: S.hooked.y };
  if (target) {
    ctx.beginPath(); ctx.moveTo(tip.x, tip.y);
    ctx.quadraticCurveTo((tip.x + target.x) / 2, Math.min(tip.y, target.y) - 26, target.x, target.y);
    ctx.stroke();
    // lure: glowing bead with a feather tail
    const pulse = S.upgrades.lure ? 1.35 : 1;
    ctx.save(); ctx.translate(target.x, target.y);
    ctx.shadowColor = '#ffd24d'; ctx.shadowBlur = 18 * pulse;
    ctx.fillStyle = '#ffd24d'; ctx.beginPath(); ctx.arc(0, 0, 6 * pulse, 0, 7); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = '#ff8a5c'; ctx.lineWidth = 2.5;
    for (const a of [-0.6, 0, 0.6]) {
      ctx.beginPath(); ctx.moveTo(0, 4); ctx.lineTo(Math.sin(a) * 13, 15); ctx.stroke();
    }
    ctx.restore();
  }
  return tip;
}

function meter(x, y, w, frac, label, zones) {
  ctx.fillStyle = 'rgba(14,10,36,.78)'; rounded(x - 10, y - 30, w + 20, 66, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(255,214,150,.5)'; ctx.lineWidth = 1.5; rounded(x - 10, y - 30, w + 20, 66, 12); ctx.stroke();
  ctx.font = 'bold 16px Georgia'; ctx.textAlign = 'left'; ctx.fillStyle = '#f6ead2';
  ctx.fillText(label, x, y - 10);
  for (const [a, b, color] of zones) { ctx.fillStyle = color; ctx.fillRect(x + a * w, y, (b - a) * w, 16); }
  const nx = x + clamp(frac, 0, 1) * w;
  ctx.fillStyle = '#fff'; ctx.fillRect(nx - 2.5, y - 5, 5, 26);
  ctx.beginPath(); ctx.moveTo(nx - 7, y - 14); ctx.lineTo(nx + 7, y - 14); ctx.lineTo(nx, y - 4); ctx.closePath(); ctx.fill();
}

function draw() {
  ctx.save();
  if (S.shake > 0) ctx.translate((rnd() - 0.5) * 10 * S.shake, (rnd() - 0.5) * 8 * S.shake);
  ctx.fillStyle = '#120e2a'; ctx.fillRect(0, 0, W, H);
  drawSky(); drawWater();
  for (const f of S.fish) drawFish(f);
  const { rodBase } = drawDockAndFisher();
  drawRodAndLine(rodBase);
  for (const p of S.particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1);
    if (p.kind === 'coin') {
      ctx.fillStyle = '#ffd24d'; ctx.strokeStyle = '#b97e10'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.ellipse(p.x, p.y, 6, 6 * Math.abs(Math.sin(S.t * 12 + p.x)), 0, 0, 7);
      ctx.fill(); ctx.stroke();
    } else if (p.kind === 'spark') {
      ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(S.t * 6 + p.x);
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.moveTo(0, -7); ctx.lineTo(2, -2); ctx.lineTo(7, 0); ctx.lineTo(2, 2);
      ctx.lineTo(0, 7); ctx.lineTo(-2, 2); ctx.lineTo(-7, 0); ctx.lineTo(-2, -2);
      ctx.closePath(); ctx.fill(); ctx.restore();
    } else {
      ctx.fillStyle = '#dff4ff'; ctx.beginPath(); ctx.arc(p.x, p.y, 2.6, 0, 7); ctx.fill();
    }
  }
  ctx.globalAlpha = 1;
  for (const f of S.floaters) {
    ctx.font = `bold ${f.size}px Georgia`; ctx.textAlign = 'center';
    ctx.globalAlpha = clamp(f.life, 0, 1);
    ctx.strokeStyle = 'rgba(24,14,54,.92)'; ctx.lineWidth = 7;
    ctx.strokeText(f.text, f.x, f.y); ctx.fillStyle = '#ffd24d'; ctx.fillText(f.text, f.x, f.y);
  }
  ctx.globalAlpha = 1;
  ctx.restore();
  // danger vignette while the line is about to snap
  if (S.state === 'reel' && S.tension > 0.72) {
    const danger = clamp((S.tension - 0.72) / 0.28, 0, 1) * (0.55 + 0.3 * Math.sin(S.t * 10));
    const vg = ctx.createRadialGradient(500, 400, 320, 500, 400, 760);
    vg.addColorStop(0, 'rgba(226,60,40,0)'); vg.addColorStop(1, `rgba(226,60,40,${0.42 * danger})`);
    ctx.fillStyle = vg; ctx.fillRect(0, 0, PLAY_R, H);
  }

  if (S.state === 'power') {
    meter(330, 128, 420, S.power, 'CAST POWER — gold zone flies farthest',
      [[0, 0.55, '#4a7dbb'], [0.55, 0.74, '#57b98a'], [0.74, 0.9, '#ffd24d'], [0.9, 1, '#e2543e']]);
  }
  if (S.state === 'reel') {
    meter(330, 128, 420, S.tension, `TENSION — ${S.hooked ? S.hooked.sp.name : ''}`,
      [[0, 0.45, '#57b98a'], [0.45, 0.75, '#ffd24d'], [0.75, 1, '#e2543e']]);
    meter(330, 212, 420, 1 - clamp(S.distance, 0, 1), 'REELING IT IN',
      [[0, 1, '#3d5a80']]);
  }
  if (S.state === 'wait') {
    meter(880, 300, 14, S.lure.depth, '', [[0, 1, '#2e6f8e']]);
    ctx.save(); ctx.translate(866, 430); ctx.rotate(-Math.PI / 2);
    ctx.font = 'bold 15px Georgia'; ctx.textAlign = 'center'; ctx.fillStyle = '#f6ead2';
    ctx.fillText('LURE DEPTH ↑↓', 0, 0); ctx.restore();
  }
  if (S.messageT > 0 && S.message) {
    ctx.font = 'bold 30px Georgia'; ctx.textAlign = 'center';
    ctx.globalAlpha = clamp(S.messageT, 0, 1);
    ctx.strokeStyle = 'rgba(20,14,50,.9)'; ctx.lineWidth = 6;
    ctx.strokeText(S.message, 500, 96); ctx.fillStyle = '#ffd996';
    ctx.fillText(S.message, 500, 96); ctx.globalAlpha = 1;
  }
  if (S.state === 'title') {
    ctx.fillStyle = 'rgba(12,9,34,.34)'; ctx.fillRect(0, 0, PLAY_R, H);
    // strings of festival lanterns sagging across the top of the frame
    for (const [y0, sag, n] of [[6, 74, 9], [-16, 52, 7]]) {
      ctx.strokeStyle = 'rgba(24,16,48,.85)'; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(-10, y0);
      ctx.quadraticCurveTo(PLAY_R / 2, y0 + sag * 2, PLAY_R + 10, y0); ctx.stroke();
      for (let i = 1; i < n; i++) {
        const t = i / n;
        const lx = lerp(-10, PLAY_R + 10, t);
        const ly = y0 + sag * 2 * 2 * t * (1 - t) + 16;
        const sway = Math.sin(S.t * 1.7 + i * 1.3 + y0) * 4;
        const hues = ['#ffb35c', '#ff8a7a', '#ffd24d', '#ff9ecf'];
        ctx.save(); ctx.translate(lx + sway, ly);
        ctx.shadowColor = hues[i % 4]; ctx.shadowBlur = 26;
        ctx.fillStyle = hues[i % 4];
        ctx.beginPath(); ctx.ellipse(0, 0, 15, 19, 0, 0, 7); ctx.fill();
        ctx.shadowBlur = 0;
        ctx.strokeStyle = 'rgba(120,50,20,.55)'; ctx.lineWidth = 1.6;
        for (const rx of [-8, 0, 8]) { ctx.beginPath(); ctx.ellipse(rx * 0.55, 0, 7, 19, 0, 0, 7); ctx.stroke(); }
        ctx.fillStyle = '#5a3200'; ctx.fillRect(-6, -23, 12, 5); ctx.fillRect(-6, 18, 12, 5);
        ctx.strokeStyle = '#e2543e'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(0, 23); ctx.lineTo(Math.sin(S.t * 3 + i) * 4, 38); ctx.stroke();
        ctx.restore();
      }
    }
    // fireflies drifting over the dock
    ctx.fillStyle = 'rgba(255,230,150,.9)';
    for (let i = 0; i < 26; i++) {
      const fx = 60 + ((i * 167 + Math.sin(S.t * 0.5 + i) * 30 + 900) % 880);
      const fy = 300 + ((i * 89) % 320) + Math.sin(S.t * 1.4 + i * 2.2) * 14;
      ctx.globalAlpha = 0.25 + 0.65 * Math.abs(Math.sin(S.t * 1.8 + i * 1.7));
      ctx.beginPath(); ctx.arc(fx, fy, 2.4, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    ctx.textAlign = 'center';
    ctx.font = 'bold 104px Georgia';
    ctx.strokeStyle = 'rgba(24,14,54,.96)'; ctx.lineWidth = 13;
    ctx.strokeText('Lantern Tide', 500, 246);
    const titleG = ctx.createLinearGradient(0, 150, 0, 252);
    titleG.addColorStop(0, '#fff3c4'); titleG.addColorStop(0.55, '#ffd996'); titleG.addColorStop(1, '#ff9e57');
    ctx.save(); ctx.shadowColor = 'rgba(255,170,80,.85)'; ctx.shadowBlur = 34;
    ctx.fillStyle = titleG; ctx.fillText('Lantern Tide', 500, 246); ctx.restore();
    ctx.font = 'italic 29px Georgia'; ctx.fillStyle = '#fdf3da';
    ctx.strokeStyle = 'rgba(24,14,54,.9)'; ctx.lineWidth = 5;
    ctx.strokeText('One dusk. One lantern. The Moon Koi is rising.', 500, 298);
    ctx.fillText('One dusk. One lantern. The Moon Koi is rising.', 500, 298);
    // how-to panel
    ctx.fillStyle = 'rgba(16,12,42,.78)'; rounded(252, 516, 496, 128, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,.55)'; ctx.lineWidth = 1.6; rounded(252, 516, 496, 128, 16); ctx.stroke();
    ctx.font = '22px Georgia'; ctx.fillStyle = '#f6ead2';
    ctx.fillText('🎯 Cast far · sink the lure deep · strike on the ❗', 500, 554);
    ctx.fillText('🎣 Reel gently — keep the tension in the green', 500, 588);
    ctx.fillText('🏮 Earn 500 coins or land the Moon Koi before night', 500, 622);
    // tonight's catch: species value strip along the bottom
    ctx.fillStyle = 'rgba(16,12,42,.62)'; rounded(96, 656, 808, 118, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,.4)'; ctx.lineWidth = 1.4; rounded(96, 656, 808, 118, 16); ctx.stroke();
    ctx.font = 'bold 16px Georgia'; ctx.fillStyle = 'rgba(246,234,210,.92)';
    ctx.fillText('— TONIGHT’S CATCH —', 500, 682);
    SPECIES.forEach((sp, i) => {
      const cx = 158 + i * 114;
      ctx.font = '30px Georgia'; ctx.fillText(sp.emoji, cx, 716);
      ctx.font = 'bold 15px Georgia'; ctx.fillStyle = '#ffd996';
      ctx.fillText(`${sp.value}🪙`, cx, 740);
      ctx.font = '13px Georgia'; ctx.fillStyle = 'rgba(246,234,210,.9)';
      ctx.fillText(sp.name, cx, 760);
    });
    ctx.font = 'bold 30px Georgia'; ctx.fillStyle = '#ffd24d';
    ctx.strokeStyle = 'rgba(24,14,54,.9)'; ctx.lineWidth = 6;
    if (shot || Math.sin(S.t * 3.4) > -0.25) {
      ctx.strokeText('▶ Click or press Space to fish', 500, 478);
      ctx.fillText('▶ Click or press Space to fish', 500, 478);
    }
  }
}

// Staged screenshot states (?shot=cover|cast|reel|catch).
const shot = params.get('shot');
if (shot === 'cast') {
  reset(); S.state = 'wait'; S.lure.x = 720; S.lure.depth = 0.62;
  S.interested = S.fish[3]; S.interested.x = 668; S.interested.y = WATER_Y + 250;
  S.biteWindow = 9; S.coins = 145; S.caught = 4; refreshHud();
  hint('❗ A bite! Press <b>Space</b> now to set the hook!');
} else if (shot === 'reel') {
  reset(); S.coins = 230; S.caught = 7;
  const bass = S.fish.find((f) => f.sp.name === 'Lantern Bass') || S.fish[0];
  hookFish(bass); S.tension = 0.58; S.distance = 0.46; refreshHud();
} else if (shot === 'catch') {
  reset(); S.coins = 375; S.caught = 9; S.state = 'card'; refreshHud();
  celebrate(212, WATER_Y - 44, true);
  S.floaters.push({ x: 170, y: WATER_Y - 118, text: '+148 🪙', life: 9, size: 42 });
  showCard('✨ Golden Carp!', '⭐⭐⭐⭐⭐<br>1.4 kg · sold for <b>148 coins</b>.<br>The lantern glows a little brighter.');
}
refreshHud();

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (!shot) update(dt); else { S.t += dt; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
