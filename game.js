"use strict";

/* ============================================================
 *  坦克大战 · Tank Battle
 *  A small top-down tank shooter. Original code & art.
 * ============================================================ */

/* ---------- Constants ---------- */
const CELL = 24;
const GRID_W = 25;
const GRID_H = 25;
const W = CELL * GRID_W;   // 600
const H = CELL * GRID_H;   // 600
const TANK = 22;
const BULLET = 6;

const TILE = { EMPTY: 0, BRICK: 1, STEEL: 2, WATER: 3, GRASS: 4 };

const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;
const DV = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const DIR_ANGLE = [0, Math.PI / 2, Math.PI, -Math.PI / 2];

const BASE_C = 12, BASE_R = 24;
const BASE_RECT = { x: BASE_C * CELL, y: BASE_R * CELL, w: CELL, h: CELL };

const POW = { STAR: 0, SHIELD: 1, LIFE: 2, BOMB: 3, FREEZE: 4 };

const ENEMY_COLORS = ['#e05555', '#e07f3a', '#b070d6', '#d85a8a', '#3fbfa0', '#5a7fd8'];

/* ---------- Canvas & DOM ---------- */
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = W;
canvas.height = H;

const elScore = document.getElementById('score');
const elLevel = document.getElementById('level');
const elEnemies = document.getElementById('enemies');
const elLives = document.getElementById('lives');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlaySub = document.getElementById('overlay-sub');
const btnSound = document.getElementById('btn-sound');
const btnPause = document.getElementById('btn-pause');
const btnRestart = document.getElementById('btn-restart');

/* ---------- Sound ---------- */
const Sound = (() => {
  let ac = null;
  let enabled = true;

  function ensure() {
    if (!ac) {
      try { ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { /* no audio */ }
    }
    if (ac && ac.state === 'suspended') ac.resume();
    return ac;
  }

  function beep(freq, dur, type, vol, slide) {
    if (!enabled) return;
    const c = ensure();
    if (!c) return;
    const o = c.createOscillator();
    const g = c.createGain();
    o.type = type || 'square';
    o.frequency.setValueAtTime(freq, c.currentTime);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(1, freq + slide), c.currentTime + dur);
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g);
    g.connect(c.destination);
    o.start();
    o.stop(c.currentTime + dur);
  }

  return {
    shoot() { beep(760, 0.09, 'square', 0.035, -280); },
    hit() { beep(190, 0.09, 'sawtooth', 0.05, -80); },
    explode() { beep(130, 0.28, 'sawtooth', 0.08, -60); },
    power() { beep(520, 0.16, 'triangle', 0.07, 240); },
    gameover() { beep(220, 0.5, 'sawtooth', 0.07, -160); },
    level() { beep(392, 0.12, 'square', 0.05, 0); setTimeout(() => beep(523, 0.18, 'square', 0.05, 0), 120); },
    toggle() { enabled = !enabled; return enabled; },
    get enabled() { return enabled; },
  };
})();

/* ---------- State ---------- */
let grid = [];
let mode = 'title';   // title | playing | paused | gameover | levelclear
let level = 1;
let score = 0;
let lives = 3;
let baseDestroyed = false;

let enemiesToSpawn = 0;
let maxOnScreen = 3;
let spawnInterval = 1.8;
let enemySpeed = 68;
let spawnTimer = 0;
let freezeTimer = 0;
let respawnTimer = 0;
let clearTimer = 0;

const player = {
  x: 0, y: 0, w: TANK, h: TANK,
  dir: UP, speed: 132, reload: 0.4, star: 0,
  shield: 0, cool: 0, dead: false, isPlayer: true,
};

let enemies = [];
let bullets = [];
let powerups = [];
let effects = [];

const keys = { up: false, down: false, left: false, right: false, fire: false };

