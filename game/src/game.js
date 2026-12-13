'use strict';
/* Embergrid Tactics — an original turn-based tactics game.
   Static files only: no network, no libraries. Canvas rendering, WebAudio synth SFX. */
const cv = document.getElementById('cv');
const ctx = cv.getContext('2d');
const W = 1280, H = 720;
const COLS = 12, ROWS = 8, TILE = 64, BX = 252, BY = 92;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const key = (x, y) => x + ',' + y;
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* ---------------- terrain ---------------- */
const TERRAIN = {
  '.': { name: 'Emberfield', cost: 1 },
  'F': { name: 'Ashwood (cover: -20% to be hit)', cost: 2, cover: 20 },
  'H': { name: 'Highland (+1 range, +10% hit)', cost: 2, high: true },
  'W': { name: 'River (impassable)', cost: Infinity },
  '#': { name: 'Ruined wall (impassable, blocks shots)', cost: Infinity, wall: true },
  'S': { name: 'Ember Shrine (hold it at end of turn)', cost: 1, shrine: true },
  'B': { name: 'Stone bridge', cost: 1 },
};

/* ---------------- unit archetypes ---------------- */
const KINDS = {
  blade:  { label: 'Blade',      hp: 30, atk: 11, def: 4, move: 4, minR: 1, maxR: 1, color: '#e8b34b', dark: '#8a5a17',
            skill: 'Ember Charge', skillCd: 3, skillText: 'Strike for 160% damage and shove the foe 1 tile.' },
  archer: { label: 'Archer',     hp: 22, atk: 10, def: 2, move: 4, minR: 2, maxR: 3, color: '#7fc96b', dark: '#2f6b2a',
            skill: 'Piercing Volley', skillCd: 3, skillText: 'Rain arrows on a cross-shaped area (range 2-4).' },
  mage:   { label: 'Pyromancer', hp: 20, atk: 12, def: 1, move: 3, minR: 1, maxR: 2, color: '#e0643c', dark: '#7e2a12',
            skill: 'Ember Nova', skillCd: 3, skillText: 'Blast a 3x3 area at range 3 for heavy damage.' },
  cleric: { label: 'Cleric',     hp: 24, atk: 6,  def: 2, move: 4, minR: 1, maxR: 1, color: '#f2e6c9', dark: '#9a7b3f',
            skill: 'Mending Light', skillCd: 2, skillText: 'Heal an ally in range 3 for 14 HP.' },
  goblin: { label: 'Cinder Goblin', hp: 16, atk: 8,  def: 1, move: 5, minR: 1, maxR: 1, color: '#9db35c', dark: '#4c5c22' },
  brute:  { label: 'Ash Brute',     hp: 34, atk: 12, def: 3, move: 3, minR: 1, maxR: 1, color: '#b0524a', dark: '#5e241f' },
  hexer:  { label: 'Hexer',         hp: 18, atk: 11, def: 1, move: 3, minR: 1, maxR: 2, color: '#9a6fd0', dark: '#4a2d73' },
  stinger:{ label: 'Stinger',       hp: 18, atk: 9,  def: 1, move: 4, minR: 2, maxR: 3, color: '#5c8fb3', dark: '#274a63' },
  elite:  { label: 'Ember Warden',  hp: 44, atk: 14, def: 5, move: 4, minR: 1, maxR: 1, color: '#d94f6a', dark: '#6e1226', elite: true },
};

/* ---------------- levels ---------------- */
const LEVELS = [
  { name: 'I. The Ashwood Shrine', objective: 'Defeat every foe — or hold the Ember Shrine at end of turn',
    map: [
      '..F....W..F.',
      '.F..H..W....',
      '....F..B..H.',
      '.H....#...S.',
      '....F.#..F..',
      '..F...W.....',
      '.H....W..F..',
      '...F..W.....',
    ],
    players: [['blade',1,3],['archer',0,2],['mage',0,5],['cleric',1,4]],
    enemies: [['goblin',8,1],['stinger',10,2],['brute',9,4],['hexer',10,5],['goblin',8,6],['elite',11,3]] },
  { name: 'II. The Broken Causeway', objective: 'Cross the river and break the Warden\'s guard',
    map: [
      '..F..W...F..',
      '.H...W.H....',
      '.....B...#..',
      '.F...W..F.S.',
      '.....B......',
      '..#..W...H..',
      '.F...W..F...',
      '....HW......',
    ],
    players: [['blade',1,3],['archer',0,1],['mage',0,6],['cleric',1,5]],
    enemies: [['goblin',7,2],['stinger',11,1],['brute',8,4],['hexer',10,6],['goblin',9,3],['elite',11,3]] },
  { name: 'III. Heart of the Ember', objective: 'The last shrine. End the Warden\'s reign.',
    map: [
      '.F..#...#F..',
      '..H.....H...',
      '...F.W.F....',
      '.#...BS...#.',
      '.....W......',
      '..F..W..F...',
      '.H...#...H..',
      '....F...F...',
    ],
    players: [['blade',2,3],['archer',0,2],['mage',0,5],['cleric',1,4]],
    enemies: [['brute',8,2],['stinger',11,2],['hexer',10,5],['goblin',8,6],['brute',9,4],['elite',9,3]] },
];
const NAMES = { blade:'Kael', archer:'Wren', mage:'Sable', cleric:'Mira' };

/* ---------------- state ---------------- */
let S = null;          // game state
let screen = 'title';  // title | play | help(from title) 
let helpOpen = false;
let muted = false;
let runToken = 0;      // invalidates async enemy phase on restart
let floaters = [], particles = [], projectiles = [], slashes = [];
let hoverTile = null, cursor = { x: 1, y: 3 };
let shake = 0;
const buttons = [];    // {id,x,y,w,h,label,enabled,fn}

function makeUnit(kind, side, x, y, levelIdx) {
  const k = KINDS[kind];
  const bonus = side === 'enemy' ? levelIdx * 2 : 0;
  return { kind, side, x, y, px: x, py: y, name: side === 'player' ? NAMES[kind] : k.label,
    hp: k.hp + bonus, maxHp: k.hp + bonus, atk: k.atk + (side === 'enemy' ? levelIdx : 0),
    def: k.def, move: k.move, minR: k.minR, maxR: k.maxR,
    acted: false, moved: false, cd: 0, dead: false, flash: 0, bobSeed: Math.random() * 6.28 };
}

function newGame(levelIdx, keepHp) {
  runToken++;
  const L = LEVELS[levelIdx];
  const prev = keepHp && S ? S.units.filter(u => u.side === 'player') : null;
  S = { level: levelIdx, turn: 1, phase: 'player', over: null, busy: false,
    map: L.map.map(r => r.split('')), units: [], selected: null, targeting: null,
    preview: null, log: [], stats: keepHp && S ? S.stats : { kills: 0, dmg: 0, turns: 0 },
    undo: null, banner: null, bannerT: 0 };
  for (const [kind, x, y] of L.players) {
    const u = makeUnit(kind, 'player', x, y, levelIdx);
    if (prev) { const p = prev.find(q => q.kind === kind); if (p) u.hp = clamp(Math.round(p.hp + (u.maxHp - p.hp) * 0.6), 1, u.maxHp); }
    S.units.push(u);
  }
  for (const [kind, x, y] of L.enemies) S.units.push(makeUnit(kind, 'enemy', x, y, levelIdx));
  log('Turn 1 — your move, Commander.');
  log('Objective: ' + L.objective + '.');
  floaters = []; particles = []; projectiles = []; slashes = [];
  selectUnit(S.units[0]);
}
function log(msg) { S.log.unshift(msg); if (S.log.length > 30) S.log.pop(); }
const alive = side => S.units.filter(u => !u.dead && (!side || u.side === side));
const unitAt = (x, y) => S.units.find(u => !u.dead && u.x === x && u.y === y);
const inBoard = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
const terrainAt = (x, y) => TERRAIN[S.map[y][x]];

