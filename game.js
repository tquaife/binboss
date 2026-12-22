// Bin Boss: retro bin-lorry arcade game.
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
const LORRY_NOSE = 13;    // distance from the lorry centre to its front bumper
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

// ---------------------------------------------------------------- maps
function rng(seed) {
  let s = seed >>> 0;
  return () => (s = (s * 1664525 + 1013904223) >>> 0) / 4294967296;
}

// A map is a network of named nodes joined by straight, axis-aligned roads. The lorry
// starts at node `in` and the round ends at node `out`. Nodes where two roads meet are
// corners (followed automatically); three or more make a junction (steered by indicator).
const MAPS = [
  buildMap({
    name: 'U-SHAPED STREET',
    roadHalf: 16, bandHalf: 24,      // half widths: tarmac, and tarmac plus pavements
    holdBack: 68,                    // how far before `out` the lorry waits for its crew
    nodes: { in: [64, 256], a: [64, 56], b: [256, 56], out: [256, 280] },
    roads: ['in a', 'a b', 'b out'],
    seed: 7, binChance: 0.8,
    garden: { left: 6, right: 6, up: 6, down: 4 },
    addHouses(add) {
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
    },
    // centre-line dashes: [x, y, length], none in the corner squares
    dashesDown: [[64, 76, 124], [256, 76, 124]],
    dashesAcross: [[84, 56, 152]],
    drawMarkings(g) {
      drawText(g, 'IN', 61, 226, C.dash);
      drawText(g, 'OUT', 251, 226, C.dash);
      rect(g, 63, 210, 2, 8, C.dash);                                          // up arrow (in)
      for (let i = 0; i < 3; i++) rect(g, 63 - i, 208 + i, 2 + 2 * i, 1, C.dash);
      rect(g, 255, 208, 2, 8, C.dash);                                         // down arrow (out)
      for (let i = 0; i < 3; i++) rect(g, 255 - i, 218 - i, 2 + 2 * i, 1, C.dash);
    },
    ponds: [[144, 152, 32, 20]],
    trees: [[134, 124], [186, 122], [132, 196], [190, 202], [160, 224], [136, 226],
            [184, 228], [20, 52], [300, 58], [22, 70], [160, 126]],
  }),
  buildMap({
    name: 'LOOP THE LOOPS',
    roadHalf: 12, bandHalf: 18,
    holdBack: 48,
    nodes: {
      in: [-16, 120], a: [64, 120], b: [112, 120], c: [208, 120], d: [256, 120], out: [344, 120],
      a2: [64, 40], c2: [208, 40],       // upper loop, joins the main road at a and c
      b2: [112, 200], d2: [256, 200],    // lower loop, joins the main road at b and d
    },
    roads: ['in a', 'a b', 'b c', 'c d', 'd out', 'a a2', 'a2 c2', 'c2 c', 'b b2', 'b2 d2', 'd2 d'],
    seed: 11, binChance: 0.7,
    garden: { left: 3, right: 3, up: 3, down: 3 },
    addHouses(add) {
      for (let i = 0; i < 6; i++) {
        const x = 28 * i;
        add(50 + x, 2, 22, 17, 'down', 61 + x, 25);       // upper loop, outer side
        add(98 + x, 221, 22, 17, 'up', 109 + x, 215);     // lower loop, outer side
      }
      for (let i = 0; i < 4; i++) {
        const x = 26 * i;
        add(86 + x, 61, 22, 17, 'up', 97 + x, 55);        // inside the upper loop
        add(86 + x, 82, 22, 17, 'down', 97 + x, 105);     // main road, north side
        add(134 + x, 141, 22, 17, 'up', 145 + x, 135);    // main road, south side
        add(134 + x, 162, 22, 17, 'down', 145 + x, 185);  // inside the lower loop
      }
      for (let i = 0; i < 3; i++) {
        const y = 22 * i;
        add(23, 34 + y, 20, 18, 'right', 49, 43 + y);     // upper loop, left end
        add(229, 34 + y, 20, 18, 'left', 223, 43 + y);    // upper loop, right end
        add(71, 144 + y, 20, 18, 'right', 97, 153 + y);   // lower loop, left end
        add(277, 144 + y, 20, 18, 'left', 271, 153 + y);  // lower loop, right end
      }
      for (const x of [254, 284]) add(x, 82, 22, 17, 'down', x + 11, 105);  // by the exit
      for (const x of [10, 40]) add(x, 141, 22, 17, 'up', x + 11, 135);     // by the entrance
    },
    dashesDown: [[64, 58, 42], [208, 58, 42], [112, 142, 42], [256, 142, 42]],
    dashesAcross: [[34, 120, 14], [82, 120, 14], [130, 120, 62], [226, 120, 14], [274, 120, 14],
                   [82, 40, 110], [130, 200, 110]],
    drawMarkings(g) {
      drawText(g, 'IN', 6, 118, C.dash);
      drawText(g, 'OUT', 304, 118, C.dash);
      for (const x of [18, 290]) {                                             // right arrows
        rect(g, x, 119, 8, 2, C.dash);
        for (let i = 0; i < 3; i++) rect(g, x + 9 - i, 119 - i, 1, 2 + 2 * i, C.dash);
      }
    },
    ponds: [[268, 24, 36, 22], [12, 184, 38, 24]],
    trees: [[260, 14], [312, 18], [262, 58], [286, 62], [310, 56], [10, 12], [32, 16], [10, 46], [8, 74],
            [10, 170], [34, 172], [58, 180], [64, 214], [82, 228], [40, 226], [14, 224],
            [306, 150], [308, 178], [306, 210], [292, 228]],
  }),
  buildMap({
    name: 'CROSSROADS',
    roadHalf: 12, bandHalf: 18,
    holdBack: 40,
    // a three by three grid: in at the bottom left, out at the top right
    nodes: {
      in: [64, 256], out: [256, -24],
      a1: [64, 40], b1: [160, 40], c1: [256, 40],
      a2: [64, 120], b2: [160, 120], c2: [256, 120],
      a3: [64, 200], b3: [160, 200], c3: [256, 200],
    },
    roads: ['in a3', 'c1 out', 'a1 b1', 'b1 c1', 'a2 b2', 'b2 c2', 'a3 b3', 'b3 c3',
            'a1 a2', 'a2 a3', 'b1 b2', 'b2 b3', 'c1 c2', 'c2 c3'],
    seed: 3, binChance: 0.7,
    garden: { left: 3, right: 3, up: 3, down: 3 },
    addHouses(add) {
      for (let i = 0; i < 7; i++) {
        const x = 27 * i;
        add(50 + x, 2, 22, 17, 'down', 61 + x, 25);       // top street, outer side
        add(88 + x, 221, 22, 17, 'up', 99 + x, 215);      // bottom street, outer side
      }
      for (const y of [32, 54, 76, 108, 130, 162, 184, 206]) add(23, y, 20, 18, 'right', 49, y + 9);
      for (const y of [10, 32, 54, 86, 108, 130, 162, 184]) add(277, y, 20, 18, 'left', 271, y + 9);
      // three blocks of houses; the fourth, top right, is a park
      for (const [x, y] of [[87, 61], [87, 141], [183, 141]]) {
        for (const hx of [x, x + 28]) {
          add(hx, y, 22, 17, 'up', hx + 11, y - 6);
          add(hx, y + 21, 22, 17, 'down', hx + 11, y + 44);
        }
      }
    },
    dashesDown: [[64, 58, 42], [160, 58, 42], [256, 58, 42], [64, 142, 42], [160, 142, 42], [256, 142, 42]],
    dashesAcross: [[82, 40, 58], [178, 40, 58], [82, 120, 58], [178, 120, 58], [82, 200, 58], [178, 200, 58]],
    drawMarkings(g) {
      drawText(g, 'IN', 61, 231, C.dash);
      drawText(g, 'OUT', 251, 17, C.dash);
      for (const [x, y] of [[63, 218], [255, 4]]) {                            // up arrows
        rect(g, x, y + 2, 2, 8, C.dash);
        for (let i = 0; i < 3; i++) rect(g, x - i, y + i, 2 + 2 * i, 1, C.dash);
      }
    },
    ponds: [[191, 69, 34, 22]],
    trees: [[184, 64], [232, 64], [184, 96], [232, 96], [208, 63], [208, 96],
            [10, 14], [30, 14], [8, 60], [10, 100], [8, 146], [12, 180], [8, 220],
            [308, 24], [312, 70], [306, 104], [312, 150], [306, 186], [288, 222], [310, 226]],
  }),
];
let mapIndex = 0;