/* ---------- Level definitions (x, y, w, h in cells) ---------- */
const LEVEL_SPECS = [
  { // Level 1
    bricks: [
      [4, 2, 2, 5], [19, 2, 2, 5],
      [4, 13, 2, 5], [19, 13, 2, 5],
      [8, 6, 9, 2], [8, 15, 9, 2],
      [11, 8, 3, 3],
    ],
    steel: [
      [1, 1, 2, 2], [22, 1, 2, 2],
    ],
    water: [
      [9, 10, 3, 2], [13, 10, 3, 2],
    ],
    grass: [
      [0, 4, 5, 4], [20, 4, 5, 4],
      [10, 19, 5, 3],
    ],
  },
  { // Level 2
    bricks: [
      [2, 2, 3, 6], [20, 2, 3, 6],
      [6, 6, 4, 2], [15, 6, 4, 2],
      [6, 14, 4, 2], [15, 14, 4, 2],
      [11, 9, 3, 3],
    ],
    steel: [
      [8, 3, 9, 1], [8, 19, 9, 1],
      [1, 11, 2, 2], [22, 11, 2, 2],
    ],
    water: [
      [0, 10, 2, 2], [23, 10, 2, 2],
    ],
    grass: [
      [10, 4, 5, 3],
      [0, 18, 4, 3], [21, 18, 4, 3],
    ],
  },
  { // Level 3
    bricks: [
      [3, 3, 3, 4], [19, 3, 3, 4],
      [5, 7, 3, 2], [17, 7, 3, 2],
      [5, 13, 3, 2], [17, 13, 3, 2],
      [8, 16, 9, 2], [11, 10, 3, 2],
    ],
    steel: [
      [0, 1, 2, 2], [23, 1, 2, 2],
      [8, 4, 9, 1], [8, 18, 9, 1],
    ],
    water: [
      [11, 6, 3, 2],
      [2, 11, 2, 3], [21, 11, 2, 3],
    ],
    grass: [
      [0, 20, 5, 3], [20, 20, 5, 3],
      [10, 3, 5, 3],
    ],
  },
];