/* ---------------- movement / range ---------------- */
function reachable(u) {
  // Dijkstra over terrain costs; foes block, allies can be passed but not stopped on.
  const dist = new Map(), parent = new Map();
  const start = key(u.x, u.y); dist.set(start, 0);
  const pq = [[0, u.x, u.y]];
  while (pq.length) {
    pq.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = pq.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inBoard(nx, ny)) continue;
      const t = terrainAt(nx, ny);
      if (!isFinite(t.cost)) continue;
      const occ = unitAt(nx, ny);
      if (occ && occ.side !== u.side) continue;
      const nd = d + t.cost;
      if (nd <= u.move && nd < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), nd); parent.set(key(nx, ny), key(x, y)); pq.push([nd, nx, ny]);
      }
    }
  }
  const tiles = new Map();
  for (const [k, d] of dist) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(x, y);
    if (!occ || occ === u) tiles.set(k, d);
  }
  return { tiles, parent };
}
function pathTo(u, tx, ty, parent) {
  const path = []; let k = key(tx, ty);
  while (k && k !== key(u.x, u.y)) { const [x, y] = k.split(',').map(Number); path.unshift({ x, y }); k = parent.get(k); }
  return path;
}
function maxRangeAt(u, x, y) { return u.maxR + (terrainAt(x, y).high && u.maxR > 1 ? 1 : 0); }
function losBlocked(x0, y0, x1, y1) {
  const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) * 2;
  for (let i = 1; i < steps; i++) {
    const x = Math.round(x0 + (x1 - x0) * i / steps), y = Math.round(y0 + (y1 - y0) * i / steps);
    if ((x !== x0 || y !== y0) && (x !== x1 || y !== y1) && terrainAt(x, y).wall) return true;
  }
  return false;
}
function canHitFrom(u, fx, fy, target) {
  const d = Math.abs(fx - target.x) + Math.abs(fy - target.y);
  if (d < u.minR || d > maxRangeAt(u, fx, fy)) return false;
  if (d > 1 && losBlocked(fx, fy, target.x, target.y)) return false;
  return true;
}
function attackTiles(u) {
  const set = new Set();
  const mr = maxRangeAt(u, u.x, u.y);
  for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
    const d = Math.abs(x - u.x) + Math.abs(y - u.y);
    if (d >= u.minR && d <= mr && !(d > 1 && losBlocked(u.x, u.y, x, y))) set.add(key(x, y));
  }
  return set;
}
function hitChance(att, def) {
  let h = att.maxR > 1 ? 85 : 92;
  if (terrainAt(att.x, att.y).high) h += 10;
  const dt = terrainAt(def.x, def.y);
  if (dt.cover) h -= dt.cover;
  if (dt.high) h -= 10;
  return clamp(h, 50, 98);
}
function baseDamage(att, def, mult) { return Math.max(1, Math.round((att.atk - def.def) * (mult || 1))); }
function previewFor(att, def) {
  const counter = !def.dead && canHitFrom(def, def.x, def.y, att);
  return { hit: hitChance(att, def), dmg: baseDamage(att, def), kills: baseDamage(att, def) >= def.hp,
    counterHit: counter ? hitChance(def, att) : 0,
    counterDmg: counter ? Math.max(1, Math.round(baseDamage(def, att) / 2)) : 0 };
}

/* ---------------- audio (synthesized, no assets) ---------------- */
let AC = null;
function beep(freq, dur, type, vol, slide) {
  if (muted) return;
  try {
    AC = AC || new (window.AudioContext || window.webkitAudioContext)();
    const o = AC.createOscillator(), g = AC.createGain(), t = AC.currentTime;
    o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, t + dur);
    g.gain.setValueAtTime(vol || 0.08, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(AC.destination); o.start(t); o.stop(t + dur);
  } catch (e) { /* audio unavailable */ }
}
const sfx = {
  select: () => beep(660, 0.07, 'triangle', 0.05),
  move: () => beep(320, 0.12, 'triangle', 0.05, 480),
  hit: () => { beep(180, 0.16, 'sawtooth', 0.09, 70); beep(90, 0.2, 'square', 0.06, 50); },
  miss: () => beep(900, 0.14, 'sine', 0.05, 1400),
  bow: () => beep(1200, 0.1, 'triangle', 0.05, 500),
  magic: () => { beep(520, 0.25, 'sawtooth', 0.06, 1560); },
  heal: () => { beep(784, 0.18, 'sine', 0.06); setTimeout(() => beep(1046, 0.22, 'sine', 0.06), 110); },
  die: () => beep(300, 0.4, 'sawtooth', 0.08, 60),
  win: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.3, 'triangle', 0.08), i * 140)),
  lose: () => [392, 330, 262, 196].forEach((f, i) => setTimeout(() => beep(f, 0.35, 'triangle', 0.08), i * 170)),
  turn: () => beep(440, 0.12, 'triangle', 0.06, 660),
};

/* ---------------- combat ---------------- */
function addFloater(u, text, color, big) {
  floaters.push({ x: BX + u.px * TILE + TILE / 2, y: BY + u.py * TILE + 8, text, color, t: 0, big: !!big });
}
function burst(u, color, n) {
  for (let i = 0; i < (n || 16); i++) particles.push({
    x: BX + u.px * TILE + 32, y: BY + u.py * TILE + 32,
    vx: (Math.random() - 0.5) * 260, vy: (Math.random() - 0.8) * 260,
    t: 0, life: 0.5 + Math.random() * 0.4, color, r: 2 + Math.random() * 3 });
}
async function animateMove(u, path, token) {
  for (const step of path) {
    const sx = u.px, sy = u.py, t0 = performance.now();
    while (performance.now() - t0 < 130) {
      if (token !== runToken) return;
      const f = (performance.now() - t0) / 130;
      u.px = sx + (step.x - sx) * f; u.py = sy + (step.y - sy) * f;
      await sleep(16);
    }
    u.px = step.x; u.py = step.y;
  }
  u.x = u.px; u.y = u.py;
}
async function strike(att, def, opts, token) {
  opts = opts || {};
  const ranged = manhattan(att, def) > 1 || att.maxR > 1;
  if (ranged && !opts.noProjectile) {
    if (att.kind === 'mage' || att.kind === 'hexer') sfx.magic(); else sfx.bow();
    const p = { x0: BX + att.px * TILE + 32, y0: BY + att.py * TILE + 26,
      x1: BX + def.px * TILE + 32, y1: BY + def.py * TILE + 30, t: 0,
      color: att.side === 'player' ? '#ffd27a' : '#c9a0ff', arc: att.maxR > 1 ? 46 : 10 };
    projectiles.push(p);
    while (p.t < 1) { if (token !== runToken) return; p.t += 0.09; await sleep(16); }
    projectiles = projectiles.filter(q => q !== p);
  } else {
    slashes.push({ x: BX + def.px * TILE + 32, y: BY + def.py * TILE + 32, t: 0, color: att.side === 'player' ? '#ffe9a8' : '#ff9d9d' });
    await sleep(140);
  }
  const hitP = opts.guaranteed ? 100 : hitChance(att, def);
  if (Math.random() * 100 >= hitP) {
    addFloater(def, 'MISS', '#cfd8e3', true); sfx.miss();
    log(att.name + ' attacks ' + def.name + ' — missed! (' + hitP + '% to hit)');
    await sleep(420); return { hit: false, dmg: 0 };
  }
  const crit = Math.random() < 0.1;
  let dmg = baseDamage(att, def, opts.mult);
  if (crit) dmg = Math.round(dmg * 1.5);
  def.hp -= dmg; def.flash = 1; shake = Math.max(shake, crit ? 7 : 4);
  burst(def, att.side === 'player' ? '#ffb35c' : '#ff7a7a', crit ? 26 : 15);
  addFloater(def, (crit ? 'CRIT ' : '') + '-' + dmg, crit ? '#ffd23c' : '#ffffff', crit);
  sfx.hit();
  log(att.name + ' hits ' + def.name + ' for ' + dmg + (crit ? ' (critical!)' : '') + '.');
  if (att.side === 'player') S.stats.dmg += dmg;
  await sleep(430);
  if (def.hp <= 0 && !def.dead) {
    def.dead = true; burst(def, '#e8e0cc', 30); addFloater(def, 'FALLEN', '#ffb0a0', true); sfx.die();
    log(def.name + ' has fallen!');
    if (def.side === 'enemy') S.stats.kills++;
    await sleep(350);
  }
  return { hit: true, dmg };
}
async function doAttack(att, def, token) {
  const r = await strike(att, def, {}, token);
  if (token !== runToken) return;
  if (!def.dead && canHitFrom(def, def.x, def.y, att)) {
    await sleep(200);
    log(def.name + ' counterattacks!');
    // counter: half damage via a temporary atk tweak is messy; use mult on (atk-def)
    const saved = att.def;
    await strike(def, att, { mult: 0.5 }, token);
    att.def = saved;
  }
  checkEnd();
}
function checkEnd() {
  if (S.over) return true;
  if (alive('enemy').length === 0) return finishLevel('Routed every foe');
  if (alive('player').length === 0) {
    S.over = 'defeat'; sfx.lose(); log('The Ember Company has fallen…');
    return true;
  }
  return false;
}
function finishLevel(how) {
  if (S.level >= LEVELS.length - 1) { S.over = 'victory'; }
  else S.over = 'clear';
  S.clearHow = how; sfx.win();
  log(how + ' — ' + LEVELS[S.level].name + ' is won!');
  return true;
}