function buildMap(def) {
  const m = { ...def, best: 0, houses: [], links: {}, background: null };
  for (const n in m.nodes) m.links[n] = [];
  for (const road of m.roads) {
    const [p, q] = road.split(' ');
    m.links[p].push(q); m.links[q].push(p);
  }
  m.roadRects = m.roads.map(r => roadRect(m, r, m.roadHalf));
  m.bandRects = m.roads.map(r => roadRect(m, r, m.bandHalf));
  m.nav = buildNav(m.bandRects);

  // Each house faces the road; its bin waits on the pavement in front of it.
  const r = rng(m.seed);
  m.addHouses((x, y, w, h, face, bx, by) =>
    m.houses.push({ x, y, w, h, face, garden: m.garden[face], roof: ROOFS[Math.floor(r() * ROOFS.length)],
                    bin: r() < m.binChance ? { x: bx, y: by } : null }));
  return m;
}

// Rectangle [x0, y0, x1, y1] covered by a road, squared off at its nodes. The ends at `in`
// and `out` run on well past the screen, because crew can be behind the lorry out there.
function roadRect(m, road, half) {
  const pts = road.split(' ').map(n => ({ n, x: m.nodes[n][0], y: m.nodes[n][1] }));
  const across = pts[0].y === pts[1].y;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { n, x, y } of pts) {
    const along = n === 'in' || n === 'out' ? 48 : half;
    const hx = across ? along : half, hy = across ? half : along;
    box[0] = Math.min(box[0], x - hx); box[1] = Math.min(box[1], y - hy);
    box[2] = Math.max(box[2], x + hx); box[3] = Math.max(box[3], y + hy);
  }
  return box;
}

