// Bin Boss: retro bin-lorry arcade demo.
// Logical resolution 320x256: a 16px HUD strip on top of a 320x240 map.
(() => {
'use strict';

// ---------------------------------------------------------------- constants
const W = 320, H = 256, HUD_H = 16, MAP_H = 240;
const LORRY_SPEED = 24;   // px/s
const WORKER_SPEED = 20;  // px/s, slightly slower than the lorry
const PICKUP_TIME = 0.35, EMPTY_TIME = 0.9, PUTDOWN_TIME = 0.35;
const READY_TIME = 1.5;
const DOCK_BACK = 17;     // distance behind the lorry centre where crew get on/off
const STEP = 1 / 60;

const C = {
  grass: '#4a9c3a', grassDark: '#3b8030', grassLight: '#62b34c', shadow: '#2f6b25',
  pave: '#bdbdbd', paveLine: '#a3a3a3', kerb: '#7a7a7a', road: '#4b4b52', dash: '#f2f2f2',
  path: '#d9c79a', door: '#6b3b1f', brick: '#8d3b2a',
  treeDark: '#1f5c24', tree: '#2e7d32', treeLight: '#4caf50', water: '#3f7fd9', waterLight: '#7fb2ff',
  hud: '#111', white: '#f4f4f4', grey: '#8a8f98', orange: '#ff9800', yellow: '#ffd54f',
  green: '#66d266', red: '#ff5a4e', black: '#111',
};
const CREW_COLOURS = ['#e53935', '#1e88e5', '#fdd835', '#b04fd6'];
const ROOFS = [
  { light: '#b5533c', mid: '#97412d', dark: '#6e2d1f' },
  { light: '#6f7b8a', mid: '#5a6574', dark: '#3d4550' },
  { light: '#c97b3c', mid: '#a9622c', dark: '#7a441d' },
  { light: '#7d5a44', mid: '#664836', dark: '#463024' },
];

// ---------------------------------------------------------------- path (U-shaped street)
// Enters at bottom-left, up, across the top, down and out at bottom-right.
const path = buildPath([[64, 256], [64, 56], [256, 56], [256, 280]]);
// Where the lorry waits on the way out if any crew are still outside.
const HOLD_S = path.segs[2].start + (212 - 56);

function buildPath(pts) {
  const segs = [];
  let total = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    segs.push({ ax, ay, dx: (bx - ax) / len, dy: (by - ay) / len, len, start: total });
    total += len;
  }
  return {
    segs, total,
    // Position and heading at distance s along the path (extrapolates past both ends).
    pointAt(s) {
      let seg = segs[0];
      if (s > 0) {
        seg = segs[segs.length - 1];
        for (const g of segs) if (s < g.start + g.len) { seg = g; break; }
      }
      const t = s - seg.start;
      return { x: seg.ax + seg.dx * t, y: seg.ay + seg.dy * t, dx: seg.dx, dy: seg.dy };
    },
  };
}

// ---------------------------------------------------------------- map layout
function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// Each house faces the road; its bin waits on the pavement in front of it.
const houses = (() => {
  const r = rng(7);
  const list = [];
  const add = (x, y, w, h, face, bx, by) =>
    list.push({ x, y, w, h, face, roof: ROOFS[Math.floor(r() * ROOFS.length)],
                bin: r() < 0.8 ? { x: bx, y: by } : null });
  for (let i = 0; i < 5; i++) {
    const y = 84 + 32 * i;
    add(6, y, 30, 26, 'right', 44, y + 13);     // left street, outer side
    add(284, y, 30, 26, 'left', 276, y + 13);   // right street, outer side
  }
  for (let i = 0; i < 4; i++) {
    const y = 116 + 32 * i;
    add(92, y, 28, 26, 'left', 84, y + 13);     // left street, inner side
    add(200, y, 28, 26, 'right', 236, y + 13);  // right street, inner side
  }
  for (let i = 0; i < 7; i++) {
    const x = 44 + 34 * i;
    add(x, 4, 28, 26, 'down', x + 14, 36);      // top street, outer side
  }
  for (const x of [92, 128, 164, 200]) add(x, 84, 28, 24, 'up', x + 14, 76); // top street, inner
  return list;
})();

// ---------------------------------------------------------------- bitmap font (3x5)
const FONT = {};
(() => {
  const g = {
    A: '010 101 111 101 101', B: '110 101 110 101 110', C: '011 100 100 100 011',
    D: '110 101 101 101 110', E: '111 100 110 100 111', F: '111 100 110 100 100',
    G: '011 100 101 101 011', H: '101 101 111 101 101', I: '111 010 010 010 111',
    J: '001 001 001 101 010', K: '101 101 110 101 101', L: '100 100 100 100 111',
    M: '10001 11011 10101 10001 10001', N: '1001 1101 1011 1001 1001', O: '010 101 101 101 010',
    P: '110 101 110 100 100', Q: '010 101 101 110 011', R: '110 101 110 101 101',
    S: '011 100 010 001 110', T: '111 010 010 010 010', U: '101 101 101 101 111',
    V: '101 101 101 101 010', W: '10001 10001 10101 11011 10001', X: '101 101 010 101 101',
    Y: '101 101 010 010 010', Z: '111 001 010 100 111',
    0: '111 101 101 101 111', 1: '010 110 010 010 111', 2: '110 001 010 100 111',
    3: '110 001 010 001 110', 4: '101 101 111 001 001', 5: '111 100 110 001 110',
    6: '011 100 111 101 111', 7: '111 001 010 010 010', 8: '111 101 111 101 111',
    9: '111 101 111 001 110',
    ':': '000 010 000 010 000', '/': '001 001 010 100 100', '.': '000 000 000 000 010',
    '!': '010 010 010 000 010', '-': '000 000 111 000 000', '?': '110 001 010 000 010',
    ',': '000 000 000 010 100', '(': '010 100 100 100 010', ')': '010 001 001 001 010',
    '+': '000 010 111 010 000', "'": '010 010 000 000 000', ' ': '000 000 000 000 000',
  };
  for (const k in g) FONT[k] = g[k].split(' ');
})();

const glyphOf = ch => FONT[ch] || FONT['?'];

function textWidth(str, scale = 1) {
  let w = 0;
  for (const ch of String(str).toUpperCase()) w += glyphOf(ch)[0].length + 1;
  return Math.max(0, w - 1) * scale;
}

function drawText(ctx, str, x, y, colour, scale = 1, shadow = null) {
  if (shadow) drawText(ctx, str, x + scale, y + scale, shadow, scale);
  ctx.fillStyle = colour;
  str = String(str).toUpperCase();
  let cx = 0;
  for (const ch of str) {
    const glyph = glyphOf(ch);
    for (let r = 0; r < 5; r++)
      for (let c = 0; c < glyph[r].length; c++)
        if (glyph[r][c] === '1') ctx.fillRect(x + (cx + c) * scale, y + r * scale, scale, scale);
    cx += glyph[0].length + 1;
  }
}

function centreText(ctx, str, cy, colour, scale = 1, shadow = null) {
  drawText(ctx, str, Math.round((W - textWidth(str, scale)) / 2), cy, colour, scale, shadow);
}

// ---------------------------------------------------------------- sprites
const BIN_FULL = ['.wr.y.', 'KLLLLK', '.BBBB.', '.BhBB.', '.BhBB.', '.BBBB.', '.K..K.'];
const BIN_EMPTY = ['......', 'KLLLLK', '.BBBB.', '.BhBB.', '.BhBB.', '.BBBB.', '.K..K.'];
const BIN_PAL = { K: '#111', L: '#2b2f36', B: '#4b5563', h: '#6b7280', w: '#eee', r: '#c0392b', y: '#e0c040' };

const WORKER_A = ['.HHH.', '.SSS.', 'OOOOO', 'SYYYS', '.OOO.', '.D.D.', '.K.K.'];
const WORKER_B = ['.HHH.', '.SSS.', 'OOOOO', 'SYYYS', '.OOO.', 'D...D', 'K...K'];

function drawSprite(ctx, rows, x, y, pal) {
  for (let r = 0; r < rows.length; r++)
    for (let c = 0; c < rows[r].length; c++) {
      const ch = rows[r][c];
      if (ch === '.') continue;
      ctx.fillStyle = pal[ch];
      ctx.fillRect(x + c, y + r, 1, 1);
    }
}

function rect(ctx, x, y, w, h, colour) { ctx.fillStyle = colour; ctx.fillRect(x, y, w, h); }

// ---------------------------------------------------------------- static background
function renderBackground() {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = MAP_H;
  const g = cv.getContext('2d');
  const r = rng(42);

  rect(g, 0, 0, W, MAP_H, C.grass);
  for (let i = 0; i < 700; i++)
    rect(g, Math.floor(r() * W), Math.floor(r() * MAP_H), 1, 1, r() < 0.6 ? C.grassDark : C.grassLight);

  // pavements, with a paving grid
  const paves = [[40, 32, 48, 208], [40, 32, 240, 48], [232, 32, 48, 208]];
  for (const [x, y, w, h] of paves) rect(g, x, y, w, h, C.pave);
  for (const [x, y, w, h] of paves) {
    for (let px = x; px < x + w; px += 8) rect(g, px, y, 1, h, C.paveLine);
    for (let py = y; py < y + h; py += 8) rect(g, x, py, w, 1, C.paveLine);
  }

  // kerbs then roads
  rect(g, 47, 39, 34, 201, C.kerb); rect(g, 47, 39, 226, 34, C.kerb); rect(g, 239, 39, 34, 201, C.kerb);
  rect(g, 48, 40, 32, 200, C.road); rect(g, 48, 40, 224, 32, C.road); rect(g, 240, 40, 32, 200, C.road);

  // centre-line dashes (none in the corner squares)
  for (let y = 76; y < 200; y += 8) { rect(g, 63, y, 2, 4, C.dash); rect(g, 255, y, 2, 4, C.dash); }
  for (let x = 84; x < 236; x += 8) rect(g, x, 55, 4, 2, C.dash);

  // road markings at the entrance and exit
  drawText(g, 'IN', 61, 226, C.dash);
  drawText(g, 'OUT', 251, 226, C.dash);
  rect(g, 63, 210, 2, 8, C.dash);                                          // up arrow (in)
  for (let i = 0; i < 3; i++) rect(g, 63 - i, 208 + i, 2 + 2 * i, 1, C.dash);
  rect(g, 255, 208, 2, 8, C.dash);                                         // down arrow (out)
  for (let i = 0; i < 3; i++) rect(g, 255 - i, 218 - i, 2 + 2 * i, 1, C.dash);

  // park in the middle of the U
  rect(g, 143, 151, 34, 22, C.treeDark);
  rect(g, 144, 152, 32, 20, C.water);
  rect(g, 148, 156, 8, 1, C.waterLight); rect(g, 162, 164, 10, 1, C.waterLight);
  const trees = [[134, 124], [186, 122], [132, 196], [190, 202], [160, 224], [136, 226],
                 [184, 228], [20, 52], [300, 58], [22, 70], [160, 126]];
  for (const [x, y] of trees) drawTree(g, x, y);

  for (const h of houses) drawHouse(g, h);
  return cv;
}

function drawTree(g, x, y) {
  rect(g, x - 3, y - 2, 8, 8, C.shadow);
  rect(g, x - 4, y - 3, 8, 6, C.treeDark); rect(g, x - 3, y - 4, 6, 8, C.treeDark);
  rect(g, x - 3, y - 3, 6, 6, C.tree);
  rect(g, x - 2, y - 2, 2, 2, C.treeLight);
}

function drawHouse(g, h) {
  const { x, y, w, h: hh, face, roof } = h;
  // garden path from the front door to the pavement
  const pw = 4;
  if (face === 'right') rect(g, x + w, y + hh / 2 - pw / 2, 6, pw, C.path);
  if (face === 'left') rect(g, x - 6, y + hh / 2 - pw / 2, 6, pw, C.path);
  if (face === 'down') rect(g, x + w / 2 - pw / 2, y + hh, pw, 4, C.path);
  if (face === 'up') rect(g, x + w / 2 - pw / 2, y - 6, pw, 6, C.path);

  rect(g, x + 2, y + 2, w, hh, C.shadow);
  rect(g, x, y, w, hh, roof.dark);
  rect(g, x + 1, y + 1, w - 2, hh - 2, roof.light);
  if (w >= hh) {               // ridge runs left-right, far side in shade
    const mid = y + Math.floor(hh / 2);
    rect(g, x + 1, mid, w - 2, y + hh - 1 - mid, roof.mid);
    rect(g, x + 1, mid, w - 2, 1, roof.dark);
  } else {
    const mid = x + Math.floor(w / 2);
    rect(g, mid, y + 1, x + w - 1 - mid, hh - 2, roof.mid);
    rect(g, mid, y + 1, 1, hh - 2, roof.dark);
  }
  // roof tile rows
  for (let ty = y + 4; ty < y + hh - 2; ty += 4) rect(g, x + 1, ty, w - 2, 1, roof.mid);
  if (w >= hh) rect(g, x + 1, y + Math.floor(hh / 2), w - 2, 1, roof.dark);
  // chimney
  rect(g, x + 4, y + 3, 4, 4, C.brick); rect(g, x + 5, y + 4, 2, 2, '#222');
  // front door on the road side
  if (face === 'right') rect(g, x + w - 1, y + hh / 2 - 2, 1, 4, C.door);
  if (face === 'left') rect(g, x, y + hh / 2 - 2, 1, 4, C.door);
  if (face === 'down') rect(g, x + w / 2 - 2, y + hh - 1, 4, 1, C.door);
  if (face === 'up') rect(g, x + w / 2 - 2, y, 4, 1, C.door);
}

// ---------------------------------------------------------------- game state
const keys = { space: false };
let G = null;
let hiScore = 0;

function freshState(mode) {
  return {
    mode,                     // 'title' | 'play' | 'over'
    t: 0,
    ready: READY_TIME,
    lorry: { s: 0, stopped: true },
    workers: [0, 1, 2, 3].map(id => ({
      id, state: 'aboard', x: 0, y: 0, bin: null, timer: 0, progress: 0,
      atDock: false, moving: false, face: 1,
    })),
    bins: houses.filter(h => h.bin).map(h => ({
      x: h.bin.x, y: h.bin.y, full: true, claimedBy: null, carried: false,
    })),
    emptied: 0,
    msg: '', msgT: 0,
    result: null,
  };
}

function newGame() { G = freshState('play'); }

function flash(msg) { G.msg = msg; G.msgT = 1.6; }

function isStopped() { return G.lorry.stopped || keys.space; }

// Crew get on and off at the back of the lorry; each has a slightly different spot.
function dockPoint(id) {
  const p = path.pointAt(G.lorry.s - DOCK_BACK);
  const off = (id - 1.5) * 3;
  return { x: p.x - p.dy * off, y: p.y + p.dx * off };
}

// Send worker `id` for the nearest full bin that no other worker is already after.
function dispatch(id) {
  if (!G || G.mode !== 'play') return false;
  const w = G.workers[id];
  if (!isStopped()) { flash('STOP THE LORRY FIRST! HOLD SPACE'); sfx('err'); return false; }
  if (w.state !== 'aboard') { flash(`WORKER ${id + 1} IS BUSY`); sfx('err'); return false; }
  const d = dockPoint(id);
  let best = null, bestD = Infinity;
  for (const b of G.bins) {
    if (!b.full || b.claimedBy) continue;
    const dd = Math.hypot(b.x - d.x, b.y - d.y);
    if (dd < bestD) { bestD = dd; best = b; }
  }
  if (!best) { flash('NO FULL BINS LEFT'); sfx('err'); return false; }
  best.claimedBy = w;
  Object.assign(w, { bin: best, x: d.x, y: d.y, state: 'toBin', progress: 0, atDock: false });
  sfx('go');
  return true;
}

function moveTo(w, tx, ty, dt) {
  const dx = tx - w.x, dy = ty - w.y, d = Math.hypot(dx, dy), step = WORKER_SPEED * dt;
  if (Math.abs(dx) > 0.2) w.face = dx < 0 ? -1 : 1;
  if (d <= step) { w.x = tx; w.y = ty; w.moving = d > 0.05; return true; }
  w.x += (dx / d) * step; w.y += (dy / d) * step; w.moving = true;
  return false;
}

function updateWorker(w, dt) {
  const stopped = G.lorry.stopped;
  switch (w.state) {
    case 'aboard': return;
    case 'toBin':                       // step 1: walk to the bin...
      if (moveTo(w, w.bin.x, w.bin.y, dt)) { w.state = 'pickup'; w.timer = PICKUP_TIME; }
      break;
    case 'pickup':                      // ...and pick it up
      w.moving = false;
      if ((w.timer -= dt) <= 0) { w.bin.carried = true; w.state = 'toLorry'; w.progress = 0; }
      break;
    case 'toLorry': {                   // step 2: take it to the lorry and empty it (lorry must be stopped)
      const d = dockPoint(w.id);
      w.atDock = moveTo(w, d.x, d.y, dt);
      if (w.atDock && stopped && (w.progress += dt) >= EMPTY_TIME) {
        w.bin.full = false;
        G.emptied++;
        w.state = 'returnBin';
        w.atDock = false;
        sfx('empty');
      }
      break;
    }
    case 'returnBin':                   // step 3: put the bin back where it was
      if (moveTo(w, w.bin.x, w.bin.y, dt)) { w.state = 'putdown'; w.timer = PUTDOWN_TIME; }
      break;
    case 'putdown':
      w.moving = false;
      if ((w.timer -= dt) <= 0) {
        w.bin.carried = false;
        w.bin.claimedBy = null;
        w.bin = null;
        w.state = 'toHome';
      }
      break;
    case 'toHome': {                    // step 4: back on board (lorry must be stopped)
      const d = dockPoint(w.id);
      w.atDock = moveTo(w, d.x, d.y, dt);
      if (w.atDock && stopped) { w.state = 'aboard'; w.atDock = false; w.moving = false; sfx('board'); }
      break;
    }
  }
}

function update(dt) {
  if (!G || G.mode !== 'play') return;
  G.t += dt;
  if (G.msgT > 0) G.msgT -= dt;

  const L = G.lorry;
  const allAboard = G.workers.every(w => w.state === 'aboard');
  if (G.ready > 0) {
    G.ready -= dt;
    L.stopped = true;
  } else {
    // The lorry waits at the exit for any crew still outside.
    const hold = !allAboard && L.s >= HOLD_S;
    L.stopped = keys.space || hold;
    if (!L.stopped) {
      let ns = L.s + LORRY_SPEED * dt;
      if (!allAboard && L.s < HOLD_S) ns = Math.min(ns, HOLD_S);
      L.s = ns;
    }
  }

  for (const w of G.workers) updateWorker(w, dt);

  if (L.s >= path.total) endGame();
}

function endGame() {
  const total = G.bins.length;
  const pct = G.emptied / total;
  const rating = pct === 1 ? 'BIN BOSS!' : pct >= 0.75 ? 'TOP TIPPER' : pct >= 0.5 ? 'NOT RUBBISH' : 'WASTED';
  const isBest = G.emptied > hiScore;
  hiScore = Math.max(hiScore, G.emptied);
  G.result = { total, emptied: G.emptied, missed: total - G.emptied, time: G.t, rating, isBest };
  G.mode = 'over';
  sfx('end');
}

// ---------------------------------------------------------------- sound
let actx = null, muted = false;
const SFX = {
  go: [[660, 0.05], [880, 0.06]],
  err: [[150, 0.14]],
  empty: [[330, 0.05], [247, 0.05], [165, 0.12]],
  board: [[523, 0.05], [784, 0.08]],
  end: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.25]],
};
function sfx(kind) {
  if (muted || window.BINBOSS_TEST) return;
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    let t = actx.currentTime;
    for (const [f, d] of SFX[kind]) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(0.05, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + d);
      o.connect(g).connect(actx.destination);
      o.start(t); o.stop(t + d);
      t += d;
    }
  } catch (e) { /* audio unavailable */ }
}