/* ---------------- player actions ---------------- */
function selectUnit(u) {
  S.selected = u; S.targeting = null; S.preview = null;
  if (u) { cursor = { x: u.x, y: u.y }; }
}
function readyPlayers() { return alive('player').filter(u => !u.acted); }
function afterUnitDone(u) {
  u.acted = true; S.targeting = null; S.preview = null; S.undo = null;
  if (checkEnd()) return;
  const next = readyPlayers()[0];
  selectUnit(next || u);
  if (!next) log('All units have acted — press E or End Turn.');
}
async function playerMove(u, tx, ty) {
  const { parent } = reachable(u);
  const path = pathTo(u, tx, ty, parent);
  S.undo = { u, x: u.x, y: u.y };
  S.busy = true; sfx.move();
  await animateMove(u, path, runToken);
  S.busy = false; u.moved = true;
  const foes = alive('enemy').filter(e => canHitFrom(u, u.x, u.y, e));
  S.targeting = foes.length ? 'attack' : null;
  if (terrainAt(u.x, u.y).shrine) log(u.name + ' stands on the Shrine — hold it until end of turn!');
}
async function playerAttack(u, def) {
  S.busy = true; S.preview = null;
  await doAttack(u, def, runToken);
  S.busy = false;
  if (!S.over) afterUnitDone(u);
}
function skillTiles(u) {
  const set = new Set();
  if (u.kind === 'blade') { for (const e of alive('enemy')) if (manhattan(u, e) === 1) set.add(key(e.x, e.y)); }
  else if (u.kind === 'cleric') { for (const a of alive('player')) if (manhattan(u, a) <= 3) set.add(key(a.x, a.y)); }
  else {
    const [lo, hi] = u.kind === 'archer' ? [2, 4] : [1, 3];
    for (let x = 0; x < COLS; x++) for (let y = 0; y < ROWS; y++) {
      const d = Math.abs(x - u.x) + Math.abs(y - u.y);
      if (d >= lo && d <= hi) set.add(key(x, y));
    }
  }
  return set;
}
function skillArea(u, tx, ty) {
  const cells = [];
  if (u.kind === 'mage') for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++)
    if (inBoard(tx + dx, ty + dy)) cells.push({ x: tx + dx, y: ty + dy });
  else if (u.kind === 'archer') for (const [dx, dy] of [[0,0],[1,0],[-1,0],[0,1],[0,-1]])
    if (inBoard(tx + dx, ty + dy)) cells.push({ x: tx + dx, y: ty + dy });
  else cells.push({ x: tx, y: ty });
  return cells;
}
async function playerSkill(u, tx, ty) {
  const token = runToken;
  S.busy = true; S.targeting = null; u.cd = KINDS[u.kind].skillCd;
  log(u.name + ' uses ' + KINDS[u.kind].skill + '!');
  if (u.kind === 'cleric') {
    const a = unitAt(tx, ty);
    if (a && a.side === 'player') {
      const healed = Math.min(14, a.maxHp - a.hp); a.hp += healed;
      addFloater(a, '+' + healed, '#9fe870', true); burst(a, '#c8ffb0', 18); sfx.heal();
      log(a.name + ' recovers ' + healed + ' HP.');
      await sleep(550);
    }
  } else if (u.kind === 'blade') {
    const e = unitAt(tx, ty);
    if (e) {
      const r = await strike(u, e, { mult: 1.6 }, token);
      if (r.hit && !e.dead) { // shove
        const dx = Math.sign(e.x - u.x), dy = Math.sign(e.y - u.y);
        const nx = e.x + dx, ny = e.y + dy;
        if (inBoard(nx, ny) && isFinite(terrainAt(nx, ny).cost) && !unitAt(nx, ny)) {
          e.x = nx; e.y = ny; e.px = nx; e.py = ny; log(e.name + ' is shoved back!');
        }
      }
      checkEnd();
    }
  } else {
    sfx.magic();
    const cells = skillArea(u, tx, ty);
    for (const c of cells) particles.push({ x: BX + c.x * TILE + 32, y: BY + c.y * TILE + 32, vx: 0, vy: -60, t: 0, life: 0.6, color: '#ff9a3c', r: 9 });
    shake = Math.max(shake, 6);
    await sleep(320);
    const mult = u.kind === 'mage' ? 1.15 : 0.85;
    for (const c of cells) {
      const e = unitAt(c.x, c.y);
      if (e && e.side === 'enemy') await strike(u, e, { mult, noProjectile: true }, token);
      if (token !== runToken) { S.busy = false; return; }
    }
    checkEnd();
  }
  S.busy = false;
  if (!S.over) afterUnitDone(u);
}
function endPlayerTurn() {
  if (S.phase !== 'player' || S.busy || S.over) return;
  const holder = alive('player').find(u => terrainAt(u.x, u.y).shrine);
  if (holder) { finishLevel(holder.name + ' claimed the Ember Shrine'); return; }
  S.phase = 'enemy'; S.selected = null; S.targeting = null; S.preview = null;
  S.banner = 'ENEMY PHASE'; S.bannerT = performance.now();
  log('— Enemy phase —');
  enemyPhase(runToken);
}

/* ---------------- enemy AI ---------------- */
async function enemyPhase(token) {
  S.busy = true;
  await sleep(750);
  for (const e of alive('enemy')) {
    if (token !== runToken || S.over) { S.busy = false; return; }
    if (e.dead) continue;
    const { tiles, parent } = reachable(e);
    let best = null;
    for (const k of tiles.keys()) {
      const [x, y] = k.split(',').map(Number);
      for (const p of alive('player')) {
        if (!canHitFrom(e, x, y, p)) continue;
        const dmg = baseDamage(e, p), kill = dmg >= p.hp;
        let score = dmg * 3 + (kill ? 120 : 0) + hitChanceAt(e, x, y, p) * 0.4 - tiles.get(k) * 0.6;
        if (terrainAt(x, y).cover) score += 6;
        if (terrainAt(x, y).high) score += 5;
        if (!best || score > best.score) best = { x, y, target: p, score };
      }
    }
    if (!best) { // advance toward nearest player (or guard shrine if elite & close)
      let bestScore = -Infinity;
      for (const k of tiles.keys()) {
        const [x, y] = k.split(',').map(Number);
        const dNear = Math.min(...alive('player').map(p => Math.abs(x - p.x) + Math.abs(y - p.y)));
        let score = -dNear * 10 - tiles.get(k) * 0.4;
        if (terrainAt(x, y).cover) score += 4;
        if (terrainAt(x, y).shrine) score -= 30;
        if (score > bestScore) { bestScore = score; best = { x, y, target: null }; }
      }
    }
    if (best && (best.x !== e.x || best.y !== e.y)) {
      sfx.move();
      await animateMove(e, pathTo(e, best.x, best.y, parent), token);
      if (token !== runToken) { S.busy = false; return; }
    }
    if (best && best.target && !best.target.dead && canHitFrom(e, e.x, e.y, best.target)) {
      await doAttack(e, best.target, token);
      if (token !== runToken || S.over) { S.busy = false; return; }
    }
    await sleep(180);
  }
  S.busy = false;
  if (S.over) return;
  S.turn++; S.stats.turns++;
  S.phase = 'player';
  for (const u of alive('player')) { u.acted = false; u.moved = false; if (u.cd > 0) u.cd--; }
  S.banner = 'PLAYER PHASE — TURN ' + S.turn; S.bannerT = performance.now();
  sfx.turn();
  log('— Turn ' + S.turn + ': your move —');
  selectUnit(readyPlayers()[0] || null);
}
function hitChanceAt(att, fx, fy, def) {
  let h = att.maxR > 1 ? 85 : 92;
  if (terrainAt(fx, fy).high) h += 10;
  const dt = terrainAt(def.x, def.y);
  if (dt.cover) h -= dt.cover;
  if (dt.high) h -= 10;
  return clamp(h, 50, 98);
}

/* ---------------- input ---------------- */
function tileFromEvent(ev) {
  const r = cv.getBoundingClientRect();
  const mx = (ev.clientX - r.left) * W / r.width, my = (ev.clientY - r.top) * H / r.height;
  return { mx, my, tx: Math.floor((mx - BX) / TILE), ty: Math.floor((my - BY) / TILE) };
}
cv.addEventListener('mousemove', ev => {
  const { tx, ty } = tileFromEvent(ev);
  hoverTile = inBoard(tx, ty) ? { x: tx, y: ty } : null;
  if (hoverTile && S && screen === 'play' && S.phase === 'player' && S.selected && !S.selected.acted && !S.busy) {
    const e = unitAt(tx, ty);
    if (e && e.side === 'enemy' && canHitFrom(S.selected, S.selected.x, S.selected.y, e)) S.preview = e;
    else if (S.preview && (!e || e !== S.preview)) S.preview = null;
  }
});
cv.addEventListener('click', ev => {
  const { mx, my, tx, ty } = tileFromEvent(ev);
  for (const b of buttons) {
    if (b.enabled && mx >= b.x && mx <= b.x + b.w && my >= b.y && my <= b.y + b.h) { b.fn(); return; }
  }
  if (screen !== 'play' || helpOpen || !S || S.over || S.busy || S.phase !== 'player') return;
  if (!inBoard(tx, ty)) return;
  cursor = { x: tx, y: ty };
  handleTile(tx, ty);
});
function handleTile(tx, ty) {
  const u = S.selected;
  const occ = unitAt(tx, ty);
  if (u && !u.acted && S.targeting === 'skill') {
    if (skillTiles(u).has(key(tx, ty))) {
      if (u.kind === 'cleric' && (!occ || occ.side !== 'player')) return;
      if (u.kind === 'blade' && (!occ || occ.side !== 'enemy')) return;
      playerSkill(u, tx, ty); return;
    }
    S.targeting = null; return;
  }
  if (occ && occ.side === 'enemy' && u && !u.acted && canHitFrom(u, u.x, u.y, occ)) {
    if (S.preview === occ) { playerAttack(u, occ); }
    else { S.preview = occ; S.targeting = 'attack'; sfx.select(); }
    return;
  }
  if (occ && occ.side === 'player') { selectUnit(occ); sfx.select(); return; }
  if (u && !u.acted && !u.moved) {
    const { tiles } = reachable(u);
    if (tiles.has(key(tx, ty)) && !(tx === u.x && ty === u.y)) { playerMove(u, tx, ty); return; }
  }
  S.preview = null;
}
document.addEventListener('keydown', ev => {
  const k = ev.key.toLowerCase();
  if (k === 'm') { muted = !muted; return; }
  if (k === 'h') { helpOpen = !helpOpen; return; }
  if (screen === 'title') { if (k === 'enter' || k === ' ') startGame(0); return; }
  if (!S) return;
  if (k === 'r') { startGame(0); return; }
  if (S.over) {
    if (k === 'enter') advanceFromEnd();
    return;
  }
  if (S.busy || S.phase !== 'player') return;
  const dirs = { arrowup:[0,-1], w:[0,-1], arrowdown:[0,1], s:[0,1], arrowleft:[-1,0], a:[-1,0], arrowright:[1,0], d:[1,0] };
  if (dirs[k]) { cursor.x = clamp(cursor.x + dirs[k][0], 0, COLS - 1); cursor.y = clamp(cursor.y + dirs[k][1], 0, ROWS - 1); ev.preventDefault(); return; }
  if (k === 'enter' || k === ' ') { handleTile(cursor.x, cursor.y); ev.preventDefault(); return; }
  if (k === 'escape') { S.targeting = null; S.preview = null; return; }
  if (k === 'e') { endPlayerTurn(); return; }
  if (k === 'tab') {
    ev.preventDefault();
    const ready = readyPlayers();
    if (ready.length) { const i = ready.indexOf(S.selected); selectUnit(ready[(i + 1) % ready.length]); sfx.select(); }
    return;
  }
  const u = S.selected;
  if (!u || u.acted) return;
  if (k === 'x' && canAttackNow(u)) S.targeting = 'attack';
  if (k === 'q' && u.cd === 0) S.targeting = 'skill';
  if (k === 'z') waitUnit(u);
  if (k === 'u') undoMove();
});
function canAttackNow(u) { return alive('enemy').some(e => canHitFrom(u, u.x, u.y, e)); }
function waitUnit(u) { if (!S.busy && S.phase === 'player' && !u.acted) { log(u.name + ' waits.'); afterUnitDone(u); } }
function undoMove() {
  if (S.undo && S.selected === S.undo.u && !S.busy) {
    const { u, x, y } = S.undo;
    u.x = x; u.y = y; u.px = x; u.py = y; u.moved = false; S.undo = null; S.targeting = null; S.preview = null;
    log(u.name + ' steps back.');
  }
}
function startGame(level) { screen = 'play'; helpOpen = false; newGame(level || 0, false); }
function advanceFromEnd() {
  if (!S || !S.over) return;
  if (S.over === 'clear') { const lv = S.level + 1; newGame(lv, true); }
  else startGame(0);
}