// Unit vector from one node to a neighbouring one.
function heading(m, from, to) {
  const [ax, ay] = m.nodes[from], [bx, by] = m.nodes[to];
  return { dx: Math.sign(bx - ax), dy: Math.sign(by - ay) };
}

const isJunction = (m, node) => m.links[node].length > 2;

// Ways out of `node` for a lorry arriving from `from`: { left, right, straight } (driver's
// view). It never makes a U-turn and never leaves by the entrance.
function waysOn(m, from, node) {
  const h = heading(m, from, node), ways = {};
  for (const next of m.links[node]) {
    if (next === from || next === 'in') continue;
    const o = heading(m, node, next);
    const cross = h.dx * o.dy - h.dy * o.dx;      // y points down, so positive is a right turn
    ways[cross > 0 ? 'right' : cross < 0 ? 'left' : 'straight'] = next;
  }
  return ways;
}

// ---------------------------------------------------------------- walking routes
// Crew can walk anywhere on the roads and pavements. The shortest walk is either a
// straight line or bends only at the inside corners of the streets.
function buildNav(rects) {
  const inside = (x, y) => rects.some(r => x > r[0] && x < r[2] && y > r[1] && y < r[3]);

  // Is the straight line from a to b entirely on the streets?
  function clear(a, b) {
    const E = 0.01, spans = [];
    for (const r of rects) {
      let t0 = 0, t1 = 1;
      for (const [p, d, lo, hi] of [[a.x, b.x - a.x, r[0] - E, r[2] + E], [a.y, b.y - a.y, r[1] - E, r[3] + E]]) {
        if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) t1 = -1; continue; }
        const u = (lo - p) / d, v = (hi - p) / d;
        t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      }
      if (t0 <= t1) spans.push([t0, t1]);
    }
    spans.sort((p, q) => p[0] - q[0]);
    let reach = 0;
    for (const [t0, t1] of spans) { if (t0 > reach + 1e-9) break; reach = Math.max(reach, t1); }
    return spans.length > 0 && spans[0][0] <= 0 && reach >= 1;
  }

  // Inside corners: exactly one of the four quadrants around the point is off the street.
  // The turning point sits 2px out from the corner so crew don't brush the gardens.
  const corners = [];
  const xs = new Set(rects.flatMap(r => [r[0], r[2]])), ys = new Set(rects.flatMap(r => [r[1], r[3]]));
  for (const x of xs) for (const y of ys) {
    const off = [[-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([i, j]) => !inside(x + i, y + j));
    if (off.length === 1) corners.push({ x: x - 2 * off[0][0], y: y - 2 * off[0][1] });
  }

  // All-pairs shortest walks between corners (Floyd-Warshall).
  const n = corners.length, D = [], via = [];
  const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  for (let i = 0; i < n; i++) {
    D.push(corners.map((c, j) => (i === j ? 0 : clear(corners[i], c) ? gap(corners[i], c) : Infinity)));
    via.push(corners.map((c, j) => j));
  }
  for (let k = 0; k < n; k++) for (let i = 0; i < n; i++) for (let j = 0; j < n; j++)
    if (D[i][k] + D[k][j] < D[i][j] - 1e-9) { D[i][j] = D[i][k] + D[k][j]; via[i][j] = via[i][k]; }

  // Shortest walk from a to b: its length and the points to pass through, ending with b.
  return function walk(a, b) {
    const straight = { dist: gap(a, b), pts: [b] };
    if (clear(a, b)) return straight;
    const starts = [], ends = [];
    corners.forEach((c, i) => {
      if (clear(a, c)) starts.push([i, gap(a, c)]);
      if (clear(c, b)) ends.push([i, gap(c, b)]);
    });
    let best = Infinity, from = -1, to = -1;
    for (const [i, di] of starts) for (const [j, dj] of ends)
      if (di + D[i][j] + dj < best) { best = di + D[i][j] + dj; from = i; to = j; }
    if (from < 0) return straight;
    const pts = [corners[from]];
    while (from !== to) { from = via[from][to]; pts.push(corners[from]); }
    pts.push(b);
    return { dist: best, pts };
  };
}