// ---------------------------------------------------------------- rendering
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
ctx.imageSmoothingEnabled = false;
const background = renderBackground();

function render() {
  ctx.save();
  ctx.translate(0, HUD_H);
  ctx.drawImage(background, 0, 0);
  if (G) {
    drawBins();
    drawLorry();
    drawWorkers();
  }
  ctx.restore();
  drawHud();
  if (G.mode === 'title') drawTitle();
  if (G.mode === 'over') drawResults();
  if (G.mode === 'play' && G.ready > 0) drawBanner('READY!', C.yellow);
  if (G.mode === 'play' && G.msgT > 0) drawMessage(G.msg);
}

function drawBins() {
  for (const b of G.bins) {
    if (b.carried) continue;
    drawSprite(ctx, b.full ? BIN_FULL : BIN_EMPTY, Math.round(b.x) - 3, Math.round(b.y) - 4, BIN_PAL);
    // marker showing which worker is heading for this bin
    if (b.claimedBy && b.claimedBy.state === 'toBin') {
      const bob = Math.floor(G.t * 4) % 2;
      drawText(ctx, String(b.claimedBy.id + 1), Math.round(b.x) - 1, Math.round(b.y) - 11 - bob,
               CREW_COLOURS[b.claimedBy.id], 1, C.black);
    }
  }
}