/* ---------------- rendering ---------------- */
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
function panel(x, y, w, h, fill) {
  ctx.fillStyle = fill || 'rgba(32,24,18,0.92)'; rr(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(232,179,75,0.45)'; ctx.lineWidth = 1.5; rr(x, y, w, h, 10); ctx.stroke();
}
function text(str, x, y, size, color, align, bold, font) {
  ctx.fillStyle = color || '#f2e6c9';
  ctx.font = (bold ? 'bold ' : '') + size + 'px ' + (font || 'Georgia, serif');
  ctx.textAlign = align || 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(str, x, y);
}
function wrap(str, x, y, maxW, size, color, lh) {
  ctx.font = size + 'px Georgia, serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  const words = str.split(' '); let line = '', yy = y;
  for (const w of words) {
    if (ctx.measureText(line + ' ' + w).width > maxW && line) { ctx.fillStyle = color; ctx.fillText(line, x, yy); yy += lh; line = w; }
    else line = line ? line + ' ' + w : w;
  }
  if (line) { ctx.fillStyle = color; ctx.fillText(line, x, yy); yy += lh; }
  return yy;
}
function addButton(id, x, y, w, h, label, enabled, fn, accent) {
  buttons.push({ id, x, y, w, h, label, enabled, fn });
  ctx.fillStyle = !enabled ? 'rgba(70,60,50,0.6)' : accent ? '#a33d1d' : '#4a3421';
  rr(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = enabled ? 'rgba(255,210,122,0.8)' : 'rgba(160,140,110,0.4)'; ctx.lineWidth = 1.5;
  rr(x, y, w, h, 8); ctx.stroke();
  text(label, x + w / 2, y + h / 2 + 1, 15, enabled ? '#ffe9c4' : '#9a8a72', 'center', true);
}

function drawTerrainTile(x, y, t) {
  const px = BX + x * TILE, py = BY + y * TILE;
  const ch = S.map[y][x];
  const checker = (x + y) % 2 === 0;
  let base = checker ? '#5d6b3f' : '#55653a';
  if (ch === 'W') base = '#2e5f7a';
  if (ch === 'H') base = checker ? '#8a7a4e' : '#817145';
  if (ch === '#') base = '#4c443c';
  if (ch === 'B') base = '#7a6248';
  if (ch === 'S') base = '#6e4a2a';
  if (ch === 'F') base = checker ? '#43582f' : '#3d522c';
  ctx.fillStyle = base; ctx.fillRect(px, py, TILE, TILE);
  // subtle ground speckle (deterministic per tile)
  ctx.fillStyle = 'rgba(0,0,0,0.10)';
  const seed = (x * 37 + y * 91) % 5;
  for (let i = 0; i < 4; i++) ctx.fillRect(px + 6 + ((seed * 13 + i * 17) % 50), py + 8 + ((seed * 7 + i * 23) % 46), 4, 2);
  if (ch === 'W') {
    ctx.strokeStyle = 'rgba(190,230,255,0.55)'; ctx.lineWidth = 2;
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      const wy = py + 16 + i * 18, off = Math.sin(t / 600 + x + i) * 4;
      ctx.moveTo(px + 8 + off, wy); ctx.quadraticCurveTo(px + 22 + off, wy - 5, px + 36 + off, wy);
      ctx.quadraticCurveTo(px + 46 + off, wy + 4, px + 56 + off, wy); ctx.stroke();
    }
  } else if (ch === 'F') {
    for (const [ox, oy, s] of [[18, 40, 1], [42, 34, 0.8], [30, 48, 0.65]]) {
      ctx.fillStyle = '#4a3421'; ctx.fillRect(px + ox - 2, py + oy, 4, 12 * s);
      ctx.fillStyle = '#2c4a24';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 30 * s); ctx.lineTo(px + ox - 13 * s, py + oy + 2); ctx.lineTo(px + ox + 13 * s, py + oy + 2); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#38602e';
      ctx.beginPath(); ctx.moveTo(px + ox, py + oy - 34 * s); ctx.lineTo(px + ox - 9 * s, py + oy - 8 * s); ctx.lineTo(px + ox + 9 * s, py + oy - 8 * s); ctx.closePath(); ctx.fill();
    }
  } else if (ch === 'H') {
    ctx.fillStyle = 'rgba(255,240,200,0.16)';
    ctx.beginPath(); ctx.moveTo(px + 6, py + 52); ctx.lineTo(px + 32, py + 16); ctx.lineTo(px + 58, py + 52); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(60,45,20,0.5)'; ctx.lineWidth = 2; ctx.stroke();
    text('▲', px + 32, py + 14, 13, '#ffe9a8', 'center', true);
  } else if (ch === '#') {
    ctx.fillStyle = '#5d554c'; ctx.fillRect(px + 5, py + 10, 54, 46);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2;
    for (let r = 0; r < 3; r++) { ctx.beginPath(); ctx.moveTo(px + 5, py + 25 + r * 15); ctx.lineTo(px + 59, py + 25 + r * 15); ctx.stroke(); }
    for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) {
      const vx = px + 5 + ((c * 18 + (r % 2) * 9) % 54);
      ctx.beginPath(); ctx.moveTo(vx, py + 10 + r * 15); ctx.lineTo(vx, py + 25 + r * 15); ctx.stroke();
    }
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(px + 5, py + 10, 54, 5);
  } else if (ch === 'B') {
    ctx.fillStyle = '#8a7154';
    for (let i = 0; i < 4; i++) ctx.fillRect(px + 3, py + 6 + i * 15, 58, 10);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(px, py, 5, TILE); ctx.fillRect(px + TILE - 5, py, 5, TILE);
  } else if (ch === 'S') {
    const glow = 0.55 + Math.sin(t / 350) * 0.25;
    const g = ctx.createRadialGradient(px + 32, py + 32, 4, px + 32, py + 32, 34);
    g.addColorStop(0, 'rgba(255,190,80,' + glow + ')'); g.addColorStop(1, 'rgba(255,120,40,0)');
    ctx.fillStyle = g; ctx.fillRect(px, py, TILE, TILE);
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.arc(px + 32, py + 34, 17, 0, 6.29); ctx.stroke();
    ctx.fillStyle = '#5d4a33'; ctx.fillRect(px + 24, py + 38, 16, 14);
    ctx.fillStyle = '#ffb35c';
    ctx.beginPath(); ctx.moveTo(px + 32, py + 8); ctx.quadraticCurveTo(px + 42, py + 24, px + 36, py + 34);
    ctx.quadraticCurveTo(px + 32, py + 38, px + 28, py + 34); ctx.quadraticCurveTo(px + 22, py + 24, px + 32, py + 8); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.beginPath(); ctx.moveTo(px + 32, py + 20); ctx.quadraticCurveTo(px + 37, py + 29, px + 32, py + 34);
    ctx.quadraticCurveTo(px + 27, py + 29, px + 32, py + 20); ctx.fill();
  }
  ctx.strokeStyle = 'rgba(20,16,10,0.35)'; ctx.lineWidth = 1;
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
}