// ---------------------------------------------------------------- the lorry's route
// The roads driven so far plus the one the lorry is on. It grows at every node, so the
// lorry's position is still a single distance `s`, and the crew's spot behind it follows
// the way it really came.
function newRoute(m) {
  const route = {
    segs: [], total: 0, from: null, to: 'in',
    extend(next) {
      const [ax, ay] = m.nodes[route.to], [bx, by] = m.nodes[next];
      const len = Math.hypot(bx - ax, by - ay);
      route.segs.push({ ax, ay, ...heading(m, route.to, next), len, start: route.total });
      route.total += len;
      route.from = route.to; route.to = next;
    },
    // Position and heading at distance s along the route (extrapolates past both ends).
    pointAt(s) {
      const segs = route.segs;
      let i = segs.length - 1;
      while (i > 0 && s < segs[i].start) i--;
      const seg = segs[i], t = s - seg.start;
      return { x: seg.ax + seg.dx * t, y: seg.ay + seg.dy * t, dx: seg.dx, dy: seg.dy };
    },
  };
  route.extend(m.links.in[0]);
  return route;
}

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
    '<': '001 010 100 010 001', '>': '100 010 001 010 100',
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
function renderBackground(m) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = MAP_H;
  const g = cv.getContext('2d');
  const r = rng(42);

  rect(g, 0, 0, W, MAP_H, C.grass);
  for (let i = 0; i < 700; i++)
    rect(g, Math.floor(r() * W), Math.floor(r() * MAP_H), 1, 1, r() < 0.6 ? C.grassDark : C.grassLight);

  // pavements with a paving grid, then kerbs, then roads
  const fill = ([x0, y0, x1, y1], grow, colour) =>
    rect(g, x0 - grow, y0 - grow, x1 - x0 + 2 * grow, y1 - y0 + 2 * grow, colour);
  for (const b of m.bandRects) fill(b, 0, C.pave);
  for (const [x0, y0, x1, y1] of m.bandRects) {
    for (let px = Math.ceil(x0 / 8) * 8; px < x1; px += 8) rect(g, px, y0, 1, y1 - y0, C.paveLine);
    for (let py = Math.ceil(y0 / 8) * 8; py < y1; py += 8) rect(g, x0, py, x1 - x0, 1, C.paveLine);
  }
  for (const b of m.roadRects) fill(b, 1, C.kerb);
  for (const b of m.roadRects) fill(b, 0, C.road);

  for (const [x, y, len] of m.dashesDown) for (let i = 0; i < len; i += 8) rect(g, x - 1, y + i, 2, 4, C.dash);
  for (const [x, y, len] of m.dashesAcross) for (let i = 0; i < len; i += 8) rect(g, x + i, y - 1, 4, 2, C.dash);
  drawGiveWayLines(g, m);
  m.drawMarkings(g);

  for (const [x, y, w, h] of m.ponds) {
    rect(g, x - 1, y - 1, w + 2, h + 2, C.treeDark);
    rect(g, x, y, w, h, C.water);
    rect(g, x + 4, y + 4, 8, 1, C.waterLight); rect(g, x + 18, y + 12, 10, 1, C.waterLight);
  }
  for (const [x, y] of m.trees) drawTree(g, x, y);
  for (const h of m.houses) drawHouse(g, h);
  return cv;
}