/* ---------- Small helpers ---------- */
function rand(a, b) { return a + Math.random() * (b - a); }
function randInt(a, b) { return Math.floor(rand(a, b + 1)); }
function shuffle(arr) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
function rectOverlap(ax, ay, aw, ah, bx, by, bw, bh) {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

/* ---------- Entities ---------- */
class Enemy {
  constructor(x, y, speed) {
    this.x = x; this.y = y;
    this.w = TANK; this.h = TANK;
    this.dir = DOWN;
    this.speed = speed;
    this.color = ENEMY_COLORS[randInt(0, ENEMY_COLORS.length - 1)];
    this.hp = 1;
    this.spawning = true;
    this.spawnAnim = 0.8;
    this.aiTimer = rand(0.4, 1.2);
    this.shootTimer = rand(0.6, 1.6);
    this.reload = 1.1;
    this.dead = false;
  }
  cx() { return this.x + this.w / 2; }
  cy() { return this.y + this.h / 2; }
}

class Bullet {
  constructor(x, y, dir, fromPlayer) {
    this.x = x; this.y = y;
    this.dir = dir;
    this.fromPlayer = fromPlayer;
    this.speed = fromPlayer ? 380 : 250;
    this.w = BULLET; this.h = BULLET;
    this.dead = false;
  }
}

class PowerUp {
  constructor(type, x, y) {
    this.type = type;
    this.x = x; this.y = y;
    this.w = CELL - 4; this.h = CELL - 4;
    this.ttl = 12;
    this.dead = false;
  }
}

class Effect {
  constructor(x, y) {
    this.x = x; this.y = y;
    this.age = 0;
    this.ttl = 0.45;
    this.r = 8;
  }
}

/* ---------- Collision ---------- */
function blockedAt(x, y, w, h, ignore) {
  if (x < 0 || y < 0 || x + w > W || y + h > H) return true;

  const c0 = Math.floor(x / CELL);
  const c1 = Math.floor((x + w - 1) / CELL);
  const r0 = Math.floor(y / CELL);
  const r1 = Math.floor((y + h - 1) / CELL);

  for (let r = r0; r <= r1; r++) {
    for (let c = c0; c <= c1; c++) {
      if (r < 0 || c < 0 || r >= GRID_H || c >= GRID_W) return true;
      const t = grid[r][c];
      if (t === TILE.BRICK || t === TILE.STEEL || t === TILE.WATER) return true;
    }
  }

  if (rectOverlap(x, y, w, h, BASE_RECT.x, BASE_RECT.y, BASE_RECT.w, BASE_RECT.h)) return true;

  if (!player.dead && player !== ignore &&
      rectOverlap(x, y, w, h, player.x, player.y, player.w, player.h)) return true;

  for (const e of enemies) {
    if (e.dead || e.spawning || e === ignore) continue;
    if (rectOverlap(x, y, w, h, e.x, e.y, e.w, e.h)) return true;
  }
  return false;
}

function chooseEnemyDir(e) {
  const order = shuffle([UP, RIGHT, DOWN, LEFT]);
  for (const dir of order) {
    const d = DV[dir];
    const nx = e.x + d[0] * e.speed * 0.1;
    const ny = e.y + d[1] * e.speed * 0.1;
    if (!blockedAt(nx, ny, e.w, e.h, e)) return dir;
  }
  return e.dir;
}

function maybeAim(e) {
  if (Math.random() < 0.35 && !player.dead) {
    const dx = player.x + player.w / 2 - e.cx();
    const dy = player.y + player.h / 2 - e.cy();
    if (Math.abs(dx) > Math.abs(dy)) return dx > 0 ? RIGHT : LEFT;
    return dy > 0 ? DOWN : UP;
  }
  return e.dir;
}

/* ---------- Grid / levels ---------- */
function fillRect(g, x, y, w, h, tile) {
  for (let r = y; r < y + h; r++) {
    for (let c = x; c < x + w; c++) {
      if (r >= 0 && r < GRID_H && c >= 0 && c < GRID_W) g[r][c] = tile;
    }
  }
}

function buildGrid(lv) {
  const g = [];
  for (let r = 0; r < GRID_H; r++) g.push(new Array(GRID_W).fill(TILE.EMPTY));

  // Protective wall around the base.
  g[BASE_R - 1][BASE_C - 1] = TILE.BRICK;
  g[BASE_R - 1][BASE_C] = TILE.BRICK;
  g[BASE_R - 1][BASE_C + 1] = TILE.BRICK;
  g[BASE_R][BASE_C - 1] = TILE.BRICK;
  g[BASE_R][BASE_C + 1] = TILE.BRICK;

  const spec = LEVEL_SPECS[(lv - 1) % LEVEL_SPECS.length];
  for (const [x, y, w, h] of spec.bricks) fillRect(g, x, y, w, h, TILE.BRICK);
  for (const [x, y, w, h] of spec.steel) fillRect(g, x, y, w, h, TILE.STEEL);
  for (const [x, y, w, h] of spec.water) fillRect(g, x, y, w, h, TILE.WATER);
  for (const [x, y, w, h] of spec.grass) fillRect(g, x, y, w, h, TILE.GRASS);
  return g;
}

function enemyConfig(lv) {
  return {
    total: 8 + lv * 4,
    maxOnScreen: Math.min(3 + Math.floor(lv / 2), 5),
    spawnInterval: Math.max(0.7, 2.0 - lv * 0.18),
    speed: Math.min(95, 60 + lv * 8),
  };
}

function playerSpawnCell() {
  return {
    x: BASE_C * CELL + (CELL - TANK) / 2,
    y: (BASE_R - 2) * CELL + (CELL - TANK) / 2,
  };
}

const SPAWN_X = [0, 12, 24].map(c => c * CELL + (CELL - TANK) / 2);

/* ---------- Game flow ---------- */
function startGame() {
  level = 1;
  score = 0;
  lives = 3;
  loadLevel();
  mode = 'playing';
  syncOverlay();
  updateHUD();
}

function loadLevel() {
  grid = buildGrid(level);
  baseDestroyed = false;
  enemies = [];
  bullets = [];
  powerups = [];
  effects = [];
  freezeTimer = 0;
  respawnTimer = 0;
  clearTimer = 0;

  const cfg = enemyConfig(level);
  enemiesToSpawn = cfg.total;
  maxOnScreen = cfg.maxOnScreen;
  spawnInterval = cfg.spawnInterval;
  enemySpeed = cfg.speed;
  spawnTimer = 0.8;

  const s = playerSpawnCell();
  player.x = s.x;
  player.y = s.y;
  player.dir = UP;
  player.star = 0;
  player.reload = 0.4;
  player.cool = 0;
  player.shield = 3;
  player.dead = false;
  updateHUD();
}

function gameOver() {
  mode = 'gameover';
  clearTimer = 2.6;
  Sound.gameover();
  syncOverlay();
  updateHUD();
}

function respawnPlayer() {
  const s = playerSpawnCell();
  player.x = s.x;
  player.y = s.y;
  player.dir = UP;
  player.star = 0;
  player.reload = 0.4;
  player.cool = 0;
  player.shield = 3;
  player.dead = false;
}

/* ---------- Spawning ---------- */
function spawnOneEnemy() {
  const xs = shuffle(SPAWN_X.slice());
  for (const sx of xs) {
    const e = new Enemy(sx, 1, enemySpeed);
    let occupied = false;
    for (const o of enemies) {
      if (!o.dead && !o.spawning && rectOverlap(e.x, e.y, e.w, e.h, o.x, o.y, o.w, o.h)) {
        occupied = true;
        break;
      }
    }
    if (!occupied) {
      enemies.push(e);
      enemiesToSpawn--;
      return;
    }
  }
  // Rare fallback — spawn anyway.
  const e = new Enemy(xs[0], 1, enemySpeed);
  enemies.push(e);
  enemiesToSpawn--;
}

function trySpawn(dt) {
  if (enemiesToSpawn <= 0) return;
  if (aliveEnemies() >= maxOnScreen) return;
  spawnTimer -= dt;
  if (spawnTimer > 0) return;
  spawnTimer = spawnInterval;
  spawnOneEnemy();
}

/* ---------- Shooting ---------- */
function shoot(t) {
  t.cool = t.reload;
  const d = DV[t.dir];
  const cx = t.x + t.w / 2;
  const cy = t.y + t.h / 2;
  const bx = cx + d[0] * (TANK / 2) - BULLET / 2;
  const by = cy + d[1] * (TANK / 2) - BULLET / 2;
  const b = new Bullet(bx, by, t.dir, t.isPlayer);
  if (t.isPlayer && player.star >= 2) b.speed = 460;
  bullets.push(b);
  Sound.shoot();
}

/* ---------- Kill / damage ---------- */
function addExplosion(x, y) {
  effects.push(new Effect(x, y));
}

function killEnemy(e) {
  if (e.dead) return;
  e.dead = true;
  score += 100;
  addExplosion(e.cx(), e.cy());
  Sound.explode();
  if (Math.random() < 0.22) dropPowerUp(e);
  updateHUD();
}

function killPlayer() {
  addExplosion(player.x + TANK / 2, player.y + TANK / 2);
  Sound.explode();
  player.dead = true;
  player.shield = 0;
  lives--;
  updateHUD();
  if (lives < 0) {
    gameOver();
  } else {
    respawnTimer = 1.2;
  }
}

function destroyBase() {
  if (baseDestroyed) return;
  baseDestroyed = true;
  addExplosion(BASE_RECT.x + BASE_RECT.w / 2, BASE_RECT.y + BASE_RECT.h / 2);
  Sound.explode();
  gameOver();
}

function dropPowerUp(e) {
  const types = [POW.STAR, POW.SHIELD, POW.LIFE, POW.BOMB, POW.FREEZE];
  const type = types[randInt(0, types.length - 1)];
  const c = Math.floor(e.cx() / CELL);
  const r = Math.floor(e.cy() / CELL);
  if (c < 0 || c >= GRID_W || r < 0 || r >= GRID_H) return;
  if (grid[r][c] !== TILE.EMPTY) return;
  powerups.push(new PowerUp(type, c * CELL + 2, r * CELL + 2));
}

function applyPowerUp(p) {
  Sound.power();
  switch (p.type) {
    case POW.STAR:
      player.star = Math.min(2, player.star + 1);
      player.reload = player.star >= 2 ? 0.2 : 0.28;
      break;
    case POW.SHIELD:
      player.shield = 10;
      break;
    case POW.LIFE:
      lives = Math.min(5, lives + 1);
      break;
    case POW.BOMB:
      for (const e of enemies.slice()) if (!e.dead && !e.spawning) killEnemy(e);
      break;
    case POW.FREEZE:
      freezeTimer = 8;
      break;
  }
  updateHUD();
}

/* ---------- Update ---------- */
function updatePlayer(dt) {
  if (player.dead) return;

  const vx = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
  const vy = (keys.down ? 1 : 0) - (keys.up ? 1 : 0);

  if (vx !== 0 && vy !== 0) {
    const n = Math.SQRT1_2;
    let nx = player.x + vx * n * player.speed * dt;
    if (!blockedAt(nx, player.y, player.w, player.h, player)) player.x = nx;
    let ny = player.y + vy * n * player.speed * dt;
    if (!blockedAt(player.x, ny, player.w, player.h, player)) player.y = ny;
  } else if (vx !== 0) {
    player.dir = vx > 0 ? RIGHT : LEFT;
    const nx = player.x + vx * player.speed * dt;
    if (!blockedAt(nx, player.y, player.w, player.h, player)) player.x = nx;
  } else if (vy !== 0) {
    player.dir = vy > 0 ? DOWN : UP;
    const ny = player.y + vy * player.speed * dt;
    if (!blockedAt(player.x, ny, player.w, player.h, player)) player.y = ny;
  }

  player.cool -= dt;
  if (keys.fire && player.cool <= 0) shoot(player);
}

function updateEnemies(dt) {
  for (const e of enemies) {
    if (e.dead) continue;

    if (e.spawning) {
      e.spawnAnim -= dt;
      if (e.spawnAnim <= 0) e.spawning = false;
      continue;
    }

    if (freezeTimer > 0) continue;

    e.aiTimer -= dt;
    if (e.aiTimer <= 0) {
      e.dir = chooseEnemyDir(e);
      e.aiTimer = rand(0.7, 2.4);
    }

    const d = DV[e.dir];
    const nx = e.x + d[0] * e.speed * dt;
    const ny = e.y + d[1] * e.speed * dt;
    if (blockedAt(nx, ny, e.w, e.h, e)) {
      e.dir = chooseEnemyDir(e);
      e.aiTimer = rand(0.5, 1.6);
    } else {
      e.x = nx;
      e.y = ny;
    }

    e.shootTimer -= dt;
    if (e.shootTimer <= 0) {
      e.dir = maybeAim(e);
      shoot(e);
      e.shootTimer = rand(0.9, 2.4);
    }
  }
  enemies = enemies.filter(e => !e.dead);
}

function updateBullets(dt) {
  for (const b of bullets) {
    if (b.dead) continue;
    const d = DV[b.dir];
    b.x += d[0] * b.speed * dt;
    b.y += d[1] * b.speed * dt;

    if (b.x < -12 || b.y < -12 || b.x > W + 12 || b.y > H + 12) { b.dead = true; continue; }

    // Tile collision (checked at bullet centre).
    const cc = Math.floor((b.x + BULLET / 2) / CELL);
    const rr = Math.floor((b.y + BULLET / 2) / CELL);
    if (cc >= 0 && rr >= 0 && cc < GRID_W && rr < GRID_H) {
      const t = grid[rr][cc];
      if (t === TILE.BRICK) {
        grid[rr][cc] = TILE.EMPTY;
        b.dead = true;
        Sound.hit();
        continue;
      }
      if (t === TILE.STEEL) {
        b.dead = true;
        Sound.hit();
        continue;
      }
      // Water: bullets pass over it.
    }

    if (rectOverlap(b.x, b.y, BULLET, BULLET, BASE_RECT.x, BASE_RECT.y, BASE_RECT.w, BASE_RECT.h)) {
      b.dead = true;
      destroyBase();
      continue;
    }

    if (b.fromPlayer) {
      for (const e of enemies) {
        if (e.dead || e.spawning) continue;
        if (rectOverlap(b.x, b.y, BULLET, BULLET, e.x, e.y, e.w, e.h)) {
          b.dead = true;
          killEnemy(e);
          break;
        }
      }
    } else {
      if (!player.dead && player.shield <= 0 &&
          rectOverlap(b.x, b.y, BULLET, BULLET, player.x, player.y, player.w, player.h)) {
        b.dead = true;
        killPlayer();
        continue;
      }
    }

    // Bullet vs bullet (opposing bullets cancel each other).
    for (const o of bullets) {
      if (o === b || o.dead || o.fromPlayer === b.fromPlayer) continue;
      if (rectOverlap(b.x, b.y, BULLET, BULLET, o.x, o.y, BULLET, BULLET)) {
        b.dead = true;
        o.dead = true;
        break;
      }
    }
  }
  bullets = bullets.filter(b => !b.dead);
}

function updatePowerups(dt) {
  for (const p of powerups) {
    if (p.dead) continue;
    p.ttl -= dt;
    if (p.ttl <= 0) { p.dead = true; continue; }
    if (!player.dead && rectOverlap(player.x, player.y, player.w, player.h, p.x, p.y, p.w, p.h)) {
      p.dead = true;
      applyPowerUp(p);
    }
  }
  powerups = powerups.filter(p => !p.dead);
}

function updateEffects(dt) {
  for (const e of effects) e.age += dt;
  effects = effects.filter(e => e.age < e.ttl);
}

function aliveEnemies() {
  return enemies.filter(e => !e.dead).length;
}

function checkLevelClear() {
  if (enemiesToSpawn <= 0 && aliveEnemies() === 0) {
    score += 500;
    mode = 'levelclear';
    clearTimer = 2.0;
    Sound.level();
    syncOverlay();
    updateHUD();
  }
}

function update(dt) {
  if (mode === 'playing') {
    updatePlayer(dt);
    updateEnemies(dt);
    updateBullets(dt);
    updatePowerups(dt);
    updateEffects(dt);
    if (freezeTimer > 0) freezeTimer -= dt;
    trySpawn(dt);
    checkLevelClear();

    if (player.dead && respawnTimer > 0) {
      respawnTimer -= dt;
      if (respawnTimer <= 0) respawnPlayer();
    }
  } else if (mode === 'levelclear' || mode === 'gameover') {
    updateEffects(dt);
    clearTimer -= dt;
    if (clearTimer <= 0) {
      if (mode === 'levelclear') {
        level++;
        loadLevel();
        mode = 'playing';
        syncOverlay();
      } else {
        mode = 'title';
        syncOverlay();
      }
    }
  } else if (mode === 'paused') {
    // frozen, but keep effects subtle
  }
}

/* ---------- Drawing ---------- */
function drawGridLines() {
  ctx.strokeStyle = 'rgba(255,255,255,0.03)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let c = 1; c < GRID_W; c++) {
    ctx.moveTo(c * CELL, 0);
    ctx.lineTo(c * CELL, H);
  }
  for (let r = 1; r < GRID_H; r++) {
    ctx.moveTo(0, r * CELL);
    ctx.lineTo(W, r * CELL);
  }
  ctx.stroke();
}