function drawLorry() {
  const p = path.pointAt(G.lorry.s);
  ctx.save();
  ctx.translate(Math.round(p.x), Math.round(p.y));
  ctx.rotate(Math.atan2(p.dy, p.dx));
  // drawn facing +x, 26 long and 14 wide
  rect(ctx, -10, -8, 4, 16, '#111'); rect(ctx, 8, -8, 3, 16, '#111');    // wheels
  rect(ctx, -13, -7, 18, 14, '#1d5e20');                                  // body outline
  rect(ctx, -12, -6, 16, 12, '#3a9d3a');                                  // body
  for (let i = -10; i < 4; i += 3) rect(ctx, i, -6, 1, 12, '#2f8a2f');    // ribs
  rect(ctx, -12, -2, 16, 1, '#ffd54f');                                   // stripe
  rect(ctx, -13, -6, 3, 12, '#555'); rect(ctx, -13, -5, 2, 10, '#333');   // rear hopper
  rect(ctx, 5, -6, 1, 12, '#222');                                        // gap
  rect(ctx, 6, -6, 7, 12, '#e8e8e8'); rect(ctx, 6, -6, 7, 1, '#bbb');     // cab
  rect(ctx, 10, -5, 2, 10, '#7fc8ff');                                    // windscreen
  const flashOn = G.lorry.stopped && G.mode === 'play' && Math.floor(G.t * 4) % 2 === 0;
  rect(ctx, 7, -1, 2, 2, flashOn ? '#ffb300' : '#8a5a00');                // beacon
  ctx.restore();
}