// A dotted line across the driver's side wherever the lorry can't go straight on.
function drawGiveWayLines(g, m) {
  for (const node in m.nodes) {
    if (!isJunction(m, node)) continue;
    for (const from of m.links[node]) {
      if (from === 'in' || from === 'out' || waysOn(m, from, node).straight) continue;
      const h = heading(m, from, node), [x, y] = m.nodes[node], back = m.roadHalf + 2;
      for (let i = 1; i < m.roadHalf; i += 3) {
        const side = i + 1;      // to the driver's left, which is (dy, -dx)
        rect(g, x - h.dx * back + h.dy * side - 1, y - h.dy * back - h.dx * side - 1, 2, 2, C.dash);
      }
    }
  }
}

function drawTree(g, x, y) {
  rect(g, x - 3, y - 2, 8, 8, C.shadow);
  rect(g, x - 4, y - 3, 8, 6, C.treeDark); rect(g, x - 3, y - 4, 6, 8, C.treeDark);
  rect(g, x - 3, y - 3, 6, 6, C.tree);
  rect(g, x - 2, y - 2, 2, 2, C.treeLight);
}

function drawHouse(g, h) {
  const { x, y, w, h: hh, face, roof, garden } = h;
  const cx = x + Math.floor(w / 2), cy = y + Math.floor(hh / 2);
  // garden path from the front door to the pavement
  const pw = 4;
  if (face === 'right') rect(g, x + w, cy - pw / 2, garden, pw, C.path);
  if (face === 'left') rect(g, x - garden, cy - pw / 2, garden, pw, C.path);
  if (face === 'down') rect(g, cx - pw / 2, y + hh, pw, garden, C.path);
  if (face === 'up') rect(g, cx - pw / 2, y - garden, pw, garden, C.path);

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
  if (face === 'right') rect(g, x + w - 1, cy - 2, 1, 4, C.door);
  if (face === 'left') rect(g, x, cy - 2, 1, 4, C.door);
  if (face === 'down') rect(g, cx - 2, y + hh - 1, 4, 1, C.door);
  if (face === 'up') rect(g, cx - 2, y, 4, 1, C.door);
}

// ---------------------------------------------------------------- game state
const keys = { space: false };
let G = null;

function freshState(mode) {
  const map = MAPS[mapIndex];
  return {
    map,
    route: newRoute(map),
    mode,                     // 'title' | 'play' | 'over'
    t: 0,
    ready: READY_TIME,
    // indicator: null | 'left' | 'right'; waiting: at a junction with no way chosen
    lorry: { s: 0, stopped: true, indicator: null, waiting: false },
    workers: [0, 1, 2, 3].map(id => ({
      id, state: 'aboard', x: 0, y: 0, bin: null, timer: 0, progress: 0,
      atDock: false, moving: false, face: 1,
    })),
    bins: map.houses.filter(h => h.bin).map(h => ({
      x: h.bin.x, y: h.bin.y, full: true, claimedBy: null, carried: false,
    })),
    emptied: 0,
    msg: '', msgT: 0,
    result: null,
  };
}