function drawBrick(x, y) {
  ctx.fillStyle = '#a4442a';
  ctx.fillRect(x, y, CELL, CELL);
  ctx.fillStyle = '#c25634';
  ctx.fillRect(x, y, CELL, 2);
  ctx.fillRect(x, y, 2, CELL);
  ctx.strokeStyle = '#6f2a16';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x, y + CELL / 2);
  ctx.lineTo(x + CELL, y + CELL / 2);
  ctx.moveTo(x + CELL / 2, y);
  ctx.lineTo(x + CELL / 2, y + CELL / 2);
  ctx.moveTo(x + CELL / 4, y + CELL / 2);
  ctx.lineTo(x + CELL / 4, y + CELL);
  ctx.moveTo(x + CELL * 3 / 4, y + CELL / 2);
  ctx.lineTo(x + CELL * 3 / 4, y + CELL);
  ctx.stroke();
}

function drawSteel(x, y) {
  ctx.fillStyle = '#8b94a3';
  ctx.fillRect(x, y, CELL, CELL);
  ctx.fillStyle = '#c2cad4';
  ctx.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
  ctx.fillStyle = '#6d7583';
  ctx.fillRect(x + 8, y + 8, CELL - 16, CELL - 16);
}

function drawWater(x, y, r, c) {
  const t = performance.now() / 1000;
  ctx.fillStyle = '#2f6fb8';
  ctx.fillRect(x, y, CELL, CELL);
  ctx.fillStyle = '#4f92d0';
  const up = Math.sin(t * 2.2 + (r + c) * 0.7) > 0;
  if (up) ctx.fillRect(x + 2, y + 5, CELL - 4, 4);
  else ctx.fillRect(x + 2, y + 15, CELL - 4, 4);
}