function drawUnit(u, t) {
  const k = KINDS[u.kind];
  const cx = BX + u.px * TILE + 32;
  const bob = Math.sin(t / 420 + u.bobSeed) * 1.6;
  const cy = BY + u.py * TILE + 34 + bob;
  const dim = u.side === 'player' && u.acted && S.phase === 'player';
  ctx.save();
  if (dim) ctx.globalAlpha = 0.55;
  // shadow + team ring
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, BY + u.py * TILE + 56, 19, 6, 0, 0, 6.29); ctx.fill();
  ctx.strokeStyle = u.side === 'player' ? '#ffd27a' : '#ff6a6a';
  ctx.lineWidth = k.elite ? 3.5 : 2.5;
  ctx.beginPath(); ctx.ellipse(cx, BY + u.py * TILE + 56, k.elite ? 23 : 19, 7, 0, 0, 6.29); ctx.stroke();
  const sc = k.elite ? 1.22 : u.kind === 'brute' ? 1.14 : u.kind === 'goblin' ? 0.86 : 1;
  ctx.translate(cx, cy); ctx.scale(sc, sc);
  const body = u.flash > 0 ? '#ffffff' : k.color, dark = k.dark;
  const flip = u.side === 'enemy' ? -1 : 1;
  ctx.scale(flip, 1);
  // cloak / body
  ctx.fillStyle = dark;
  ctx.beginPath(); ctx.moveTo(-13, 20); ctx.quadraticCurveTo(-15, -6, -7, -14); ctx.lineTo(8, -14);
  ctx.quadraticCurveTo(15, -4, 13, 20); ctx.closePath(); ctx.fill();
  ctx.fillStyle = body;
  ctx.beginPath(); ctx.moveTo(-10, 20); ctx.quadraticCurveTo(-11, -4, -5, -12); ctx.lineTo(6, -12);
  ctx.quadraticCurveTo(11, -2, 10, 20); ctx.closePath(); ctx.fill();
  // head
  ctx.fillStyle = u.kind === 'goblin' || u.kind === 'brute' ? '#a8b06a' : '#f0c8a0';
  ctx.beginPath(); ctx.arc(0, -19, 8.5, 0, 6.29); ctx.fill();
  ctx.fillStyle = '#2a1c10';
  ctx.fillRect(2.5, -21, 2.4, 2.4); // eye
  const P = (pts, fill) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.moveTo(pts[0], pts[1]);
    for (let i = 2; i < pts.length; i += 2) ctx.lineTo(pts[i], pts[i + 1]); ctx.closePath(); ctx.fill(); };
  if (u.kind === 'blade' || u.kind === 'elite') {
    // helmet + plume, sword, shield
    ctx.fillStyle = '#c9ccd4'; ctx.beginPath(); ctx.arc(0, -21, 9.5, Math.PI, 0); ctx.fill();
    ctx.fillRect(-9.5, -22, 19, 3.5);
    P([-2,-30, 10,-34, 4,-26], u.kind === 'elite' ? '#d94f6a' : '#e8b34b');
    ctx.strokeStyle = '#e8ecf2'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(11, -2); ctx.lineTo(24, -20); ctx.stroke();
    ctx.strokeStyle = '#8a5a17'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(8, 2); ctx.lineTo(12, -4); ctx.stroke();
    ctx.fillStyle = u.kind === 'elite' ? '#6e1226' : '#7a4a16';
    ctx.beginPath(); ctx.moveTo(-16, -8); ctx.lineTo(-6, -11); ctx.lineTo(-6, 4); ctx.quadraticCurveTo(-11, 13, -16, 6); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = '#ffd27a'; ctx.lineWidth = 1.6; ctx.stroke();
    if (u.kind === 'elite') { // crown spikes
      ctx.fillStyle = '#ffd23c';
      for (const dx of [-7, 0, 7]) P([dx - 3, -29, dx, -38, dx + 3, -29], '#ffd23c');
    }
  } else if (u.kind === 'archer' || u.kind === 'stinger') {
    P([-10,-14, 0,-31, 11,-14, 6,-20, -6,-20], dark); // hood
    ctx.strokeStyle = '#6e4a26'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(13, -4, 15, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,0.85)'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(13 + 15 * Math.cos(-1.25), -4 + 15 * Math.sin(-1.25));
    ctx.lineTo(13 + 15 * Math.cos(1.25), -4 + 15 * Math.sin(1.25)); ctx.stroke();
    ctx.strokeStyle = '#d8c9a3'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(4, -4); ctx.lineTo(26, -4); ctx.stroke();
    P([26,-7, 32,-4, 26,-1], '#e8ecf2');
    ctx.fillStyle = '#5d4a33'; ctx.fillRect(-15, -12, 5, 16); // quiver
  } else if (u.kind === 'mage' || u.kind === 'hexer') {
    P([-13,-22, 13,-22, 3,-24, 8,-44], dark); // pointed hat
    ctx.fillStyle = body; ctx.fillRect(-13, -24, 26, 4);
    ctx.strokeStyle = '#5d3a1e'; ctx.lineWidth = 3.4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(13, 18); ctx.lineTo(16, -22); ctx.stroke();
    const og = ctx.createRadialGradient(16, -27, 1, 16, -27, 9);
    og.addColorStop(0, '#fff3c4'); og.addColorStop(1, u.kind === 'mage' ? '#ff7a2a' : '#9a6fd0');
    ctx.fillStyle = og; ctx.beginPath(); ctx.arc(16, -27, 7.5, 0, 6.29); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.beginPath(); ctx.arc(-4, 2, 1.8, 0, 6.29); ctx.arc(4, 10, 1.5, 0, 6.29); ctx.fill();
  } else if (u.kind === 'cleric') {
    ctx.strokeStyle = '#ffd95e'; ctx.lineWidth = 2.6;
    ctx.beginPath(); ctx.ellipse(0, -31, 9, 3.4, 0, 0, 6.29); ctx.stroke(); // halo
    ctx.fillStyle = '#f7efda'; P([-11,-16, 11,-16, 13,20, -13,20], '#f7efda');
    ctx.fillStyle = '#c9a227'; ctx.fillRect(-2, -6, 4, 16); ctx.fillRect(-7, -1, 14, 4); // cross
    ctx.strokeStyle = '#9a7b3f'; ctx.lineWidth = 3.2; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(13, 18); ctx.lineTo(15, -18); ctx.stroke();
    ctx.fillStyle = '#ffe9a8'; ctx.fillRect(12.5, -26, 5, 12); ctx.fillRect(9, -22, 12, 4);
  } else if (u.kind === 'goblin') {
    P([-8,-22, -20,-28, -9,-15], '#a8b06a'); P([8,-22, 18,-30, 9,-15], '#a8b06a'); // long ears
    ctx.strokeStyle = '#d8dce4'; ctx.lineWidth = 3; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(10, 0); ctx.lineTo(20, -12); ctx.stroke(); // dagger
    ctx.fillStyle = '#3c2c16'; ctx.fillRect(-9, 4, 18, 4);
  } else if (u.kind === 'brute') {
    P([-8,-24, -17,-34, -4,-28], '#e8dcc0'); P([8,-24, 17,-34, 4,-28], '#e8dcc0'); // horns
    ctx.strokeStyle = '#5d3a1e'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(10, 8); ctx.lineTo(19, -14); ctx.stroke();
    P([14,-24, 30,-18, 24,-4, 15,-8], '#c9ccd4'); // axe head
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-10, 2, 20, 5);
  }
  ctx.restore();
  if (u.flash > 0) u.flash = Math.max(0, u.flash - 0.06);
  // HP bar + name
  const bw = 46, bx = cx - bw / 2, byy = BY + u.py * TILE + 2;
  ctx.fillStyle = 'rgba(10,8,6,0.72)'; rr(bx - 2, byy - 2, bw + 4, 16, 4); ctx.fill();
  ctx.fillStyle = '#3a2c1e'; ctx.fillRect(bx, byy + 8, bw, 5);
  const frac = clamp(u.hp / u.maxHp, 0, 1);
  ctx.fillStyle = u.side === 'player' ? (frac > 0.35 ? '#7fc96b' : '#e8b34b') : (frac > 0.35 ? '#e0643c' : '#ff3c3c');
  ctx.fillRect(bx, byy + 8, bw * frac, 5);
  text(u.name, cx, byy + 3, 10.5, dim ? '#b8a888' : '#fff3d8', 'center', true);
  if (dim) text('✓', cx + 27, byy + 6, 13, '#9fe870', 'center', true);
  if (k.elite) text('★', cx - 27, byy + 6, 13, '#ffd23c', 'center', true);
}

