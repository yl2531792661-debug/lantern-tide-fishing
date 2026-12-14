// Lantern Tide — cast, hook and reel fish at dusk before the light runs out.
// Earn 500 coins or land the legendary Moon Koi to win the evening. Chain
// catches into a streak for bonus coins, finish the quest chain to decorate
// the pier, watch the weather turn, and make the Golden Hour count double.
import { SPECIES, SECRETS, BOTTLE_NOTES, GOAL_COINS, SESSION_SECONDS, UPGRADES, QUESTS, FISH_NAMES, QUALITIES, CUSTOMERS, CUSTOMER_LINES, BLESSINGS } from './config.js';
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
const easeOut = (t) => 1 - (1 - t) * (1 - t) * (1 - t);

// Pre-rendered soft glow sprite: one radial falloff, tinted per use via
// globalCompositeOperation-free layering. Cheaper and softer than shadowBlur
// for the many lanterns, fireflies and halos in the scene.
const glowSprite = (() => {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(64, 64, 2, 64, 64, 64);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,.55)');
  grad.addColorStop(0.6, 'rgba(255,255,255,.16)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad; g.fillRect(0, 0, 128, 128);
  return c;
})();
const tintCache = {};
function glow(x, y, r, color, alpha) {
  // Tint the white sprite once per colour, then blit it scaled.
  if (!tintCache[color]) {
    const c = document.createElement('canvas'); c.width = c.height = 128;
    const g = c.getContext('2d');
    g.drawImage(glowSprite, 0, 0);
    g.globalCompositeOperation = 'source-in';
    g.fillStyle = color; g.fillRect(0, 0, 128, 128);
    tintCache[color] = c;
  }
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.globalCompositeOperation = 'lighter';
  ctx.drawImage(tintCache[color], x - r, y - r, r * 2, r * 2);
  ctx.restore();
}

// The signature lantern: one drawing used for the pier lamp, bunting,
// boat rigging, title logo and blessing cards, so the motif reads as
// "Lantern Tide" at a glance. Ribbed paper body, warm core, red tassel.
function drawLantern(x, y, s, hue, sway = 0) {
  ctx.save(); ctx.translate(x, y); ctx.rotate(sway);
  glow(0, 0, 46 * s, hue, 0.5);
  const body = ctx.createRadialGradient(-4 * s, -6 * s, 2, 0, 0, 20 * s);
  body.addColorStop(0, '#fff6da'); body.addColorStop(0.45, hue); body.addColorStop(1, 'rgba(160,70,30,.92)');
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, 15 * s, 19 * s, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = 'rgba(120,50,20,.5)'; ctx.lineWidth = 1.4 * s;
  for (const rx of [-0.62, -0.3, 0, 0.3, 0.62]) {
    ctx.beginPath(); ctx.ellipse(rx * 15 * s, 0, Math.max(1.5, (1 - Math.abs(rx)) * 8 * s), 19 * s, 0, 0, 7); ctx.stroke();
  }
  // rim light on the lit side
  ctx.strokeStyle = 'rgba(255,246,218,.85)'; ctx.lineWidth = 2 * s;
  ctx.beginPath(); ctx.ellipse(0, 0, 15 * s, 19 * s, 0, Math.PI * 1.08, Math.PI * 1.62); ctx.stroke();
  ctx.fillStyle = '#5a3200';
  ctx.fillRect(-6 * s, -23 * s, 12 * s, 5 * s); ctx.fillRect(-6 * s, 18 * s, 12 * s, 5 * s);
  ctx.strokeStyle = '#e2543e'; ctx.lineWidth = 2.4 * s; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(0, 23 * s);
  ctx.quadraticCurveTo(Math.sin(S.t * 3 + x) * 3 * s, 31 * s, Math.sin(S.t * 3 + x + 1) * 4 * s, 38 * s); ctx.stroke();
  ctx.restore();
}

const WEATHERS = [
  { kind: 'calm', icon: '🍃', label: 'Calm', wind: 0, note: 'The air stills. Perfect casting weather.' },
  { kind: 'breeze', icon: '🌬️', label: 'Breeze', wind: 1, note: 'A breeze picks up — watch the lure drift!' },
  { kind: 'mist', icon: '🌫️', label: 'Mist', wind: 0, note: 'Mist rolls in. Fish grow bold and bite longer.' },
  { kind: 'fireflies', icon: '✨', label: 'Fireflies', wind: 0, note: 'Fireflies swarm the dock — fish gather, curious.' },
];

const S = {
  state: 'title', t: 0, timeLeft: SESSION_SECONDS,
  coins: 0, caught: 0, best: null,
  streak: 0, bestStreak: 0, perfects: 0,
  questIdx: 0, questBest: 0, decor: { bunting: false, goldenRod: false },
  golden: { active: false, left: 0, fired: false },
  weather: { idx: 0, timer: 34, windDir: 1 },
  banner: { title: '', sub: '', t: 0 },
  upgrades: { rod: false, lure: false, line: false, oil: false, charm: false },
  power: 0, powerDir: 1, angle: -0.9,
  lure: { x: 300, y: WATER_Y - 120, vx: 0, vy: 0, depth: 0.3, jig: 0 },
  fish: [], particles: [], bubbles: [], ripples: [], floaters: [], motes: [],
  hooked: null, biteTimer: 0, biteWindow: 0, biteWindowMax: 1, interested: null,
  tension: 0, distance: 0, fishPull: 0, pullTimer: 0, reelHeld: false,
  message: '', messageT: 0, shake: 0, ended: false,
  // Collection album persists across evenings in the session: species ->
  // { count, bestKg }. The pier cat, the lantern boat and the Moon Koi's
  // slow-motion moment live here too.
  album: {}, boat: { x: 430 }, catPaw: 0, slowmo: 0, pendingWin: false,
  // Tonight's Special order, the Deep Night dread phase, collection reward.
  order: null, ordersDone: 0, deepNight: false, umbralCaught: 0, albumRewarded: false,
  // Roguelite blessings, postcard casts, Miso's tide gifts.
  blessing: null, blessingsTaken: 0, favourPct: 0, patientHands: false,
  streakShield: false, prismaticLuck: false, postcard: false, giftTimer: 42,
  // Surprise layer: mystery silhouettes, easter-egg fish and tide events.
  mysteryTimer: 20, surgeTimer: 56, pawTimer: 72, lanternLight: 0,
  mysteriesCaught: 0, secretsCaught: 0,
};

function rollQuality() {
  // Golden Hour and the lucky charm tilt the odds toward rarer qualities.
  const boost = (S.golden.active ? 1.8 : 1) * (S.upgrades.charm ? 1.5 : 1)
    * (S.prismaticLuck ? 1.9 : 1);
  let roll = rnd();
  for (let i = QUALITIES.length - 1; i > 0; i--) {
    if (roll < QUALITIES[i].chance * boost) return QUALITIES[i];
    roll -= QUALITIES[i].chance * boost;
  }
  return QUALITIES[0];
}

function newOrder() {
  // Customers ask for attainable fish, never the legend itself.
  const pool = SPECIES.slice(0, 5);
  const sp = pool[Math.floor(rnd() * pool.length)];
  S.order = {
    species: sp.name, emoji: sp.emoji,
    customer: CUSTOMERS[Math.floor(rnd() * CUSTOMERS.length)],
    bonus: Math.round(sp.value * 1.3) + 18,
  };
}
newOrder();
const weather = () => WEATHERS[S.weather.idx];

function makeFish(sp, extra = {}) {
  const dir = rnd() < 0.5 ? 1 : -1;
  // Each fish is an individual: a name, a bulk (drawn size) and a weight.
  const bulk = 0.82 + rnd() * 0.46;
  return {
    sp, dir, face: dir, x: 340 + rnd() * 580, phase: rnd() * Math.PI * 2,
    name: sp.given || (sp.name === 'Moon Koi' ? 'Tsuki'
      : FISH_NAMES[Math.floor(rnd() * FISH_NAMES.length)]),
    bulk, kg: Math.round(sp.size * bulk * 1.18 * 10) / 10,
    y: WATER_Y + 40 + sp.depth * (FLOOR_Y - WATER_Y - 90) + (rnd() - 0.5) * 46,
    speed: (14 + rnd() * 22) * (1.15 - sp.size * 0.25)
      * (sp.temper === 'darter' ? 1.5 : sp.temper === 'lazy' ? 0.6 : 1),
    curiosity: 0, state: 'cruise', perfect: false,
    quality: rollQuality(), secret: null, mystery: false,
    // In the Deep Night, some fish come back… wrong. Umbral variants are
    // shadow-silhouettes with ember eyes: triple value, fiercer fight.
    umbral: S.deepNight && sp.name !== 'Moon Koi' && !sp.id && rnd() < 0.3,
    ...extra,
  };
}

// Which easter eggs are awake right now? The moonfish needs the Deep
// Night, the rainbow fish needs the Golden Hour, the rest roam anytime.
function eligibleSecrets() {
  return SECRETS.filter((s) => s.when === 'any'
    || (s.when === 'deep' && S.deepNight)
    || (s.when === 'golden' && S.golden.active));
}

function spawnSecret(forceId) {
  const pool = eligibleSecrets();
  const sp = SECRETS.find((s) => s.id === forceId)
    || pool[Math.floor(rnd() * pool.length)];
  return makeFish(sp, { secret: sp, umbral: false });
}

// A mystery fish: a ??? silhouette with glowing eyes. Nobody knows what
// it is until it lands — the roll is weighted toward the rare and strange,
// and sometimes it is secretly an easter egg in disguise.
function spawnMystery() {
  if (rnd() < 0.24) {
    const f = spawnSecret();
    f.mystery = true;
    return f;
  }
  const weights = [1, 2.5, 5, 8, 11, 15, 6]; // minnow … Moon Koi
  let roll = rnd() * weights.reduce((a, b) => a + b, 0), sp = SPECIES[3];
  for (let i = 0; i < SPECIES.length; i++) { roll -= weights[i]; if (roll <= 0) { sp = SPECIES[i]; break; } }
  const f = makeFish(sp, { mystery: true, umbral: false });
  // Mystery fish skew toward better qualities, too.
  if (rnd() < 0.45) f.quality = QUALITIES[1 + Math.floor(rnd() * 3)];
  return f;
}

function spawnFish(forceName) {
  // Now and then an easter-egg fish simply cruises by, unannounced.
  if (!forceName && S.state !== 'title' && rnd() < 0.032
    && !S.fish.some((f) => f.secret && !f.mystery)) {
    return spawnSecret();
  }
  // Rare fish gather during the Golden Hour, and the Moon Koi stirs late.
  const weight = (f) => f.rarity
    * (S.golden.active && f.value >= 38 ? 3.2 : 1)
    * (f.name === 'Moon Koi' && S.timeLeft < 45 ? 3 : 1);
  const total = SPECIES.reduce((s, f) => s + weight(f), 0);
  let roll = rnd() * total, sp = SPECIES[0];
  for (const f of SPECIES) { roll -= weight(f); if (roll <= 0) { sp = f; break; } }
  if (forceName) sp = SPECIES.find((f) => f.name === forceName) || sp;
  return makeFish(sp);
}
for (let i = 0; i < 11; i++) S.fish.push(spawnFish());
for (let i = 0; i < 40; i++) S.bubbles.push({ x: 300 + rnd() * 640, y: WATER_Y + rnd() * 420, r: 1 + rnd() * 3, v: 12 + rnd() * 26 });
// Ambient motes: drifting petals by day-dusk, fireflies when they swarm.
for (let i = 0; i < 38; i++) {
  S.motes.push({ x: rnd() * 980, y: 60 + rnd() * 420, phase: rnd() * 9, r: 1.6 + rnd() * 2.2, orbit: i % 3 === 0 });
}

function hint(text) { el('hint').innerHTML = text; }
function say(text) { S.message = text; S.messageT = 2.6; }
function banner(title, sub) { S.banner = { title, sub, t: 3.4 }; }

function questProgress() {
  const q = QUESTS[S.questIdx];
  if (!q) return { frac: 1, text: 'All quests complete — the pier glows!' };
  if (q.id === 'first-light') return { frac: clamp(S.caught / 3, 0, 1), text: `${Math.min(S.caught, 3)} / 3 fish` };
  if (q.id === 'deeper') return { frac: clamp(S.questBest / 35, 0, 1), text: `best so far ${S.questBest}🪙 / 35🪙` };
  return { frac: clamp(S.bestStreak / 3, 0, 1), text: `best streak ×${Math.min(S.bestStreak, 3)} / ×3` };
}