function drawWorkers() {
  const L = G.lorry;
  for (const w of G.workers) {
    if (w.state === 'aboard') continue;
    const x = Math.round(w.x), y = Math.round(w.y);
    const frame = w.moving && Math.floor(G.t * 8) % 2 ? WORKER_B : WORKER_A;
    const pal = { H: CREW_COLOURS[w.id], S: '#f1c27d', O: '#ff8f00', Y: '#fff59d', D: '#263238', K: '#111' };
    const tipping = w.state === 'toLorry' && w.atDock && L.stopped;
    if (w.bin && w.bin.carried && !tipping)
      drawSprite(ctx, w.bin.full ? BIN_FULL : BIN_EMPTY, x + (w.face > 0 ? -7 : 2), y - 7, BIN_PAL);
    drawSprite(ctx, frame, x - 2, y - 6, pal);
    if (tipping) {
      const shake = Math.floor(G.t * 16) % 2;
      drawSprite(ctx, BIN_FULL, x - 3 + shake, y - 14, BIN_PAL);
      rect(ctx, x - 6, y - 18, 12, 3, C.black);
      rect(ctx, x - 5, y - 17, Math.round(10 * Math.min(1, w.progress / EMPTY_TIME)), 1, C.orange);
    } else {
      drawText(ctx, String(w.id + 1), x - 1, y - 13, CREW_COLOURS[w.id], 1, C.black);
    }
  }
}