function drawBoard(t) {
  // board frame
  ctx.fillStyle = '#241a12'; rr(BX - 8, BY - 8, COLS * TILE + 16, ROWS * TILE + 16, 12); ctx.fill();
  ctx.strokeStyle = 'rgba(232,179,75,0.6)'; ctx.lineWidth = 2; rr(BX - 8, BY - 8, COLS * TILE + 16, ROWS * TILE + 16, 12); ctx.stroke();
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) drawTerrainTile(x, y, t);

  const u = S.selected;
  const showGuides = screen === 'play' && !S.over && S.phase === 'player' && u && !u.acted && !S.busy;
  if (showGuides && S.targeting === 'skill') {
    const tiles = skillTiles(u);
    for (const k of tiles) { const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(255,150,50,0.34)'; ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
      ctx.strokeStyle = 'rgba(255,190,90,0.9)'; ctx.lineWidth = 2; ctx.strokeRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4); }
    if (hoverTile && tiles.has(key(hoverTile.x, hoverTile.y)) && (u.kind === 'mage' || u.kind === 'archer')) {
      for (const c of skillArea(u, hoverTile.x, hoverTile.y)) {
        ctx.fillStyle = 'rgba(255,60,40,0.45)'; ctx.fillRect(BX + c.x * TILE + 2, BY + c.y * TILE + 2, TILE - 4, TILE - 4);
      }
    }
  } else if (showGuides) {
    if (!u.moved) {
      const { tiles } = reachable(u);
      for (const k of tiles.keys()) { const [x, y] = k.split(',').map(Number);
        if (x === u.x && y === u.y) continue;
        ctx.fillStyle = 'rgba(80,160,255,0.34)'; ctx.fillRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4);
        ctx.strokeStyle = 'rgba(150,205,255,0.75)'; ctx.lineWidth = 1.6;
        ctx.strokeRect(BX + x * TILE + 2, BY + y * TILE + 2, TILE - 4, TILE - 4); }
    }
    // attack range: red outline diamond (does not hide the board)
    for (const k of attackTiles(u)) { const [x, y] = k.split(',').map(Number);
      ctx.fillStyle = 'rgba(255,70,50,0.13)'; ctx.fillRect(BX + x * TILE + 3, BY + y * TILE + 3, TILE - 6, TILE - 6);
      ctx.strokeStyle = 'rgba(255,90,70,0.85)'; ctx.lineWidth = 2;
      ctx.strokeRect(BX + x * TILE + 3, BY + y * TILE + 3, TILE - 6, TILE - 6); }
  }
  // hover / cursor
  if (hoverTile && screen === 'play') {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2.5;
    ctx.strokeRect(BX + hoverTile.x * TILE + 1.5, BY + hoverTile.y * TILE + 1.5, TILE - 3, TILE - 3);
  }
  ctx.strokeStyle = 'rgba(255,210,90,0.95)'; ctx.lineWidth = 2.5;
  const cxp = BX + cursor.x * TILE, cyp = BY + cursor.y * TILE;
  for (const [dx, dy] of [[0,0],[1,0],[0,1],[1,1]]) {
    ctx.beginPath();
    ctx.moveTo(cxp + dx * TILE + (dx ? -14 : 14), cyp + dy * TILE + (dy ? -2 : 2));
    ctx.lineTo(cxp + dx * TILE + (dx ? -2 : 2), cyp + dy * TILE + (dy ? -2 : 2));
    ctx.lineTo(cxp + dx * TILE + (dx ? -2 : 2), cyp + dy * TILE + (dy ? -14 : 14));
    ctx.stroke();
  }
  // selected marker
  if (u && !u.dead) {
    const pulse = 3 + Math.sin(t / 220) * 1.6;
    ctx.strokeStyle = '#ffd95e'; ctx.lineWidth = 3;
    ctx.strokeRect(BX + u.x * TILE + pulse, BY + u.y * TILE + pulse, TILE - pulse * 2, TILE - pulse * 2);
  }
  if (S.preview && !S.preview.dead) {
    const p = S.preview, px = BX + p.x * TILE, py = BY + p.y * TILE;
    ctx.strokeStyle = '#ff4040'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(px + 32, py + 32, 24, 0, 6.29); ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(px + 32, py + 2); ctx.lineTo(px + 32, py + 14);
    ctx.moveTo(px + 32, py + 50); ctx.lineTo(px + 32, py + 62);
    ctx.moveTo(px + 2, py + 32); ctx.lineTo(px + 14, py + 32);
    ctx.moveTo(px + 50, py + 32); ctx.lineTo(px + 62, py + 32); ctx.stroke();
  }
  const sorted = alive().slice().sort((a, b) => a.py - b.py);
  for (const un of sorted) drawUnit(un, t);
  // projectiles
  for (const p of projectiles) {
    const x = p.x0 + (p.x1 - p.x0) * p.t, y = p.y0 + (p.y1 - p.y0) * p.t - Math.sin(p.t * Math.PI) * p.arc;
    ctx.strokeStyle = p.color; ctx.lineWidth = 3.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x - (p.x1 - p.x0) * 0.05, y - (p.y1 - p.y0) * 0.05 + 4); ctx.lineTo(x, y); ctx.stroke();
    ctx.fillStyle = '#fff3c4'; ctx.beginPath(); ctx.arc(x, y, 4, 0, 6.29); ctx.fill();
  }
  for (const s of slashes) {
    ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(-0.7 + s.t * 1.4);
    ctx.strokeStyle = s.color; ctx.globalAlpha = 1 - s.t; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.arc(0, 0, 26, -0.9, 0.9); ctx.stroke(); ctx.restore();
    s.t += 0.12;
  }
  slashes = slashes.filter(s => s.t < 1);
  for (const p of particles) {
    ctx.globalAlpha = 1 - p.t / p.life; ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 6.29); ctx.fill(); ctx.globalAlpha = 1;
  }
  for (const f of floaters) {
    ctx.globalAlpha = clamp(1.4 - f.t, 0, 1);
    text(f.text, f.x, f.y - f.t * 44, f.big ? 25 : 19, f.color, 'center', true);
    ctx.globalAlpha = 1;
  }
}

function drawTopBar() {
  panel(14, 12, W - 28, 66);
  text('EMBERGRID TACTICS', 30, 34, 25, '#ffd27a', 'left', true);
  text(LEVELS[S.level].name + '   ·   Turn ' + S.turn + '   ·   ' +
    (S.over ? 'Battle over' : S.phase === 'player' ? 'PLAYER PHASE' : 'ENEMY PHASE'),
    30, 60, 15, S.phase === 'player' ? '#9fe870' : '#ff9d9d', 'left', true);
  text('⚔ OBJECTIVE', 470, 32, 14, '#ffb35c', 'left', true);
  wrap(LEVELS[S.level].objective, 470, 55, 520, 15.5, '#f2e6c9', 18);
  const foes = alive('enemy').length, heroes = alive('player').length;
  text('Heroes ' + heroes + '  ·  Foes ' + foes, 1250, 34, 17, '#f2e6c9', 'right', true);
  text(muted ? 'M: sound off' : 'M: sound on', 1250, 59, 13, '#b8a888', 'right');
}

function drawRoster() {
  panel(14, BY - 8, 224, ROWS * TILE + 16);
  text('TURN ORDER', 126, BY + 14, 17, '#ffd27a', 'center', true);
  let y = BY + 36;
  const row = (u) => {
    const sel = S.selected === u;
    if (sel) { ctx.fillStyle = 'rgba(255,210,90,0.18)'; rr(22, y - 14, 208, 29, 7); ctx.fill();
      ctx.strokeStyle = '#ffd95e'; ctx.lineWidth = 1.6; rr(22, y - 14, 208, 29, 7); ctx.stroke(); }
    ctx.fillStyle = KINDS[u.kind].color; ctx.beginPath(); ctx.arc(40, y, 10, 0, 6.29); ctx.fill();
    ctx.strokeStyle = KINDS[u.kind].dark; ctx.lineWidth = 2; ctx.stroke();
    text(KINDS[u.kind].label[0], 40, y + 1, 12, '#241a12', 'center', true);
    const done = u.side === 'player' && u.acted;
    text(u.name, 58, y - 6, 13.5, u.dead ? '#7a6a55' : done ? '#a89878' : '#fff3d8', 'left', true);
    text(KINDS[u.kind].label + (KINDS[u.kind].elite ? ' ★' : ''), 58, y + 9, 11.5, '#b8a888', 'left');
    // mini hp
    ctx.fillStyle = '#3a2c1e'; ctx.fillRect(158, y - 11, 50, 7);
    ctx.fillStyle = u.side === 'player' ? '#7fc96b' : '#e0643c';
    ctx.fillRect(158, y - 11, 50 * clamp(u.hp / u.maxHp, 0, 1), 7);
    text(u.dead ? 'FALLEN' : u.hp + '/' + u.maxHp, 183, y + 8, 11.5, u.dead ? '#ff9d9d' : '#d8c9a3', 'center', true);
    if (done && !u.dead) text('✓', 226, y - 7, 13, '#9fe870', 'right', true);
    if (u.side === 'player' && u.cd > 0 && !u.dead) text('cd' + u.cd, 226, y + 8, 10.5, '#ffb35c', 'right');
    y += 32;
  };
  text('— YOUR COMPANY —', 126, y, 12.5, '#9fe870', 'center', true); y += 19;
  for (const u of S.units.filter(u => u.side === 'player')) row(u);
  y += 2;
  text('— ENEMY HOST —', 126, y, 12.5, '#ff9d9d', 'center', true); y += 19;
  for (const u of S.units.filter(u => u.side === 'enemy')) row(u);
  y += 4;
  ctx.strokeStyle = 'rgba(232,179,75,0.35)'; ctx.beginPath(); ctx.moveTo(26, y); ctx.lineTo(226, y); ctx.stroke(); y += 14;
  text('TERRAIN', 26, y, 12.5, '#ffd27a', 'left', true); y += 16;
  for (const [sw, label] of [['#43582f','Forest: cover −20% hit'],['#8a7a4e','Highland: +1 range/hit'],
      ['#2e5f7a','River / wall: blocked'],['#c97a2a','Shrine: hold to win']]) {
    ctx.fillStyle = sw; ctx.fillRect(26, y - 6, 14, 12);
    text(label, 47, y, 12, '#d8c9a3', 'left'); y += 17;
  }
}