// The collection album: silhouettes fill in as species are landed, each
// cell keeping your heaviest catch of that kind.
function refreshAlbum() {
  const got = SPECIES.filter((sp) => S.album[sp.name]).length;
  el('album-count').textContent = `${got}/${SPECIES.length}`;
  el('album').innerHTML = SPECIES.map((sp) => {
    const a = S.album[sp.name];
    const stars = '★'.repeat(sp.value >= 130 ? 5 : sp.value >= 55 ? 4 : sp.value >= 30 ? 3 : sp.value >= 15 ? 2 : 1);
    return `<div class="cell${a ? ' got' : ''}" title="${a ? `${sp.name} ${stars} · best ${a.bestKg}kg · caught ×${a.count}` : 'Undiscovered — keep fishing!'}">`
      + `<div class="ic">${a ? sp.emoji : '🐟'}</div><div class="kg">${a ? `${a.bestKg}kg` : '···'}</div></div>`;
  }).join('');
  // Secret slots tease the easter eggs: ??? until one is landed.
  const secretsGot = SECRETS.filter((s) => S.album[s.name]).length;
  el('secret-count').textContent = `${secretsGot}/${SECRETS.length}`;
  el('album-secrets').innerHTML = SECRETS.map((s) => {
    const a = S.album[s.name];
    return `<div class="cell${a ? ' got' : ''}" title="${a ? `${s.name} · best ${a.bestKg}kg · caught ×${a.count}` : 'A secret fish… mystery silhouettes could be anything!'}">`
      + `<div class="ic">${a ? s.emoji : '???'}</div><div class="kg">${a ? `${a.bestKg}kg` : 'secret'}</div></div>`;
  }).join('');
}

function refreshHud() {
  el('coins').textContent = `🪙 ${S.coins}`;
  const m = Math.floor(Math.max(0, S.timeLeft) / 60), s = Math.floor(Math.max(0, S.timeLeft) % 60);
  el('timer').textContent = `${S.golden.active ? '✨' : '🌆'} ${m}:${String(s).padStart(2, '0')}`;
  el('caught').textContent = `🎣 ${S.caught} caught`;
  const streakEl = el('streak');
  streakEl.textContent = `🔥 ×${S.streak}${S.streak >= 2 ? ` +${Math.min((S.streak - 1) * 15, 60)}%` : ''}`;
  streakEl.classList.toggle('hot', S.streak >= 3);
  el('weather').textContent = S.golden.active
    ? `✨ Golden ${Math.ceil(S.golden.left)}s`
    : `${weather().icon} ${weather().label}${weather().kind === 'breeze' ? (S.weather.windDir > 0 ? ' →' : ' ←') : ''}`;
  const q = QUESTS[S.questIdx], prog = questProgress();
  el('quest-title').textContent = q ? `${q.icon} Quest · ${q.name}` : '🏆 Evening complete';
  el('quest-goal').textContent = q ? `${q.goal} — ${prog.text}` : prog.text;
  el('quest-fill').style.width = `${Math.round(prog.frac * 100)}%`;
  el('quest-reward').textContent = q ? `Reward: ${q.reward}🪙 + ${q.unlock}` : 'Every lantern lit. Beautiful work.';
  el('quest').classList.toggle('done', !q);
  el('order').innerHTML = S.order
    ? `🍜 Tonight’s Special: ${S.order.emoji} <b>${S.order.species}</b> for ${S.order.customer} · bonus <b>+${S.order.bonus}🪙</b>`
      + `<br><span class="quote">${(CUSTOMER_LINES[S.order.customer] || [''])[0]}</span>`
    : '🍜 The stall is closed for tonight.';
  for (const key of Object.keys(UPGRADES)) {
    const btn = el(`buy-${key}`);
    btn.disabled = S.upgrades[key] || S.coins < UPGRADES[key].cost;
    if (S.upgrades[key]) btn.firstChild.textContent = `${UPGRADES[key].label} · owned ✓`;
  }
  refreshAlbum();
}

for (const key of Object.keys(UPGRADES)) {
  el(`buy-${key}`).addEventListener('click', () => {
    if (S.upgrades[key] || S.coins < UPGRADES[key].cost) return;
    S.coins -= UPGRADES[key].cost; S.upgrades[key] = true;
    if (key === 'oil') { S.timeLeft += 25; say('Lantern oil poured — +25 seconds of dusk!'); }
    else say(`${UPGRADES[key].label} ready!`);
    sfx.buy(); refreshHud();
  });
}

function reset() {
  Object.assign(S, {
    state: 'aim', timeLeft: SESSION_SECONDS, coins: 0, caught: 0, best: null,
    streak: 0, bestStreak: 0, perfects: 0, questIdx: 0, questBest: 0,
    decor: { bunting: false, goldenRod: false },
    golden: { active: false, left: 0, fired: false },
    weather: { idx: 0, timer: 34, windDir: 1 }, banner: { title: '', sub: '', t: 0 },
    upgrades: { rod: false, lure: false, line: false, oil: false, charm: false },
    hooked: null, interested: null, ended: false,
    catPaw: 0, slowmo: 0, pendingWin: false,
    ordersDone: 0, deepNight: false, umbralCaught: 0,
    blessing: null, blessingsTaken: 0, favourPct: 0, patientHands: false,
    streakShield: false, prismaticLuck: false, postcard: false, giftTimer: 42,
    mysteryTimer: 20, surgeTimer: 56, pawTimer: 72, lanternLight: 0,
    mysteriesCaught: 0, secretsCaught: 0,
  });
  newOrder();
  S.fish = []; for (let i = 0; i < 11; i++) S.fish.push(spawnFish());
  el('log').innerHTML = ''; el('card').hidden = true; el('card').classList.remove('legendary');
  for (const key of Object.keys(UPGRADES)) {
    el(`buy-${key}`).firstChild.textContent = `${UPGRADES[key].label} · ${UPGRADES[key].cost}🪙`;
  }
  hint('Press <b>Space</b> or click to start the cast meter, again to cast. Chain catches for a 🔥 streak bonus!');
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
  const windPush = weather().kind === 'breeze' ? S.weather.windDir * 46 : 0;
  S.lure.vx = Math.cos(-0.72) * speed + windPush; S.lure.vy = Math.sin(-0.72) * speed;
  // A gold-zone cast is a "postcard cast" (photography-game composition
  // bonus): land a fish from it and the pier pays 12% more for the story.
  S.postcard = S.power >= 0.74 && S.power <= 0.9;
  if (S.postcard) S.floaters.push({ x: 430, y: 150, text: '📸 Postcard cast!', life: 1.6, size: 28 });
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
  // Striking in the first beat of the bite is a Perfect Strike: calmer
  // opening tension and a coin bonus if you land it.
  fish.perfect = S.biteWindow > S.biteWindowMax - 0.35;
  S.state = 'reel'; S.tension = fish.perfect ? 0.2 : 0.35;
  S.distance = clamp((fish.x - 300) / 620, 0.35, 1);
  S.pullTimer = 0.6; S.fishPull = 0;
  sfx.hook(); splash(fish.x, WATER_Y + 6, 22);
  if (fish.perfect) {
    S.perfects += 1; sfx.perfect();
    S.floaters.push({ x: fish.x, y: fish.y - 74, text: 'PERFECT STRIKE!', life: 1.6, size: 30 });
  }
  const temperNote = { fighter: 'A fighter — long, hard surges!', darter: 'A darter — quick, twitchy runs!',
    shy: 'A shy one — keep it steady…', bold: 'Bold and strong!', lazy: 'Heavy and slow — wear it down.' }[fish.sp.temper];
  if (fish.mystery) {
    // The drumroll: nobody knows what this is until it lands.
    sfx.drumroll();
    banner('❓ ??? ON THE LINE ❓', 'A mystery silhouette — it could be anything! Land it to reveal…');
    hint('<b>Hold</b> Space/click to reel. What <i>is</i> this thing?! Keep the needle in the green!');
  } else if (fish.secret) {
    sfx.secret(fish.secret.id);
    banner(`${fish.secret.emoji} A SECRET FISH!`, `${fish.secret.name} — one of the pier’s hidden legends!`);
    hint(`<b>Hold</b> Space/click to reel. ${temperNote} Do not lose this one!`);
  } else {
    hint(`<b>Hold</b> Space/click to reel. ${temperNote} Keep the needle in the green!`);
  }
  if (fish.sp.name === 'Moon Koi') {
    // The legendary encounter: time itself holds its breath.
    S.slowmo = 1.7; S.shake = Math.max(S.shake, 0.3);
    banner('🌙 THE MOON KOI RISES 🌙', 'Tsuki, legend of Lantern Tide — do not let the line sing too tight!');
    sfx.legendary();
  }
}

function breakStreak() {
  if (S.streakShield && S.streak >= 2) {
    S.streakShield = false;
    say('🐱 Miso guards your streak!');
    S.floaters.push({ x: 240, y: WATER_Y - 190, text: '🐱 streak saved!', life: 2, size: 30 });
    refreshHud(); return;
  }
  if (S.streak >= 2) say(`Streak ×${S.streak} lost…`);
  S.streak = 0; refreshHud();
}

function loseFish(why) {
  if (S.hooked) { S.hooked.state = 'cruise'; S.hooked.curiosity = 0; S.hooked.perfect = false; }
  S.hooked = null; S.state = 'aim'; S.shake = 0.35;
  sfx.snap(); say(why); breakStreak();
  hint('Cast again — the tide is still kind. Deep water, slow jig.');
}

function checkQuests() {
  const q = QUESTS[S.questIdx];
  if (!q) return;
  const done = (q.id === 'first-light' && S.caught >= 3)
    || (q.id === 'deeper' && S.questBest >= 35)
    || (q.id === 'hot-streak' && S.bestStreak >= 3);
  if (!done) return;
  S.coins += q.reward; S.questIdx += 1;
  if (q.id === 'first-light') S.decor.bunting = true;
  if (q.id === 'deeper') S.decor.goldenRod = true;
  if (q.id === 'hot-streak') S.timeLeft += 20;
  sfx.quest();
  banner(`${q.icon} Quest complete: ${q.name}!`, `+${q.reward}🪙 · unlocked ${q.unlock}`);
  S.floaters.push({ x: 500, y: 210, text: `+${q.reward} 🪙 quest!`, life: 2.2, size: 34 });
}