const STATUS = {
  aboard: ['ON BOARD', C.green], toBin: ['FETCH', C.white], pickup: ['FETCH', C.white],
  toLorry: ['TIP', C.orange], returnBin: ['RETURN', C.white], putdown: ['RETURN', C.white],
  toHome: ['BACK', C.orange],
};

function drawHud() {
  rect(ctx, 0, 0, W, HUD_H, C.hud);
  rect(ctx, 0, HUD_H - 1, W, 1, '#333');
  const total = G.bins.length;
  drawText(ctx, `BINS ${String(G.emptied).padStart(2, '0')}/${total}`, 4, 2, C.white);
  const secs = Math.floor(G.t);
  drawText(ctx, `TIME ${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`, 64, 2, C.white);
  drawText(ctx, `BEST ${String(hiScore).padStart(2, '0')}`, 124, 2, C.grey);
  if (G.mode === 'play') {
    const [txt, col] = G.lorry.stopped ? ['LORRY STOPPED', C.orange] : ['LORRY MOVING', C.green];
    drawText(ctx, txt, W - 4 - textWidth(txt), 2, col);
  }
  for (const w of G.workers) {
    const x = 4 + w.id * 80;
    let [txt, col] = STATUS[w.state];
    if ((w.state === 'toLorry' || w.state === 'toHome') && !G.lorry.stopped) [txt, col] = ['CHASE!', C.red];
    drawText(ctx, String(w.id + 1), x, 9, CREW_COLOURS[w.id]);
    drawText(ctx, txt, x + 6, 9, col);
  }
}