function drawTiles() {
  for (let r = 0; r < GRID_H; r++) {
    for (let c = 0; c < GRID_W; c++) {
      const t = grid[r][c];
      const x = c * CELL, y = r * CELL;
      if (t === TILE.BRICK) drawBrick(x, y);
      else if (t === TILE.STEEL) drawSteel(x, y);
      else if (t === TILE.WATER) drawWater(x, y, r, c);
    }
  }
}

function drawGrassOverlay() {
  ctx.fillStyle = 'rgba(58, 150, 72, 0.55)';
  for (let r = 0; r < GRID_H; r++) {
    for (let c = 0; c < GRID_W; c++) {
      if (grid[r][c] === TILE.GRASS) ctx.fillRect(c * CELL, r * CELL, CELL, CELL);
    }
  }
}

function drawBase() {
  const x = BASE_RECT.x, y = BASE_RECT.y;
  if (baseDestroyed) {
    ctx.fillStyle = '#352b25';
    ctx.fillRect(x, y, CELL, CELL);
    ctx.fillStyle = '#6b5a4e';
    ctx.fillRect(x + 4, y + 4, CELL - 8, CELL - 8);
    ctx.fillStyle = '#2a231f';
    ctx.fillRect(x + 8, y + 8, CELL - 16, CELL - 16);
    return;
  }
  ctx.fillStyle = '#3a3f47';
  ctx.fillRect(x + 2, y + 2, CELL - 4, CELL - 4);
  ctx.fillStyle = '#c9a13b';
  ctx.fillRect(x + CELL / 2 - 1, y + 5, 2, CELL - 10);
  ctx.fillStyle = '#e74c3c';
  ctx.beginPath();
  ctx.moveTo(x + CELL / 2 + 1, y + 5);
  ctx.lineTo(x + CELL - 4, y + 9);
  ctx.lineTo(x + CELL / 2 + 1, y + 13);
  ctx.closePath();
  ctx.fill();
}