function landFish() {
  const fish = S.hooked, sp = fish.sp;
  const kg = fish.kg;
  S.streak += 1; S.bestStreak = Math.max(S.bestStreak, S.streak);
  // A heavier fish is worth a little more — and may break your record.
  const base = sp.value * (0.8 + rnd() * 0.5) * (0.82 + fish.bulk * 0.22);
  const prev = S.album[sp.name];
  const isRecord = !prev || kg > prev.bestKg;
  S.album[sp.name] = { count: (prev ? prev.count : 0) + 1, bestKg: Math.max(prev ? prev.bestKg : 0, kg) };
  S.catPaw = 1.6; // the pier cat approves
  const streakPct = Math.min((S.streak - 1) * 15, 60);
  const charmPct = S.upgrades.charm ? 20 : 0;
  const goldenMult = S.golden.active ? 2 : 1;
  const perfectBonus = fish.perfect ? 8 : 0;
  const quality = fish.quality || QUALITIES[0];
  const umbralMult = fish.umbral ? 3 : 1;
  if (fish.umbral) S.umbralCaught += 1;
  // Tonight's Special: the right species for the waiting customer pays extra.
  const orderBonus = S.order && S.order.species === sp.name ? S.order.bonus : 0;
  const postcardPct = S.postcard ? 12 : 0;
  // Easter-egg gifts: each secret fish leaves something behind.
  const secret = fish.secret;
  const purseBonus = secret && secret.id === 'purse' ? 120 : 0;
  const bottleNote = secret && secret.id === 'bottle'
    ? BOTTLE_NOTES[Math.floor(rnd() * BOTTLE_NOTES.length)] : '';
  if (secret) {
    S.secretsCaught += 1;
    if (secret.id === 'lantern') S.lanternLight = 25;
    if (secret.id === 'bell') S.streakShield = true;
    if (secret.id === 'bottle') S.timeLeft += 10;
    if (secret.id === 'moon') S.timeLeft += 15;
    if (secret.id === 'rainbow') S.prismaticLuck = true;
  }
  if (fish.mystery) S.mysteriesCaught += 1;
  const value = Math.round(base * quality.mult * umbralMult
    * (1 + (streakPct + charmPct + S.favourPct + postcardPct) / 100) * goldenMult)
    + perfectBonus + orderBonus + purseBonus;
  S.postcard = false;
  if (orderBonus) {
    S.ordersDone += 1;
    S.floaters.push({ x: 500, y: 150, text: `🍜 Order served! +${orderBonus} 🪙`, life: 2.4, size: 32 });
    const thanks = (CUSTOMER_LINES[S.order.customer] || [])[1];
    if (thanks) say(thanks);
    sfx.quest(); newOrder();
  }
  S.coins += value; S.caught += 1;
  S.questBest = Math.max(S.questBest, Math.round(base));
  if (!S.best || value > S.best.value) S.best = { name: sp.name, value };
  const li = document.createElement('li');
  li.innerHTML = `${fish.mystery ? '🎁' : fish.umbral ? '👁️' : sp.emoji} <b>${fish.umbral ? 'Umbral ' : ''}${sp.name}</b>${secret ? ' ✦SECRET' : ''}${quality.label ? ` ${quality.label}` : ''} “${fish.name}” ${kg}kg · +${value}🪙${isRecord && prev ? ' 🏆' : ''}`;
  el('log').prepend(li);
  while (el('log').children.length > 3) el('log').lastChild.remove();
  S.fish = S.fish.filter((f) => f !== fish);
  S.fish.push(spawnFish());
  S.hooked = null;
  celebrate(212, WATER_Y - 44, sp.value >= 130 || fish.mystery || secret);
  if (fish.mystery) { // the reveal: confetti everywhere, fanfare
    celebrate(500, 300, true); celebrate(720, 380, false);
    banner('🎉 THE MYSTERY IS REVEALED!', `It was a ${sp.name} all along!`);
    sfx.reveal();
  }
  if (secret) sfx.secret(secret.id);
  splash(330, WATER_Y + 4, 30);
  if (sp.value >= 130) S.shake = 0.85; else if (sp.value >= 55) S.shake = 0.4;
  S.floaters.push({ x: 222, y: WATER_Y - 118, text: `+${value} 🪙`, life: 1.8, size: sp.value >= 130 ? 42 : 33 });
  if (S.streak >= 2) {
    S.floaters.push({ x: 222, y: WATER_Y - 162, text: `🔥 streak ×${S.streak}`, life: 1.8, size: 28 });
    sfx.streak(S.streak);
  }
  sfx.catchJingle(sp.value >= 130); sfx.coin();
  const stars = '⭐'.repeat(sp.value >= 130 ? 5 : sp.value >= 55 ? 4 : sp.value >= 30 ? 3 : sp.value >= 15 ? 2 : 1);
  const extras = [
    quality.mult > 1 ? `${quality.label} ×${quality.mult}` : '',
    fish.umbral ? '👁️ Umbral ×3' : '',
    streakPct ? `🔥 streak +${streakPct}%` : '',
    goldenMult > 1 ? '✨ Golden Hour ×2' : '',
    charmPct ? '🍀 charm +20%' : '',
    perfectBonus ? '🎯 perfect +8' : '',
    postcardPct ? '📸 postcard cast +12%' : '',
    S.favourPct ? `🏮 lantern’s favour +${S.favourPct}%` : '',
    orderBonus ? `🍜 special order +${orderBonus}` : '',
    fish.mystery ? '🎁 mystery reveal!' : '',
    purseBonus ? `🪙 purse burst +${purseBonus}` : '',
  ].filter(Boolean).join(' · ');
  // A groan-worthy pun for every species, trophy-card style.
  const pun = {
    'Ember Minnow': 'A tiny spark of a catch!', 'Dusk Perch': 'Perch-ance to dream…',
    'River Trout': 'Trout-standing work!', 'Lantern Bass': 'You really lit up its life.',
    'Mud Catfish': 'Whisker business, handled.', 'Golden Carp': 'Carpe diem, indeed!',
    'Moon Koi': 'Koi-ncidence? No — destiny.',
  }[sp.name] || sp.pun;
  if (isRecord && prev) {
    S.floaters.push({ x: 500, y: 190, text: `🏆 NEW RECORD ${sp.name}!`, life: 2.4, size: 36 });
    sfx.record();
  }
  if (!prev && SPECIES.every((s) => S.album[s.name]) && !S.albumRewarded) {
    S.albumRewarded = true; S.coins += 150;
    banner('📖 Collection complete!', 'Every species landed — the pier awards you +150🪙!');
    S.floaters.push({ x: 500, y: 150, text: '📖 collection +150 🪙', life: 2.6, size: 34 });
  }
  const recordLine = isRecord
    ? `<br><span class="record">🏆 ${prev ? 'New personal record!' : 'New species for your collection!'}</span>` : '';
  const cardTitle = fish.mystery
    ? `??? was a ${sp.name}!`
    : `${fish.umbral ? '👁️ Umbral ' : `${sp.emoji} `}${sp.name}!`;
  showCard(cardTitle,
    `${stars}${quality.label ? `<br><span class="quality" style="color:${quality.hue}">${quality.label}</span>` : ''}`
    + `${secret ? '<br><span class="quality" style="color:#cdbcf5">✦ SECRET FISH ✦</span>' : ''}`
    + `<br><span class="named">“${fish.name}”</span> · ${kg} kg · sold for <b>${value} coins</b>`
    + `${extras ? `<br><small>${extras}</small>` : ''}${recordLine}`
    + `${bottleNote ? `<br><span class="pun">📜 The note reads: ${bottleNote}</span>` : ''}`
    + `${secret ? `<br><span class="record">${secret.gift}</span>` : ''}`
    + `<br><span class="pun">${fish.umbral ? 'It stared back. You kept it anyway.' : pun}</span>`,
    sp.name === 'Moon Koi' || quality.id === 'prismatic' || !!secret || fish.mystery,
    fish.mystery ? '🎁' : sp.emoji);
  S.state = 'card';
  checkQuests();
  refreshHud();
  // Let the catch card have its moment; the evening summary follows on click.
  if (sp.name === 'Moon Koi' || S.coins >= GOAL_COINS) S.pendingWin = true;
}

function showCard(title, body, legendary = false, icon = null) {
  const card = el('card');
  card.classList.toggle('legendary', legendary);
  card.innerHTML = `<div class="big">${icon || (legendary ? '🌙' : '🎣')}</div><h2>${title}</h2><p>${body}</p><p class="keep">Click or press Space to keep fishing</p>`;
  card.hidden = false;
  card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop');
}

function endGame(won) {
  if (S.ended) return;
  S.ended = true; S.state = 'over';
  const card = el('card');
  card.classList.remove('legendary');
  const stats = `Best streak 🔥×${S.bestStreak} · ${S.perfects} perfect strike${S.perfects === 1 ? '' : 's'} · ${Math.min(S.questIdx, QUESTS.length)}/${QUESTS.length} quests · 🍜 ${S.ordersDone} specials served · 👁️ ${S.umbralCaught} umbral · 🎁 ${S.mysteriesCaught} mysteries revealed · ✦ ${SECRETS.filter((s) => S.album[s.name]).length}/${SECRETS.length} secret fish · collection ${SPECIES.filter((s) => S.album[s.name]).length}/${SPECIES.length}.`;
  card.innerHTML = won
    ? `<div class="big">🏮</div><h2>The tide provides!</h2><p>You earned <b>${S.coins} coins</b> and caught ${S.caught} fish${S.best ? `, best a ${S.best.name} worth ${S.best.value}` : ''}.</p><p>${stats}</p><p>Press <b>R</b> to fish another evening.</p>`
    : `<div class="big">🌙</div><h2>Night falls</h2><p>The lantern dims with <b>${S.coins} coins</b> and ${S.caught} fish caught. The Moon Koi slips away… this time.</p><p>${stats}</p><p>Press <b>R</b> to try again.</p>`;
  card.hidden = false;
  if (won) sfx.win(); else sfx.lose();
}

// Every fourth catch, the pier lantern offers a roguelite choice of three
// blessings. Time holds still while you choose (keys 1/2/3 or click).
function offerBlessing() {
  const pool = [...BLESSINGS];
  const picks = [];
  while (picks.length < 3) picks.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  S.blessing = { picks, t: 0 };
  S.state = 'blessing';
  hint('🏮 The lantern offers a blessing — press <b>1</b>, <b>2</b> or <b>3</b> (or click).');
  sfx.golden();
}

function chooseBlessing(i) {
  if (S.state !== 'blessing' || !S.blessing) return;
  const b = S.blessing.picks[i];
  if (!b) return;
  S.blessing = null; S.blessingsTaken += 1;
  if (b.id === 'time') S.timeLeft += 20;
  else if (b.id === 'value') S.favourPct += 15;
  else if (b.id === 'window') S.patientHands = true;
  else if (b.id === 'shield') S.streakShield = true;
  else if (b.id === 'coins') S.coins += 60;
  else if (b.id === 'quality') S.prismaticLuck = true;
  S.state = 'aim';
  banner(`${b.icon} ${b.name}`, b.desc);
  sfx.quest(); celebrate(146, WATER_Y - 80, false);
  hint('Cast again! <b>Space</b> starts the meter.');
  refreshHud();
}

function press() {
  if (S.state === 'title') { reset(); return; }
  if (S.state === 'blessing') return; // choose with 1/2/3 or a click
  if (S.state === 'card') {
    if (S.pendingWin) { S.pendingWin = false; endGame(true); return; }
    el('card').hidden = true; el('card').classList.remove('legendary');
    if (S.caught > 0 && S.caught % 4 === 0 && S.blessingsTaken < S.caught / 4) {
      offerBlessing(); return;
    }
    S.state = 'aim'; hint('Cast again! <b>Space</b> starts the meter.'); return;
  }
  if (S.state === 'aim') startCastMeter();
  else if (S.state === 'power') cast();
  else if (S.state === 'wait') {
    S.lure.jig = 1;
    if (S.interested && S.biteWindow > 0) hookFish(S.interested);
  }
}
canvas.addEventListener('pointerdown', (e) => {
  if (S.state === 'blessing') {
    const rect = canvas.getBoundingClientRect();
    const mx = (e.clientX - rect.left) * (W / rect.width);
    const my = (e.clientY - rect.top) * (H / rect.height);
    for (let i = 0; i < 3; i++) {
      const bx = 500 + (i - 1) * 252;
      if (Math.abs(mx - bx) < 116 && my > 318 && my < 560) { chooseBlessing(i); return; }
    }
    return;
  }
  S.reelHeld = true; press();
});
window.addEventListener('pointerup', () => { S.reelHeld = false; });
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) { S.reelHeld = true; press(); } }
  if (e.code === 'Digit1') chooseBlessing(0);
  if (e.code === 'Digit2') chooseBlessing(1);
  if (e.code === 'Digit3') chooseBlessing(2);
  if (e.code === 'KeyR') reset();
  if (e.code === 'KeyM') { setMuted(!isMuted()); say(isMuted() ? 'Sound off' : 'Sound on'); }
  S.keys = S.keys || {}; S.keys[e.code] = true;
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') S.reelHeld = false;
  if (S.keys) S.keys[e.code] = false;
});

function startGoldenHour() {
  S.golden = { active: true, left: 25, fired: true };
  banner('✨ GOLDEN HOUR ✨', 'Every catch is worth double — rare fish are gathering!');
  sfx.golden();
  // Two prized fish cruise in to mark the moment.
  S.fish.push(spawnFish('Golden Carp'), spawnFish('Lantern Bass'));
  if (S.fish.length > 14) S.fish.splice(0, S.fish.length - 14);
}