function panel(x, y, w, h) {
  rect(ctx, x, y, w, h, C.white);
  rect(ctx, x + 1, y + 1, w - 2, h - 2, C.black);
  rect(ctx, x + 2, y + 2, w - 4, h - 4, '#1b1b2a');
}

function drawBanner(txt, colour) {
  const w = textWidth(txt, 2) + 16;
  panel(Math.round((W - w) / 2), 120, w, 22);
  centreText(ctx, txt, 126, colour, 2);
}

function drawMessage(txt) {
  const w = textWidth(txt) + 10;
  panel(Math.round((W - w) / 2), 226, w, 11);
  centreText(ctx, txt, 229, C.yellow);
}

function drawTitle() {
  panel(40, 54, 240, 150);
  centreText(ctx, 'BIN BOSS', 64, C.green, 4);
  centreText(ctx, 'THE BINS WONT EMPTY THEMSELVES', 92, C.yellow);
  const lines = [
    ['HOLD SPACE', 'STOP THE LORRY'],
    ['1 - 4', 'SEND A WORKER FOR A BIN'],
    ['', 'TIPPING AND BOARDING ONLY'],
    ['', 'HAPPEN WHEN THE LORRY IS'],
    ['', 'STOPPED. CREW WALK SLOWER'],
    ['', 'THAN THE LORRY DRIVES!'],
  ];
  lines.forEach(([k, v], i) => {
    drawText(ctx, k, 56, 108 + i * 9, C.orange);
    drawText(ctx, v, 112, 108 + i * 9, C.white);
  });
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, 'PRESS ENTER TO START', 188, C.green);
}