function newGame() { G = freshState('play'); }

// Change the map from the title screen.
function chooseMap(step) {
  mapIndex = (mapIndex + step + MAPS.length) % MAPS.length;
  G = freshState('title');
}

// Arrow keys: switch an indicator on, or off again if it is already on.
function indicate(side) {
  if (G.mode !== 'play') return;
  G.lorry.indicator = G.lorry.indicator === side ? null : side;
}

function flash(msg) { G.msg = msg; G.msgT = 1.6; }

function isStopped() { return G.lorry.stopped || keys.space; }

// Crew get on and off at the back of the lorry; each has a slightly different spot.
function dockPoint(id) {
  const p = G.route.pointAt(G.lorry.s - DOCK_BACK);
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
    const dd = G.map.nav(d, b).dist;      // shortest walk along the streets
    if (dd < bestD) { bestD = dd; best = b; }
  }
  if (!best) { flash('NO FULL BINS LEFT'); sfx('err'); return false; }
  best.claimedBy = w;
  Object.assign(w, { bin: best, x: d.x, y: d.y, state: 'toBin', progress: 0, atDock: false });
  sfx('go');
  return true;
}

// Walk towards (tx, ty) along the streets; true on arrival.
function moveTo(w, tx, ty, dt) {
  let step = WORKER_SPEED * dt;
  const { dist, pts } = G.map.nav(w, { x: tx, y: ty });
  w.moving = dist > 0.05;
  for (const p of pts) {
    const dx = p.x - w.x, dy = p.y - w.y, d = Math.hypot(dx, dy);
    if (Math.abs(dx) > 0.2) w.face = dx < 0 ? -1 : 1;
    if (d > step) { w.x += (dx / d) * step; w.y += (dy / d) * step; return false; }
    w.x = p.x; w.y = p.y;
    step -= d;
  }
  return true;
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

// The node the lorry will take after the one ahead, or null if it has to wait there.
// At a junction it turns the way it is indicating if it can, and otherwise goes straight on.
function nextNode() {
  const { map, route, lorry } = G;
  const ways = waysOn(map, route.from, route.to);
  if (!isJunction(map, route.to)) return Object.values(ways)[0];   // a corner: just follow it
  return ways[lorry.indicator] || ways.straight || null;
}

function driveLorry(dt) {
  const L = G.lorry, route = G.route;
  let limit = Infinity;
  L.waiting = false;
  if (route.to === 'out') {
    // The lorry waits at the exit for any crew still outside.
    if (G.workers.some(w => w.state !== 'aboard')) limit = route.total - G.map.holdBack;
  } else if (!nextNode()) {
    // Wait at the give-way line, or in the junction if the indicator was cancelled after it.
    const line = route.total - (G.map.roadHalf + 3 + LORRY_NOSE);
    limit = L.s <= line ? line : route.total;
    L.waiting = L.s >= limit;
  }
  L.stopped = keys.space || L.s >= limit;
  if (L.stopped) return;

  L.s = Math.min(L.s + LORRY_SPEED * dt, limit);
  while (route.to !== 'out' && L.s >= route.total) {
    const next = nextNode();
    if (!next) break;
    const turning = isJunction(G.map, route.to) && next !== waysOn(G.map, route.from, route.to).straight;
    route.extend(next);
    if (turning) L.indicator = null;
  }
}

function update(dt) {
  if (!G || G.mode !== 'play') return;
  G.t += dt;
  if (G.msgT > 0) G.msgT -= dt;

  const L = G.lorry;
  if (G.ready > 0) {
    G.ready -= dt;
    L.stopped = true;
  } else {
    driveLorry(dt);
  }

  for (const w of G.workers) updateWorker(w, dt);

  if (G.route.to === 'out' && L.s >= G.route.total) endGame();
}

function endGame() {
  const total = G.bins.length;
  const pct = G.emptied / total;
  const rating = pct === 1 ? 'BIN BOSS!' : pct >= 0.75 ? 'TOP TIPPER' : pct >= 0.5 ? 'NOT RUBBISH' : 'WASTED';
  const isBest = G.emptied > G.map.best;
  G.map.best = Math.max(G.map.best, G.emptied);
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

function render() {
  ctx.save();
  ctx.translate(0, HUD_H);
  if (!G.map.background) G.map.background = renderBackground(G.map);
  ctx.drawImage(G.map.background, 0, 0);
  drawBins();
  drawLorry();
  drawWorkers();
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

const blinkOn = () => Math.floor(G.t * 5) % 2 === 0;

function drawLorry() {
  const p = G.route.pointAt(G.lorry.s);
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
  if (G.lorry.indicator && blinkOn()) {                                   // indicators, front and rear
    const y = G.lorry.indicator === 'left' ? -9 : 6;
    for (const x of [10, -14]) { rect(ctx, x, y, 4, 3, '#ff9100'); rect(ctx, x + 1, y + 1, 2, 1, '#fff3c4'); }
  }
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
  drawText(ctx, `BEST ${String(G.map.best).padStart(2, '0')}`, 124, 2, C.grey);
  if (G.mode === 'play') {
    // status between two indicator arrows; when waiting, the arrows show the possible turns
    const L = G.lorry;
    const [txt, col] = L.waiting ? ['INDICATE!', C.yellow]
      : L.stopped ? ['LORRY STOPPED', C.orange] : ['LORRY MOVING', C.green];
    const ways = L.waiting ? waysOn(G.map, G.route.from, G.route.to) : {};
    const arrow = side => (L.indicator === side && blinkOn() ? C.orange : ways[side] ? C.yellow : '#444');
    drawText(ctx, '<', 246, 2, arrow('left'));
    drawText(ctx, txt, 254 + Math.round((53 - textWidth(txt)) / 2), 2, col);
    drawText(ctx, '>', 311, 2, arrow('right'));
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
  panel(40, 44, 240, 176);
  centreText(ctx, 'BIN BOSS', 53, C.green, 4);
  centreText(ctx, 'THE BINS WONT EMPTY THEMSELVES', 80, C.yellow);
  const lines = [
    ['HOLD SPACE', 'STOP THE LORRY'],
    ['1 - 4', 'SEND A WORKER FOR A BIN'],
    ['ARROWS < >', 'INDICATE TO TURN AT JUNCTIONS'],
    ['', 'TIPPING AND BOARDING ONLY'],
    ['', 'HAPPEN WHEN THE LORRY IS'],
    ['', 'STOPPED. CREW WALK SLOWER'],
    ['', 'THAN THE LORRY DRIVES!'],
  ];
  lines.forEach(([k, v], i) => {
    drawText(ctx, k, 52, 94 + i * 9, C.orange);
    drawText(ctx, v, 104, 94 + i * 9, C.white);
  });
  centreText(ctx, 'CHOOSE A MAP WITH THE ARROW KEYS', 166, C.grey);
  centreText(ctx, `< ${G.map.name} >`, 178, C.yellow, 2);
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, 'PRESS ENTER TO START', 203, C.green);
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
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, 'PRESS ENTER TO PLAY AGAIN', 168, C.green);
  centreText(ctx, 'ESC TO CHANGE MAP', 179, C.grey);
}

// ---------------------------------------------------------------- input
const DIGIT = /^(Digit|Numpad)([1-4])$/;
addEventListener('keydown', e => {
  if (e.code === 'Space') { e.preventDefault(); keys.space = true; return; }
  const m = DIGIT.exec(e.code);
  if (m) { e.preventDefault(); if (!e.repeat) dispatch(Number(m[2]) - 1); return; }
  if (e.code === 'Enter' && G.mode !== 'play') { newGame(); return; }
  if (e.code === 'Escape' && G.mode === 'over') { chooseMap(0); return; }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    e.preventDefault();
    if (e.repeat) return;
    const left = e.code === 'ArrowLeft';
    if (G.mode === 'title') chooseMap(left ? -1 : 1);
    else indicate(left ? 'left' : 'right');
    return;
  }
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
  get G() { return G; }, keys, MAPS, chooseMap, indicate, newGame, update, dispatch, dockPoint, render,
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