function update(dt) {
  S.t += dt;
  if (S.messageT > 0) S.messageT -= dt;
  if (S.banner.t > 0) S.banner.t -= dt;
  if (S.shake > 0) S.shake -= dt;
  // The lantern boat makes its slow crossing; the cat's paw settles.
  S.boat.x += 11 * dt;
  if (S.boat.x > 1120) S.boat.x = -190;
  if (S.catPaw > 0) S.catPaw -= dt;
  for (const m of S.motes) {
    // A third of the fireflies are drawn to the pier lantern and orbit it.
    if (m.orbit && (weather().kind === 'fireflies' || S.state === 'title')) {
      const a = S.t * 0.9 + m.phase, r = 46 + 30 * Math.sin(m.phase * 3);
      m.x += (146 + Math.cos(a) * r - m.x) * Math.min(1, dt * 1.6);
      m.y += (WATER_Y - 86 + Math.sin(a * 1.3) * r * 0.55 - m.y) * Math.min(1, dt * 1.6);
      continue;
    }
    const drift = weather().kind === 'breeze' ? S.weather.windDir * 34 : 7;
    m.x += (drift + Math.sin(S.t * 0.9 + m.phase) * 12) * dt;
    m.y += Math.sin(S.t * 1.3 + m.phase * 2) * 13 * dt;
    if (m.x > 1000) m.x = -10; if (m.x < -20) m.x = 990;
    m.y = clamp(m.y, 40, 560);
  }
  if (S.blessing) S.blessing.t += dt;
  if (!['title', 'over', 'card', 'blessing'].includes(S.state)) {
    S.timeLeft -= dt;
    // Miso's tide gift (idle-game flavour): now and then the cat pads over
    // with something shiny the tide left behind.
    S.giftTimer -= dt;
    if (S.giftTimer <= 0) {
      S.giftTimer = 38 + rnd() * 22;
      const gift = 8 + Math.floor(rnd() * 14);
      S.coins += gift; S.catPaw = 1.6;
      S.floaters.push({ x: 196, y: WATER_Y - 150, text: `🐱 Miso’s tide gift +${gift} 🪙`, life: 2.4, size: 27 });
      sfx.coin(); refreshHud();
    }
    if (S.lanternLight > 0) S.lanternLight -= dt;
    // A mystery silhouette circles by every so often: species and quality
    // hidden, glowing eyes and question-mark sparkles only. Hook it blind!
    S.mysteryTimer -= dt;
    if (S.mysteryTimer <= 0) {
      S.mysteryTimer = 34 + rnd() * 22;
      if (!S.fish.some((f) => f.mystery)) {
        const m = spawnMystery();
        m.x = 880; m.dir = -1; m.face = -1;
        S.fish.push(m);
        if (S.fish.length > 15) S.fish.splice(0, S.fish.length - 15);
        say('❓ Something unmarked is circling… a mystery fish!');
        sfx.drumroll();
      }
    }
    // Tide surge: a whole school rushes in on the current, briefly.
    S.surgeTimer -= dt;
    if (S.surgeTimer <= 0) {
      S.surgeTimer = 62 + rnd() * 30;
      banner('🌊 TIDE SURGE!', 'A school rushes in on the current — cast into the swirl!');
      sfx.jump();
      for (let i = 0; i < 5; i++) {
        const f = spawnFish(['Ember Minnow', 'Dusk Perch', 'River Trout'][i % 3]);
        f.x = 900 + i * 26; f.dir = -1; f.face = -1; f.speed *= 2.6;
        S.fish.push(f);
      }
      if (S.fish.length > 17) S.fish.splice(0, S.fish.length - 17);
      for (let i = 0; i < 4; i++) S.ripples.push({ x: 560 + i * 110, y: WATER_Y + 6, r: 10 + i * 8, life: 1.4 });
    }
    // Miso occasionally paws a fish clean onto the pier. Nobody taught her.
    S.pawTimer -= dt;
    if (S.pawTimer <= 0) {
      S.pawTimer = 66 + rnd() * 34;
      const gift = 18 + Math.floor(rnd() * 22);
      S.coins += gift; S.catPaw = 1.8;
      splash(330, WATER_Y + 4, 26); celebrate(210, WATER_Y - 50, false);
      S.floaters.push({ x: 230, y: WATER_Y - 170, text: `🐱 Miso pounced a fish! +${gift} 🪙`, life: 2.6, size: 28 });
      sfx.meow(); sfx.coin(); refreshHud();
    }
    if (S.timeLeft <= 0) { S.timeLeft = 0; endGame(S.coins >= GOAL_COINS); }
    // Weather turns every half-minute or so, each with its own mood.
    S.weather.timer -= dt;
    if (S.weather.timer <= 0) {
      S.weather.timer = 30 + rnd() * 12;
      S.weather.idx = (S.weather.idx + 1 + Math.floor(rnd() * (WEATHERS.length - 1))) % WEATHERS.length;
      S.weather.windDir = rnd() < 0.5 ? 1 : -1;
      say(`${weather().icon} ${weather().note}`);
      sfx.weather();
    }
    // The Golden Hour: one glowing double-value window mid-evening.
    if (!S.golden.fired && S.timeLeft <= 122) startGoldenHour();
    if (S.golden.active) {
      S.golden.left -= dt;
      if (S.golden.left <= 0) { S.golden.active = false; say('The golden light fades…'); }
    }
    // The Deep Night: in the last stretch, umbral fish stir below.
    if (!S.deepNight && S.timeLeft <= 50) {
      S.deepNight = true;
      banner('👁️ THE DEEP NIGHT', 'Something with ember eyes is circling — umbral fish pay triple… if you dare.');
      sfx.weather(); S.shake = Math.max(S.shake, 0.3);
      for (let i = 0; i < 3; i++) { const f = spawnFish(); f.umbral = true; S.fish.push(f); }
      if (S.fish.length > 14) S.fish.splice(0, S.fish.length - 14);
    }
    refreshHud();
  }
  for (const b of S.bubbles) {
    b.y -= b.v * dt; b.x += Math.sin(S.t * 2 + b.y * 0.05) * 6 * dt;
    if (b.y < WATER_Y + 8) { b.y = FLOOR_Y - 10; b.x = 300 + rnd() * 640; }
  }
  S.particles = S.particles.filter((p) => (p.life -= dt) > 0);
  for (const p of S.particles) {
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.vy += (p.kind === 'spark' ? 300 : p.kind === 'coin' ? 430 : p.kind === 'trail' ? -26 : 520) * dt;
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
      const notice = (S.upgrades.lure ? 300 : 210) * (0.7 + S.lure.jig * 0.7)
        * (weather().kind === 'fireflies' ? 1.25 : 1);
      if (dist < notice) {
        // Temperament: bold fish rush, shy fish only trust a jigging lure,
        // the lucky charm emboldens the rare ones.
        const temperRate = { bold: 1.4, darter: 1.2, fighter: 0.95, lazy: 0.8,
          shy: S.lure.jig > 0.25 ? 1.6 : 0.45 }[f.sp.temper];
        const charmRate = S.upgrades.charm && f.sp.value >= 38 ? 1.45 : 1;
        const mistRate = weather().kind === 'mist' ? 1.2 : 1;
        const lanternRate = S.lanternLight > 0 ? 2 : 1; // Paper Lanternfish gift
        f.curiosity = clamp(f.curiosity + dt * (S.lure.jig > 0.25 ? 0.55 : 0.22)
          * (1.25 - f.sp.fight * 0.3) * temperRate * charmRate * mistRate * lanternRate, 0, 1);
        tx = S.lure.x - f.dir * 34; ty = lureY + Math.sin(S.t * 3 + f.phase) * 5;
        if (f.curiosity >= 1 && !S.interested) {
          S.interested = f;
          S.biteWindowMax = { darter: 0.8, shy: 0.95, fighter: 1.15, bold: 1.3, lazy: 1.5 }[f.sp.temper]
            * (weather().kind === 'mist' ? 1.3 : 1)
            * (S.patientHands ? 1.4 : 1);
          S.biteWindow = S.biteWindowMax; sfx.bite();
          hint(f.mystery
            ? '❗ The <b>???</b> is biting! Press <b>Space</b> — dare to find out what it is?'
            : f.secret
              ? `❗ A secret fish bites — ${f.secret.emoji} ${f.secret.name}! Press <b>Space</b> now!`
              : '❗ A bite! Press <b>Space</b> now — instant strike = Perfect!');
        }
      } else f.curiosity = clamp(f.curiosity - dt * 0.12, 0, 1);
    }
    if (tx !== null && f.curiosity > 0.25) {
      f.x += clamp(tx - f.x, -1, 1) * (46 + f.curiosity * 66) * dt;
      f.dir = tx >= f.x ? 1 : -1;
    } else {
      // Darters move in bursts; everyone else cruises steadily.
      const burst = f.sp.temper === 'darter' ? 0.45 + Math.max(0, Math.sin(S.t * 2.6 + f.phase)) * 1.5 : 1;
      f.x += f.dir * f.speed * burst * dt;
      if (f.x > PLAY_R - 30) f.dir = -1;
      if (f.x < 322) f.dir = 1;
    }
    f.face += (f.dir - f.face) * Math.min(1, dt * 5); // smooth turns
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
    if (rnd() < dt * 40) {
      S.particles.push({ x: S.lure.x, y: S.lure.y, vx: -S.lure.vx * 0.06, vy: 14, life: 0.5, kind: 'trail' });
    }
    if (S.lure.y >= WATER_Y + 6) {
      S.lure.x = clamp(S.lure.x, 360, PLAY_R - 40);
      splash(S.lure.x, WATER_Y + 4, 20); beginWait();
    }
  } else if (S.state === 'wait') {
    const keys = S.keys || {};
    if (keys.ArrowDown || keys.KeyS) S.lure.depth = clamp(S.lure.depth + dt * 0.42, 0.04, 0.97);
    if (keys.ArrowUp || keys.KeyW) S.lure.depth = clamp(S.lure.depth - dt * 0.42, 0.04, 0.97);
    // Breeze and tide slowly carry the lure; jigging sparkles trail off it.
    const drift = (weather().kind === 'breeze' ? S.weather.windDir * 13 : 2.5);
    S.lure.x = clamp(S.lure.x + drift * dt, 350, PLAY_R - 46);
    if (S.lure.jig > 0.3 && rnd() < dt * 26) {
      S.particles.push({ x: S.lure.x + (rnd() - 0.5) * 16, y: lureY + 6, vx: (rnd() - 0.5) * 22, vy: 20, life: 0.55, kind: 'trail' });
    }
    // A cheeky minnow sometimes leaps, steals the bait… and returns it
    // with a shiny coin it found. No harm done, small delight delivered.
    if (!S.interested && rnd() < dt * 0.011) {
      const gift = 10 + Math.floor(rnd() * 12);
      S.coins += gift;
      splash(S.lure.x, WATER_Y + 4, 24); celebrate(S.lure.x, WATER_Y - 30, false);
      S.floaters.push({ x: S.lure.x, y: WATER_Y - 66, text: `🐟 bait thief returned it +${gift} 🪙`, life: 2.4, size: 26 });
      sfx.jump(); sfx.coin(); refreshHud();
    }
    if (S.biteWindow > 0) {
      S.biteWindow -= dt;
      if (S.biteWindow <= 0 && S.interested) {
        S.interested.curiosity = 0.35; S.interested = null;
        say('It slipped away…'); breakStreak();
        hint('Too slow! Jig the lure (<b>Space</b>) and strike the instant you see ❗.');
      }
    }
  } else if (S.state === 'reel' && S.hooked) {
    const f = S.hooked;
    S.pullTimer -= dt;
    if (S.pullTimer <= 0) {
      // Fighters surge long and hard, darters in frequent short bursts,
      // lazy fish barely pull at all.
      const temper = f.sp.temper;
      S.pullTimer = temper === 'fighter' ? 1.1 + rnd() * 1.2
        : temper === 'darter' ? 0.4 + rnd() * 0.55 : 0.7 + rnd() * 1.1;
      const surgeChance = temper === 'lazy' ? 0.2 : temper === 'fighter' ? 0.55 : 0.42;
      const surgePower = temper === 'fighter' ? 1.05 + rnd() * 0.65
        : temper === 'darter' ? 0.6 + rnd() * 0.5 : 0.8 + rnd() * 0.7;
      S.fishPull = (rnd() < surgeChance ? f.sp.fight * surgePower : f.sp.fight * 0.22)
        * (f.umbral ? 1.35 : 1);
      if (S.fishPull > f.sp.fight * 0.85) say(temper === 'fighter' ? 'It surges hard — ease off!' : 'It surges — ease off!');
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
    const thrash = f.sp.temper === 'darter' ? 17 : f.sp.temper === 'fighter' ? 12 : 8;
    f.x = 330 + S.distance * 600 + Math.sin(S.t * 7) * thrash;
    f.y = WATER_Y + 46 + f.sp.depth * 300 + Math.sin(S.t * 5.2) * 16;
    f.dir = -1; f.face += (-1 - f.face) * Math.min(1, dt * 6);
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
  glow(740, sunY, 240, '#ffab5e', 0.75);
  glow(740, sunY, 110, '#ffd98a', 0.8);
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
  // mountain silhouettes, three parallax layers with atmospheric haze
  // between them and a warm rim where the sun kisses the ridge
  for (const [base, amp, color, haze] of [
    [WATER_Y, 152, '#5d4484', 0.34], [WATER_Y, 118, '#46336e', 0.2], [WATER_Y, 74, '#2e2154', 0],
  ]) {
    ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(0, base);
    const ridge = [];
    for (let x = 0; x <= PLAY_R + 40; x += 32) {
      const y = base - amp * (0.45 + 0.55 * Math.abs(Math.sin(x * 0.011 + amp)));
      ridge.push([x, y]); ctx.lineTo(x, y);
    }
    ctx.lineTo(PLAY_R + 40, base); ctx.closePath(); ctx.fill();
    if (haze) {
      const hg = ctx.createLinearGradient(0, base - amp, 0, base);
      hg.addColorStop(0, `rgba(255,180,150,${haze * 0.5})`);
      hg.addColorStop(1, `rgba(255,170,140,${haze})`);
      ctx.fillStyle = hg; ctx.fillRect(0, base - amp, PLAY_R + 40, amp);
    }
    ctx.strokeStyle = 'rgba(255,190,130,.4)'; ctx.lineWidth = 2;
    ctx.beginPath();
    ridge.forEach(([x, y], i) => { if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y); });
    ctx.stroke();
  }
  // a pagoda silhouette on the far ridge, windows lit for the evening
  ctx.fillStyle = '#241a4a';
  const pgX = 356, pgY = WATER_Y - 96;
  for (let i = 0; i < 3; i++) {
    const w = 58 - i * 13, y = pgY - i * 27;
    ctx.fillRect(pgX - w / 3, y - 18, (w * 2) / 3, 20);
    ctx.beginPath(); ctx.moveTo(pgX - w / 2 - 6, y - 16); ctx.lineTo(pgX, y - 30);
    ctx.lineTo(pgX + w / 2 + 6, y - 16); ctx.quadraticCurveTo(pgX, y - 9, pgX - w / 2 - 6, y - 16);
    ctx.closePath(); ctx.fill();
  }
  ctx.fillRect(pgX - 2, pgY - 96, 4, 16);
  ctx.fillStyle = `rgba(255,205,120,${0.55 + dusk * 0.45})`;
  for (let i = 0; i < 3; i++) ctx.fillRect(pgX - 4, pgY - i * 27 - 13, 8, 9);
  // pine silhouettes along the near shore
  ctx.fillStyle = '#1d1542';
  for (const [px, ph] of [[452, 74], [492, 96], [540, 64], [636, 84], [838, 70]]) {
    ctx.fillRect(px - 3, WATER_Y - ph * 0.32, 6, ph * 0.32);
    for (let i = 0; i < 3; i++) {
      const w = ph * (0.52 - i * 0.13), y = WATER_Y - ph * (0.3 + i * 0.24);
      ctx.beginPath(); ctx.moveTo(px - w / 2, y); ctx.lineTo(px, y - ph * 0.34);
      ctx.lineTo(px + w / 2, y); ctx.closePath(); ctx.fill();
    }
  }
  // mist bands drifting over the water when the weather turns
  if (weather().kind === 'mist') {
    for (let i = 0; i < 4; i++) {
      const my = WATER_Y - 26 + i * 30, mx = ((S.t * (9 + i * 4) + i * 300) % 1300) - 160;
      const mg = ctx.createRadialGradient(mx, my, 10, mx, my, 300);
      mg.addColorStop(0, 'rgba(226,232,255,.34)'); mg.addColorStop(1, 'rgba(226,232,255,0)');
      ctx.fillStyle = mg;
      ctx.save(); ctx.translate(mx, my); ctx.scale(1, 0.16); ctx.translate(-mx, -my);
      ctx.beginPath(); ctx.arc(mx, my, 300, 0, 7); ctx.fill(); ctx.restore();
    }
  }
  // Golden Hour wash: the whole sky turns to honey
  if (S.golden.active) {
    const pulse = 0.75 + 0.25 * Math.sin(S.t * 2.2);
    const gg = ctx.createRadialGradient(740, 262, 30, 740, 262, 640);
    gg.addColorStop(0, `rgba(255,214,110,${0.5 * pulse})`);
    gg.addColorStop(0.55, `rgba(255,170,80,${0.22 * pulse})`);
    gg.addColorStop(1, 'rgba(255,150,70,0)');
    ctx.fillStyle = gg; ctx.fillRect(0, 0, PLAY_R + 40, WATER_Y + 60);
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
  g.addColorStop(0, '#4b9bb5'); g.addColorStop(0.18, '#2f7396');
  g.addColorStop(0.45, '#1d4f78'); g.addColorStop(0.75, '#12325c');
  g.addColorStop(1, '#081a38');
  ctx.fillStyle = g; ctx.fillRect(0, WATER_Y, PLAY_R + 40, H - WATER_Y);
  // glassy surface line where sky meets water, brightest under the sun
  const surf = ctx.createLinearGradient(0, 0, PLAY_R, 0);
  surf.addColorStop(0, 'rgba(255,220,170,.25)');
  surf.addColorStop(0.72, 'rgba(255,236,200,.95)');
  surf.addColorStop(1, 'rgba(255,220,170,.3)');
  ctx.fillStyle = surf; ctx.fillRect(0, WATER_Y - 1.5, PLAY_R + 40, 3);
  glow(740, WATER_Y + 6, 180, '#ffb35c', 0.35);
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
  // god rays under the surface, breathing with the light
  for (let i = 0; i < 6; i++) {
    const x = 400 + i * 104 + Math.sin(S.t * 0.4 + i) * 18;
    const strength = (S.golden.active ? 0.16 : 0.07) * (0.7 + 0.3 * Math.sin(S.t * 0.8 + i * 1.7));
    ctx.fillStyle = S.golden.active ? `rgba(255,220,150,${strength})` : `rgba(160,220,255,${strength})`;
    ctx.beginPath(); ctx.moveTo(x, WATER_Y); ctx.lineTo(x + 52, WATER_Y);
    ctx.lineTo(x + 138, FLOOR_Y); ctx.lineTo(x + 30, FLOOR_Y); ctx.closePath(); ctx.fill();
  }
  // moon glitter column as night deepens, lantern shimmer by the dock
  const duskAmt = clamp(1 - S.timeLeft / SESSION_SECONDS, 0, 1);
  for (let i = 0; i < 22; i++) {
    const y = WATER_Y + 8 + i * 11, w = 16 + i * 1.6 + Math.sin(S.t * 2.6 + i * 2.3) * 12;
    ctx.fillStyle = 'rgba(220,232,255,.7)';
    ctx.globalAlpha = Math.max(0, duskAmt * 0.4 - i * 0.014);
    rounded(150 - w / 2 + Math.sin(i * 5.1 + S.t) * 12, y, w, 3, 2); ctx.fill();
    ctx.fillStyle = 'rgba(255,190,100,.8)';
    ctx.globalAlpha = Math.max(0, 0.34 - i * 0.013);
    rounded(146 - w / 2 + Math.sin(i * 4.3 + S.t * 1.4) * 9, y, w * 0.8, 3, 2); ctx.fill();
  }
  ctx.globalAlpha = 1;
  // animated caustic light-web dancing on the shallows and floor
  ctx.strokeStyle = 'rgba(170,240,255,.5)'; ctx.lineWidth = 1.6;
  for (let i = 0; i < 30; i++) {
    const cx = 340 + ((i * 197) % 610), cy = FLOOR_Y - 66 + ((i * 83) % 74);
    const r = 13 + 7 * Math.sin(S.t * 1.9 + i * 2.4);
    ctx.globalAlpha = 0.1 + 0.16 * Math.abs(Math.sin(S.t * 1.5 + i * 1.8));
    ctx.beginPath(); ctx.ellipse(cx, cy, r * 1.7, r * 0.42, 0, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(cx + 18, cy + 7, r * 1.2, r * 0.34, 0, Math.PI + 0.3, Math.PI * 2 - 0.3); ctx.stroke();
  }
  ctx.globalAlpha = 1;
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

// A distant lantern boat crosses the bay all evening, reflections trailing.
function drawBoat() {
  const bx = S.boat.x, by = WATER_Y - 4 + Math.sin(S.t * 0.9) * 2;
  ctx.fillStyle = '#241a4a';
  ctx.beginPath(); ctx.moveTo(bx - 52, by - 12); ctx.lineTo(bx + 58, by - 12);
  ctx.lineTo(bx + 40, by + 3); ctx.lineTo(bx - 34, by + 3); ctx.closePath(); ctx.fill();
  ctx.fillRect(bx - 3, by - 74, 5, 62); // mast
  ctx.beginPath(); ctx.moveTo(bx + 2, by - 72); ctx.lineTo(bx + 44, by - 16);
  ctx.lineTo(bx + 2, by - 16); ctx.closePath(); ctx.fillStyle = 'rgba(36,26,74,.82)'; ctx.fill();
  ctx.beginPath(); ctx.moveTo(bx - 3, by - 66); ctx.lineTo(bx - 38, by - 16);
  ctx.lineTo(bx - 3, by - 16); ctx.closePath(); ctx.fill();
  // three paper lanterns along the rigging, glowing against the dusk
  for (const [lx, ly] of [[-34, -30], [0, -80], [38, -34]]) {
    const sway = Math.sin(S.t * 1.6 + lx) * 2.5;
    drawLantern(bx + lx + sway, by + ly, 0.46, '#ffb35c', Math.sin(S.t * 1.6 + lx) * 0.08);
    // shimmering reflection under each lantern
    for (let i = 0; i < 5; i++) {
      ctx.globalAlpha = 0.3 - i * 0.05;
      ctx.fillStyle = '#ffb35c';
      const w = 12 + i * 5 + Math.sin(S.t * 3 + i * 2 + lx) * 5;
      rounded(bx + lx - w / 2, WATER_Y + 8 + i * 9, w, 3, 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
}

// Miso the pier cat: watches every cast, tail swaying, paw up for a catch.
function drawCat() {
  const cx = 182, cy = WATER_Y - 14;
  const watching = S.interested || S.hooked;
  const headTilt = watching ? 0.22 : Math.sin(S.t * 0.6) * 0.07;
  ctx.save(); ctx.translate(cx, cy);
  ctx.fillStyle = '#1c1638'; ctx.strokeStyle = '#1c1638'; ctx.lineCap = 'round';
  // tail curling around, tip flicking
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(-14, -4);
  ctx.quadraticCurveTo(-34, -6, -32, -26 + Math.sin(S.t * 2.6) * 5); ctx.stroke();
  // sitting body and haunches
  ctx.beginPath(); ctx.ellipse(0, -20, 17, 22, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(-8, -5, 15, 8, 0, 0, 7); ctx.fill();
  // front legs; one paw lifts in approval after a catch
  ctx.lineWidth = 7;
  ctx.beginPath(); ctx.moveTo(4, -22); ctx.lineTo(5, -1); ctx.stroke();
  const pawLift = S.catPaw > 0 ? Math.sin(clamp(S.catPaw / 1.6, 0, 1) * Math.PI) * 20 : 0;
  ctx.beginPath(); ctx.moveTo(12, -22);
  ctx.quadraticCurveTo(20, -14 - pawLift, 19, -2 - pawLift); ctx.stroke();
  // head with ears (one twitches now and then)
  ctx.save(); ctx.translate(3, -46); ctx.rotate(headTilt);
  ctx.beginPath(); ctx.arc(0, 0, 14, 0, 7); ctx.fill();
  const twitch = Math.sin(S.t * 0.9) > 0.96 ? 0.3 : 0;
  for (const [ex, rot] of [[-9, -0.25], [9, 0.25 + twitch]]) {
    ctx.save(); ctx.translate(ex, -10); ctx.rotate(rot);
    ctx.beginPath(); ctx.moveTo(-6, 2); ctx.lineTo(0, -13); ctx.lineTo(6, 2); ctx.closePath(); ctx.fill();
    ctx.restore();
  }
  // amber eyes, fixed on the water when a fish is near
  ctx.fillStyle = '#ffd24d';
  const look = watching ? 2.5 : Math.sin(S.t * 0.6) * 1.6;
  for (const ex of [-5, 6]) { ctx.beginPath(); ctx.ellipse(ex + look, -1, 2.1, 3, 0, 0, 7); ctx.fill(); }
  ctx.restore();
  ctx.restore();
}

function drawFish(f) {
  const s = f.sp.size * 1.22 * (f.bulk || 1), wig = Math.sin(S.t * (f.state === 'hooked' ? 16 : 6) + f.phase);
  ctx.save(); ctx.translate(f.x, f.y);
  ctx.scale((Math.abs(f.face) < 0.22 ? 0.22 * Math.sign(f.face || 1) : f.face) * s, s);
  const glow = !f.mystery && (f.sp.name === 'Moon Koi' || f.sp.name === 'Golden Carp' || f.secret);
  if (glow) { ctx.shadowColor = f.sp.hue; ctx.shadowBlur = 26; }
  // Quality aura: shimmering fish sparkle, gilded ones glow, prismatic
  // ones trail rainbow motes. Umbral fish are living silhouettes.
  const quality = f.quality || QUALITIES[0];
  if (quality.hue && !f.umbral && !f.mystery) {
    ctx.save(); ctx.shadowColor = quality.hue; ctx.shadowBlur = quality.id === 'prismatic' ? 30 : 18;
    ctx.strokeStyle = quality.hue; ctx.globalAlpha = 0.55 + 0.3 * Math.sin(S.t * 4 + f.phase);
    ctx.lineWidth = 2.4;
    ctx.beginPath(); ctx.ellipse(0, 0, 40, 23, 0, 0, 7); ctx.stroke(); ctx.restore();
    ctx.fillStyle = quality.id === 'prismatic'
      ? `hsl(${(S.t * 140 + f.phase * 60) % 360} 95% 78%)` : quality.hue;
    for (let i = 0; i < 4; i++) {
      const a = S.t * 2.2 + f.phase + i * 1.7;
      ctx.globalAlpha = 0.4 + 0.5 * Math.abs(Math.sin(S.t * 3 + i * 2));
      ctx.beginPath(); ctx.arc(Math.cos(a) * 40, Math.sin(a) * 22, 2.4, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // Mystery fish are pure silhouette: no species colour, no quality aura,
  // just a dark shape with glowing eyes. The surprise is the point.
  const hue = f.mystery ? '#191233' : f.umbral ? '#14102e' : f.sp.hue;
  const belly = f.mystery ? '#2b2160' : f.umbral ? '#241b4a' : f.sp.belly;
  if (f.mystery) {
    ctx.save();
    ctx.strokeStyle = `rgba(190,160,255,${0.5 + 0.35 * Math.sin(S.t * 3.4 + f.phase)})`;
    ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(0, 0, 40, 23, 0, 0, 7); ctx.stroke();
    ctx.restore();
  }
  // tail, translucent at the trailing edge like real fin membrane
  const tailG = ctx.createLinearGradient(-26, 0, -48, 0);
  tailG.addColorStop(0, hue); tailG.addColorStop(1, 'rgba(255,255,255,.18)');
  ctx.fillStyle = tailG;
  ctx.beginPath(); ctx.moveTo(-26, 0);
  ctx.quadraticCurveTo(-40, -12 + wig * 6, -47, -16 + wig * 7);
  ctx.quadraticCurveTo(-41, 0, -47, 16 + wig * 7);
  ctx.quadraticCurveTo(-40, 12 + wig * 6, -26, 0);
  ctx.closePath(); ctx.fill();
  // body with a three-stop gradient: lit back, flank, pale belly
  const body = ctx.createLinearGradient(0, -18, 0, 18);
  body.addColorStop(0, hue); body.addColorStop(0.55, hue); body.addColorStop(1, belly);
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.ellipse(0, 0, 34, 17, 0, 0, 7); ctx.fill();
  // warm rim light along the back, as if the lanterns shine through water
  ctx.strokeStyle = f.umbral ? 'rgba(255,122,77,.55)' : 'rgba(255,236,200,.8)';
  ctx.lineWidth = 2.6; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.ellipse(0, 0, 33, 16.4, 0, Math.PI * 1.08, Math.PI * 1.78); ctx.stroke();
  // soft belly shadow for volume
  ctx.fillStyle = 'rgba(10,16,48,.18)';
  ctx.beginPath(); ctx.ellipse(0, 9, 28, 8, 0, 0.15, Math.PI - 0.15); ctx.fill();
  // gill curve
  ctx.strokeStyle = 'rgba(30,30,70,.35)'; ctx.lineWidth = 2.2;
  ctx.beginPath(); ctx.arc(15, 0, 11, -1.1, 1.1); ctx.stroke();
  // dorsal fin, translucent
  ctx.fillStyle = 'rgba(255,255,255,.4)';
  ctx.beginPath(); ctx.ellipse(-2, -15, 13, 7, -0.5, 0, 7); ctx.fill();
  if (!f.mystery) {
    ctx.strokeStyle = 'rgba(30,30,70,.28)'; ctx.lineWidth = 4;
    for (const x of [-14, -2, 10]) { ctx.beginPath(); ctx.moveTo(x, -14); ctx.quadraticCurveTo(x + 5, 0, x, 14); ctx.stroke(); }
    // scale shimmer + glossy back highlight
    ctx.strokeStyle = 'rgba(255,255,255,.35)'; ctx.lineWidth = 1.6;
    for (const [sx, sy] of [[-18, -6], [-8, 2], [2, -7], [12, 1], [-13, 7], [6, 8]]) {
      ctx.beginPath(); ctx.arc(sx, sy, 5, 0.3, 2.6); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,.38)';
    ctx.beginPath(); ctx.ellipse(2, -10, 20, 5, -0.12, 0, 7); ctx.fill();
  }
  // pectoral fin, paddling
  ctx.fillStyle = 'rgba(255,255,255,.5)';
  ctx.save(); ctx.translate(8, 7); ctx.rotate(0.6 + wig * 0.35);
  ctx.beginPath(); ctx.ellipse(0, 6, 5, 10, 0, 0, 7); ctx.fill(); ctx.restore();
  // eye and mouth (umbral fish burn with ember eyes)
  if (f.mystery) {
    ctx.save(); ctx.shadowColor = '#cdbcf5'; ctx.shadowBlur = 16;
    ctx.fillStyle = '#efe7ff'; ctx.beginPath(); ctx.arc(22, -5, 4, 0, 7); ctx.fill();
    ctx.restore();
  } else if (f.umbral) {
    ctx.save(); ctx.shadowColor = '#ff5a3c'; ctx.shadowBlur = 14;
    ctx.fillStyle = '#ff7a4d'; ctx.beginPath(); ctx.arc(22, -5, 3.8, 0, 7); ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = '#16213c'; ctx.beginPath(); ctx.arc(22, -5, 3.4, 0, 7); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(23, -6, 1.2, 0, 7); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(22,33,60,.7)'; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(30, 3, 4.5, 0.4, 2.4); ctx.stroke();
  // Easter-egg accessories: each secret fish is recognisable at a glance.
  if (f.secret && !f.mystery) {
    const id = f.secret.id;
    if (id === 'lantern') {
      // a tiny paper lantern bobbing on a stalk, lighting the water
      ctx.strokeStyle = '#5a3200'; ctx.lineWidth = 2.4;
      ctx.beginPath(); ctx.moveTo(18, -13); ctx.quadraticCurveTo(28, -30, 38, -27); ctx.stroke();
      ctx.save(); ctx.translate(40, -18); ctx.scale(1 / s, 1 / s);
      drawLantern(0, 0, 0.62, '#ffb35c', Math.sin(S.t * 2.4 + f.phase) * 0.09);
      ctx.restore();
    } else if (id === 'bell') {
      // Miso's lost bell on a red collar
      ctx.strokeStyle = '#e2543e'; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(17, 0, 13.5, 0.5, 2.2); ctx.stroke();
      ctx.save(); ctx.shadowColor = '#ffd24d'; ctx.shadowBlur = 12;
      ctx.fillStyle = '#ffd24d'; ctx.beginPath(); ctx.arc(15, 15, 6.5, 0, 7); ctx.fill();
      ctx.restore();
      ctx.fillStyle = '#8a5a00'; ctx.beginPath(); ctx.arc(15, 17.5, 2, 0, 7); ctx.fill();
    } else if (id === 'bottle') {
      // a glass bottle body with a cork and a rolled note inside
      ctx.fillStyle = 'rgba(190,240,225,.4)';
      ctx.beginPath(); ctx.ellipse(-2, 0, 36, 19, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(230,255,248,.85)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(-2, 0, 36, 19, 0, 0, 7); ctx.stroke();
      ctx.fillStyle = '#c98d4b'; ctx.fillRect(31, -6, 9, 12);
      ctx.fillStyle = '#fff6da';
      ctx.save(); ctx.translate(-8, 4); ctx.rotate(-0.25);
      ctx.fillRect(-13, -4.5, 26, 9); ctx.restore();
      ctx.strokeStyle = 'rgba(120,90,40,.7)'; ctx.lineWidth = 1.4;
      ctx.beginPath(); ctx.moveTo(-18, 2); ctx.lineTo(2, -3); ctx.stroke();
    } else if (id === 'purse') {
      // a bulging coin purse for a belly, coins peeking out
      ctx.fillStyle = '#b97e10';
      ctx.beginPath(); ctx.ellipse(2, 12, 17, 12, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#ffd24d'; ctx.strokeStyle = '#8a5a00'; ctx.lineWidth = 1.2;
      for (const [cx, cy] of [[-6, 3], [3, 0], [11, 4]]) {
        ctx.beginPath(); ctx.arc(cx, cy, 5, 0, 7); ctx.fill(); ctx.stroke();
      }
      ctx.strokeStyle = '#7a4d00'; ctx.lineWidth = 2.6;
      ctx.beginPath(); ctx.moveTo(-12, 6); ctx.quadraticCurveTo(2, 12, 16, 6); ctx.stroke();
    } else if (id === 'moon') {
      // crescent moon on the flank, sleepy Zzz drifting up
      ctx.fillStyle = '#ffe9a8';
      ctx.beginPath();
      ctx.arc(-4, -2, 10, Math.PI * 0.42, Math.PI * 1.58);
      ctx.arc(2, -2, 8, Math.PI * 1.5, Math.PI * 0.5, true);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(220,232,255,.95)';
      ctx.font = 'bold 13px Georgia'; ctx.textAlign = 'center';
      for (let i = 0; i < 3; i++) {
        const zt = (S.t * 0.35 + i / 3 + f.phase) % 1;
        ctx.globalAlpha = 1 - zt;
        ctx.fillText('z', 24 + zt * 14, -16 - zt * 26);
      }
      ctx.globalAlpha = 1;
    } else if (id === 'rainbow') {
      // rainbow bands across the flank
      const bands = ['#ff6b6b', '#ffa94d', '#ffd24d', '#69db7c', '#4dabf7', '#b197fc'];
      bands.forEach((c, i) => {
        ctx.strokeStyle = c; ctx.lineWidth = 4.6; ctx.globalAlpha = 0.88;
        ctx.beginPath();
        ctx.moveTo(-24 + i * 8.5, -13);
        ctx.quadraticCurveTo(-19 + i * 8.5, 0, -24 + i * 8.5, 13);
        ctx.stroke();
      });
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
  // Question-mark sparkles orbit a mystery fish, teasing the reveal.
  if (f.mystery) {
    ctx.font = 'bold 21px Georgia'; ctx.textAlign = 'center';
    for (let i = 0; i < 3; i++) {
      const a = S.t * 1.9 + f.phase + i * 2.1;
      ctx.globalAlpha = 0.45 + 0.55 * Math.abs(Math.sin(S.t * 2.6 + i * 2));
      ctx.fillStyle = '#e6dcff';
      ctx.fillText('?', f.x + Math.cos(a) * 52, f.y - 26 + Math.sin(a) * 17);
    }
    ctx.globalAlpha = 1;
  }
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
    // shrinking ring: how long the bite window has left (shape, not colour)
    const frac = clamp(S.biteWindow / S.biteWindowMax, 0, 1);
    ctx.strokeStyle = '#fff7e0'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(bx, by, 33, -Math.PI / 2, -Math.PI / 2 + frac * Math.PI * 2); ctx.stroke();
  } else if (f.curiosity > 0.3 && S.state === 'wait') {
    ctx.font = '20px Georgia'; ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(255,240,200,.9)';
    ctx.fillText('?', f.x, f.y - 34);
  }
}

function drawBunting() {
  // Festival bunting unlocked by the first quest: pennants over the pier.
  if (!S.decor.bunting) return;
  const hues = ['#ff8a7a', '#ffd24d', '#7fd4c1', '#ff9ecf', '#8fb7ff'];
  for (const [x0, x1, y0, sag] of [[8, 318, WATER_Y - 196, 44], [30, 300, WATER_Y - 158, 34]]) {
    ctx.strokeStyle = 'rgba(24,16,48,.8)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo((x0 + x1) / 2, y0 + sag * 2, x1, y0); ctx.stroke();
    for (let i = 1; i < 9; i++) {
      const t = i / 9, px = lerp(x0, x1, t), py = y0 + sag * 4 * t * (1 - t);
      const sway = Math.sin(S.t * 2.4 + i * 1.4 + y0) * 3;
      ctx.fillStyle = hues[i % hues.length];
      ctx.beginPath(); ctx.moveTo(px - 10, py); ctx.lineTo(px + 10, py);
      ctx.lineTo(px + sway, py + 24); ctx.closePath(); ctx.fill();
    }
  }
  // two small lanterns at the pier end
  for (const lx of [52, 296]) {
    const ly = WATER_Y - 182 + Math.sin(S.t * 1.8 + lx) * 2;
    drawLantern(lx, ly, 0.72, '#ffb35c', Math.sin(S.t * 1.8 + lx) * 0.06);
  }
}

function drawDockAndFisher() {
  drawBunting();
  // dock planks with wood grain, a lantern-warm top edge and soft shadow
  ctx.fillStyle = 'rgba(8,10,34,.4)';
  ctx.beginPath(); ctx.ellipse(160, WATER_Y + 12, 170, 10, 0, 0, 7); ctx.fill();
  const plankG = ctx.createLinearGradient(0, WATER_Y - 16, 0, WATER_Y + 4);
  plankG.addColorStop(0, '#7d573a'); plankG.addColorStop(0.35, '#5f4129'); plankG.addColorStop(1, '#3d2817');
  ctx.fillStyle = plankG; ctx.fillRect(0, WATER_Y - 14, 322, 16);
  ctx.strokeStyle = 'rgba(40,24,12,.65)'; ctx.lineWidth = 1.4;
  for (let x = 4; x < 320; x += 40) { ctx.beginPath(); ctx.moveTo(x, WATER_Y - 14); ctx.lineTo(x, WATER_Y + 2); ctx.stroke(); }
  ctx.strokeStyle = 'rgba(255,214,160,.16)'; ctx.lineWidth = 1;
  for (let i = 0; i < 22; i++) {
    const gx = 8 + (i * 61) % 306, gy = WATER_Y - 11 + (i * 7) % 10;
    ctx.beginPath(); ctx.moveTo(gx, gy); ctx.quadraticCurveTo(gx + 14, gy + 1.5, gx + 30, gy); ctx.stroke();
  }
  ctx.fillStyle = 'rgba(255,196,120,.75)'; ctx.fillRect(0, WATER_Y - 15.5, 322, 2.2);
  ctx.fillStyle = '#3a2718';
  for (const x of [36, 150, 286]) {
    ctx.fillRect(x, WATER_Y, 14, 120);
    ctx.fillStyle = 'rgba(255,196,120,.28)'; ctx.fillRect(x, WATER_Y, 3, 120);
    ctx.fillStyle = '#3a2718';
  }
  // reeds at the bank
  ctx.strokeStyle = '#2f7a5c'; ctx.lineWidth = 4;
  for (let i = 0; i < 9; i++) {
    const x = 14 + i * 12;
    ctx.beginPath(); ctx.moveTo(x, WATER_Y + 26);
    ctx.quadraticCurveTo(x + Math.sin(S.t * 1.4 + i) * 8, WATER_Y - 40, x + Math.sin(S.t * 1.4 + i + 1) * 13, WATER_Y - 76 - (i % 3) * 16);
    ctx.stroke();
  }
  // soft contact shadows ground the cat and fisher on the planks
  ctx.fillStyle = 'rgba(10,8,30,.45)';
  ctx.beginPath(); ctx.ellipse(182, WATER_Y - 12, 30, 6, 0, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.ellipse(240, WATER_Y - 12, 36, 7, 0, 0, 7); ctx.fill();
  drawCat();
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
  // the signature pier lantern on its post, warm glow over the dock
  const lx = 120, ly = WATER_Y - 92;
  ctx.strokeStyle = '#2a1f3d'; ctx.lineWidth = 7; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.moveTo(lx, WATER_Y - 12); ctx.lineTo(lx, ly - 30);
  ctx.quadraticCurveTo(lx, ly - 44, lx + 26, ly - 44); ctx.stroke();
  const flicker = 0.92 + Math.sin(S.t * 11) * 0.05 + Math.sin(S.t * 23) * 0.03;
  glow(lx + 26, ly + 2, 175 * flicker, '#ffab5e', 0.55);
  glow(lx + 26, ly + 2, 80 * flicker, '#ffd98a', 0.6);
  ctx.strokeStyle = '#2a1f3d'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(lx + 26, ly - 44); ctx.lineTo(lx + 26, ly - 22); ctx.stroke();
  drawLantern(lx + 26, ly + 2, 1.15, '#ffb35c', Math.sin(S.t * 1.6) * 0.045);
  return { rodBase: { x: fx + 34, y: fy - 86 } };
}

function rodTip(base) {
  const bend = S.state === 'reel' ? S.tension * 46 : S.state === 'power' ? -S.power * 30 : 6;
  return { x: base.x + 118, y: base.y - 96 + bend };
}

function drawRodAndLine(base) {
  const tip = rodTip(base);
  // Golden rod skin unlocked by the Deeper Water quest.
  if (S.decor.goldenRod) {
    ctx.save(); ctx.shadowColor = 'rgba(255,200,90,.9)'; ctx.shadowBlur = 13;
    ctx.strokeStyle = '#e8b64c'; ctx.lineWidth = 5.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(base.x - 16, base.y + 12);
    ctx.quadraticCurveTo(base.x + 62, base.y - 66, tip.x, tip.y); ctx.stroke();
    ctx.restore();
    ctx.strokeStyle = '#fff0c0'; ctx.lineWidth = 1.8;
    ctx.beginPath(); ctx.moveTo(base.x - 14, base.y + 9);
    ctx.quadraticCurveTo(base.x + 62, base.y - 68, tip.x, tip.y); ctx.stroke();
  } else {
    ctx.strokeStyle = '#2e2138'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(base.x - 16, base.y + 12);
    ctx.quadraticCurveTo(base.x + 62, base.y - 66, tip.x, tip.y); ctx.stroke();
  }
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
  if (S.shake > 0) ctx.translate((rnd() - 0.5) * 17 * S.shake, (rnd() - 0.5) * 13 * S.shake);
  ctx.fillStyle = '#120e2a'; ctx.fillRect(0, 0, W, H);
  drawSky(); drawWater(); drawBoat();
  for (const f of S.fish) drawFish(f);
  // A moonbeam finds the Moon Koi whenever it bites or is hooked.
  const koi = (S.hooked && S.hooked.sp.name === 'Moon Koi') ? S.hooked
    : (S.interested && S.interested.sp.name === 'Moon Koi') ? S.interested : null;
  if (koi) {
    const beam = ctx.createLinearGradient(150, 82, koi.x, koi.y);
    beam.addColorStop(0, 'rgba(220,232,255,.4)'); beam.addColorStop(1, 'rgba(220,232,255,.05)');
    ctx.fillStyle = beam; ctx.beginPath();
    ctx.moveTo(138, 76); ctx.lineTo(164, 76);
    ctx.lineTo(koi.x + 56, koi.y + 10); ctx.lineTo(koi.x - 56, koi.y + 10);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(240,247,255,.9)';
    for (let i = 0; i < 14; i++) {
      const t = (i / 14 + S.t * 0.14) % 1;
      ctx.globalAlpha = 0.25 + 0.6 * Math.abs(Math.sin(S.t * 3 + i * 2));
      ctx.beginPath();
      ctx.arc(lerp(150, koi.x, t) + Math.sin(i * 7.3) * 26 * t, lerp(82, koi.y, t), 2.2, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  // ambient motes: petals on the breeze, fireflies when they swarm
  const firefly = weather().kind === 'fireflies' || S.state === 'title';
  for (const m of S.motes) {
    ctx.globalAlpha = (firefly ? 0.3 : 0.16) + 0.55 * Math.abs(Math.sin(S.t * 1.9 + m.phase));
    ctx.fillStyle = firefly ? '#ffe9a8' : '#ffc4d6';
    if (firefly) { ctx.save(); ctx.shadowColor = '#ffd24d'; ctx.shadowBlur = 9; }
    ctx.beginPath(); ctx.arc(m.x, m.y, m.r, 0, 7); ctx.fill();
    if (firefly) ctx.restore();
  }
  ctx.globalAlpha = 1;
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
    } else if (p.kind === 'trail') {
      ctx.fillStyle = '#ffd98a'; ctx.beginPath(); ctx.arc(p.x, p.y, 2.4, 0, 7); ctx.fill();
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
  // Colour grade per phase: dusk rose, golden honey, deep-night indigo.
  // A soft-light wash unifies the palette the way a film LUT would.
  const duskAmt2 = clamp(1 - S.timeLeft / SESSION_SECONDS, 0, 1);
  ctx.save();
  ctx.globalCompositeOperation = 'soft-light';
  const grade = ctx.createLinearGradient(0, 0, 0, H);
  if (S.deepNight) {
    grade.addColorStop(0, 'rgba(70,80,190,.85)');
    grade.addColorStop(1, 'rgba(20,30,110,.9)');
  } else if (S.golden.active) {
    grade.addColorStop(0, 'rgba(255,190,90,.95)');
    grade.addColorStop(1, 'rgba(255,140,70,.8)');
  } else {
    grade.addColorStop(0, `rgba(${120 + duskAmt2 * 40},80,170,.8)`);
    grade.addColorStop(1, 'rgba(255,150,100,.75)');
  }
  ctx.fillStyle = grade; ctx.fillRect(0, 0, PLAY_R, H);
  ctx.restore();
  // Foreground depth-of-field: out-of-focus bokeh orbs and reed silhouettes
  // framing the bottom corners, so the scene feels photographed, not flat.
  for (const [bx, by, br, hue, a] of [
    [36, 752, 66, '#ffb35c', 0.16], [118, 786, 44, '#ff9ecf', 0.12],
    [918, 764, 74, '#ffd98a', 0.14], [846, 792, 40, '#8fb7ff', 0.1],
    [66, 668, 30, '#ffe9a8', 0.1], [940, 660, 34, '#ffb35c', 0.1],
  ]) {
    glow(bx + Math.sin(S.t * 0.5 + bx) * 6, by, br, hue, a);
  }
  ctx.fillStyle = 'rgba(12,9,34,.82)';
  for (const [rx, rh, lean] of [[8, 190, 14], [26, 150, -8], [946, 205, -16], [928, 158, 9], [962, 132, -6]]) {
    ctx.beginPath();
    ctx.moveTo(rx - 5, H);
    ctx.quadraticCurveTo(rx + lean * 0.4, H - rh * 0.6, rx + lean, H - rh);
    ctx.quadraticCurveTo(rx + lean * 0.4 + 5, H - rh * 0.6, rx + 5, H);
    ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.ellipse(rx + lean, H - rh - 12, 6, 20, lean * 0.02, 0, 7); ctx.fill();
  }
  // soft cinematic vignette over the play field
  const cv = ctx.createRadialGradient(500, 400, 380, 500, 400, 820);
  cv.addColorStop(0, 'rgba(10,7,30,0)'); cv.addColorStop(1, 'rgba(10,7,30,.34)');
  ctx.fillStyle = cv; ctx.fillRect(0, 0, PLAY_R, H);
  // event banner (Golden Hour, quest complete) sliding in under the HUD
  if (S.banner.t > 0 && S.state !== 'title') {
    const age = 3.4 - S.banner.t;
    const slide = clamp(age / 0.35, 0, 1), fade = clamp(S.banner.t / 0.6, 0, 1);
    const by = 66 + (1 - slide) * -34;
    ctx.globalAlpha = Math.min(slide, fade);
    ctx.fillStyle = 'rgba(20,14,50,.82)'; rounded(500 - 300, by, 600, 74, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,205,120,.8)'; ctx.lineWidth = 2;
    rounded(500 - 300, by, 600, 74, 16); ctx.stroke();
    ctx.textAlign = 'center';
    ctx.font = 'bold 31px Georgia'; ctx.fillStyle = '#ffd996';
    ctx.fillText(S.banner.title, 500, by + 36);
    ctx.font = 'italic 18px Georgia'; ctx.fillStyle = '#f6ead2';
    ctx.fillText(S.banner.sub, 500, by + 61);
    ctx.globalAlpha = 1;
  }
  // Deep Night dread: the edges of the bay close in, eyes in the dark.
  if (S.deepNight && S.state !== 'title') {
    const dread = 0.5 + 0.16 * Math.sin(S.t * 1.6);
    const dg = ctx.createRadialGradient(500, 420, 300, 500, 420, 780);
    dg.addColorStop(0, 'rgba(8,4,26,0)'); dg.addColorStop(1, `rgba(8,4,26,${0.55 * dread})`);
    ctx.fillStyle = dg; ctx.fillRect(0, 0, PLAY_R, H);
    ctx.fillStyle = 'rgba(255,122,77,.85)';
    for (let i = 0; i < 5; i++) {
      const ex = 380 + ((i * 149) % 520), ey = WATER_Y + 90 + ((i * 97) % 260);
      ctx.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(S.t * 0.8 + i * 2.3));
      ctx.beginPath(); ctx.arc(ex, ey, 2.6, 0, 7); ctx.arc(ex + 11, ey, 2.6, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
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
    meter(330, 128, 420, S.tension, `TENSION — ${S.hooked ? (S.hooked.mystery ? '??? what is it?!' : S.hooked.sp.name) : ''}`,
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
    ctx.strokeText(S.message, 500, 292); ctx.fillStyle = '#ffd996';
    ctx.fillText(S.message, 500, 292); ctx.globalAlpha = 1;
  }
  // Roguelite blessing choice: three lantern-lit cards, time held still.
  if (S.state === 'blessing' && S.blessing) {
    ctx.fillStyle = 'rgba(10,7,30,.62)'; ctx.fillRect(0, 0, PLAY_R, H);
    drawLantern(500, 196, 1.5, '#ffb35c', Math.sin(S.t * 1.6) * 0.05);
    ctx.textAlign = 'center';
    ctx.font = 'bold 40px Georgia'; ctx.fillStyle = '#ffd996';
    ctx.strokeStyle = 'rgba(24,14,54,.95)'; ctx.lineWidth = 7;
    ctx.strokeText('The lantern offers a blessing', 500, 292);
    ctx.fillText('The lantern offers a blessing', 500, 292);
    S.blessing.picks.forEach((b, i) => {
      const bx = 500 + (i - 1) * 252;
      const rise = easeOut(clamp(S.blessing.t * 2.6 - i * 0.14, 0, 1));
      const by = 560 - rise * 242 + Math.sin(S.t * 1.8 + i * 2) * 4;
      glow(bx, by + 105, 150, '#ffb35c', 0.32 * rise);
      const cardG = ctx.createLinearGradient(0, by, 0, by + 220);
      cardG.addColorStop(0, 'rgba(64,50,128,.97)');
      cardG.addColorStop(1, 'rgba(24,18,62,.97)');
      ctx.fillStyle = cardG; rounded(bx - 112, by, 224, 220, 18); ctx.fill();
      ctx.strokeStyle = 'rgba(255,217,150,.9)'; ctx.lineWidth = 2.4;
      rounded(bx - 112, by, 224, 220, 18); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,217,150,.35)'; ctx.lineWidth = 1.2;
      rounded(bx - 103, by + 9, 206, 202, 13); ctx.stroke();
      drawLantern(bx - 88, by + 30, 0.5, '#ffb35c', 0);
      drawLantern(bx + 88, by + 30, 0.5, '#ffb35c', 0);
      ctx.font = '52px Georgia'; ctx.fillText(b.icon, bx, by + 84);
      ctx.font = 'bold 25px Georgia'; ctx.fillStyle = '#ffd996';
      ctx.fillText(b.name, bx, by + 126);
      ctx.font = '17.5px Georgia'; ctx.fillStyle = '#f6ead2';
      const words = b.desc.split(' ');
      let line = '', ly = by + 156;
      for (const w of words) {
        if ((line + ' ' + w).trim().length > 24) { ctx.fillText(line.trim(), bx, ly); ly += 24; line = ''; }
        line += ' ' + w;
      }
      if (line.trim()) ctx.fillText(line.trim(), bx, ly);
      ctx.font = 'bold 19px Georgia'; ctx.fillStyle = '#ffd24d';
      ctx.fillText(`— press ${i + 1} —`, bx, by + 204);
    });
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
        drawLantern(lx + sway, ly, 1, hues[i % 4], Math.sin(S.t * 1.7 + i * 1.3 + y0) * 0.07);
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
    // logo mark: the signature lantern riding a wave, above the wordmark
    drawLantern(500, 128, 1.35, '#ffb35c', Math.sin(S.t * 1.6) * 0.05);
    ctx.strokeStyle = 'rgba(255,217,150,.85)'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath();
    for (let x = 428; x <= 572; x += 4) {
      const y = 176 + Math.sin((x - 428) / 144 * Math.PI * 3 + S.t * 2.2) * 4;
      if (x === 428) ctx.moveTo(x, y); else ctx.lineTo(x, y);
    }
    ctx.stroke();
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
    ctx.fillStyle = 'rgba(16,12,42,.78)'; rounded(212, 516, 576, 128, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,.55)'; ctx.lineWidth = 1.6; rounded(212, 516, 576, 128, 16); ctx.stroke();
    ctx.font = '20.5px Georgia'; ctx.fillStyle = '#f6ead2';
    ctx.fillText('🎯 Cast far · sink deep · strike instantly for a Perfect!', 500, 554);
    ctx.fillText('🏮 Every 4th catch, choose a lantern blessing · serve the Special!', 500, 588);
    ctx.fillText('❓ Mystery silhouettes & secret fish hide below!', 500, 622);
    // tonight's catch: species value strip along the bottom
    ctx.fillStyle = 'rgba(16,12,42,.62)'; rounded(96, 656, 808, 118, 16); ctx.fill();
    ctx.strokeStyle = 'rgba(255,214,150,.4)'; ctx.lineWidth = 1.4; rounded(96, 656, 808, 118, 16); ctx.stroke();
    ctx.font = 'bold 16px Georgia'; ctx.fillStyle = 'rgba(246,234,210,.92)';
    ctx.fillText('— TONIGHT’S CATCH —', 500, 682);
    SPECIES.forEach((sp, i) => {
      const cx = 158 + i * 114;
      // Species already in your collection shine; the rest wait as silhouettes.
      ctx.globalAlpha = S.album[sp.name] ? 1 : 0.45;
      ctx.font = '30px Georgia'; ctx.fillText(S.album[sp.name] ? sp.emoji : '🐟', cx, 714);
      ctx.globalAlpha = 1;
      ctx.font = 'bold 15px Georgia'; ctx.fillStyle = '#ffd996';
      ctx.fillText(`${sp.value}🪙`, cx, 736);
      ctx.font = '13px Georgia'; ctx.fillStyle = 'rgba(246,234,210,.92)';
      ctx.fillText(sp.name, cx, 753);
      ctx.font = 'italic 11.5px Georgia'; ctx.fillStyle = 'rgba(205,188,245,.9)';
      ctx.fillText(sp.temper, cx, 768);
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
if (shot === 'cover') {
  S.coins = 145; S.caught = 4; S.streak = 3; S.bestStreak = 3;
  S.questIdx = 1; S.questBest = 24; S.decor.bunting = true;
  S.album = { 'Ember Minnow': { count: 2, bestKg: 0.7 }, 'Dusk Perch': { count: 1, bestKg: 1.0 },
    'River Trout': { count: 1, bestKg: 1.3 }, 'Lantern Bass': { count: 1, bestKg: 1.6 },
    'Paper Lanternfish': { count: 1, bestKg: 1.2 } };
  S.boat.x = 618;
  el('log').innerHTML = '<li>🐡 <b>Lantern Bass</b> “Figaro” 1.6kg · +52🪙 🏆</li><li>🐟 <b>River Trout</b> “Miso” 1.3kg · +29🪙</li>';
  refreshHud();
} else if (shot === 'cast') {
  reset(); S.state = 'wait'; S.lure.x = 720; S.lure.depth = 0.62;
  S.timeLeft = 96;
  S.coins = 210; S.caught = 6; S.streak = 3; S.bestStreak = 3;
  S.album = { 'Ember Minnow': { count: 2, bestKg: 0.7 }, 'Dusk Perch': { count: 2, bestKg: 1.0 },
    'River Trout': { count: 1, bestKg: 1.3 }, 'Lantern Bass': { count: 1, bestKg: 1.6 } };
  S.boat.x = 520;
  el('log').innerHTML = '<li>🐡 <b>Lantern Bass</b> “Figaro” 1.6kg · +49🪙 🏆</li><li>🐠 <b>Dusk Perch</b> “Pudding” 1.0kg · +17🪙</li>';
  S.questIdx = 1; S.questBest = 38; S.decor.bunting = true; S.decor.goldenRod = true;
  S.golden = { active: true, left: 18, fired: true };
  banner('✨ GOLDEN HOUR ✨', 'Every catch is worth double — rare fish are gathering!');
  S.banner.t = 3.2;
  // Stage a sparse, readable school so the mystery silhouette stars.
  S.fish = S.fish.slice(0, 3);
  S.fish[0].x = 420; S.fish[0].y = WATER_Y + 96;
  S.fish[1].x = 560; S.fish[1].y = WATER_Y + 130;
  S.fish[2].x = 820; S.fish[2].y = WATER_Y + 110;
  S.fish.push(spawnFish('Golden Carp'));
  const carp = S.fish[S.fish.length - 1];
  carp.x = 852; carp.y = WATER_Y + 300; carp.face = -1; carp.dir = -1;
  carp.quality = QUALITIES[3]; // Prismatic, sparkling for the camera
  // A Paper Lanternfish drifts by, lit from within…
  const lantern = spawnSecret('lantern');
  lantern.x = 478; lantern.y = WATER_Y + 216; lantern.face = 1; lantern.dir = 1;
  S.fish.push(lantern);
  S.album['Paper Lanternfish'] = { count: 1, bestKg: 1.2 };
  // …while a mystery silhouette takes the lure. What could it be?!
  const mystery = spawnMystery();
  mystery.x = 676; mystery.y = WATER_Y + 262; mystery.face = 1; mystery.dir = 1;
  mystery.bulk = 1.3;
  S.fish.push(mystery);
  S.order = { species: 'Golden Carp', emoji: '✨', customer: 'Old Wen the noodle man', bonus: 187 };
  S.interested = mystery; S.biteWindow = 6.4; S.biteWindowMax = 9; refreshHud();
  hint('❗ The <b>???</b> is biting! Press <b>Space</b> — dare to find out what it is?');
} else if (shot === 'reel') {
  reset(); S.coins = 285; S.caught = 8; S.streak = 4; S.bestStreak = 4; S.timeLeft = 74;
  S.questIdx = 3; S.questBest = 44; S.decor.bunting = true; S.decor.goldenRod = true;
  S.album = { 'Ember Minnow': { count: 2, bestKg: 0.7 }, 'Dusk Perch': { count: 2, bestKg: 1.0 },
    'River Trout': { count: 1, bestKg: 1.3 }, 'Lantern Bass': { count: 2, bestKg: 1.6 },
    'Mud Catfish': { count: 1, bestKg: 2.0 } };
  S.boat.x = 760;
  el('log').innerHTML = '<li>🐟 <b>Mud Catfish</b> “Biscuit” 2.0kg · +96🪙 🏆</li><li>🐡 <b>Lantern Bass</b> “Figaro” 1.6kg · +55🪙</li>';
  S.weather.idx = 3; // fireflies
  S.deepNight = true; S.timeLeft = 38;
  S.order = { species: 'Lantern Bass', emoji: '🐡', customer: 'the lighthouse keeper', bonus: 67 };
  const bass = spawnFish('Lantern Bass');
  bass.x = 606; bass.umbral = true; bass.quality = QUALITIES[2]; S.fish.push(bass);
  hookFish(bass); S.tension = 0.62; S.distance = 0.46; refreshHud();
  say('It surges hard — ease off!');
} else if (shot === 'catch') {
  reset(); S.coins = 842; S.caught = 11; S.state = 'card'; S.timeLeft = 41;
  S.streak = 5; S.bestStreak = 5; S.questIdx = 3; S.questBest = 400;
  S.decor.bunting = true; S.decor.goldenRod = true; S.catPaw = 1.2;
  S.album = { 'Ember Minnow': { count: 2, bestKg: 0.7 }, 'Dusk Perch': { count: 2, bestKg: 1.0 },
    'River Trout': { count: 2, bestKg: 1.3 }, 'Lantern Bass': { count: 2, bestKg: 1.6 },
    'Mud Catfish': { count: 1, bestKg: 2.0 }, 'Golden Carp': { count: 1, bestKg: 1.7 },
    'Moon Koi': { count: 1, bestKg: 2.4 },
    'Paper Lanternfish': { count: 1, bestKg: 1.2 }, 'Coin-Purse Fish': { count: 1, bestKg: 1.4 },
    'Rainbow Fish': { count: 1, bestKg: 1.5 } };
  S.boat.x = 680;
  el('log').innerHTML = '<li>🌙 <b>Moon Koi</b> “Tsuki” 2.4kg · +640🪙 🏆</li><li>✨ <b>Golden Carp</b> “Saffron” 1.7kg · +312🪙</li>';
  refreshHud();
  celebrate(212, WATER_Y - 44, true);
  S.floaters.push({ x: 222, y: WATER_Y - 118, text: '+640 🪙', life: 9, size: 42 });
  S.floaters.push({ x: 222, y: WATER_Y - 162, text: '🔥 streak ×5', life: 9, size: 28 });
  S.order = { species: 'Mud Catfish', emoji: '🐟', customer: 'Grandma Sorrel', bonus: 96 };
  refreshHud();
  showCard('🌙 Moon Koi!',
    '⭐⭐⭐⭐⭐<br><span class="quality" style="color:#ff9ecf">✦✦✦ Prismatic</span>'
    + '<br><span class="named">“Tsuki”</span> · 2.4 kg · sold for <b>640 coins</b>'
    + '<br><small>✦✦✦ Prismatic ×4.5 · 🔥 streak +60% · 🎯 perfect +8</small>'
    + '<br><span class="record">🏆 New species — collection complete +150🪙!</span>'
    + '<br><span class="pun">Koi-ncidence? No — destiny.</span>', true);
} else if (shot === 'secret') {
  // Staged mystery reveal: the ??? turned out to be a Rainbow Fish.
  reset(); S.coins = 512; S.caught = 9; S.state = 'card'; S.timeLeft = 88;
  S.streak = 4; S.bestStreak = 4; S.decor.bunting = true; S.catPaw = 1.2;
  S.golden = { active: true, left: 14, fired: true };
  S.album = { 'Ember Minnow': { count: 2, bestKg: 0.7 }, 'Dusk Perch': { count: 2, bestKg: 1.0 },
    'River Trout': { count: 1, bestKg: 1.3 }, 'Lantern Bass': { count: 1, bestKg: 1.6 },
    'Paper Lanternfish': { count: 1, bestKg: 1.2 }, 'Rainbow Fish': { count: 1, bestKg: 1.5 } };
  const rainbow = spawnSecret('rainbow');
  rainbow.x = 700; rainbow.y = WATER_Y + 230; rainbow.face = -1; rainbow.dir = -1;
  S.fish.push(rainbow);
  const mystery2 = spawnMystery();
  mystery2.x = 500; mystery2.y = WATER_Y + 320; mystery2.face = 1; mystery2.dir = 1;
  S.fish.push(mystery2);
  el('log').innerHTML = '<li>🎁 <b>Rainbow Fish</b> ✦SECRET “Prisma” 1.5kg · +486🪙 🏆</li><li>🏮 <b>Paper Lanternfish</b> ✦SECRET “Pell” 1.2kg · +204🪙</li>';
  refreshHud();
  celebrate(500, 300, true); celebrate(212, WATER_Y - 44, true);
  banner('🎉 THE MYSTERY IS REVEALED!', 'It was a Rainbow Fish all along!');
  S.banner.t = 3.2;
  showCard('??? was a Rainbow Fish!',
    '⭐⭐⭐⭐⭐<br><span class="quality" style="color:#ffd24d">✦✦ Gilded</span>'
    + '<br><span class="quality" style="color:#cdbcf5">✦ SECRET FISH ✦</span>'
    + '<br><span class="named">“Prisma”</span> · 1.5 kg · sold for <b>486 coins</b>'
    + '<br><small>✦✦ Gilded ×2.6 · 🔥 streak +45% · 🎁 mystery reveal!</small>'
    + '<br><span class="record">🏆 New secret for your collection!</span>'
    + '<br><span class="record">Its scales rub off: rarer qualities for the rest of the evening!</span>'
    + '<br><span class="pun">Every colour, all at once, showing off.</span>', true, '🎁');
} else if (shot === 'blessing') {
  reset(); S.coins = 320; S.caught = 4; S.streak = 4; S.bestStreak = 4; S.timeLeft = 104;
  S.decor.bunting = true;
  S.blessing = { picks: [BLESSINGS[1], BLESSINGS[3], BLESSINGS[5]], t: 1.2 };
  S.state = 'blessing'; refreshHud();
}
refreshHud();

let last = performance.now();
function frame(now) {
  let dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  if (S.slowmo > 0) { S.slowmo -= dt; dt *= 0.32; } // Moon Koi moment
  if (!shot) update(dt); else { S.t += dt; }
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