function drawSidePanel() {
  const x = BX + COLS * TILE + 22, w = W - x - 14;
  panel(x, BY - 8, w, ROWS * TILE + 16);
  const u = S.selected;
  let y = BY + 16;
  if (u) {
    const k = KINDS[u.kind];
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(x + 24, y + 8, 15, 0, 6.29); ctx.fill();
    ctx.strokeStyle = k.dark; ctx.lineWidth = 2.5; ctx.stroke();
    text(k.label[0], x + 24, y + 9, 16, '#241a12', 'center', true);
    text(u.name, x + 48, y, 20, '#fff3d8', 'left', true);
    text(k.label + (u.side === 'enemy' ? ' (enemy)' : ''), x + 48, y + 20, 13, '#b8a888', 'left');
    y += 46;
    ctx.fillStyle = '#3a2c1e'; rr(x + 14, y, w - 28, 13, 5); ctx.fill();
    ctx.fillStyle = u.side === 'player' ? '#7fc96b' : '#e0643c';
    if (u.hp > 0) { rr(x + 14, y, (w - 28) * clamp(u.hp / u.maxHp, 0, 1), 13, 5); ctx.fill(); }
    text('HP ' + Math.max(0, u.hp) + ' / ' + u.maxHp, x + w / 2, y + 7, 12.5, '#ffffff', 'center', true);
    y += 28;
    const rng = u.minR === u.maxR ? '' + u.maxR : u.minR + '–' + u.maxR;
    text('ATK ' + u.atk + '   DEF ' + u.def, x + 14, y, 14.5, '#f2e6c9', 'left', true);
    text('MOVE ' + u.move + '   RNG ' + rng, x + 14, y + 21, 14.5, '#f2e6c9', 'left', true);
    y += 42;
    const terr = terrainAt(u.x, u.y);
    text('Standing: ' + terr.name.split(' (')[0], x + 14, y, 12.5, '#b8a888', 'left'); y += 20;
    if (u.side === 'player' && k.skill) {
      text('★ ' + k.skill + (u.cd > 0 ? '  (ready in ' + u.cd + ')' : '  (ready!)'), x + 14, y, 13.5,
        u.cd > 0 ? '#b8a888' : '#ffd95e', 'left', true); y += 17;
      y = wrap(k.skillText, x + 14, y, w - 28, 12, '#d8c9a3', 15) + 4;
    }
  }
  // damage preview box
  if (S.preview && u && !S.preview.dead) {
    const p = previewFor(u, S.preview);
    panel(x + 10, y, w - 20, 104, 'rgba(90,26,18,0.92)');
    text('⚔ DAMAGE PREVIEW', x + w / 2, y + 16, 14, '#ffb35c', 'center', true);
    text(u.name + ' → ' + S.preview.name, x + w / 2, y + 36, 14.5, '#fff3d8', 'center', true);
    text(p.hit + '% hit · ' + p.dmg + ' dmg' + (p.kills ? ' · LETHAL!' : ''), x + w / 2, y + 56, 15,
      p.kills ? '#ffd23c' : '#ffffff', 'center', true);
    text(p.counterDmg ? 'Counter: ' + p.counterHit + '% · ' + p.counterDmg + ' dmg' : 'No counterattack',
      x + w / 2, y + 76, 13, '#ffb0a0', 'center');
    text('Click foe again to strike', x + w / 2, y + 93, 11.5, '#d8c9a3', 'center');
    y += 114;
  } else if (hoverTile) {
    const occ = unitAt(hoverTile.x, hoverTile.y);
    const terr = terrainAt(hoverTile.x, hoverTile.y);
    y = wrap((occ ? occ.name + ' · ' + KINDS[occ.kind].label + ' · HP ' + occ.hp + '/' + occ.maxHp + ' — ' : '') + terr.name,
      x + 14, y + 6, w - 28, 12.5, '#b8a888', 16) + 2;
  }
  // action buttons
  const canAct = screen === 'play' && !S.over && S.phase === 'player' && u && u.side === 'player' && !u.acted && !S.busy;
  const bw = (w - 36) / 2;
  addButton('attack', x + 12, y, bw, 38, '⚔ Attack [X]', canAct && canAttackNow(u),
    () => { S.targeting = 'attack'; sfx.select(); });
  addButton('skill', x + 24 + bw, y, bw, 38, '★ Skill [Q]', canAct && u.cd === 0 && skillTiles(u).size > 0,
    () => { S.targeting = 'skill'; S.preview = null; sfx.select(); });
  y += 46;
  addButton('wait', x + 12, y, bw, 38, 'Wait [Z]', canAct, () => waitUnit(u));
  addButton('undo', x + 24 + bw, y, bw, 38, 'Undo [U]', canAct && !!S.undo && S.undo.u === u, undoMove);
  y += 46;
  addButton('endturn', x + 12, y, w - 24, 44, 'END TURN  [E]  ▶',
    screen === 'play' && !S.over && S.phase === 'player' && !S.busy, endPlayerTurn, true);
  y += 56;
  // battle log
  text('BATTLE LOG', x + 14, y, 13, '#ffd27a', 'left', true); y += 18;
  ctx.save(); ctx.beginPath(); ctx.rect(x + 10, y - 9, w - 20, BY + ROWS * TILE - y + 2); ctx.clip();
  for (const line of S.log.slice(0, 8)) y = wrap('· ' + line, x + 14, y, w - 28, 11.5, '#cbbd9d', 14) + 1;
  ctx.restore();
}

function drawBottomBar() {
  const y = BY + ROWS * TILE + 18;
  panel(14, y, W - 28, 62);
  const hint = S.over ? 'Press Enter to continue · R restart'
    : S.phase === 'enemy' ? 'Enemy is moving… watch their attacks and counters.'
    : S.targeting === 'skill' ? 'Choose a target tile for ' + KINDS[S.selected.kind].skill + ' — Esc to cancel.'
    : S.preview ? 'Preview shown — click the foe again (or press Enter on it) to strike. Esc cancels.'
    : 'Click a hero, then a blue tile to move. Red outline = attack range. Hover a foe for the damage preview.';
  text(hint, 30, y + 20, 15, '#f2e6c9', 'left', true);
  text('Keys: WASD/arrows cursor · Enter confirm · Tab next hero · X attack · Q skill · Z wait · U undo · E end turn · H help · M mute · R restart',
    30, y + 44, 13, '#b8a888', 'left');
  addButton('help', W - 190, y + 12, 80, 38, '? Help', true, () => { helpOpen = !helpOpen; });
  addButton('restart', W - 100, y + 12, 86, 38, '↻ Restart', true, () => startGame(0));
}