function drawResults() {
  const r = G.result;
  panel(56, 60, 208, 132);
  centreText(ctx, 'ROUND OVER', 70, C.yellow, 2);
  const m = Math.floor(r.time / 60), s = String(Math.floor(r.time % 60)).padStart(2, '0');
  const rows = [
    ['BINS EMPTIED', `${r.emptied}/${r.total}`],
    ['BINS MISSED', String(r.missed)],
    ['TIME', `${m}:${s}`],
  ];
  rows.forEach(([k, v], i) => {
    drawText(ctx, k, 80, 96 + i * 10, C.white);
    drawText(ctx, v, 240 - textWidth(v), 96 + i * 10, C.white);
  });
  centreText(ctx, r.rating, 132, r.emptied === r.total ? C.green : C.orange, 2);
  if (r.isBest) centreText(ctx, 'NEW BEST!', 152, C.yellow);
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, 'PRESS ENTER TO PLAY AGAIN', 176, C.green);
}

// ---------------------------------------------------------------- input
const DIGIT = /^(Digit|Numpad)([1-4])$/;
addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); keys.space = true; return; }
  const m = DIGIT.exec(e.code);
  if (m) { e.preventDefault(); if (!e.repeat) dispatch(Number(m[2]) - 1); return; }
  if (e.code === 'Enter' && G.mode !== 'play') { newGame(); return; }
  if (e.code === 'KeyM') muted = !muted;
});
addEventListener('keyup', e => { if (e.code === 'Space') keys.space = false; });
addEventListener('blur', () => { keys.space = false; });

// ---------------------------------------------------------------- scaling & loop
function fit() {
  const scale = Math.max(1, Math.floor(Math.min(innerWidth / (W + 8), (innerHeight - 60) / (H + 8))));
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
}

G = freshState('title');

// Hooks for tests and for poking at the game from the console.
window.BinBoss = {
  get G() { return G; }, keys, path, HOLD_S, newGame, update, dispatch, dockPoint, render,
  consts: { LORRY_SPEED, WORKER_SPEED, EMPTY_TIME, STEP },
};

if (!window.BINBOSS_TEST) {
  addEventListener('resize', fit);
  fit();
  let acc = 0, last = performance.now();
  const frame = now => {
    acc += Math.min(0.1, (now - last) / 1000);
    last = now;
    while (acc >= STEP) { update(STEP); acc -= STEP; }
    render();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
})();