function drawTank(t, color, alpha) {
  ctx.save();
  ctx.globalAlpha = alpha == null ? 1 : alpha;
  ctx.translate(t.x + t.w / 2, t.y + t.h / 2);
  ctx.rotate(DIR_ANGLE[t.dir]);
  const w = t.w, h = t.h;

  // Tracks
  ctx.fillStyle = '#23272e';
  ctx.fillRect(-w / 2, -h / 2, w, h);
  ctx.fillStyle = '#343b46';
  ctx.fillRect(-w / 2, -h / 2, 4, h);
  ctx.fillRect(w / 2 - 4, -h / 2, 4, h);

  // Hull
  ctx.fillStyle = color;
  ctx.fillRect(-w / 2 + 4, -h / 2 + 4, w - 8, h - 8);
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(-w / 2 + 5, -h / 2 + 5, w - 12, 3);

  // Turret
  ctx.fillStyle = '#1b1f26';
  ctx.beginPath();
  ctx.arc(0, 0, 4.5, 0, Math.PI * 2);
  ctx.fill();

  // Barrel
  ctx.fillStyle = '#1b1f26';
  ctx.fillRect(-2, -h / 2 - 6, 4, 8);

  ctx.restore();
}

function drawTanks() {
  for (const e of enemies) {
    if (e.dead) continue;
    if (e.spawning) {
      drawTank(e, e.color, 0.35 + 0.45 * Math.sin(performance.now() / 70));
    } else {
      drawTank(e, e.color, 1);
    }
  }

  if (!player.dead) {
    drawTank(player, '#f2c14e', 1);
    if (player.shield > 0) {
      ctx.strokeStyle = 'rgba(120,220,255,' + (0.5 + 0.4 * Math.sin(performance.now() / 90)) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x + TANK / 2, player.y + TANK / 2, TANK / 2 + 4, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

function drawBullets() {
  for (const b of bullets) {
    ctx.fillStyle = b.fromPlayer ? '#f7e463' : '#ff7b6b';
    ctx.fillRect(b.x, b.y, BULLET, BULLET);
  }
}

const POW_META = [
  { color: '#f2c14e', glyph: '★' },
  { color: '#58c2f0', glyph: 'S' },
  { color: '#57d98a', glyph: '+1' },
  { color: '#f08a4e', glyph: 'B' },
  { color: '#9bd0ff', glyph: 'F' },
];

function drawPowerups() {
  for (const p of powerups) {
    if (Math.sin(performance.now() / 120) < -0.35) continue; // blink
    const m = POW_META[p.type];
    const x = p.x, y = p.y, s = p.w;
    ctx.fillStyle = '#0c0f14';
    ctx.fillRect(x, y, s, s);
    ctx.strokeStyle = m.color;
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, s, s);
    ctx.fillStyle = m.color;
    ctx.font = 'bold 12px "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(m.glyph, x + s / 2, y + s / 2 + 1);
  }
}

function drawEffects() {
  for (const e of effects) {
    const p = e.age / e.ttl;
    const r = e.r + p * 26;
    ctx.globalAlpha = 1 - p;
    ctx.strokeStyle = '#ffd27a';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(e.x, e.y, r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#ff6b3d';
    ctx.beginPath();
    ctx.arc(e.x, e.y, Math.max(1, r * 0.4), 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;
  }
}

function draw() {
  ctx.clearRect(0, 0, W, H);
  ctx.fillStyle = '#10151c';
  ctx.fillRect(0, 0, W, H);
  drawGridLines();
  drawTiles();
  drawBase();
  drawTanks();
  drawBullets();
  drawGrassOverlay();
  drawPowerups();
  drawEffects();
}

/* ---------- HUD & overlay ---------- */
function updateHUD() {
  elScore.textContent = score;
  elLevel.textContent = level;
  elEnemies.textContent = enemiesToSpawn + aliveEnemies();
  elLives.textContent = Math.max(0, lives);
}

function syncOverlay() {
  if (mode === 'title') {
    overlay.classList.add('show');
    overlayTitle.textContent = '坦克大战 TANK BATTLE';
    overlaySub.innerHTML = '守护基地，消灭所有敌军<br>Press <b>Enter</b> to Start';
  } else if (mode === 'paused') {
    overlay.classList.add('show');
    overlayTitle.textContent = '已暂停 PAUSED';
    overlaySub.innerHTML = 'Press <b>P</b> to Resume';
  } else if (mode === 'gameover') {
    overlay.classList.add('show');
    overlayTitle.textContent = '游戏结束 GAME OVER';
    overlaySub.innerHTML = '最终得分 Score: ' + score + '<br>Press <b>Enter</b> to Restart';
  } else if (mode === 'levelclear') {
    overlay.classList.add('show');
    overlayTitle.textContent = '关卡完成 LEVEL CLEAR!';
    overlaySub.innerHTML = '当前得分 Score: ' + score;
  } else {
    overlay.classList.remove('show');
  }
}

/* ---------- Pause / mute ---------- */
function togglePause() {
  if (mode === 'playing') {
    mode = 'paused';
  } else if (mode === 'paused') {
    mode = 'playing';
  }
  syncOverlay();
}

function toggleMute() {
  const on = Sound.toggle();
  btnSound.textContent = on ? '🔊' : '🔇';
  btnSound.classList.toggle('muted', !on);
}

/* ---------- Input ---------- */
window.addEventListener('keydown', (e) => {
  const k = e.key;
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(k)) e.preventDefault();

  if (k === 'ArrowUp' || k === 'w' || k === 'W') { keys.up = true; player.dir = UP; }
  else if (k === 'ArrowDown' || k === 's' || k === 'S') { keys.down = true; player.dir = DOWN; }
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') { keys.left = true; player.dir = LEFT; }
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') { keys.right = true; player.dir = RIGHT; }
  else if (k === ' ') { keys.fire = true; }
  else if (k === 'p' || k === 'P') { togglePause(); }
  else if (k === 'm' || k === 'M') { toggleMute(); }
  else if (k === 'Enter') {
    if (mode === 'title' || mode === 'gameover') startGame();
    else if (mode === 'paused') togglePause();
  }
});

window.addEventListener('keyup', (e) => {
  const k = e.key;
  if (k === 'ArrowUp' || k === 'w' || k === 'W') keys.up = false;
  else if (k === 'ArrowDown' || k === 's' || k === 'S') keys.down = false;
  else if (k === 'ArrowLeft' || k === 'a' || k === 'A') keys.left = false;
  else if (k === 'ArrowRight' || k === 'd' || k === 'D') keys.right = false;
  else if (k === ' ') keys.fire = false;
});

btnSound.addEventListener('click', toggleMute);
btnPause.addEventListener('click', togglePause);
btnRestart.addEventListener('click', () => {
  if (mode === 'title' || mode === 'playing' || mode === 'paused' || mode === 'gameover') {
    startGame();
  }
});

/* ---------- Main loop ---------- */
grid = buildGrid(1);
syncOverlay();
updateHUD();

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  update(dt);
  draw();
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