function drawTitle(t) {
  // backdrop: the first battlefield, dimmed
  drawBoard(t);
  ctx.fillStyle = 'rgba(16,11,7,0.62)'; ctx.fillRect(0, 0, W, H);
  panel(300, 96, 680, 500, 'rgba(30,21,14,0.96)');
  text('🔥', W / 2, 152, 40, '#ffb35c', 'center');
  text('EMBERGRID', W / 2, 208, 64, '#ffd27a', 'center', true);
  text('T A C T I C S', W / 2, 256, 34, '#e8b34b', 'center', true);
  text('Lead four heroes across three ember-lit battlefields.', W / 2, 300, 17, '#f2e6c9', 'center');
  text('Out-position the Warden\'s host, use forest cover and highlands,', W / 2, 326, 16, '#d8c9a3', 'center');
  text('chain skills — or seize the Ember Shrine and hold it.', W / 2, 350, 16, '#d8c9a3', 'center');
  const heroes = [['blade','Kael the Blade','charge & shove'],['archer','Wren the Archer','volleys from afar'],
    ['mage','Sable the Pyromancer','3×3 ember nova'],['cleric','Mira the Cleric','mending light']];
  heroes.forEach(([kind, name, desc], i) => {
    const x = 360 + i * 148;
    ctx.fillStyle = KINDS[kind].color; ctx.beginPath(); ctx.arc(x + 60, 408, 24, 0, 6.29); ctx.fill();
    ctx.strokeStyle = KINDS[kind].dark; ctx.lineWidth = 3; ctx.stroke();
    text(KINDS[kind].label[0], x + 60, 409, 24, '#241a12', 'center', true);
    text(name.split(' the ')[0], x + 60, 448, 16, '#fff3d8', 'center', true);
    text(desc, x + 60, 468, 11.5, '#b8a888', 'center');
  });
  addButton('start', W / 2 - 150, 496, 300, 58, '▶  BEGIN THE CAMPAIGN', true, () => startGame(0), true);
  text('Mouse + keyboard · H for help · M mute · fully offline', W / 2, 578, 13.5, '#b8a888', 'center');
}
function drawHelp() {
  ctx.fillStyle = 'rgba(10,7,5,0.72)'; ctx.fillRect(0, 0, W, H);
  panel(290, 70, 700, 580, 'rgba(30,21,14,0.97)');
  text('HOW TO PLAY', W / 2, 112, 30, '#ffd27a', 'center', true);
  const lines = [
    ['Goal', 'Win each of 3 battles: defeat every foe, or end your turn with a hero standing on the glowing Ember Shrine. Lose if all four heroes fall. Heroes recover most HP between battles.'],
    ['Your turn', 'Click a hero (or Tab). Blue tiles = movement (forest & highland cost 2). Red outline = attack range. After moving, click a foe to see the damage preview — hit %, damage, lethal?, and the counterattack — then click again to strike.'],
    ['Terrain', 'Forest: −20% chance to be hit. Highland: ranged units gain +1 range and +10% hit. Rivers and ruined walls block movement; walls also block shots.'],
    ['Skills [Q]', 'Kael: Ember Charge (160% + shove). Wren: Piercing Volley (cross area). Sable: Ember Nova (3×3 blast). Mira: Mending Light (heal 14). Skills have cooldowns shown in the roster.'],
    ['Enemy turn', 'Foes hunt the weakest reachable hero, prefer kills, cover and highlands, and counterattack when you strike within their range. Watch the battle log for every hit, miss and counter.'],
    ['Keys', 'WASD / arrows move cursor · Enter confirm · Tab next hero · X attack · Q skill · Z wait · U undo move · E end turn · H help · M mute · R restart.'],
  ];
  let y = 152;
  for (const [head, body] of lines) {
    text(head, 330, y, 16, '#ffb35c', 'left', true);
    y = wrap(body, 470, y, 480, 14.5, '#f2e6c9', 19) + 14;
  }
  addButton('closehelp', W / 2 - 90, 592, 180, 42, 'Close [H]', true, () => { helpOpen = false; });
}
function drawEndScreen() {
  ctx.fillStyle = 'rgba(12,8,5,0.66)'; ctx.fillRect(0, 0, W, H);
  panel(340, 150, 600, 420, 'rgba(30,21,14,0.97)');
  if (S.over === 'victory') {
    text('🏆', W / 2, 216, 46, '#ffd23c', 'center');
    text('THE EMBER IS YOURS', W / 2, 276, 40, '#ffd27a', 'center', true);
    text('The Warden has fallen and the shrines burn bright again.', W / 2, 318, 16.5, '#f2e6c9', 'center');
  } else if (S.over === 'clear') {
    text('⚔', W / 2, 216, 44, '#ffb35c', 'center');
    text('BATTLE WON', W / 2, 276, 42, '#ffd27a', 'center', true);
    text(S.clearHow + '. Your heroes recover and march on.', W / 2, 318, 16.5, '#f2e6c9', 'center');
    text('Next: ' + LEVELS[S.level + 1].name, W / 2, 346, 15, '#b8a888', 'center');
  } else {
    text('💀', W / 2, 216, 44, '#ff9d9d', 'center');
    text('THE COMPANY FALLS', W / 2, 276, 40, '#ff9d9d', 'center', true);
    text('The ember dims… but legends get another turn.', W / 2, 318, 16.5, '#f2e6c9', 'center');
  }
  text('Foes defeated: ' + S.stats.kills + '    ·    Damage dealt: ' + S.stats.dmg +
    '    ·    Rounds: ' + (S.stats.turns + S.turn), W / 2, 396, 16, '#d8c9a3', 'center', true);
  const survivors = alive('player').map(u => u.name + ' ' + u.hp + ' HP').join(' · ') || 'no survivors';
  text(survivors, W / 2, 428, 14, '#b8a888', 'center');
  addButton('advance', W / 2 - 150, 462, 300, 56,
    S.over === 'clear' ? '▶  NEXT BATTLE' : '↻  PLAY AGAIN', true, advanceFromEnd, true);
}
function drawBanner(t) {
  if (!S.banner) return;
  const age = t - S.bannerT;
  if (age > 1400) { S.banner = null; return; }
  const a = age < 200 ? age / 200 : age > 1100 ? (1400 - age) / 300 : 1;
  ctx.globalAlpha = clamp(a, 0, 1);
  ctx.fillStyle = 'rgba(20,13,8,0.82)';
  ctx.fillRect(BX - 8, BY + ROWS * TILE / 2 - 34, COLS * TILE + 16, 68);
  ctx.strokeStyle = 'rgba(255,210,90,0.8)'; ctx.lineWidth = 2;
  ctx.strokeRect(BX - 8, BY + ROWS * TILE / 2 - 34, COLS * TILE + 16, 68);
  text(S.banner, BX + COLS * TILE / 2, BY + ROWS * TILE / 2 + 1, 34,
    S.phase === 'player' ? '#ffd95e' : '#ff9d9d', 'center', true);
  ctx.globalAlpha = 1;
}

let lastT = 0;
function frame(t) {
  requestAnimationFrame(frame);
  const dt = Math.min(50, t - lastT); lastT = t;
  buttons.length = 0;
  ctx.save();
  if (shake > 0.2) { ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake); shake *= 0.82; }
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, '#2b1f14'); bg.addColorStop(1, '#171009');
  ctx.fillStyle = bg; ctx.fillRect(-12, -12, W + 24, H + 24);
  if (screen === 'title') {
    drawTitle(t);
  } else {
    drawTopBar();
    drawRoster();
    drawBoard(t);
    drawSidePanel();
    drawBottomBar();
    drawBanner(t);
    if (S.over) drawEndScreen();
  }
  if (helpOpen) drawHelp();
  ctx.restore();
  // fx updates
  for (const p of particles) { p.t += dt / 1000; p.x += p.vx * dt / 1000; p.y += p.vy * dt / 1000; p.vy += 300 * dt / 1000; }
  particles = particles.filter(p => p.t < p.life);
  for (const f of floaters) f.t += dt / 1000;
  floaters = floaters.filter(f => f.t < 1.35);
}

/* ---------------- demo scenes (for screenshots / smoke tests) ---------------- */
function setupScene(name) {
  screen = 'play'; helpOpen = false;
  if (name === 'cover') {
    newGame(0, false); S.turn = 3;
    const [blade, archer, mage, cleric] = S.units.filter(u => u.side === 'player');
    const foes = S.units.filter(u => u.side === 'enemy');
    const put = (u, x, y, hp) => { u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; };
    put(blade, 5, 3, 24); put(archer, 4, 2); put(mage, 3, 5, 17); put(cleric, 4, 4);
    put(foes[0], 7, 2, 11); put(foes[1], 9, 2); put(foes[2], 8, 4, 27);
    put(foes[3], 10, 5); put(foes[4], 7, 5, 9); put(foes[5], 11, 3);
    cleric.acted = true; mage.cd = 1;
    S.log = ['Mira mends Kael (+9 HP).', 'Sable\'s Ember Nova scorches two foes!', '— Turn 3: your move —',
      'Objective: defeat every foe — or hold the Ember Shrine.'];
    selectUnit(archer); cursor = { x: archer.x, y: archer.y }; hoverTile = { x: 7, y: 2 };
  } else if (name === 'preview') {
    newGame(0, false); S.turn = 4;
    const [blade, archer, mage, cleric] = S.units.filter(u => u.side === 'player');
    const foes = S.units.filter(u => u.side === 'enemy');
    const put = (u, x, y, hp) => { u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; };
    put(blade, 7, 3, 19); put(archer, 5, 1); put(mage, 6, 5, 15); put(cleric, 5, 4);
    put(foes[0], 7, 2, 8); put(foes[1], 10, 2); put(foes[2], 8, 3, 22);
    put(foes[3], 9, 5, 13); put(foes[4], 7, 6); put(foes[5], 11, 3, 38);
    blade.moved = true;
    S.log = ['Kael charges the Ash Brute for 8.', 'Hexer hits Sable for 10.', '— Turn 4: your move —'];
    selectUnit(blade); S.targeting = 'attack'; S.preview = foes[2];
    cursor = { x: foes[2].x, y: foes[2].y }; hoverTile = { x: foes[2].x, y: foes[2].y };
  } else if (name === 'skill') {
    newGame(1, false); S.turn = 5;
    const [blade, archer, mage, cleric] = S.units.filter(u => u.side === 'player');
    const foes = S.units.filter(u => u.side === 'enemy');
    const put = (u, x, y, hp) => { u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; };
    put(blade, 6, 4, 21); put(archer, 5, 2); put(mage, 6, 3, 16); put(cleric, 5, 5, 20);
    put(foes[0], 8, 3, 12); put(foes[1], 10, 1); put(foes[2], 9, 4, 26);
    put(foes[3], 9, 5); put(foes[4], 8, 5, 10); put(foes[5], 11, 3, 40);
    archer.acted = true;
    S.log = ['Wren\'s volley pins the Stinger.', 'Ash Brute hits Kael for 8.', '— Turn 5: your move —'];
    selectUnit(mage); S.targeting = 'skill';
    cursor = { x: 8, y: 4 }; hoverTile = { x: 8, y: 4 };
  } else if (name === 'victory') {
    newGame(2, false); S.turn = 9;
    const heroes = S.units.filter(u => u.side === 'player');
    const foes = S.units.filter(u => u.side === 'enemy');
    const put = (u, x, y, hp) => { u.x = x; u.y = y; u.px = x; u.py = y; if (hp) u.hp = hp; };
    put(heroes[0], 8, 3, 14); put(heroes[1], 7, 2, 12); put(heroes[2], 7, 5, 9); put(heroes[3], 8, 4, 18);
    for (const f of foes) { f.dead = true; f.hp = 0; }
    S.stats = { kills: 18, dmg: 214, turns: 17 };
    S.log = ['Kael strikes the Ember Warden for 9 — fallen!', 'The last shrine blazes anew.'];
    S.over = 'victory'; S.clearHow = 'Routed every foe';
    selectUnit(heroes[0]);
  }
}

/* ---------------- boot ---------------- */
newGame(0, false);
const params = new URLSearchParams(location.search);
if (params.get('scene')) setupScene(params.get('scene'));
requestAnimationFrame(frame);
// exposed for automated smoke tests
window.EMBERGRID = { get state() { return S; }, get screen() { return screen; },
  startGame, setupScene, endPlayerTurn, handleTile, selectUnit };
