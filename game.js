// Bin Boss: retro bin-lorry arcade game.
// Logical resolution 320x256: a 16px HUD strip on top of a 320x240 map.
// Two skins draw the same game: `modern` (the default) and the original 8-bit `classic`.
(() => {
'use strict';

// ---------------------------------------------------------------- constants
const W = 320, H = 256, HUD_H = 16, MAP_H = 240;
// Free play speeds; campaign teams have their own.
const LORRY_SPEED = 24;   // px/s
const WORKER_SPEED = 20;  // px/s, slightly slower than the lorry
const PICKUP_TIME = 0.35, EMPTY_TIME = 0.9, PUTDOWN_TIME = 0.35;
// Recycling day: bags one worker can carry, and the furthest they go from one house to the next for another.
const MAX_BAGS = 2, NEXT_HOUSE = 60;
const READY_TIME = 1.5;
// How long a worker stands still if called while already outside, how much each further call adds
// before they set off again, and the longest it can come to.
const PAUSE_TIME = 1, PAUSE_MORE = 0.5, PAUSE_MAX = 6;
const DOCK_BACK = 17;     // distance behind the lorry centre where crew get on/off
const LORRY_NOSE = 13;    // distance from the lorry centre to its front bumper
// The turning circle at the end of a cul-de-sac: its tarmac, the circle the lorry drives
// round, and the bend that takes it from the middle of the road out on to that circle.
const BULB_R = 26, TURN_R = 14, SWING_R = 16;
// Reversing: how fast compared with going forward, and the time from one beep to the next.
const REVERSE = 0.3, BEEP_EVERY = 0.5;
// Traffic lights at crossroads: red (the last part of it with amber) while the other road has
// green (the last part of it amber), then the other way round.
const RED_TIME = 6, AMBER_TIME = 1;
// Shops put out one or two large bins, which take two workers to empty and longer to tip.
const TWO_SHOPS = 0.2, TWO_BINS = 0.3, BIG_TIP = 1.5;
const TURN_IN = Math.sqrt(TURN_R * TURN_R + 2 * TURN_R * SWING_R);   // the turn starts this far before the centre
const STEP = 1 / 60;
// Back at the depot: seconds to empty the lorry. The clock for the shift has stopped by then.
const UNLOAD_TIME = 2.5;
// What the weather does to the speed of the lorry and of the crew.
const WEATHER = { dry: { lorry: 1, crew: 1 }, rain: { lorry: 0.9, crew: 0.9 }, snow: { lorry: 0.8, crew: 0.7 } };

const C = {
  grass: '#4a9c3a', grassDark: '#3b8030', grassLight: '#62b34c', shadow: '#2f6b25',
  pave: '#bdbdbd', paveLine: '#a3a3a3', kerb: '#7a7a7a', road: '#4b4b52', dash: '#f2f2f2',
  path: '#d9c79a', door: '#6b3b1f', brick: '#8d3b2a',
  treeDark: '#1f5c24', tree: '#2e7d32', treeLight: '#4caf50', water: '#3f7fd9', waterLight: '#7fb2ff',
  hud: '#111', white: '#f4f4f4', grey: '#8a8f98', orange: '#ff9800', yellow: '#ffd54f',
  green: '#66d266', red: '#ff5a4e', black: '#111',
};
const DRIVER_COLOUR = '#f4f4f4';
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
// A node with only one road, other than `in` and `out`, is the centre of a cul-de-sac's
// turning circle: the lorry drives round it and comes back out. Four roads make a crossroads,
// with traffic lights. Roads that cross where there is no node need an entry in `bridges`:
// [x, y, which of them goes over the top, 'across' or 'down'].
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
    signs: [['IN', 61, 226], ['OUT', 251, 226]],
    arrows: [[63, 208, 'up'], [255, 208, 'down']],
    ponds: [[144, 152, 32, 20]],
    trees: [[134, 124], [186, 122], [132, 196], [190, 202], [160, 224], [136, 226],
            [184, 228], [20, 52], [300, 58], [22, 70], [160, 126]],
  }),
  buildMap({
    name: 'CUL-DE-SACS',
    roadHalf: 12, bandHalf: 18,
    holdBack: 40,
    // straight up the screen, with two cul-de-sacs on the left and one on the right
    nodes: {
      in: [170, 256], a: [170, 180], b: [170, 120], c: [170, 60], out: [170, -24],
      a2: [56, 180], b2: [264, 120], c2: [56, 60],
    },
    roads: ['in a', 'a b', 'b c', 'c out', 'a a2', 'b b2', 'c c2'],
    seed: 5, binChance: 0.7,
    garden: { left: 3, right: 3, up: 3, down: 3 },
    addHouses(add) {
      // round each turning circle: two at the end and two on either side
      for (const [cx, cy, end] of [[56, 180, -1], [56, 60, -1], [264, 120, 1]]) {
        for (const d of [-12, 12]) {
          add(end < 0 ? cx - 54 : cx + 35, cy + d - 10, 19, 20, end < 0 ? 'right' : 'left', cx + end * 26.4, cy + d, 5.5);
          add(cx + d - 11, cy - 52, 22, 17, 'down', cx + d, cy - 26.4, 5.5);
          add(cx + d - 11, cy + 35, 22, 17, 'up', cx + d, cy + 26.4, 5.5);
        }
      }
      // along the roads leading to them
      for (const [x, y] of [[84, 180], [108, 180], [84, 60], [108, 60], [211, 120]]) {
        add(x, y - 38, 22, 17, 'down', x + 11, y - 15);
        add(x, y + 21, 22, 17, 'up', x + 11, y + 15);
      }
      // the main road
      for (const y of [22, 101, 121, 201]) add(132, y, 17, 18, 'right', 155, y + 9);
      for (const y of [22, 42, 62, 161, 181, 201]) add(191, y, 17, 18, 'left', 185, y + 9);
    },
    dashesDown: [[170, 78, 24], [170, 138, 24]],
    dashesAcross: [[90, 180, 62], [90, 60, 62], [190, 120, 44]],
    signs: [['IN', 167, 231], ['OUT', 165, 17]],
    arrows: [[169, 218, 'up'], [169, 4, 'up']],
    ponds: [[244, 20, 40, 24], [238, 198, 34, 22]],
    trees: [[222, 14], [226, 44], [300, 14], [304, 46], [286, 56], [222, 62], [220, 184], [224, 212], [290, 190],
            [304, 206], [286, 228], [220, 230], [312, 80], [310, 162], [10, 120], [34, 120], [60, 120], [86, 114],
            [104, 124], [118, 108], [84, 128], [10, 16], [10, 226], [92, 12], [114, 10], [138, 10], [98, 230], [122, 228]],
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
    signs: [['IN', 6, 118], ['OUT', 304, 118]],
    arrows: [[18, 119, 'right'], [290, 119, 'right']],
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
    signs: [['IN', 61, 231], ['OUT', 251, 17]],
    arrows: [[63, 218, 'up'], [255, 4, 'up']],
    ponds: [[191, 69, 34, 22]],
    trees: [[184, 64], [232, 64], [184, 96], [232, 96], [208, 63], [208, 96],
            [10, 14], [30, 14], [8, 60], [10, 100], [8, 146], [12, 180], [8, 220],
            [308, 24], [312, 70], [306, 104], [312, 150], [306, 186], [288, 222], [310, 226]],
  }),
  buildMap({
    name: 'TWO BRIDGES',
    roadHalf: 12, bandHalf: 18,
    holdBack: 48,
    // The main road goes over the first side road it meets and under the second. The map looks
    // the same turned upside down.
    nodes: {
      in: [-16, 120], a: [50, 120], c: [270, 120], out: [336, 120],
      p: [50, 200], q: [114, 200], r: [206, 200],      // bottom street
      s: [114, 40], t: [206, 40], u: [270, 40],        // top street
    },
    roads: ['in a', 'a c', 'c out', 'a p', 'p q', 'q r', 'q s', 'r t', 's t', 't u', 'u c'],
    bridges: [[114, 120, 'across'], [206, 120, 'down']],
    seed: 6, binChance: 0.7,
    garden: { left: 3, right: 3, up: 3, down: 3 },
    addHouses(add) {
      const both = (x, y, w, h, face, bx, by) => {     // a house, and its twin the other way up
        add(x, y, w, h, face, bx, by);
        add(W - x - w, MAP_H - y - h, w, h, { down: 'up', up: 'down', left: 'right', right: 'left' }[face], W - bx, MAP_H - by);
      };
      for (let i = 0; i < 7; i++) both(98 + 27 * i, 2, 22, 17, 'down', 109 + 27 * i, 25);   // top street, outer side
      for (const x of [135, 163, 227]) both(x, 61, 22, 17, 'up', x + 11, 55);               // and inner side
      for (const x of [12, 38, 64, 135, 163, 227]) both(x, 82, 22, 17, 'down', x + 11, 105);  // main road
      for (const y of [30, 52]) {
        both(73, y, 20, 18, 'right', 99, y + 9);       // the side road under the bridge
        both(291, y, 20, 18, 'left', 285, y + 9);      // the end of the top street
      }
    },
    dashesDown: [[114, 58, 44], [114, 138, 44], [206, 58, 44], [206, 138, 44], [270, 58, 44], [50, 138, 44]],
    dashesAcross: [[68, 120, 30], [134, 120, 54], [224, 120, 30], [132, 40, 56], [224, 40, 30], [68, 200, 30], [132, 200, 56]],
    signs: [['IN', 6, 118], ['OUT', 304, 118]],
    arrows: [[18, 119, 'right'], [290, 119, 'right']],
    ponds: [[16, 24, 36, 22], [268, 194, 36, 22]],
    trees: [[10, 10], [34, 12], [60, 14], [82, 12], [60, 36], [8, 58], [32, 62], [56, 66],
            [310, 230], [286, 228], [260, 226], [238, 228], [260, 204], [312, 182], [288, 178], [264, 174],
            [302, 12], [316, 80], [18, 228], [4, 160]],
  }),
];
let mapIndex = 0;

// The campaign's maps, one for each working day. They are bigger than the screen, which scrolls,
// and start and end at a depot: `yard`, `shed` and `pit` (the tip) are rectangles [x, y, w, h].
// With two gates, `in` and `out` are on different roads; with one they are the same point, and the
// first junction is a choice of which way to go. Houses, dashes, ponds and trees are put in by
// `furnish`: `bins` is how many houses put bins out, `shopCount` how many are always shops.
const WEEK_MAPS = [
  bigMap({
    name: 'WASTE MALLING', w: 480, h: 320, seed: 21, bins: 42, shopCount: 1, pondCount: 2,
    // round the outside, with a road across the middle and a cul-de-sac
    nodes: {
      in: [36, 120], out: [36, 200], a: [100, 120], z: [100, 200],
      a1: [100, 40], b1: [240, 40], c1: [440, 40], d: [440, 160], e: [330, 160],
      a2: [100, 280], b2: [240, 280], c2: [440, 280],
    },
    roads: ['in a', 'a a1', 'a1 b1', 'b1 c1', 'c1 d', 'd c2', 'c2 b2', 'b2 a2', 'a2 z', 'z out', 'a z', 'b1 b2', 'd e'],
    depot: { yard: [4, 98, 54, 124], shed: [8, 142, 28, 36], pit: [40, 146, 14, 28] },
  }),
  bigMap({
    name: 'LITTERHAMPTON', w: 560, h: 320, seed: 32, bins: 46, shopCount: 1, pondCount: 2,
    // three cul-de-sacs inside a ring
    nodes: {
      in: [524, 120], out: [524, 200], a: [460, 120], z: [460, 200],
      a1: [460, 40], b1: [250, 40], c1: [60, 40], c: [60, 160], c2: [60, 280], b2: [370, 280], a2: [460, 280],
      p: [250, 160], q: [150, 160], r: [370, 160],
    },
    roads: ['in a', 'a a1', 'a1 b1', 'b1 c1', 'c1 c', 'c c2', 'c2 b2', 'b2 a2', 'a2 z', 'z out', 'a z', 'b1 p', 'c q', 'b2 r'],
    depot: { yard: [502, 98, 54, 124], shed: [524, 142, 28, 36], pit: [506, 146, 14, 28] },
  }),
  bigMap({
    name: 'TIPPING NORTON', w: 560, h: 400, seed: 43, bins: 50, shopCount: 2, pondCount: 3,
    // the road from top to bottom goes over the one across the middle
    nodes: {
      in: [280, 376], out: [280, 376], j: [280, 320],
      a: [60, 320], b: [200, 320], c: [500, 320], d: [60, 200], e: [380, 200], f: [500, 200],
      g: [60, 60], h: [200, 60], i: [380, 60], k: [500, 60],
    },
    roads: ['in j', 'j out', 'j b', 'b a', 'j c', 'a d', 'd g', 'd e', 'e f', 'c f', 'f k', 'g h', 'h i', 'i k', 'h b', 'i e'],
    bridges: [[200, 200, 'down']],
    depot: { yard: [234, 352, 92, 46], shed: [238, 358, 26, 36], pit: [298, 360, 24, 32] },
  }),
  bigMap({
    name: 'BINCHESTER', w: 560, h: 480, seed: 54, bins: 52, shopCount: 2, pondCount: 4,
    // the depot is in the middle of the town, with two sets of traffic lights to its left
    nodes: {
      in: [290, 218], out: [290, 218], j: [290, 160],
      a1: [60, 40], b1: [180, 40], d1: [500, 40], a2: [60, 160], b2: [180, 160], c2: [400, 160], d2: [500, 160],
      a3: [60, 320], b3: [180, 320], c3: [400, 320], d3: [500, 320], a4: [60, 440], b4: [180, 440], d4: [500, 440],
    },
    roads: ['in j', 'j out', 'b2 j', 'j c2', 'a1 b1', 'b1 d1', 'a2 b2', 'c2 d2', 'a3 b3', 'b3 c3', 'c3 d3', 'a4 b4', 'b4 d4',
            'a1 a2', 'a2 a3', 'a3 a4', 'b1 b2', 'b2 b3', 'b3 b4', 'c2 c3', 'd1 d2', 'd2 d3', 'd3 d4'],
    depot: { yard: [244, 202, 92, 44], shed: [248, 206, 26, 36], pit: [308, 208, 24, 32] },
  }),
  bigMap({
    name: 'MILTON CLEANS', w: 640, h: 480, seed: 65, bins: 54, shopCount: 3, pondCount: 3,
    // a grid with four sets of traffic lights, and cul-de-sacs down the left
    nodes: {
      in: [320, 236], out: [320, 236], j: [320, 180],
      a1: [90, 60], b1: [240, 60], c1: [400, 60], d1: [580, 60], a2: [90, 180], b2: [240, 180], c2: [400, 180], d2: [580, 180],
      a3: [90, 300], b3: [240, 300], c3: [400, 300], d3: [580, 300], a4: [90, 420], b4: [240, 420], c4: [400, 420], d4: [580, 420],
    },
    roads: ['in j', 'j out', 'b2 j', 'j c2', 'a1 b1', 'b1 c1', 'c1 d1', 'a2 b2', 'c2 d2', 'a3 b3', 'b3 c3', 'c3 d3', 'a4 b4', 'b4 c4', 'c4 d4',
            'b1 b2', 'b2 b3', 'b3 b4', 'c1 c2', 'c2 c3', 'c3 c4', 'd1 d2', 'd2 d3', 'd3 d4'],
    depot: { yard: [276, 215, 88, 43], shed: [280, 219, 25, 35], pit: [336, 220, 24, 32] },
  }),
  bigMap({
    name: 'BURY ST BINMUNDS', w: 720, h: 480, seed: 76, bins: 50, shopCount: 3, pondCount: 4,
    // a bit of everything: two bridges, a crossroads and two cul-de-sacs, with the depot in the middle
    nodes: {
      in: [360, 298], out: [360, 298], j: [360, 240],
      a1: [60, 40], b1: [180, 40], c1: [540, 40], d1: [660, 40], b2: [180, 140], c2: [540, 140], d2: [660, 140],
      a3: [60, 240], d3: [660, 240], b4: [180, 340], p: [262, 340], c4: [540, 340], q: [458, 340],
      a5: [60, 440], b5: [180, 440], c5: [540, 440], d5: [660, 440],
    },
    roads: ['in j', 'j out', 'a3 j', 'j d3', 'a1 b1', 'b1 c1', 'c1 d1', 'b2 c2', 'c2 d2', 'a5 b5', 'b5 c5', 'c5 d5',
            'a1 a3', 'a3 a5', 'b1 b2', 'b2 b4', 'b4 b5', 'c1 c2', 'c2 c4', 'c4 c5', 'd1 d2', 'd2 d3', 'd3 d5', 'b4 p', 'c4 q'],
    bridges: [[180, 240, 'down'], [540, 240, 'across']],
    depot: { yard: [318, 278, 84, 46], shed: [322, 282, 23, 38], pit: [376, 284, 22, 32] },
  }),
];

function bigMap(def) {
  return buildMap({
    roadHalf: 12, bandHalf: 18, holdBack: 34, garden: { left: 3, right: 3, up: 3, down: 3 },
    dashesDown: [], dashesAcross: [], signs: [], arrows: [], ponds: [], trees: [], ...def,
  });
}

// Fill in a big map: houses round the turning circles and along both sides of every road, centre
// lines, then ponds and trees wherever there is room. It only depends on the map's seed.
function furnish(m) {
  const r = rng(m.seed), boxes = [m.depot.yard];
  const hits = ([x, y, w, h], [x0, y0, x1, y1], gap) => x < x1 + gap && x + w > x0 - gap && y < y1 + gap && y + h > y0 - gap;
  const free = (b, gap) => b[0] >= 1 && b[1] >= 1 && b[0] + b[2] <= m.w - 1 && b[1] + b[3] <= m.h - 1
    && !m.bandRects.some(o => hits(b, o, gap))
    && !m.bulbs.some(o => Math.hypot(Math.max(b[0], Math.min(o.x, b[0] + b[2])) - o.x, Math.max(b[1], Math.min(o.y, b[1] + b[3])) - o.y) < o.band + gap)
    && !boxes.some(([x, y, w, h]) => hits(b, [x, y, x + w, y + h], gap));
  const house = (b, face, x, y, garden = m.garden[face]) => {
    if (!free(b, 2)) return false;
    boxes.push(b);
    m.houses.push({ x: b[0], y: b[1], w: b[2], h: b[3], face, garden, roof: ROOFS[Math.floor(r() * ROOFS.length)], spot: { x, y }, hasBin: false });
    return true;
  };
  const facing = (dx, dy) => (dx > 0 ? 'right' : dx < 0 ? 'left' : dy > 0 ? 'down' : 'up');

  for (const { x, y, dx, dy } of m.bulbs) {
    // `along` the road's direction and `off` to the side of it, from the middle of the circle
    const at = (along, off, long, wide, fx, fy, bx, by) => {
      const cx = x + dx * along - dy * off, cy = y + dy * along + dx * off, w = dx ? long : wide, h = dx ? wide : long;
      house([cx - w / 2, cy - h / 2, w, h], facing(fx, fy), x + dx * bx - dy * by, y + dy * bx + dx * by, 5.5);
    };
    for (const d of [-12, 12]) {
      at(44.5, d, 19, 20, -dx, -dy, 26.4, d);
      for (const side of [-1, 1]) at(d, 43.5 * side, 22, 17, dy * side, -dx * side, d, 26.4 * side);
    }
  }
  for (const road of m.roads) {
    const [p, q] = road.split(' ');
    if (/^(in|out)$/.test(p) || /^(in|out)$/.test(q)) continue;
    const [ax, ay] = m.nodes[p], [bx, by] = m.nodes[q], across = ay === by;
    const lo = across ? Math.min(ax, bx) : Math.min(ay, by), hi = across ? Math.max(ax, bx) : Math.max(ay, by);
    for (const side of [-1, 1]) for (let t = lo - 18; t < hi;) {
      const long = across ? 22 : 18, mid = t + long / 2;
      const ok = across ? house([t, side < 0 ? ay - 38 : ay + 21, long, 17], side < 0 ? 'down' : 'up', mid, ay + 15 * side)
                        : house([side < 0 ? ax - 38 : ax + 21, t, 17, long], side < 0 ? 'right' : 'left', ax + 15 * side, mid);
      t += ok ? long + 4 + Math.floor(r() * 5) : 2;
    }
    // the centre line stops short of junctions, turning circles and bridges
    const end = n => (isDeadEnd(m, n) ? 34 : 18), low = (across ? ax < bx : ay < by) ? p : q, high = low === p ? q : p;
    let from = lo + end(low);
    const crossed = m.bridges.map(b => (across ? [b.x, b.y - ay] : [b.y, b.x - ax])).filter(([t, off]) => off === 0 && t > lo && t < hi);
    for (const to of [...crossed.map(([t]) => t - 20).sort((i, j) => i - j), hi - end(high)]) {
      (across ? m.dashesAcross : m.dashesDown).push(across ? [from, ay, to - from - 3] : [ax, from, to - from - 3]);
      from = to + 40;
    }
  }
  // which houses put bins out in the standard layout, and which are the shops
  const order = [...m.houses];
  for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
  if (order.length < m.bins) throw new Error(`${m.name} only has room for ${order.length} houses`);
  order.slice(0, m.bins).forEach(h => { h.hasBin = true; });
  m.shops = order.slice(0, m.shopCount);

  const spot = (w, h) => [Math.round(r() * (m.w - w)), Math.round(r() * (m.h - h)), w, h];
  for (let i = 0; i < 4000 && m.ponds.length < m.pondCount; i++) {
    const b = spot(28 + Math.floor(r() * 12), 18 + Math.floor(r() * 8));
    if (free(b, 5)) { m.ponds.push(b); boxes.push(b); }
  }
  for (let i = 0; i < 2500; i++) {
    const b = spot(10, 10);
    if (free(b, 1)) { m.trees.push([b[0] + 5, b[1] + 5]); boxes.push(b); }
  }
}

function buildMap(def) {
  const m = { w: W, h: MAP_H, ...def, best: 0, houses: [], links: {}, backgrounds: {} };
  for (const n in m.nodes) m.links[n] = [];
  for (const road of m.roads) {
    const [p, q] = road.split(' ');
    m.links[p].push(q); m.links[q].push(p);
  }
  // (a depot with one gate has two roads on top of one another there)
  m.crossroads = Object.keys(m.nodes).filter(n => m.links[n].length === 4 && !(m.links[n].includes('in') && m.links[n].includes('out')));
  m.bridges = (m.bridges || []).map(([x, y, over]) => ({ x, y, across: over === 'across', road: m.roadHalf, band: m.bandHalf }));
  m.roadRects = m.roads.map(r => roadRect(m, r, m.roadHalf));
  m.bandRects = m.roads.map(r => roadRect(m, r, m.bandHalf));
  // turning circles: centre, the direction the road runs in, and radii with and without pavement
  m.bulbs = Object.keys(m.nodes).filter(n => isDeadEnd(m, n)).map(n => {
    const [x, y] = m.nodes[n];
    return { x, y, ...heading(m, m.links[n][0], n), road: BULB_R, band: BULB_R + m.bandHalf - m.roadHalf };
  });
  m.nav = buildNav(m);

  if (m.depot) { furnish(m); return m; }

  // Each house faces the road; its bin waits on the pavement in front of it, at `spot`. `hasBin`
  // is the standard layout, which sets how many bins the map has; see binSpots.
  const r = rng(m.seed);
  m.addHouses((x, y, w, h, face, bx, by, garden = m.garden[face]) =>
    m.houses.push({ x, y, w, h, face, garden, roof: ROOFS[Math.floor(r() * ROOFS.length)],
                    spot: { x: bx, y: by }, hasBin: r() < m.binChance }));
  return m;
}

// Rectangle [x0, y0, x1, y1] covered by a road, squared off at its nodes. The ends at `in`
// and `out` run on past the lorry, because crew can be behind it there.
function roadRect(m, road, half) {
  const pts = road.split(' ').map(n => ({ n, x: m.nodes[n][0], y: m.nodes[n][1] }));
  const across = pts[0].y === pts[1].y;
  const box = [Infinity, Infinity, -Infinity, -Infinity];
  for (const { n, x, y } of pts) {
    const along = n === 'in' || n === 'out' ? (m.depot ? 20 : 48) : half;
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
function isDeadEnd(m, node) { return m.links[node].length === 1 && node !== 'in' && node !== 'out'; }

// Is (x, y) in the square where two roads cross at bridge `b`, and so on it or under it?
const atBridge = (b, x, y) => Math.abs(x - b.x) < b.band - 0.01 && Math.abs(y - b.y) < b.band - 0.01;

// The lights for traffic heading east or west (`across`), or else north or south, at time t.
function signal(across, t) {
  const at = (t + (across ? RED_TIME : 0)) % (2 * RED_TIME);
  if (at < RED_TIME) return at < RED_TIME - AMBER_TIME ? 'red' : 'redamber';
  return at < 2 * RED_TIME - AMBER_TIME ? 'green' : 'amber';
}
const isRed = (m, node, dx) => m.crossroads.includes(node) && signal(dx !== 0, G.t).startsWith('red');

// Ways out of `node` for a lorry arriving from `from`: { left, right, straight } (driver's
// view). It only turns back at the end of a cul-de-sac, and never leaves by the entrance.
function waysOn(m, from, node, never = 'in') {
  if (isDeadEnd(m, node)) return { straight: from };
  const h = heading(m, from, node), ways = {};
  for (const next of m.links[node]) {
    if (next === from || next === never) continue;
    const o = heading(m, node, next);
    if (h.dx * o.dx + h.dy * o.dy < 0) continue;   // straight back into the depot it has just left
    const cross = h.dx * o.dy - h.dy * o.dx;      // y points down, so positive is a right turn
    ways[cross > 0 ? 'right' : cross < 0 ? 'left' : 'straight'] = next;
  }
  return ways;
}

// The same for a lorry reversing along `seg` to where it starts. The driver still faces forwards,
// so left and right swap over. It can back up to the entrance, but not out of the exit.
function waysBack(m, seg) {
  const { left: right, right: left, straight } = waysOn(m, seg.to, seg.from, 'out');
  return { ...(left && { left }), ...(right && { right }), ...(straight && { straight }) };
}

// Inside corners of a set of joined rectangles: points where exactly one of the four
// quadrants around them is off the street. (ox, oy) points into that quadrant. Roads don't
// join at a bridge, so there are none there.
function insideCorners(rects, bridges) {
  const inside = (x, y) => rects.some(r => x > r[0] && x < r[2] && y > r[1] && y < r[3]);
  const corners = [];
  const xs = new Set(rects.flatMap(r => [r[0], r[2]])), ys = new Set(rects.flatMap(r => [r[1], r[3]]));
  for (const x of xs) for (const y of ys) {
    if (bridges.some(b => Math.abs(x - b.x) <= b.band && Math.abs(y - b.y) <= b.band)) continue;
    const off = [[-1, -1], [1, -1], [-1, 1], [1, 1]].filter(([i, j]) => !inside(x + i, y + j));
    if (off.length === 1) corners.push({ x, y, ox: off[0][0], oy: off[0][1] });
  }
  return corners;
}

// ---------------------------------------------------------------- walking routes
// Crew can walk anywhere on the roads and pavements. The shortest walk is either a
// straight line or bends only at the inside corners of the streets, which include the two
// where a road opens out into a turning circle. A point at a bridge has `over`: true on top of
// it, false underneath. The only way from one to the other is round by the streets.
function buildNav(m) {
  const rects = m.bandRects;
  // small local copies: reading them through `m` in clear() is many times slower
  const rounds = m.bulbs.map(o => ({ x: o.x, y: o.y, r: o.band }));
  const bridges = m.bridges;
  // A straight line across the square at a bridge has to come and go by the same road.
  function keepsLevel(b, p, q) {
    const half = b.band - 0.01, dx = q.x - p.x, dy = q.y - p.y;
    let t0 = 0, t1 = 1, from = null, to = null;            // the road it comes in and goes out by
    for (const [at, d, across] of [[p.x - b.x, dx, true], [p.y - b.y, dy, false]]) {
      if (Math.abs(d) < 1e-9) { if (Math.abs(at) >= half) return true; continue; }
      const u = (-half - at) / d, v = (half - at) / d, lo = Math.min(u, v), hi = Math.max(u, v);
      if (lo > t0) { t0 = lo; from = across; }
      if (hi < t1) { t1 = hi; to = across; }
    }
    if (t1 - t0 < 1e-9) return true;
    if (from === null) from = !!p.over === b.across;
    if (to === null) to = !!q.over === b.across;
    return from === to;
  }
  // Is the straight line from a to b entirely on the streets?
  function clear(a, b) {
    for (const o of bridges) if (!keepsLevel(o, a, b)) return false;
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
    for (const o of rounds) {
      const dx = b.x - a.x, dy = b.y - a.y, fx = a.x - o.x, fy = a.y - o.y;
      const A = dx * dx + dy * dy, half = fx * dx + fy * dy, c = fx * fx + fy * fy - (o.r + E) ** 2;
      if (A < 1e-9) { if (c <= 0) return true; continue; }
      const disc = half * half - A * c;
      if (disc < 0) continue;
      const t0 = Math.max(0, (-half - Math.sqrt(disc)) / A), t1 = Math.min(1, (-half + Math.sqrt(disc)) / A);
      if (t0 <= t1) spans.push([t0, t1]);
    }
    spans.sort((p, q) => p[0] - q[0]);
    let reach = 0;
    for (const [t0, t1] of spans) { if (t0 > reach + 1e-9) break; reach = Math.max(reach, t1); }
    return spans.length > 0 && spans[0][0] <= 0 && reach >= 1;
  }

  // The turning points sit 2px out from the inside corners so crew don't brush the gardens.
  const corners = insideCorners(rects, m.bridges).map(c => ({ x: c.x - 2 * c.ox, y: c.y - 2 * c.oy, over: false }));
  for (const o of m.bulbs) for (const side of [-1, 1]) {
    const back = Math.sqrt(o.band ** 2 - m.bandHalf ** 2) - 2, out = side * (m.bandHalf - 2);
    corners.push({ x: o.x - o.dx * back + o.dy * out, y: o.y - o.dy * back - o.dx * out, over: false });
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
  // The points are copied so that clear() always sees the same kind of object, which is much faster.
  const point = p => ({ x: p.x, y: p.y, over: !!p.over });
  return function walk(from0, to0) {
    const a = point(from0), b = point(to0);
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
// Once round a turning circle, clockwise as in Britain: bear left, circle to the right, then
// bear left again to end where it started, facing back the way it came.
function turnRound({ x, y, dx, dy }) {
  const bend = Math.atan2(TURN_IN, SWING_R);
  const arcs = [[SWING_R, -1, bend], [TURN_R, 1, Math.PI + 2 * bend], [SWING_R, -1, bend]];
  return {
    len: arcs.reduce((sum, [r, , angle]) => sum + r * angle, 0),
    pointAt(t) {
      let px = x - dx * TURN_IN, py = y - dy * TURN_IN, way = Math.atan2(dy, dx);
      for (const [r, side, angle] of arcs) {
        const a = Math.min(angle, t / r), to = way + side * a;
        px += side * r * (Math.sin(to) - Math.sin(way));
        py -= side * r * (Math.cos(to) - Math.cos(way));
        way = to;
        if ((t -= r * angle) <= 0) break;
      }
      return { x: px, y: py, dx: Math.cos(way), dy: Math.sin(way) };
    },
  };
}

// The roads driven so far plus the one the lorry is on. It grows at every node, so the
// lorry's position is still a single distance `s`, and the crew's spot behind it follows
// the way it really came. There is one segment per road; leaving a cul-de-sac, the segment
// starts with the turn (`turn`), and the straight part begins at (ax, ay) after it.
// Reversing takes roads off the end again, and can put a different one behind the lorry.
function newRoute(m) {
  function segment(from, to, start) {
    const h = heading(m, from, to);
    let [ax, ay] = m.nodes[from], [bx, by] = m.nodes[to], turn = null;
    if (isDeadEnd(m, from)) {
      turn = turnRound({ x: ax, y: ay, dx: -h.dx, dy: -h.dy });
      ax += h.dx * TURN_IN; ay += h.dy * TURN_IN;
    }
    if (isDeadEnd(m, to)) { bx -= h.dx * TURN_IN; by -= h.dy * TURN_IN; }
    const len = Math.hypot(bx - ax, by - ay) + (turn ? turn.len : 0);
    return { ax, ay, ...h, len, start, turn, from, to };
  }
  const route = {
    segs: [], total: 0, from: null, to: 'in',
    passed: [],                      // every node in order, there and back, ending with the one ahead
    note(...nodes) { for (const n of nodes) if (route.passed.at(-1) !== n) route.passed.push(n); },
    update() {
      const last = route.segs.at(-1);
      route.from = last.from; route.to = last.to; route.total = last.start + last.len;
    },
    extend(next) {
      route.segs.push(segment(route.to, next, route.total));
      route.update();
      route.note(route.from, route.to);
    },
    // Reversing: the road behind segment i is now the one from `next`...
    backOnto(i, next) {
      const { from, start } = route.segs[i];
      if (i && route.segs[i - 1].from === next) return;        // the way it came
      const seg = segment(next, from, 0);
      seg.start = start - seg.len;
      route.segs.splice(0, i, seg);
    },
    // ...and roads the lorry has backed out of are dropped.
    retreat(s) {
      while (route.segs.length > 1 && s < route.segs.at(-1).start) {
        route.segs.pop();
        route.update();
        route.note(route.to, route.from);
      }
    },
    // Position and heading at distance s along the route (extrapolates past both ends).
    pointAt(s) {
      const segs = route.segs;
      let i = segs.length - 1;
      while (i > 0 && s < segs[i].start) i--;
      const seg = segs[i];
      let t = s - seg.start;
      if (seg.turn) {
        if (t < seg.turn.len) return seg.turn.pointAt(t);
        t -= seg.turn.len;
      }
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
    '£': '011 010 111 010 111', '<': '001 010 100 010 001', '>': '100 010 001 010 100',
    '+': '000 010 111 010 000', '%': '101 001 010 100 101', "'": '010 010 000 000 000', ' ': '000 000 000 000 000',
  };
  for (const k in g) FONT[k] = g[k].split(' ');
})();

const glyphOf = ch => FONT[ch] || FONT['?'];

// Text goes through the current skin; positions and heights are the same in both.
function textWidth(str, scale = 1) {
  str = String(str).toUpperCase();
  return skin.textWidth(str, scale);
}

function drawText(g, str, x, y, colour, scale = 1, shadow = null) {
  str = String(str).toUpperCase();
  if (shadow) skin.text(g, str, x + scale, y + scale, shadow, scale);
  skin.text(g, str, x, y, colour, scale);
}

function bitmapWidth(str, scale = 1) {
  let w = 0;
  for (const ch of str) w += glyphOf(ch)[0].length + 1;
  return Math.max(0, w - 1) * scale;
}

function bitmapText(ctx, str, x, y, colour, scale) {
  ctx.fillStyle = colour;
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
  drawText(ctx, str, skin.snap((W - textWidth(str, scale)) / 2), cy, colour, scale, shadow);
}

// ---------------------------------------------------------------- sprites
const BIN_FULL = ['.wr.y.', 'KLLLLK', '.BBBB.', '.BhBB.', '.BhBB.', '.BBBB.', '.K..K.'];
const BIN_EMPTY = ['......', 'KLLLLK', '.BBBB.', '.BhBB.', '.BhBB.', '.BBBB.', '.K..K.'];
const BIN_PAL = { K: '#111', L: '#2b2f36', B: '#4b5563', h: '#6b7280', w: '#eee', r: '#c0392b', y: '#e0c040' };

// a green recycling bag with black handles
const BAG = ['K...K', '.K.K.', '.GGG.', 'GgGGG', 'GgGGD', '.GDD.'];
const BAG_FLAT = ['K...K', '.KKK.', 'GgGGD'];         // empty, lying on the ground
const BAG_PAL = { K: '#111', G: '#2fa84a', g: '#7ee08a', D: '#1c7a33' };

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

// ---------------------------------------------------------------- seasons and weather
// How the scenery being drawn should look: `scenery` sets these from the game. Free play is
// always a dry summer's day.
const SEASONS = ['SPRING', 'SUMMER', 'AUTUMN', 'WINTER'];
let look = 'SUMMER', wet = false;
const roomy = m => (m.w * m.h) / (W * MAP_H);       // how many screens a map fills

const CLASSIC_LOOKS = {
  SPRING: { shadow: '#3a7a2c', grass: '#5cb043', dark: '#459433', light: '#ffe15a', tree: ['#a34f74', '#e58bb0', '#ffc6da'] },
  SUMMER: { shadow: C.shadow, grass: C.grass, dark: C.grassDark, light: C.grassLight, tree: [C.treeDark, C.tree, C.treeLight] },
  AUTUMN: { shadow: '#5f6428', grass: '#8d9440', dark: '#747a31', light: '#d9822b', tree: ['#7a3d14', '#c4622a', '#e8a33a'] },
  WINTER: { shadow: '#a9bcc8', grass: '#dfe9ee', dark: '#c3d3dc', light: '#ffffff', tree: ['#4a6b5c', '#a9c2bd', '#ffffff'] },
};

// Where the puddles lie on a wet day: on the tarmac, clear of any bridge.
function puddles(m) {
  const r = rng(m.seed + 99), spots = [];
  for (let i = 0; i < 9000 && spots.length < 12 * roomy(m); i++) {
    const x = Math.round(r() * m.w), y = Math.round(r() * m.h), size = 3 + Math.floor(r() * 4);
    if (m.roadRects.some(b => x > b[0] + size + 1 && x < b[2] - size - 1 && y > b[1] + 4 && y < b[3] - 4)
      && !m.bridges.some(b => Math.abs(x - b.x) < 30 && Math.abs(y - b.y) < 30)
      && !spots.some(p => Math.hypot(p.x - x, p.y - y) < 30)) spots.push({ x, y, size });
  }
  return spots;
}

// ---------------------------------------------------------------- classic skin
function classicDepot(g, { yard: [x, y, w, h], shed: [sx, sy, sw, sh], pit: [px, py, pw, ph] }) {
  rect(g, x, y, w, h, '#5a5d63'); rect(g, x + 1, y + 1, w - 2, h - 2, '#85898f');
  for (let i = x + 9; i < x + w - 1; i += 9) rect(g, i, y + 1, 1, h - 2, '#797d83');
  for (let i = y + 9; i < y + h - 1; i += 9) rect(g, x + 1, i, w - 2, 1, '#797d83');
  rect(g, px, py, pw, ph, C.yellow); rect(g, px + 1, py + 1, pw - 2, ph - 2, '#2b2520');
  const r = rng(px), junk = ['#6b4a2f', '#4b5563', '#8a8f98', '#2fa84a', '#c0392b', '#e0c040', '#eeeeee'];
  for (let i = 0; i < pw * ph / 7; i++) rect(g, px + 2 + Math.floor(r() * (pw - 5)), py + 2 + Math.floor(r() * (ph - 5)), 2, 2, junk[Math.floor(r() * junk.length)]);
  rect(g, sx + 2, sy + 2, sw, sh, '#50545a');
  rect(g, sx, sy, sw, sh, '#1d5e20'); rect(g, sx + 1, sy + 1, sw - 2, sh - 2, look === 'WINTER' ? '#eef4f8' : '#3a9d3a');
  for (let i = sy + 4; i < sy + sh - 1; i += 4) rect(g, sx + 1, i, sw - 2, 1, look === 'WINTER' ? '#cfdbe3' : '#2f8a2f');
  const mid = sy + Math.floor(sh / 2);
  rect(g, sx + 1, mid - 5, sw - 2, 9, C.black);
  bitmapText(g, 'DEPOT', sx + Math.floor((sw - 19) / 2), mid - 3, C.white, 1);
}

function classicGround(m) {
  const cv = document.createElement('canvas');
  cv.width = m.w; cv.height = m.h;
  const g = cv.getContext('2d');
  const r = rng(42);

  const { grass, dark, light } = CLASSIC_LOOKS[look];
  rect(g, 0, 0, m.w, m.h, grass);
  for (let i = 0; i < 700 * roomy(m); i++)
    rect(g, Math.floor(r() * m.w), Math.floor(r() * m.h), 1, 1, r() < 0.6 ? dark : light);

  // pavements with a paving grid, then kerbs, then roads
  const fill = ([x0, y0, x1, y1], grow, colour) =>
    rect(g, x0 - grow, y0 - grow, x1 - x0 + 2 * grow, y1 - y0 + 2 * grow, colour);
  const round = (o, radius, colour) => {        // a circle in whole pixels, row by row
    for (let y = -radius; y < radius; y++) {
      const half = Math.round(Math.sqrt(radius * radius - (y + 0.5) ** 2));
      rect(g, o.x - half, o.y + y, 2 * half, 1, colour);
    }
  };
  for (const b of m.bandRects) fill(b, 0, C.pave);
  for (const o of m.bulbs) {
    round(o, o.band, C.pave);
    for (let y = o.y - o.band; y < o.y + o.band; y++) {
      const half = Math.round(Math.sqrt(o.band ** 2 - (y + 0.5 - o.y) ** 2));
      if (y % 8 === 0) rect(g, o.x - half, y, 2 * half, 1, C.paveLine);
      else for (let x = Math.ceil((o.x - half) / 8) * 8; x < o.x + half; x += 8) rect(g, x, y, 1, 1, C.paveLine);
    }
  }
  for (const [x0, y0, x1, y1] of m.bandRects) {
    for (let px = Math.ceil(x0 / 8) * 8; px < x1; px += 8) rect(g, px, y0, 1, y1 - y0, C.paveLine);
    for (let py = Math.ceil(y0 / 8) * 8; py < y1; py += 8) rect(g, x0, py, x1 - x0, 1, C.paveLine);
  }
  for (const b of m.roadRects) fill(b, 1, C.kerb);
  for (const o of m.bulbs) round(o, o.road + 1, C.kerb);
  for (const b of m.roadRects) fill(b, 0, C.road);
  for (const o of m.bulbs) round(o, o.road, C.road);

  for (const [x, y, len] of m.dashesDown) for (let i = 0; i < len; i += 8) rect(g, x - 1, y + i, 2, 4, C.dash);
  for (const [x, y, len] of m.dashesAcross) for (let i = 0; i < len; i += 8) rect(g, x + i, y - 1, 4, 2, C.dash);
  for (const [x, y] of giveWayMarks(m)) rect(g, x, y, 2, 2, C.dash);
  for (const [txt, x, y] of m.signs) drawText(g, txt, x, y, C.dash);
  for (const [x, y, way] of m.arrows) {
    if (way === 'right') rect(g, x, y, 8, 2, C.dash);
    else rect(g, x, way === 'up' ? y + 2 : y, 2, 8, C.dash);
    for (let i = 0; i < 3; i++) {
      if (way === 'right') rect(g, x + 9 - i, y - i, 1, 2 + 2 * i, C.dash);
      else rect(g, x - i, way === 'up' ? y + i : y + 10 - i, 2 + 2 * i, 1, C.dash);
    }
  }

  if (m.depot) classicDepot(g, m.depot);
  if (wet) for (const { x, y, size } of puddles(m)) {
    rect(g, x - size, y - 1, 2 * size, 3, '#6f8fae'); rect(g, x - size + 1, y - 2, 2 * size - 2, 5, '#6f8fae'); rect(g, x - size + 2, y - 1, 3, 1, '#b5cde0');
  }
  for (const [x, y, w, h] of m.ponds) {
    const ice = look === 'WINTER';
    rect(g, x - 1, y - 1, w + 2, h + 2, ice ? '#8fb0c2' : C.treeDark);
    rect(g, x, y, w, h, ice ? '#bcdcec' : C.water);
    rect(g, x + 4, y + 4, 8, 1, C.waterLight); rect(g, x + 18, y + 12, 10, 1, C.waterLight);
  }
  for (const [x, y] of m.trees) drawTree(g, x, y);
  return cv;
}

// The bridges' decks, drawn over whatever is passing underneath.
function classicDecks(m) {
  const cv = document.createElement('canvas');
  cv.width = m.w; cv.height = m.h;
  const g = cv.getContext('2d');
  for (const { x, y, across, band, road } of m.bridges) {
    // u runs along the bridge and v across it, from its middle
    const part = (u, v, w, h, colour) => (across ? rect(g, x + u, y + v, w, h, colour) : rect(g, x + v, y + u, h, w, colour));
    const half = band + 3;
    g.globalAlpha = 0.45;
    if (across) rect(g, x - band, y + band + 2, 2 * band, 4, C.black);
    else rect(g, x + band + 2, y - band, 4, 2 * band, C.black);
    g.globalAlpha = 1;
    part(-half, -band, 2 * half, 2 * band, C.pave);
    for (let u = -half + 5; u < half; u += 8) part(u, -band, 1, 2 * band, C.paveLine);
    part(-half, -road - 1, 2 * half, 2 * road + 2, C.kerb);
    part(-half, -road, 2 * half, 2 * road, C.road);
    for (let u = -16; u < 16; u += 8) part(u, -1, 4, 2, C.dash);
    for (const v of [-band - 3, band]) {                 // brick parapets
      part(-half, v, 2 * half, 3, C.brick);
      part(-half, v + 1, 2 * half, 1, '#c26a52');
    }
  }
  return cv;
}

// The houses, some of them shops today.
function classicBuildings(g, m, shops) {
  for (const h of m.houses) if (!shops.includes(h)) drawHouse(g, h);
  for (const { x, y, w, h, face } of shops) {
    const down = face === 'down', up = face === 'up', cx = x + Math.floor(w / 2), cy = y + Math.floor(h / 2);
    const gap = m.garden[face];                          // paved as far as the street
    rect(g, x - (face === 'left' ? gap : 0), y - (up ? gap : 0), w + (up || down ? 0 : gap), h + (up || down ? gap : 0), C.pave);
    rect(g, x + 2, y + 2, w, h, CLASSIC_LOOKS[look].shadow);
    rect(g, x, y, w, h, '#4d4f57'); rect(g, x + 1, y + 1, w - 2, h - 2, look === 'WINTER' ? '#f6fafc' : '#8f939d');
    for (let i = 0; i < (up || down ? w : h); i++) {     // striped awning
      const c = Math.floor(i / 2) % 2 ? C.white : '#d32f2f';
      if (up || down) rect(g, x + i, down ? y + h - 1 : y - 2, 1, 3, c);
      else rect(g, face === 'right' ? x + w - 1 : x - 2, y + i, 3, 1, c);
    }
    rect(g, cx - 9, cy - 5, 18, 9, '#123a7a'); rect(g, cx - 9, cy - 5, 18, 1, C.yellow); rect(g, cx - 9, cy + 3, 18, 1, C.yellow);
    bitmapText(g, 'SHOP', cx - 7, cy - 3, C.white, 1);
  }
}

// The dotted line across the driver's side wherever the lorry can't go straight on:
// top-left corners of 2x2 marks.
function giveWayMarks(m) {
  const marks = [];
  for (const node in m.nodes) {
    if (!isJunction(m, node)) continue;
    for (const from of m.links[node]) {
      if ((from === 'in' && !m.depot) || from === 'out' || waysOn(m, from, node).straight) continue;
      const h = heading(m, from, node), [x, y] = m.nodes[node], back = m.roadHalf + 2;
      for (let i = 1; i < m.roadHalf; i += 3) {
        const side = i + 1;      // to the driver's left, which is (dy, -dx)
        marks.push([x - h.dx * back + h.dy * side - 1, y - h.dy * back - h.dx * side - 1]);
      }
    }
  }
  return marks;
}

// The solid line across the driver's side at a crossroads: rectangles. They are painted the colour
// of the light they belong to, for anybody who doesn't know which light is whose.
function stopLines(m) {
  return m.crossroads.flatMap(node => m.links[node].filter(from => from !== 'out').map(from => {
    const h = heading(m, from, node), [x, y] = m.nodes[node], back = m.roadHalf + 2, wide = m.roadHalf - 2;
    const cx = x - h.dx * back + h.dy * (1 + wide / 2), cy = y - h.dy * back - h.dx * (1 + wide / 2);
    return { across: h.dx !== 0, box: h.dx ? [cx - 1, cy - wide / 2, 2, wide] : [cx - wide / 2, cy - 1, wide, 2] };
  }));
}

// The traffic lights: one for each way in, on the pavement at the driver's left. They stand a little
// way back from the corner, so that it is clear which road each one is for.
const LIGHT_BACK = 8;
function signalPosts(m) {
  return m.crossroads.flatMap(node => m.links[node].filter(from => from !== 'out').map(from => {
    const h = heading(m, from, node), [x, y] = m.nodes[node], back = m.roadHalf + 4 + LIGHT_BACK, out = m.roadHalf + 3;
    // the lamps are drawn above the foot of the post, so on a road up the screen the foot goes further down
    return { x: x - h.dx * back + h.dy * out, y: y - h.dy * back - h.dx * out + (h.dy ? 6 : 0), across: h.dx !== 0 };
  }));
}

function drawTree(g, x, y) {
  rect(g, x - 3, y - 2, 8, 8, CLASSIC_LOOKS[look].shadow);
  const [dark, mid, light] = CLASSIC_LOOKS[look === 'SPRING' && (x + y) % 3 ? 'SUMMER' : look].tree;     // some of them in blossom
  rect(g, x - 4, y - 3, 8, 6, dark); rect(g, x - 3, y - 4, 6, 8, dark);
  rect(g, x - 3, y - 3, 6, 6, mid);
  rect(g, x - 2, y - 2, 2, 2, light);
}

function drawHouse(g, h) {
  const { x, y, w, h: hh, face, garden } = h, roof = look === 'WINTER' ? { ...h.roof, light: '#f6fafc', mid: '#d3dfe7' } : h.roof;
  const cx = x + Math.floor(w / 2), cy = y + Math.floor(hh / 2);
  // garden path from the front door to the pavement
  const pw = 4;
  if (face === 'right') rect(g, x + w, cy - pw / 2, garden, pw, C.path);
  if (face === 'left') rect(g, x - garden, cy - pw / 2, garden, pw, C.path);
  if (face === 'down') rect(g, cx - pw / 2, y + hh, pw, garden, C.path);
  if (face === 'up') rect(g, cx - pw / 2, y - garden, pw, garden, C.path);

  rect(g, x + 2, y + 2, w, hh, CLASSIC_LOOKS[look].shadow);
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

// Both rear indicators flash while the lorry reverses, unless it is indicating a turn.
const reversingLamps = () => G.lorry.reversing && !G.lorry.stopped && !G.lorry.indicator && blinkOn();
const crewColour = w => w.colour || CREW_COLOURS[w.id];
const blinkOn = () => Math.floor(G.t * 5) % 2 === 0;

function drawClassicLorry() {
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
  if (reversingLamps()) {
    for (const y of [-9, 6]) { rect(ctx, -14, y, 4, 3, '#ff9100'); rect(ctx, -13, y + 1, 2, 1, '#fff3c4'); }
    rect(ctx, -14, -2, 1, 4, C.white);
  }
  ctx.restore();
}

const classic = {
  smooth: false,
  snap: Math.round,
  ground: classicGround,
  buildings: classicBuildings,
  decks: classicDecks,
  lorry: drawClassicLorry,
  bin(x, y, full) { drawSprite(ctx, full ? BIN_FULL : BIN_EMPTY, Math.round(x) - 3, Math.round(y) - 4, BIN_PAL); },
  bigBin(x, y, full, blue) {
    x = Math.round(x); y = Math.round(y);
    const [light, mid, dark] = blue ? ['#6aa9ff', '#1f66c8', '#123f80'] : ['#ff7a6e', '#d62b22', '#8c1712'];
    rect(ctx, x - 3, y + 3, 1, 1, C.black); rect(ctx, x + 2, y + 3, 1, 1, C.black);
    rect(ctx, x - 3, y, 6, 3, mid); rect(ctx, x + 2, y, 1, 3, dark);
    rect(ctx, x - 2, y + 1, 4, 1, dark);
    if (full) { rect(ctx, x - 2, y - 3, 2, 1, C.white); rect(ctx, x + 1, y - 3, 1, 1, C.yellow); }
    rect(ctx, x - 4, y - 2, 8, 2, dark); rect(ctx, x - 4, y - 2, 7, 1, light);
  },
  stopLine(box, state) { rect(ctx, ...box.map(Math.round), { red: '#b9544d', redamber: '#b9544d', amber: '#c2924a', green: '#5c9e70' }[state]); },
  signal(x, y, state) {
    x = Math.round(x); y = Math.round(y);
    rect(ctx, x, y - 3, 1, 4, '#555');
    rect(ctx, x - 2, y - 13, 5, 11, C.white); rect(ctx, x - 1, y - 12, 3, 9, C.black);
    rect(ctx, x, y - 11, 1, 1, '#5a1b17'); rect(ctx, x, y - 8, 1, 1, '#5a3d00'); rect(ctx, x, y - 5, 1, 1, '#14421a');
    if (state.startsWith('red')) rect(ctx, x - 1, y - 12, 3, 3, C.red);
    if (state.endsWith('amber')) rect(ctx, x - 1, y - 9, 3, 3, C.orange);
    if (state === 'green') rect(ctx, x - 1, y - 6, 3, 3, C.green);
  },
  bag(x, y, full) { drawSprite(ctx, full ? BAG : BAG_FLAT, Math.round(x) - 2, Math.round(y) - (full ? 3 : 0), BAG_PAL); },
  worker(w) {
    const frame = w.moving && Math.floor(G.t * 8) % 2 ? WORKER_B : WORKER_A;
    const pal = { H: crewColour(w), S: '#f1c27d', O: '#ff8f00', Y: '#fff59d', D: '#263238', K: '#111' };
    drawSprite(ctx, frame, Math.round(w.x) - 2, Math.round(w.y) - 6, pal);
  },
  badge(id, x, y, onHud) {
    drawText(ctx, String(id + 1), Math.round(x), Math.round(y), CREW_COLOURS[id], 1, onHud ? null : C.black);
  },
  progress(x, y, f) {
    x = Math.round(x); y = Math.round(y);
    rect(ctx, x - 6, y - 18, 12, 3, C.black);
    rect(ctx, x - 5, y - 17, Math.round(10 * f), 1, C.orange);
  },
  alert(x, y) {                // an exclamation mark standing on (x, y)
    x = Math.round(x); y = Math.round(y);
    rect(ctx, x - 2, y - 10, 5, 10, C.black);
    rect(ctx, x - 1, y - 9, 3, 5, C.red); rect(ctx, x - 1, y - 3, 3, 2, C.red);
  },
  hudBar() { rect(ctx, 0, 0, W, HUD_H, C.hud); rect(ctx, 0, HUD_H - 1, W, 1, '#333'); },
  panel(x, y, w, h) {
    rect(ctx, x, y, w, h, C.white);
    rect(ctx, x + 1, y + 1, w - 2, h - 2, C.black);
    rect(ctx, x + 2, y + 2, w - 4, h - 4, '#1b1b2a');
  },
  drop(x, y) { x = Math.round(x); y = Math.round(y); rect(ctx, x, y, 1, 3, '#a9c7e8'); rect(ctx, x - 1, y + 3, 1, 3, '#a9c7e8'); },
  flake(x, y, size) { rect(ctx, Math.round(x), Math.round(y), size > 1 ? 2 : 1, size > 1 ? 2 : 1, C.white); },
  bird(x, y, face, flap) {
    x = Math.round(x); y = Math.round(y);
    rect(ctx, x + 6, y + 14, 5, 1, 'rgba(0,0,0,0.3)');
    rect(ctx, x - 2, y, 5, 2, '#263238'); rect(ctx, x + (face > 0 ? 3 : -3), y, 1, 1, C.orange);
    for (const side of [-1, 1]) rect(ctx, x + (side < 0 ? -5 : 2), y + (flap > 0 ? -2 : 1), 4, 1, '#455a64');
  },
  junk(x, y, i) { rect(ctx, Math.round(x) - 1, Math.round(y) - 1, 3, 3, ['#6b4a2f', '#4b5563', '#eeeeee', '#2fa84a', '#c0392b', '#e0c040'][i % 6]); },
  plate: (x, y, w, h, colour) => rect(ctx, Math.round(x), Math.round(y), Math.round(w), Math.round(h), colour),
  textWidth: bitmapWidth,
  text: bitmapText,
};

// ---------------------------------------------------------------- modern skin
// Drawn with smooth shapes in the same 320x256 units, on a canvas `res` times larger.
// Light comes from the top left; shadows fall to the bottom right.
const modern = (() => {
  const FONT_STACK = '"Trebuchet MS", "Segoe UI", system-ui, sans-serif';
  const ROOF_COLOURS = ['#c4573a', '#a8443a', '#d08347', '#6f7f90', '#4f5b69', '#8a6248', '#9a8f7c', '#5f7a72'];
  const FLOWERS = ['#ff7aa2', '#ffd84d', '#ffffff', '#c58bff', '#ff8a4c'];

  // Lighten (f > 0) or darken (f < 0) a #rrggbb colour.
  function tint(hex, f) {
    const to = f > 0 ? 255 : 0, k = Math.min(1, Math.abs(f)), n = parseInt(hex.slice(1), 16);
    const ch = shift => { const v = (n >> shift) & 255; return Math.round(v + (to - v) * k); };
    return `rgb(${ch(16)},${ch(8)},${ch(0)})`;
  }
  function lin(g, x0, y0, x1, y1, ...colours) {
    const gr = g.createLinearGradient(x0, y0, x1, y1);
    colours.forEach((c, i) => gr.addColorStop(i / (colours.length - 1), c));
    return gr;
  }
  function rad(g, x, y, r, ...colours) {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    colours.forEach((c, i) => gr.addColorStop(i / (colours.length - 1), c));
    return gr;
  }
  function box(g, x, y, w, h, r, fill) {
    g.beginPath(); g.roundRect(x, y, w, h, r); g.fillStyle = fill; g.fill();
  }
  function oval(g, x, y, rx, ry, fill) {
    g.beginPath(); g.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); g.fillStyle = fill; g.fill();
  }
  const disc = (g, x, y, r, fill) => oval(g, x, y, r, r, fill);
  function trace(g, pts) {
    g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath();
  }
  // Run `draw` with a soft shadow. Shadow offsets ignore rotation, so the light stays put.
  function shadowed(g, size, draw) {
    g.save();
    g.shadowColor = 'rgba(12,28,16,0.5)';
    g.shadowOffsetX = g.shadowOffsetY = size * res;
    g.shadowBlur = size * res;
    draw();
    g.restore();
  }
  function layer(m, draw) {
    const cv = document.createElement('canvas');
    cv.width = Math.round(m.w * res); cv.height = Math.round(m.h * res);
    const g = cv.getContext('2d');
    g.scale(res, res);
    draw(g);
    return cv;
  }

  // ---- streets
  // Fill a set of joined road rectangles, rounding the outside corners (radius `outer`) and
  // the inside ones (radius `inner`). `grow` pushes the whole outline outwards.
  function fillStreets(g, m, rects, grow, outer, inner, fill) {
    g.fillStyle = fill;
    g.beginPath();
    for (const [x0, y0, x1, y1] of rects)
      g.roundRect(x0 - grow, y0 - grow, x1 - x0 + 2 * grow, y1 - y0 + 2 * grow, outer + grow);
    g.fill();
    for (const { x, y, ox, oy } of insideCorners(rects, m.bridges)) {
      const cx = x + ox * grow, cy = y + oy * grow, r = inner - grow;
      g.beginPath();
      g.moveTo(cx - ox, cy - oy);
      g.lineTo(cx + ox * r, cy - oy);
      g.lineTo(cx + ox * r, cy);
      g.arcTo(cx, cy, cx, cy + oy * r, r);
      g.lineTo(cx - ox, cy + oy * r);
      g.closePath();
      g.fill();
    }
  }

  // Fill the turning circles, of radius `size(bulb)`, easing the road (`half` wide each side
  // of its middle) into them with a curve of radius `inner`.
  function fillBulbs(g, m, size, half, grow, inner, fill) {
    g.fillStyle = fill;
    for (const o of m.bulbs) {
      const R = size(o), out = half + inner, back = Math.sqrt((R + inner) ** 2 - out * out), r = inner - grow;
      disc(g, o.x, o.y, R + grow, fill);
      g.save();
      g.translate(o.x, o.y);
      g.rotate(Math.atan2(o.dy, o.dx));                        // the road now comes in from the left
      for (const side of [-1, 1]) {
        g.save();
        g.scale(1, side);
        const end = Math.atan2(-out, back), low = half + grow - 2;
        g.beginPath();
        g.moveTo(-back, low);
        g.arc(-back, out, r, -Math.PI / 2, end);
        g.lineTo(-back + r * Math.cos(end), low);
        g.closePath();
        g.fill();
        g.restore();
      }
      g.restore();
    }
  }

  function pavementLayer(m) {
    return layer(m, g => {
      const r = rng(5);
      fillStreets(g, m, m.bandRects, 0, 14, 5, '#a9a59d');
      fillBulbs(g, m, o => o.band, m.bandHalf, 0, 6, '#a9a59d');
      fillStreets(g, m, m.bandRects, -0.5, 14, 5, '#cbc7be');
      fillBulbs(g, m, o => o.band, m.bandHalf, -0.5, 6, '#cbc7be');
      g.globalCompositeOperation = 'source-atop';
      for (let y = 0; y < m.h; y += 4) for (let x = 0; x < m.w; x += 4) {
        const v = r();
        g.fillStyle = v < 0.5 ? `rgba(80,70,60,${v * 0.16})` : `rgba(255,255,255,${(v - 0.5) * 0.3})`;
        g.fillRect(x, y, 4, 4);
      }
      g.fillStyle = 'rgba(95,88,78,0.28)';
      for (let x = 0; x < m.w; x += 4) g.fillRect(x, 0, 0.25, m.h);
      for (let y = 0; y < m.h; y += 4) g.fillRect(0, y, m.w, 0.25);
    });
  }

  function roadLayer(m) {
    return layer(m, g => {
      const r = rng(9);
      fillStreets(g, m, m.roadRects, 1, 8, 7, '#e4e1d9');         // kerb stones
      fillBulbs(g, m, o => o.road, m.roadHalf, 1, 12, '#e4e1d9');
      fillStreets(g, m, m.roadRects, 0, 8, 7, '#34363c');         // gutter
      fillBulbs(g, m, o => o.road, m.roadHalf, 0, 12, '#34363c');
      fillStreets(g, m, m.roadRects, -0.9, 8, 7, '#53565e');      // tarmac
      fillBulbs(g, m, o => o.road, m.roadHalf, -0.9, 12, '#53565e');
      g.globalCompositeOperation = 'source-atop';
      const inner = (x, y) => m.roadRects.some(b => x > b[0] + 2 && x < b[2] - 2 && y > b[1] + 2 && y < b[3] - 2)
        || m.bulbs.some(o => Math.hypot(x - o.x, y - o.y) < o.road - 2);
      for (let i = 0; i < 9000 * roomy(m); i++) {
        const x = r() * m.w, y = r() * m.h, v = r();
        if (!inner(x, y)) continue;
        g.fillStyle = v < 0.5 ? 'rgba(20,22,26,0.22)' : 'rgba(255,255,255,0.10)';
        g.fillRect(x, y, 0.45, 0.45);
      }
      for (let i = 0; i < 60 * roomy(m); i++) {                // repairs and drain covers
        const x = r() * m.w, y = r() * m.h, w = 4 + r() * 7, h = 3 + r() * 4, v = r();
        if (!inner(x, y) || !inner(x + w, y + h)) continue;
        if (v < 0.6) box(g, x, y, w, h, 0.8, 'rgba(30,32,38,0.25)');
        else {
          disc(g, x, y, 1.7, '#3a3c42'); disc(g, x, y, 1.35, '#6a6d74');
          for (let k = -1; k <= 1; k++) g.fillStyle = '#44474d', g.fillRect(x - 0.9, y + k * 0.7 - 0.12, 1.8, 0.25);
        }
      }
    });
  }

  function drawMarkings(g, m) {
    const paint = 'rgba(246,244,236,0.88)';
    for (const [x, y, len] of m.dashesDown) for (let i = 0; i < len; i += 8) box(g, x - 0.6, y + i, 1.2, 4.4, 0.4, paint);
    for (const [x, y, len] of m.dashesAcross) for (let i = 0; i < len; i += 8) box(g, x + i, y - 0.6, 4.4, 1.2, 0.4, paint);
    for (const [x, y] of giveWayMarks(m)) box(g, x + 0.1, y + 0.1, 1.8, 1.8, 0.4, paint);
    for (const [txt, x, y] of m.signs) drawText(g, txt, x, y, paint);
    for (const [x, y, way] of m.arrows) {
      g.save();
      if (way === 'up') g.translate(x + 1, y);
      if (way === 'down') { g.translate(x + 1, y + 11); g.rotate(Math.PI); }
      if (way === 'right') { g.translate(x + 10, y + 1); g.rotate(Math.PI / 2); }
      g.fillStyle = paint;
      trace(g, [[0, 0], [3, 4], [0.7, 4], [0.7, 10], [-0.7, 10], [-0.7, 4], [-3, 4]]);
      g.fill();
      g.restore();
    }
  }

  // ---- scenery
  // Colours for each season: the grass, its blades, what is dotted about on it, and the trees.
  const LOOKS = {
    SPRING: { grass: ['#8fcf66', '#70b652'], blades: ['rgba(36,100,38,0.36)', 'rgba(225,250,150,0.5)'], dots: ['#ffe15a', '#ffffff', '#ffb3d1'], many: 3,
              trees: ['#7dbb4e', '#ef9fc0', '#f4c9da', '#8fc65c'] },
    SUMMER: { grass: ['#7dbb58', '#62a549'], blades: ['rgba(36,92,38,0.38)', 'rgba(205,235,130,0.45)'], dots: ['#ffffff', '#ffe15a'], many: 1,
              trees: ['#3f8a3c', '#2f7350', '#7a9a3a', '#e08fae'] },
    AUTUMN: { grass: ['#a8ad5a', '#8c9448'], blades: ['rgba(90,80,30,0.36)', 'rgba(230,205,120,0.45)'], dots: ['#d9742b', '#c4512d', '#e3ad35'], many: 5,
              trees: ['#d3782b', '#bb4a2c', '#dba733', '#93703a'] },
    WINTER: { grass: ['#f1f6f9', '#dbe6ec'], blades: ['rgba(110,140,130,0.35)', 'rgba(255,255,255,0.8)'], dots: ['#ffffff'], many: 2,
              trees: ['#3a6e58', '#31604f', '#467a62', '#2f5b4b'] },
  };
  const SNOW = '#edf3f8';

  function drawGrass(g, m) {
    const r = rng(42), { grass, blades, dots, many } = LOOKS[look], area = roomy(m);
    g.fillStyle = lin(g, 0, 0, m.w, m.h, ...grass);
    g.fillRect(0, 0, m.w, m.h);
    const [low, high] = look === 'WINTER' ? ['120,150,170', '255,255,255'] : ['38,96,40', '190,225,110'];
    for (let i = 0; i < 90 * area; i++) {
      const x = r() * m.w, y = r() * m.h, s = 10 + r() * 22;
      const c = r() < 0.5 ? low : high;
      disc(g, x, y, s, rad(g, x, y, s, `rgba(${c},0.20)`, `rgba(${c},0)`));
    }
    g.lineWidth = 0.3; g.lineCap = 'round';
    for (let i = 0; i < 3200 * area; i++) {
      const x = r() * m.w, y = r() * m.h;
      g.strokeStyle = r() < 0.6 ? blades[0] : blades[1];
      g.beginPath(); g.moveTo(x, y); g.lineTo(x + (r() - 0.5) * 0.9, y - 0.8 - r() * 0.8); g.stroke();
    }
    for (let i = 0; i < 130 * many * area; i++) disc(g, r() * m.w, r() * m.h, look === 'AUTUMN' ? 0.6 : 0.4, dots[look === 'SUMMER' ? (r() < 0.6 ? 0 : 1) : Math.floor(r() * dots.length)]);
  }

  function drawPuddles(g, m) {
    for (const { x, y, size } of puddles(m)) {
      oval(g, x, y, size + 0.5, 3.1, 'rgba(25,32,42,0.45)');
      oval(g, x + size * 0.6, y + 1, size * 0.7, 2, 'rgba(25,32,42,0.45)');
      oval(g, x, y, size, 2.6, lin(g, x, y - 2.6, x, y + 2.6, '#a9c4dc', '#6d8dab'));
      oval(g, x + size * 0.6, y + 1, size * 0.6, 1.6, '#7f9fbb');
      oval(g, x - size * 0.3, y - 1, size * 0.4, 0.4, 'rgba(255,255,255,0.7)');
    }
  }

  // ---- the depot: a concrete yard with a fence, a shed and the tip
  function drawDepot(g, { yard: [x, y, w, h], shed: [sx, sy, sw, sh], pit: [px, py, pw, ph] }) {
    box(g, x, y, w, h, 2, '#5f646b');
    box(g, x + 0.8, y + 0.8, w - 1.6, h - 1.6, 1.4, lin(g, x, y, x + w, y + h, '#a5a9ad', '#8d9196'));
    g.fillStyle = 'rgba(40,44,50,0.25)';
    for (let i = x + 9; i < x + w - 1; i += 9) g.fillRect(i, y + 1, 0.3, h - 2);
    for (let i = y + 9; i < y + h - 1; i += 9) g.fillRect(x + 1, i, w - 2, 0.3);
    const r = rng(px + py), junk = ['#6b4a2f', '#4b5563', '#9aa1a9', '#2fa84a', '#c0392b', '#e0c040', '#f0f0ec', '#1f2327'];
    box(g, px, py, pw, ph, 1, '#2a2622');
    for (let i = 0; i < pw * ph / 3; i++) {
      const a = r() * 6.3, d = Math.sqrt(r());
      disc(g, px + pw / 2 + Math.cos(a) * d * (pw / 2 - 1.8), py + ph / 2 + Math.sin(a) * d * (ph / 2 - 1.8), 0.7 + r() * 0.9, junk[Math.floor(r() * junk.length)]);
    }
    for (let i = 0; i < pw; i += 2) for (const v of [py - 0.8, py + ph - 0.4]) box(g, px + i, v, Math.min(2, pw - i), 1.2, 0, i % 4 ? '#1d1f22' : '#f4c430');
    for (let i = 0; i < ph; i += 2) for (const u of [px - 0.8, px + pw - 0.4]) box(g, u, py + i, 1.2, Math.min(2, ph - i), 0, i % 4 ? '#1d1f22' : '#f4c430');
    const roof = look === 'WINTER' ? SNOW : '#4a9a58';
    shadowed(g, 1.8, () => box(g, sx, sy, sw, sh, 0.8, '#22522c'));
    box(g, sx + 0.7, sy + 0.7, sw - 1.4, sh - 1.4, 0.4, lin(g, sx, 0, sx + sw, 0, tint(roof, 0.12), tint(roof, -0.12)));
    for (let i = sy + 3; i < sy + sh - 1; i += 2.4) box(g, sx + 0.7, i, sw - 1.4, 0.35, 0, 'rgba(15,45,25,0.25)');
    const cy = sy + sh / 2;
    box(g, sx + 1, cy - 4.5, sw - 2, 9, 1, '#17324a');
    drawText(g, 'DEPOT', sx + sw / 2 - textWidth('DEPOT') / 2, cy - 2.5, '#ffffff');
  }

  function drawPond(g, [x, y, w, h]) {
    const rr = Math.min(w, h) * 0.45, r = rng(x * 31 + y);
    box(g, x - 2.2, y - 2.2, w + 4.4, h + 4.4, rr + 2, look === 'WINTER' ? '#c4d5de' : '#4f8a3c');
    box(g, x - 1.2, y - 1.2, w + 2.4, h + 2.4, rr + 1, '#d8c795');
    box(g, x, y, w, h, rr, look === 'WINTER' ? lin(g, x, y, x + w, y + h, '#b9d6e4', '#e2f0f6', '#cfe4ee') : lin(g, x, y, x + w, y + h, '#2f7fae', '#4fb0d3', '#7fd0e2'));
    g.save();
    g.beginPath(); g.roundRect(x, y, w, h, rr); g.clip();
    g.strokeStyle = 'rgba(10,50,80,0.35)'; g.lineWidth = 1.6;
    g.beginPath(); g.roundRect(x - 0.8, y - 0.8, w + 3, h + 3, rr); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 0.35;
    for (let i = 0; i < 6; i++) {
      const cx = x + w * (0.2 + 0.6 * r()), cy = y + h * (0.2 + 0.6 * r());
      g.beginPath(); g.ellipse(cx, cy, 2.5 + r() * 3, 0.8, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
    }
    g.restore();
    if (look !== 'WINTER') for (let i = 0; i < 4; i++) {        // water lilies
      const a = 0.4 + i * 1.7, cx = x + w / 2 + Math.cos(a) * w * 0.34, cy = y + h / 2 + Math.sin(a) * h * 0.3;
      oval(g, cx, cy, 1.5, 1.1, '#3f8f45'); oval(g, cx - 0.2, cy - 0.2, 1, 0.7, '#62b357');
      if (i % 2) disc(g, cx, cy - 0.2, 0.5, '#ffb3cf');
    }
  }

  function drawTree(g, x, y) {
    const r = rng(x * 131 + y * 17), kind = r(), size = 4.2 + r() * 1.3;
    const base = LOOKS[look].trees[kind < 0.6 ? 0 : kind < 0.8 ? 1 : kind < 0.92 ? 2 : 3];
    if (look === 'WINTER' && kind < 0.6) {                    // bare branches
      oval(g, x + 1.2, y + 1.2, size * 0.8, size * 0.7, 'rgba(12,28,40,0.16)');
      g.lineCap = 'round';
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7 + r() * 0.4, d = size * (0.75 + r() * 0.35), bx = x + Math.cos(a) * d, by = y + Math.sin(a) * d;
        g.strokeStyle = '#6b5547'; g.lineWidth = 0.7;
        g.beginPath(); g.moveTo(x, y); g.lineTo(bx, by); g.stroke();
        g.strokeStyle = '#ffffff'; g.lineWidth = 0.35;
        g.beginPath(); g.moveTo(x, y - 0.3); g.lineTo(bx, by - 0.3); g.stroke();
      }
      disc(g, x, y, 1, '#5a4639');
      return;
    }
    shadowed(g, 1.5, () => disc(g, x, y, size, tint(base, -0.35)));
    const n = 7, turn = r() * 6;
    for (let i = 0; i < n; i++) {
      const a = turn + (i / n) * Math.PI * 2, lx = x + Math.cos(a) * size * 0.68, ly = y + Math.sin(a) * size * 0.68;
      const lit = -(Math.cos(a) * 0.5 + Math.sin(a) * 0.8) * 0.2;
      disc(g, lx, ly, size * 0.45, tint(base, lit - 0.08));
    }
    disc(g, x - 0.3, y - 0.4, size * 0.72, rad(g, x - size * 0.3, y - size * 0.4, size, tint(base, 0.32), tint(base, 0)));
    for (let i = 0; i < 9; i++) {
      const a = r() * 6.3, d = r() * size * 0.75;
      disc(g, x + Math.cos(a) * d - 0.4, y + Math.sin(a) * d - 0.4, 0.45 + r() * 0.4, tint(base, r() < 0.65 ? 0.38 : -0.2));
    }
    if (look === 'WINTER') for (let i = 0; i < 5; i++) disc(g, x - 0.8 + Math.cos(i * 1.3) * size * 0.45, y - 1 + Math.sin(i * 1.3) * size * 0.4, size * 0.28, '#ffffff');
  }

  // ---- houses
  // Drawn facing down the page and rotated into place: x runs along the street, y towards
  // it, and the front wall is always at y = depth / 2. Everything else varies by seed.
  function drawHouse(g, h) {
    const r = rng(h.x * 977 + h.y * 131 + 7);
    const pick = list => list[Math.floor(r() * list.length)];
    const sideways = h.face === 'left' || h.face === 'right';
    const angle = { down: 0, left: Math.PI / 2, up: Math.PI, right: -Math.PI / 2 }[h.face];
    const width = (sideways ? h.h : h.w) - r() * 2.5, plot = sideways ? h.w : h.h;
    const front = plot / 2, back = -plot / 2 + r() * 2.5, half = width / 2;
    const style = pick(['hip', 'hip', 'gable', 'gable', 'cross', 'wing', 'wing', 'flat']);
    const bare = style === 'flat' ? pick(['#d9d5ca', '#b9bec2', '#c9b9a2']) : tintBase(pick(ROOF_COLOURS), r);
    const snowy = look === 'WINTER', colour = snowy ? SNOW : bare, edge = snowy ? 0.9 : 0.3;      // the roof shows round the edge of the snow
    const side = r() < 0.5 ? -1 : 1;

    g.save();
    g.translate(h.x + h.w / 2, h.y + h.h / 2);
    g.rotate(angle);

    // garden path, with a lawn edge, then shrubs and flowers along the front
    const slabs = pick(['#dccba3', '#c9c3b8', '#c58f72']);
    box(g, -1.9, front - 8, 3.8, 8 + h.garden + 0.6, 0.5, tint(slabs, -0.22));
    box(g, -1.6, front - 8, 3.2, 8 + h.garden + 0.6, 0.4, slabs);
    g.fillStyle = 'rgba(70,55,40,0.3)';
    for (let y = front - 7; y < front + h.garden; y += 1.6) g.fillRect(-1.6, y, 3.2, 0.25);

    // a sloping roof surface: `nx, ny` points downhill, and decides how much light it gets
    const slope = (pts, nx, ny) => {
      const wx = nx * Math.cos(angle) - ny * Math.sin(angle), wy = nx * Math.sin(angle) + ny * Math.cos(angle);
      const light = -(wx * 0.5 + wy * 0.85) * 0.24;
      const along = pts.map(([x, y]) => x * nx + y * ny), lo = Math.min(...along), hi = Math.max(...along);
      g.save();
      trace(g, pts);
      g.fillStyle = lin(g, nx * lo, ny * lo, nx * hi, ny * hi, tint(colour, light + 0.08), tint(colour, light - 0.1));
      g.fill();
      g.clip();
      for (let t = lo + 1.3; t < hi; t += 1.3) {               // rows of tiles
        g.strokeStyle = snowy ? 'rgba(90,120,150,0.12)' : 'rgba(30,15,10,0.22)'; g.lineWidth = 0.28;
        g.beginPath(); g.moveTo(nx * t - ny * 40, ny * t + nx * 40); g.lineTo(nx * t + ny * 40, ny * t - nx * 40); g.stroke();
      }
      g.restore();
    };
    const ridge = (...pts) => {
      g.strokeStyle = tint(colour, 0.34); g.lineWidth = 0.7; g.lineCap = 'round';
      g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke();
    };
    // roof outline with a shadow and soft corners; `draw` fills in the slopes
    const roof = (x0, y0, x1, y1, draw) => {
      shadowed(g, 1.5, () => box(g, x0, y0, x1 - x0, y1 - y0, 1.6, tint(bare, snowy ? -0.15 : -0.5)));
      g.save();
      g.beginPath(); g.roundRect(x0 + edge, y0 + edge, x1 - x0 - 2 * edge, y1 - y0 - 2 * edge, 1.4); g.clip();
      draw();
      g.restore();
    };
    const alongRoof = (x0, y0, x1, y1) => roof(x0, y0, x1, y1, () => {      // ridge along the street
      const m = (y0 + y1) / 2;
      slope([[x0, y0], [x1, y0], [x1, m], [x0, m]], 0, -1);
      slope([[x0, m], [x1, m], [x1, y1], [x0, y1]], 0, 1);
      ridge([x0, m], [x1, m]);
    });

    let chimney = [side * half * 0.55, back + (front - back) * 0.3];
    let panel = null;                   // where a skylight or solar panel can go
    if (style === 'hip') {
      roof(-half, back, half, front, () => {
        const k = Math.min(half, (front - back) / 2) * 0.95, m = (back + front) / 2;
        const wide = half >= (front - back) / 2;
        const a = wide ? [-half + k, m] : [0, back + k], b = wide ? [half - k, m] : [0, front - k];
        const [tl, tr, br, bl] = [[-half, back], [half, back], [half, front], [-half, front]];
        if (wide) {
          slope([tl, tr, b, a], 0, -1); slope([bl, br, b, a], 0, 1);
          slope([tl, bl, a], -1, 0); slope([tr, br, b], 1, 0);
          ridge(tl, a, b, tr); ridge(bl, a); ridge(br, b);
        } else {
          slope([tl, bl, b, a], -1, 0); slope([tr, br, b, a], 1, 0);
          slope([tl, tr, a], 0, -1); slope([bl, br, b], 0, 1);
          ridge(tl, a, b, bl); ridge(tr, a); ridge(br, b);
        }
      });
    } else if (style === 'gable') {
      alongRoof(-half, back, half, front);
      panel = [-side * half * 0.45, front - (front - back) * 0.25];
    } else if (style === 'cross') {
      roof(-half, back, half, front, () => {
        slope([[-half, back], [0, back], [0, front], [-half, front]], -1, 0);
        slope([[half, back], [0, back], [0, front], [half, front]], 1, 0);
        ridge([0, back], [0, front]);
      });
      panel = [-side * half * 0.5, (back + front) / 2];
    } else if (style === 'wing') {
      // main roof along the back with a wing reaching forward on one side, patio on the other
      const eave = back + (front - back) * 0.64, wing = half * 0.46, wx = side * (half - wing);
      box(g, -side * half - (side < 0 ? half * 1.1 : 0), eave, half * 1.1, front - eave - 0.3, 0.8, snowy ? '#e3eaf0' : '#cfc4ae');
      const px = -side * half * 0.62;
      disc(g, px, front - 2, 1.2, '#4f9a48'); disc(g, px - 0.3, front - 2.3, 0.7, '#7cc262');
      alongRoof(-half, back, half, eave);
      roof(wx - wing, eave - 0.8, wx + wing, front, () => {
        slope([[wx - wing, eave - 1], [wx, eave - 1], [wx, front], [wx - wing, front]], -1, 0);
        slope([[wx + wing, eave - 1], [wx, eave - 1], [wx, front], [wx + wing, front]], 1, 0);
      });
      const top = (back + eave) / 2 + 0.6;                    // the wing runs up into the main roof
      slope([[wx - wing, eave], [wx, eave], [wx, top]], -1, 0);
      slope([[wx + wing, eave], [wx, eave], [wx, top]], 1, 0);
      ridge([wx, top], [wx, front - 0.5]);
      chimney = [-side * half * 0.6, back + (eave - back) * 0.3];
      panel = [-side * half * 0.35, back + (eave - back) * 0.74];
    } else {
      roof(-half, back, half, front, () => {
        g.fillStyle = tint(colour, 0.25); g.fillRect(-half, back, width, front - back);
        box(g, -half + 1.2, back + 1.2, width - 2.4, front - back - 2.4, 1, tint(colour, -0.12));
        box(g, -half + 1.7, back + 1.7, width - 2.9, front - back - 2.9, 0.8, colour);
      });
      const gx = side * half * 0.42, gy = (back + front) / 2;   // roof terrace
      box(g, gx - 2.8, gy - 3.2, 5.6, 6.4, 0.8, snowy ? '#ffffff' : '#6f9d55');
      if (!snowy) for (let i = 0; i < 6; i++) disc(g, gx - 1.8 + (i % 3) * 1.8, gy - 1.5 + Math.floor(i / 3) * 3, 0.8, i % 2 ? '#8fc46c' : '#4f8440');
      chimney = null;
      panel = [-side * half * 0.42, gy];
    }

    if (panel) {
      const [px, py] = panel, solar = r() < 0.4;
      if (solar) {
        box(g, px - 2.7, py - 1.6, 5.4, 3.2, 0.3, '#dfe6ee');
        for (let i = 0; i < 6; i++) box(g, px - 2.4 + (i % 3) * 1.65, py - 1.3 + Math.floor(i / 3) * 1.35, 1.5, 1.2, 0.15, lin(g, px - 2, py - 2, px + 2, py + 2, '#3c62a8', '#1c2f5c'));
      } else if (r() < 0.75) {
        for (const dx of style === 'cross' ? [0] : [-1.6, 1.6]) {
          box(g, px + dx - 1.1, py - 1.2, 2.2, 2.4, 0.4, '#f1efe8');
          box(g, px + dx - 0.75, py - 0.85, 1.5, 1.7, 0.25, lin(g, px, py - 1, px + 1, py + 1, '#cdeefc', '#5b9cc4'));
        }
      }
    }
    if (chimney) {
      const [cx, cy] = chimney;
      shadowed(g, 0.9, () => box(g, cx - 1.4, cy - 1.4, 2.8, 2.8, 0.5, '#8d4a38'));
      box(g, cx - 1.1, cy - 1.1, 2.2, 2.2, 0.4, '#b5694f');
      disc(g, cx, cy, 0.7, '#2c2220');
    }

    // porch over the front door (the wing style has its door set back beside the patio)
    const porch = pick(['#f3efe4', '#3f6e8c', '#8c3f3f', '#4d7a55']);
    shadowed(g, 0.7, () => box(g, -2.4, front - 1.4, 4.8, 2.4, 0.7, tint(porch, -0.2)));
    box(g, -2.1, front - 1.2, 4.2, 1.7, 0.5, porch);
    if (snowy) box(g, -2, front - 1.2, 4, 1, 0.5, '#ffffff');

    const bloom = pick(FLOWERS), hedge = r() < 0.35;
    for (const s of [-1, 1]) {
      if (hedge) {
        const x0 = s < 0 ? -half + 0.5 : 3.2;
        box(g, x0, front + 0.5, half - 3.7, 1.7, 0.8, '#3d7d3a'); box(g, x0 + 0.2, front + 0.5, half - 4.1, 0.9, 0.5, '#5fa64f');
      } else for (let x = 3.8; x < half - 0.5; x += 1.5 + r()) {
        const bx = s * x, by = front + 1.1 + r() * 0.5;
        disc(g, bx, by, 0.75 + r() * 0.35, '#3f8440');
        disc(g, bx - 0.2, by - 0.2, 0.5, r() < 0.55 && !snowy ? bloom : snowy ? '#ffffff' : '#6fb35a');
      }
    }
    g.restore();
  }
  // A slightly different shade of a roof colour, still as #rrggbb.
  function tintBase(hex, r) {
    const d = (r() - 0.5) * 26;
    return '#' + [1, 3, 5].map(i => Math.round(Math.max(0, Math.min(255, parseInt(hex.substr(i, 2), 16) + d))).toString(16).padStart(2, '0')).join('');
  }

  // ---- shops
  function drawShop(g, { x, y, w, h, face, garden }) {
    const cx = x + w / 2, cy = y + h / 2;
    const angle = { down: 0, left: Math.PI / 2, up: Math.PI, right: -Math.PI / 2 }[face];
    const wide = face === 'up' || face === 'down' ? w : h, deep = face === 'up' || face === 'down' ? h : w;
    g.save();
    g.translate(cx, cy);
    g.rotate(angle);                                           // the front is now at the bottom, as for the houses
    box(g, -wide / 2, deep / 2 - 3, wide, garden + 3, 0.4, '#bdb8ae');
    g.fillStyle = 'rgba(70,60,50,0.25)';
    for (let u = -wide / 2 + 3; u < wide / 2; u += 3) g.fillRect(u, deep / 2, 0.25, garden);
    shadowed(g, 1.6, () => box(g, -wide / 2, -deep / 2, wide, deep, 0.8, '#6d6a66'));
    box(g, -wide / 2 + 0.7, -deep / 2 + 0.7, wide - 1.4, deep - 1.4, 0.5, '#a9a7a2');      // flat roof inside a low wall
    box(g, -wide / 2 + 1.3, -deep / 2 + 1.3, wide - 2.1, deep - 2.1, 0.4, look === 'WINTER' ? '#f6fafc' : '#bdbbb5');
    for (const u of [-wide / 2 + 4, wide / 2 - 4]) {           // air conditioning
      box(g, u - 1.5, -deep / 2 + 1.6, 3, 2.2, 0.3, '#e6e8ea'); disc(g, u, -deep / 2 + 2.7, 0.8, '#7c858d');
    }
    shadowed(g, 0.8, () => box(g, -wide / 2, deep / 2 - 1.2, wide, 3, 0.4, '#b3271e'));
    const stripes = Math.floor(wide / 2);
    for (let i = 0; i < stripes; i++)
      box(g, -wide / 2 + (i * wide) / stripes, deep / 2 - 1.2, wide / stripes, 3, 0.3, i % 2 ? '#fbf7ee' : '#d8352a');
    g.restore();
    // the sign is always the right way up
    const sw = Math.min(w - 0.6, 18.4);
    shadowed(g, 0.7, () => box(g, cx - sw / 2, cy - 4.4, sw, 8.6, 1, '#f5c93a'));
    box(g, cx - sw / 2 + 0.6, cy - 3.8, sw - 1.2, 7.4, 0.7, '#14458f');
    drawText(g, 'SHOP', cx - textWidth('SHOP') / 2, cy - 2.6, '#ffffff');
  }

  // ---- bridges
  function deckLayer(m) {
    return layer(m, g => {
      for (const { x, y, across, band, road } of m.bridges) {
        const half = band + 3;
        g.save();
        g.translate(x, y);
        if (!across) g.rotate(Math.PI / 2);
        // the shadow on the road below: a dark band close in, fading out
        for (const [d, f] of [[7, 0.14], [5, 0.2], [3, 0.3]]) {
          g.fillStyle = `rgba(8,12,18,${f})`;
          g.fillRect(-band, -band - 3 - d * 0.5, 2 * band, 2 * band + 6 + d);
        }
        box(g, -half, -band, 2 * half, 2 * band, 0, '#cbc7be');
        g.fillStyle = 'rgba(95,88,78,0.28)';
        for (let u = -half + 1; u < half; u += 4) g.fillRect(u, -band, 0.25, 2 * band);
        for (const v of [-band + 3, band - 3]) g.fillRect(-half, v, 2 * half, 0.25);
        box(g, -half, -road - 1, 2 * half, 2 * road + 2, 0, '#e4e1d9');
        box(g, -half, -road, 2 * half, 2 * road, 0, '#34363c');
        box(g, -half, -road + 0.9, 2 * half, 2 * road - 1.8, 0, '#575a62');
        for (const u of [-band, band - 0.6]) box(g, u, -road, 0.6, 2 * road, 0, '#3b3d43');     // where the deck starts
        for (let u = -16; u < 16; u += 8) box(g, u, -0.6, 4.4, 1.2, 0.4, 'rgba(246,244,236,0.88)');
        for (const v of [-band - 3, band]) {                   // dark parapets with piers, to stand out from the pavement
          shadowed(g, 1.2, () => box(g, -half, v, 2 * half, 3, 0.4, '#2e3238'));
          box(g, -half + 0.4, v + 0.6, 2 * half - 0.8, 1.6, 0.3, '#5f666f');
          for (const u of [-half - 0.6, -1.8, half - 3]) { box(g, u, v - 0.5, 3.6, 4, 0.5, '#2e3238'); box(g, u + 0.6, v + 0.1, 2.4, 2.6, 0.4, '#7b838d'); }
        }
        g.restore();
      }
    });
  }

  // ---- moving things
  function drawLorry() {
    const L = G.lorry, p = G.route.pointAt(L.s), tail = G.route.pointAt(L.s - 14);
    const lit = G.mode === 'play';
    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.rotate(Math.atan2(p.y - tail.y, p.x - tail.x));       // swings round corners smoothly
    shadowed(ctx, 1.4, () => box(ctx, -13, -7, 26, 14, 2, '#17401c'));
    for (const x of [-10.5, -5.5, 7]) for (const y of [-8, 5.6]) box(ctx, x, y, 4.2, 2.4, 0.8, '#1d1f22');
    box(ctx, -13, -7, 18.4, 14, 1.8, '#1f5a27');                                  // body
    box(ctx, -12.4, -6.4, 17.2, 12.8, 1.4, lin(ctx, 0, -6.4, 0, 6.4, '#4fae52', '#76cc6d', '#4aa64e', '#2f7f39'));
    for (let x = -8.4; x < 4; x += 2.6) {
      box(ctx, x, -6, 0.5, 12, 0.2, 'rgba(18,70,28,0.45)'); box(ctx, x + 0.5, -6, 0.35, 12, 0.2, 'rgba(255,255,255,0.25)');
    }
    box(ctx, -8.8, -1.1, 13, 2.2, 0.6, '#ffd54a'); box(ctx, -8.8, -1.1, 13, 0.7, 0.3, '#ffe891');
    box(ctx, -13.2, -6, 4, 12, 1, '#5b6067'); box(ctx, -12.8, -4.9, 2.7, 9.8, 0.8, lin(ctx, -13, 0, -10, 0, '#17191c', '#3a3e44'));
    for (let y = -5.6; y < 5.6; y += 2.2) box(ctx, -13.4, y, 0.6, 1.1, 0.1, y % 4.4 < 0 ? '#f4c430' : '#d33c2c');
    box(ctx, 5.4, -5, 1.2, 10, 0.2, '#22262b');
    box(ctx, 6.2, -6.6, 7, 13.2, 2, '#aab2ba');                                   // cab
    box(ctx, 6.4, -6.3, 6.6, 12.6, 1.8, lin(ctx, 0, -6.3, 0, 6.3, '#ffffff', '#f4f6f8', '#cfd6dc'));
    box(ctx, 9.8, -5.3, 2.4, 10.6, 1, lin(ctx, 9.8, -5, 12.2, 5, '#bfe8fb', '#5fa9d0', '#2d6588'));
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    trace(ctx, [[10, -3.8], [12, -2.9], [12, -1.9], [10, -2.8]]); ctx.fill();
    for (const y of [-8, 6.9]) box(ctx, 9.6, y, 1.6, 1.1, 0.4, '#2a2e33');         // mirrors
    for (const y of [-5.6, 3.8]) box(ctx, 12.7, y, 0.8, 1.8, 0.4, '#fff6cf');      // headlamps
    for (const y of [-6.4, 4.6]) box(ctx, -13.6, y, 0.9, 1.8, 0.3, lit && L.stopped ? '#ff4a3d' : '#8c2620');
    if (lit && L.stopped && Math.floor(G.t * 4) % 2 === 0) {
      disc(ctx, 8, 0, 4.5, rad(ctx, 8, 0, 4.5, 'rgba(255,180,40,0.75)', 'rgba(255,180,40,0)'));
      disc(ctx, 8, 0, 1.2, '#ffd76a');
    } else disc(ctx, 8, 0, 1.2, '#c47a12');
    if (L.indicator && blinkOn()) {
      const y = L.indicator === 'left' ? -7.2 : 7.2;
      for (const x of [12, -12]) {
        disc(ctx, x, y, 5, rad(ctx, x, y, 5, 'rgba(255,150,0,0.9)', 'rgba(255,150,0,0)'));
        box(ctx, x - 1.6, y - 1, 3.2, 2, 0.9, '#ffb52e'); box(ctx, x - 0.8, y - 0.5, 1.6, 1, 0.5, '#fff6d8');
      }
    }
    if (L.reversing && !L.stopped) for (const y of [-3.2, 1.8]) box(ctx, -13.7, y, 0.9, 1.4, 0.3, '#ffffff');   // reversing lights
    if (reversingLamps()) for (const y of [-6.4, 6.4]) {
      disc(ctx, -13, y, 6, rad(ctx, -13, y, 6, 'rgba(255,150,0,0.95)', 'rgba(255,150,0,0)'));
      box(ctx, -14.2, y - 1.2, 2.6, 2.4, 0.9, '#ffb52e'); box(ctx, -13.7, y - 0.6, 1.4, 1.2, 0.5, '#fff6d8');
    }
    ctx.restore();
  }

  function drawBin(x, y, full) {
    oval(ctx, x + 0.6, y + 3, 3.1, 1, 'rgba(20,20,25,0.35)');
    for (const dx of [-1.7, 1.7]) disc(ctx, x + dx, y + 2.6, 0.8, '#17191c');
    ctx.beginPath();
    ctx.moveTo(x - 2.5, y - 1.8); ctx.lineTo(x + 2.5, y - 1.8);
    ctx.lineTo(x + 2, y + 2.2); ctx.quadraticCurveTo(x + 1.9, y + 2.8, x + 1.3, y + 2.8);
    ctx.lineTo(x - 1.3, y + 2.8); ctx.quadraticCurveTo(x - 1.9, y + 2.8, x - 2, y + 2.2);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, x - 2.5, 0, x + 2.5, 0, '#5b7188', '#7f97ae', '#3f5265'); ctx.fill();
    for (const dx of [-0.9, 0.9]) box(ctx, x + dx - 0.15, y - 0.8, 0.3, 2.8, 0.1, 'rgba(20,30,45,0.35)');
    if (full) {                                                // bags holding the lid up
      disc(ctx, x - 1, y - 2.7, 1.5, rad(ctx, x - 1.5, y - 3.3, 2, '#ffffff', '#c9ced4'));
      disc(ctx, x + 1.1, y - 2.6, 1.4, rad(ctx, x + 0.7, y - 3.2, 2, '#ff8a73', '#c0392b'));
      disc(ctx, x + 0.1, y - 3.4, 0.9, '#ffd95a');
      box(ctx, x - 3, y - 2.2, 6, 1, 0.5, '#33445a');
    } else {
      box(ctx, x - 3, y - 2.9, 6, 1.6, 0.8, '#33445a'); box(ctx, x - 2.5, y - 2.8, 5, 0.6, 0.3, '#7389a1');
    }
  }

  // A shop's bin: four castors, a ribbed body narrowing downwards and a wide lipped lid.
  const BIG_BIN = 0.7;       // its size, compared with the drawing below
  function drawBigBin(x, y, full, blue) {
    ctx.save();
    ctx.translate(x, y + 3); ctx.scale(BIG_BIN, BIG_BIN); ctx.translate(-x, -y - 3);
    const [light, base, dark] = blue ? ['#5b9cf0', '#1f63c4', '#123f82'] : ['#ff6a5c', '#d5281f', '#8f1510'];
    oval(ctx, x + 0.8, y + 4.4, 6, 1.2, 'rgba(20,20,25,0.38)');
    for (const dx of [-3.7, 3.5]) { disc(ctx, x + dx, y + 4, 1, '#17191c'); disc(ctx, x + dx, y + 4, 0.4, '#c9ced4'); }
    trace(ctx, [[x - 5.4, y - 2.4], [x + 5.4, y - 2.4], [x + 4.5, y + 3.6], [x - 4.5, y + 3.6]]);
    ctx.fillStyle = lin(ctx, x - 5.4, 0, x + 5.4, 0, base, light, base, dark); ctx.fill();
    for (const dy of [-0.6, 1.2]) box(ctx, x - 4.7, y + dy, 9.4, 0.35, 0.1, dark);
    ctx.strokeStyle = dark; ctx.lineWidth = 0.4;               // the handle at the end
    ctx.beginPath(); ctx.moveTo(x + 5.2, y - 1.4); ctx.lineTo(x + 6.2, y + 0.6); ctx.lineTo(x + 4.9, y + 0.8); ctx.stroke();
    if (full) {                                                // bags holding the lid up
      disc(ctx, x - 2.4, y - 3.4, 1.8, rad(ctx, x - 3, y - 4, 2.4, '#ffffff', '#c3c9cf'));
      disc(ctx, x + 0.6, y - 3.6, 1.7, rad(ctx, x + 0.1, y - 4.2, 2.3, '#565d66', '#23272c'));
      disc(ctx, x + 3, y - 3.3, 1.4, '#ffd95a');
      box(ctx, x - 6.1, y - 3.1, 12.2, 1.3, 0.5, dark); box(ctx, x - 6.1, y - 3.1, 12.2, 0.5, 0.25, light);
    } else {
      box(ctx, x - 4.9, y - 4.6, 9.8, 2.4, 1.1, base); box(ctx, x - 4.3, y - 4.4, 3.9, 0.9, 0.4, light); box(ctx, x + 0.5, y - 4.4, 3.9, 0.9, 0.4, light);
      box(ctx, x - 6.1, y - 3, 12.2, 1.2, 0.5, dark); box(ctx, x - 6.1, y - 3, 12.2, 0.5, 0.25, light);
    }
    ctx.restore();
  }

  function drawStopLine([x, y, w, h], state) {
    // like worn road paint: they should inform without drawing the eye from the rest of the map
    const colour = { red: '#b9544d', redamber: '#b9544d', amber: '#c2924a', green: '#5c9e70' }[state];
    ctx.save();
    ctx.shadowColor = colour; ctx.shadowBlur = 2 * res;        // just a hint of a glow
    box(ctx, x, y, w, h, 0.4, colour);
    ctx.restore();
  }

  function drawSignal(x, y, state) {
    oval(ctx, x + 0.6, y + 0.3, 1.8, 0.7, 'rgba(15,20,25,0.4)');
    box(ctx, x - 0.4, y - 4, 0.8, 4.3, 0.3, '#5d646b');
    box(ctx, x - 2.4, y - 13.4, 4.8, 10.4, 1, '#f4f4f0');      // white edge to the board, as in Britain
    box(ctx, x - 1.9, y - 12.9, 3.8, 9.4, 0.7, '#17191c');
    const lamp = (dy, on, bright, dull) => {
      if (on) disc(ctx, x, y + dy, 4, rad(ctx, x, y + dy, 4, bright + 'aa', bright + '00'));
      disc(ctx, x, y + dy, 1.3, on ? bright : dull);
      if (on) disc(ctx, x - 0.3, y + dy - 0.3, 0.45, '#ffffff');
    };
    lamp(-11.2, state.startsWith('red'), '#ff3b2f', '#4a1714');
    lamp(-8.2, state.endsWith('amber'), '#ffab1a', '#4a3410');
    lamp(-5.2, state === 'green', '#35e06a', '#123d1f');
  }

  function drawBag(x, y, full) {
    if (!full) {                                               // empty: flat, with the handles flopped over
      oval(ctx, x + 0.3, y + 2.5, 2.9, 0.7, 'rgba(20,20,25,0.3)');
      ctx.strokeStyle = '#15171a'; ctx.lineWidth = 0.6;
      for (const dx of [-1.1, 1.1]) { ctx.beginPath(); ctx.ellipse(x + dx, y + 0.9, 1, 0.8, 0, Math.PI, 0); ctx.stroke(); }
      box(ctx, x - 2.8, y + 1, 5.6, 1.6, 0.7, lin(ctx, x - 2.8, 0, x + 2.8, 0, '#2fa84a', '#4cc767', '#1c7a33'));
      box(ctx, x - 2.4, y + 0.8, 4.8, 0.5, 0.2, '#15171a');
      box(ctx, x - 1.8, y + 1.8, 2.8, 0.3, 0.1, 'rgba(10,60,25,0.5)');      // a crease
      return;
    }
    oval(ctx, x + 0.4, y + 2.6, 2.7, 0.9, 'rgba(20,20,25,0.35)');
    ctx.strokeStyle = '#15171a'; ctx.lineWidth = 0.7; ctx.lineCap = 'round';
    for (const dx of [-1, 1]) {                                // the two handles
      ctx.beginPath(); ctx.ellipse(x + dx, y - 2, 0.9, 1.6, dx * 0.35, Math.PI * 0.9, Math.PI * 2.1); ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x - 1.5, y - 2.1); ctx.lineTo(x + 1.5, y - 2.1);
    ctx.bezierCurveTo(x + 2.6, y - 0.8, x + 2.9, y + 1.2, x + 2.1, y + 2.7);
    ctx.lineTo(x - 2.1, y + 2.7);
    ctx.bezierCurveTo(x - 2.9, y + 1.2, x - 2.6, y - 0.8, x - 1.5, y - 2.1);
    ctx.closePath();
    ctx.fillStyle = lin(ctx, x - 2.7, 0, x + 2.7, 0, '#3cba58', '#58d873', '#1f8a3b'); ctx.fill();
    box(ctx, x - 1.6, y - 2.4, 3.2, 0.7, 0.3, '#15171a');      // the black hem they are sewn to
    box(ctx, x - 1.5, y - 0.9, 0.5, 2.4, 0.2, 'rgba(255,255,255,0.45)');
  }

  function drawWorker(w) {
    const { x, y } = w, crew = crewColour(w);
    const swing = w.moving ? Math.sin(G.t * 13) * 1 : 0;
    oval(ctx, x + 0.5, y + 0.2, 2.7, 1, 'rgba(15,20,25,0.4)');
    box(ctx, x - 1.6, y - 2.6 - Math.max(0, swing) * 0.7, 1.4, 2.8, 0.5, '#2b3a4a');
    box(ctx, x + 0.2, y - 2.6 - Math.max(0, -swing) * 0.7, 1.4, 2.8, 0.5, '#22303e');
    box(ctx, x - 2.7, y - 5.1 + swing * 0.4, 1.2, 2.8, 0.6, '#e56a00');
    box(ctx, x + 1.5, y - 5.1 - swing * 0.4, 1.2, 2.8, 0.6, '#c95a00');
    box(ctx, x - 1.9, y - 5.6, 3.8, 3.7, 1, lin(ctx, x - 2, 0, x + 2, 0, '#ffa033', '#f27a0a'));
    box(ctx, x - 1.9, y - 4, 3.8, 0.8, 0.1, '#fff7a8');
    disc(ctx, x + w.face * 0.2, y - 6.7, 1.5, '#f0c29a');
    ctx.beginPath(); ctx.arc(x, y - 7, 1.8, Math.PI, 0); ctx.closePath(); ctx.fillStyle = crew; ctx.fill();
    box(ctx, x - 2 + w.face * 0.5, y - 7.2, 4, 0.7, 0.3, tint(crew, -0.25));
    disc(ctx, x - 0.6, y - 8, 0.45, 'rgba(255,255,255,0.7)');
  }

  return {
    smooth: true,
    snap: v => v,
    ground(m) {
      const pavement = pavementLayer(m), road = roadLayer(m);
      return layer(m, g => {
        drawGrass(g, m);
        g.drawImage(pavement, 0, 0, m.w, m.h);
        g.drawImage(road, 0, 0, m.w, m.h);
        drawMarkings(g, m);
        if (m.depot) drawDepot(g, m.depot);
        if (wet) drawPuddles(g, m);
        for (const p of m.ponds) drawPond(g, p);
      });
    },
    buildings(g, m, shops) {
      for (const h of m.houses) if (shops.includes(h)) drawShop(g, h); else drawHouse(g, h);
      for (const [x, y] of m.trees) drawTree(g, x, y);
    },
    decks: deckLayer,
    lorry: drawLorry,
    bin: drawBin,
    bigBin: drawBigBin,
    stopLine: drawStopLine,
    signal: drawSignal,
    bag: drawBag,
    worker: drawWorker,
    badge(id, x, y, onHud) {
      const cx = x + 1.5, cy = y + (onHud ? 2.5 : 1.3), r = onHud ? 3.2 : 3, crew = CREW_COLOURS[id];
      if (!onHud) disc(ctx, cx, cy, r + 0.6, 'rgba(255,255,255,0.95)');
      disc(ctx, cx, cy, r, crew);
      const txt = String(id + 1);
      drawText(ctx, txt, cx - textWidth(txt) / 2, cy - 2.5, id === 2 ? '#3b3000' : '#ffffff');
    },
    progress(x, y, f) {
      box(ctx, x - 6.5, y - 18.5, 13, 3.4, 1.7, 'rgba(20,24,30,0.9)');
      if (f > 0.05) box(ctx, x - 5.7, y - 17.7, 11.4 * f, 1.8, 0.9, lin(ctx, 0, y - 17.7, 0, y - 15.9, '#ffc860', '#ff8f1f'));
    },
    alert(x, y) {
      disc(ctx, x, y - 5.4, 5.4, 'rgba(255,255,255,0.97)');
      disc(ctx, x, y - 5.4, 4.7, '#e02d22');
      box(ctx, x - 0.9, y - 8.9, 1.8, 4.6, 0.8, '#ffffff'); disc(ctx, x, y - 2.8, 1, '#ffffff');
    },
    hudBar() {
      ctx.fillStyle = lin(ctx, 0, 0, 0, HUD_H, '#2b3a46', '#1b262f'); ctx.fillRect(0, 0, W, HUD_H);
      ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.fillRect(0, HUD_H - 0.6, W, 0.6);
    },
    panel(x, y, w, h) {
      const r = Math.min(8, h / 2.6);
      shadowed(ctx, 2, () => box(ctx, x, y, w, h, r, '#f7f4ea'));
      box(ctx, x + 1, y + 1, w - 2, h - 2, r - 1, lin(ctx, 0, y, 0, y + h, '#2f4350', '#1a262f'));
    },
    drop(x, y) { ctx.strokeStyle = 'rgba(200,222,245,0.6)'; ctx.lineWidth = 0.35; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - 1.8, y + 7); ctx.stroke(); },
    flake(x, y, size) { disc(ctx, x, y, size * 0.55, 'rgba(120,145,170,0.35)'); disc(ctx, x, y, size * 0.45, '#ffffff'); },
    bird(x, y, face, flap) {
      oval(ctx, x + 9, y + 16, 4, 1.1, 'rgba(15,25,20,0.2)');
      ctx.fillStyle = '#39434d';
      for (const side of [-1, 1]) {                            // wings, seen from above and to one side
        ctx.beginPath(); ctx.moveTo(x + 1.5 * face, y); ctx.quadraticCurveTo(x, y + side * 2.5 - flap * 2, x - 2.5 * face, y + side * 5 - flap * 3); ctx.lineTo(x - 1.2 * face, y); ctx.fill();
      }
      oval(ctx, x, y, 2.7, 1.1, '#2c343c');
      trace(ctx, [[x - 2 * face, y], [x - 4.4 * face, y - 1], [x - 4.4 * face, y + 1]]); ctx.fillStyle = '#2c343c'; ctx.fill();
      disc(ctx, x + 2.6 * face, y - 0.2, 0.95, '#2c343c');
      trace(ctx, [[x + 3.3 * face, y - 0.5], [x + 4.6 * face, y], [x + 3.3 * face, y + 0.4]]); ctx.fillStyle = '#f39a1f'; ctx.fill();
    },
    junk(x, y, i) { disc(ctx, x + 0.4, y + 0.4, 1.7, 'rgba(15,20,25,0.35)'); disc(ctx, x, y, 1.6, ['#23272c', '#4b5563', '#e9ecef', '#2fa84a', '#c0392b', '#ffd95a', '#6b4a2f'][i % 7]); },
    plate: (x, y, w, h, colour) => box(ctx, x, y, w, h, Math.min(3, h / 2), colour),
    // Same width as the bitmap font at most, so every layout works in both skins.
    textWidth(str, scale) {
      ctx.save();
      ctx.font = `700 7px ${FONT_STACK}`;
      const w = ctx.measureText(str).width * scale;
      ctx.restore();
      return Math.min(w, bitmapWidth(str, scale));
    },
    text(g, str, x, y, colour, scale) {
      g.save();
      g.font = `700 ${7 * scale}px ${FONT_STACK}`;
      g.textBaseline = 'alphabetic';
      g.fillStyle = colour;
      g.fillText(str, x, y + 5 * scale, bitmapWidth(str, scale));
      g.restore();
    },
  };
})();

let skin = modern;
let res = 4;               // canvas pixels per logical pixel; always 1 in the classic skin

function setSkin(next, scale = 4) {
  skin = next;
  res = skin.smooth ? scale : 1;
  canvas.width = W * res; canvas.height = H * res;       // this also resets the context
  ctx.scale(res, res);
  ctx.imageSmoothingEnabled = skin.smooth;
  canvas.classList.toggle('classic', !skin.smooth);
}

// ---------------------------------------------------------------- game state
const keys = { space: false, reverse: false };
let G = null;

const FREE_WORKER = { name: '', speed: WORKER_SPEED, range: Infinity, tip: EMPTY_TIME };

// What is put out this time, by `seed`, or the standard layout without one: which houses are
// shops today, the shops' large bins, and the houses with ordinary bins. A large bin takes the
// place of an ordinary one, so a map always has the same number.
function binLayout(map, seed) {
  const usual = map.houses.filter(h => h.hasBin), count = usual.length;
  let shops, sizes, houses;
  if (map.shops) {                           // campaign maps always have the same shops
    const r = rng(seed === null ? map.seed : seed), all = map.houses.filter(h => !map.shops.includes(h));
    shops = map.shops;
    sizes = shops.map(() => (r() < TWO_BINS ? 2 : 1));
    for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
    houses = all;
  } else if (seed === null) {
    houses = [...usual];
    shops = houses.splice((count * 3) >> 2, 1);
    sizes = [2];
  } else {
    const all = [...map.houses], r = rng(seed);
    for (let i = 0; i < count; i++) {
      const j = i + Math.floor(r() * (all.length - i));
      [all[i], all[j]] = [all[j], all[i]];
    }
    shops = all.slice(0, r() < TWO_SHOPS ? 2 : 1);
    sizes = shops.map(() => (r() < TWO_BINS ? 2 : 1));
    houses = all.slice(shops.length, count);
  }
  // two bins stand side by side along the pavement
  const big = shops.flatMap(({ spot: { x, y }, face }, i) => (sizes[i] === 1 ? [0] : [-5, 5]).map(d =>
    (face === 'up' || face === 'down' ? { x: x + d, y, big: true } : { x, y: y + d, big: true })));
  return { shops, big, small: houses.slice(0, count - big.length).map(h => h.spot), count };
}
// A new layout every round, except in the tests, which need the same one each time.
const newBinSeed = () => (window.BINBOSS_TEST ? null : Math.floor(Math.random() * 2 ** 32));

// Recycling day: the same houses put out 1, 2 or 3 bags instead of a bin. Each bag is an item in
// G.bins of its own. The piles are dealt out from 1, 2, 3, 1, 2, 3... so a map always has the
// same number of bags; `total` is that number, less any large bins, so some piles grow to make up
// for them. dx, dy: where the bag sits in its pile.
const PILES = [[[0, 0]], [[-2.4, 0], [2.4, 0]], [[0, -3], [-2.6, 0.8], [2.6, 0.8]]];
const pileSize = i => i % 3 + 1;
const bagCount = houses => Array.from({ length: houses }, (_, i) => pileSize(i)).reduce((a, b) => a + b, 0);
function bagSpots(spots, seed, total) {
  const r = rng(((seed || 0) + 1) >>> 0), sizes = spots.map((_, i) => pileSize(i));
  for (let i = sizes.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [sizes[i], sizes[j]] = [sizes[j], sizes[i]];
  }
  let short = total - bagCount(spots.length);
  for (let i = 0; short > 0; i++) if (sizes[i] < PILES.length) { sizes[i]++; short--; }
  return spots.flatMap(({ x, y }, i) => PILES[sizes[i] - 1].map(([dx, dy]) => ({ x, y, dx, dy })));
}

// `team` is a campaign team { lorry, crew } of indexes; without one it is free play. `today` is
// the campaign's map, season and weather: see campaignDay.
function freshState(mode, team = null, binSeed = newBinSeed(), recycling = false, today = null) {
  const { map, season, weather } = today || { map: MAPS[mapIndex], season: 'SUMMER', weather: 'dry' }, slow = WEATHER[weather];
  const { shops, big, small, count } = binLayout(map, binSeed);
  const bins = [...big, ...(recycling ? bagSpots(small, binSeed, bagCount(count) - big.length) : small)];
  return {
    map,
    route: newRoute(map),
    team,
    season, weather,
    level: null,              // the campaign's terms for the day being played
    mode,                     // 'title' | 'help' | 'test' (see openTest) | 'hire' | 'play' | 'over' (free play) | 'payslip' | 'sunday' (campaign)
    page: 0,                  // of the how to play screens
    home: null,               // campaign: when the lorry got back to the depot
    t: 0,
    ready: READY_TIME,
    paused: false,            // touch only: see pauseGame
    // indicator: null | 'left' | 'right'; waiting: at a junction with no way chosen, and the `ways`
    // there are; atRed: held by a traffic light; beep: seconds to the next reversing beep
    lorry: { s: 0, stopped: true, indicator: null, waiting: false, ways: {}, atRed: false, reversing: false, beep: 0,
             speed: (team ? LORRIES[team.lorry].speed : LORRY_SPEED) * slow.lorry },
    workers: (team ? team.crew.map(i => CREW[i]) : Array(MAX_CREW).fill(FREE_WORKER)).map((c, id) => ({
      id, name: c.name, speed: c.speed * slow.crew, range: c.range, tip: c.tip, state: 'aboard', x: 0, y: 0, bin: null, bags: [], timer: 0, progress: 0,
      atDock: false, moving: false, face: 1,
      over: false,                 // on top of a bridge, rather than under it
      helper: null, asked: false,  // with a large bin: who has come to help, and whether the player has been told
      pause: 0, pauseTotal: 0,     // seconds left standing still, and how long this pause is in all: see dispatch
      emptied: 0, timeOut: 0, timesPaused: 0,      // for the play-test file
    })),
    binSeed,
    recycling,
    shops,
    loader: null,             // the worker whose large bin is being emptied, with nothing else tipped meanwhile...
    loadNext: false,          // ...or there is one ready, and it goes next
    // on recycling day, the bags; `big` ones are the shops'
    bins: bins.map(({ x, y, dx = 0, dy = 0, big: isBig = false }) => ({
      x, y, dx, dy, big: isBig, full: true, claimedBy: null, carried: false,
    })),
    emptied: 0,
    timeStopped: 0, timeWaiting: 0,      // lorry held by the player, and stuck at a junction, a red light or the exit
    timeReversing: 0,
    msg: '', msgT: 0,
    result: null,
  };
}

// What is being collected, for the text on screen.
const items = n => (G.recycling ? 'BAG' : 'BIN') + (n === 1 ? '' : 'S');

// Free play on the chosen map, on a bin day or a recycling day.
let freeRecycling = false;
function newGame() { G = freshState('play', null, undefined, freeRecycling); }
const bestKey = () => (G.recycling ? 'bestRecycling' : 'best');      // on the map
function toggleRecycling() {
  if (onCampaign) return;
  freeRecycling = !freeRecycling;
  chooseMap(0);
}

// The title screen offers the campaign, then each map in free play.
let onCampaign = true;
function chooseTitle(step) {
  const n = MAPS.length + 1, at = ((onCampaign ? 0 : mapIndex + 1) + step + n) % n;
  confirmReset = false;
  if (at === 0) showCampaignTitle();
  else { mapIndex = at - 1; chooseMap(0); }
}
function showCampaignTitle() {
  onCampaign = true;
  G = freshState('title', null, undefined, isRecycling(), campaignDay());
}
// How to play, from the title screen.
function showHelp() { if (G.mode === 'title') { confirmReset = false; G.mode = 'help'; G.page = 0; } }

// Change the free play map.
function chooseMap(step) {
  onCampaign = false;
  mapIndex = (mapIndex + step + MAPS.length) % MAPS.length;
  G = freshState('title', null, undefined, freeRecycling);
}

// Arrow keys: switch an indicator on, or off again if it is already on.
function indicate(side) {
  if (G.mode !== 'play' || G.paused) return;
  G.lorry.indicator = G.lorry.indicator === side ? null : side;
}

function flash(msg) { G.msg = msg; G.msgT = 1.6; }

function isStopped() { return G.lorry.stopped || keys.space; }

// Crew get on and off at the back of the lorry; each has a slightly different spot.
function dockPoint(id) {
  const p = G.route.pointAt(G.lorry.s - DOCK_BACK);
  const off = (id - 1.5) * 3;
  const x = p.x - p.dy * off, y = p.y + p.dx * off, b = G.map.bridges.find(o => atBridge(o, x, y));
  return { x, y, over: !!b && b.across === Math.abs(p.dx) > 0.5 };
}

// ---- large bins
// One worker brings a large bin to the lorry, but it takes two to empty it. The other is whoever
// is sent next, somebody else waiting with a large bin, or the driver if the worker is alone.
const DRIVER = { id: 4, colour: DRIVER_COLOUR, tip: 0, pause: 0 };
const hasBig = w => w.state === 'toLorry' && w.bin.big && w.atDock;
function partner(w) {
  if (w.helper && w.helper.atDock) return w.helper;
  return G.workers.find(o => o !== w && hasBig(o)) || (G.workers.length === 1 ? DRIVER : null);
}
// The worker who needs someone sending to help, if any.
const needsHelp = () => G.workers.find(w => hasBig(w) && !w.helper && !partner(w)) || null;
const tipTime = w => (w.bin.big ? BIG_TIP * Math.max(w.tip, (partner(w) || w).tip) : w.tip);

// Large bins are emptied one at a time, and nothing else is tipped meanwhile. One that is ready
// lets anybody already tipping finish, then goes next.
function chooseLoader() {
  const ready = w => G.lorry.stopped && hasBig(w) && partner(w);
  if (G.loader && !ready(G.loader)) G.loader = null;
  if (G.loader) return;
  const next = G.workers.filter(ready).sort((p, q) => q.progress - p.progress)[0];
  G.loadNext = !!next;
  if (next && !G.workers.some(w => w.state === 'toLorry' && !w.bin.big && w.atDock && w.progress > 0)) G.loader = next;
}
const mayTip = w => (w.bin.big ? G.loader === w && !!partner(w) && partner(w).pause <= 0 : !G.loader && (w.progress > 0 || !G.loadNext));

// The nearest full bin to worker `id`'s side of the lorry that no other worker is after.
function nearestBin(id) {
  const d = dockPoint(id);
  let bin = null, dist = Infinity;
  const left = G.bins.filter(b => b.full && !b.claimedBy).map(b => ({ b, near: Math.hypot(b.x - d.x, b.y - d.y) }));
  left.sort((p, q) => p.near - q.near);
  for (const { b, near } of left) {
    if (near >= dist) break;              // the rest can't be nearer; skip the slow part
    const dd = G.map.nav(d, b).dist;      // shortest walk along the streets
    if (dd < dist) { dist = dd; bin = b; }
  }
  return { bin, dist };
}

// The bags worker `w` sets out for, starting with `first`: then the nearest others to it that
// are free, within their range of the lorry and not too far from the first house.
function chooseBags(w, first) {
  const d = dockPoint(w.id), bags = [first];
  const near = G.bins.filter(b => b !== first && !b.big && b.full && !b.claimedBy && Math.hypot(b.x - first.x, b.y - first.y) <= NEXT_HOUSE)
    .map(b => ({ b, walk: b.x === first.x && b.y === first.y ? 0 : G.map.nav(first, b).dist }))
    .filter(({ walk }) => walk <= NEXT_HOUSE).sort((p, q) => p.walk - q.walk);
  for (const { b } of near) {
    if (bags.length === MAX_BAGS) break;
    if (G.map.nav(d, b).dist <= w.range) bags.push(b);
  }
  return bags;
}

// Send worker `id` for the nearest free bin, if it is within their range. Range only limits
// how far they set out: they always come back, however far away the lorry has gone.
function dispatch(id) {
  if (!G || G.mode !== 'play' || G.paused || G.home !== null) return false;
  const w = G.workers[id];
  if (!w) { flash(`YOU HAVE NO WORKER ${id + 1}`); sfx('err'); return false; }
  if (w.state !== 'aboard') {                 // a penalty for hammering the number keys
    if (w.pause <= 0) w.pause = w.pauseTotal = PAUSE_TIME;
    else {                                    // still standing there from the last one
      const more = Math.min(PAUSE_MORE, PAUSE_MAX - w.pauseTotal);
      w.pause += more; w.pauseTotal += more;
    }
    w.timesPaused++;
    flash(`WORKER ${id + 1} IS BUSY`);
    sfx('err');
    return false;
  }
  if (!isStopped()) { flash(`STOP THE LORRY FIRST! HOLD ${touch ? 'STOP' : 'SPACE'}`); sfx('err'); return false; }
  const d = dockPoint(id), lead = needsHelp();
  if (lead) {                                 // a large bin is waiting for a second pair of hands
    lead.helper = w;
    Object.assign(w, { x: d.x, y: d.y, over: d.over, state: 'help', progress: 0, atDock: false, path: null });
    sfx('go');
    return true;
  }
  const { bin: best, dist } = nearestBin(id);
  if (!best) { flash(G.recycling ? 'NO BAGS LEFT' : 'NO FULL BINS LEFT'); sfx('err'); return false; }
  if (dist > w.range) { flash(`TOO FAR FOR WORKER ${id + 1}, GET CLOSER`); sfx('err'); return false; }
  w.bags = G.recycling && !best.big ? chooseBags(w, best) : [];
  for (const b of [best, ...w.bags]) b.claimedBy = w;
  Object.assign(w, { bin: best, x: d.x, y: d.y, over: d.over, state: 'toBin', progress: 0, atDock: false, path: null, helper: null, asked: false });
  sfx('go');
  return true;
}

// Put a worker at (x, y). Walking on to a bridge or in under it depends on the road they are on.
function place(w, x, y) {
  const b = G.map.bridges.find(o => atBridge(o, x, y));
  if (!b) w.over = false;
  else if (!atBridge(b, w.x, w.y)) w.over = Math.abs(b.across ? w.y - b.y : w.x - b.x) < b.band;
  w.x = x; w.y = y;
}

// Walk towards `to` along the streets; true on arrival.
function moveTo(w, to, dt) {
  let step = w.speed * dt;
  // The way there only needs working out again when the target moves.
  if (!w.path || w.pathX !== to.x || w.pathY !== to.y)
    Object.assign(w, { path: G.map.nav(w, { x: to.x, y: to.y, over: to.over }).pts, pathX: to.x, pathY: to.y });
  const last = { x: w.x, y: w.y };
  while (w.path.length) {
    const p = w.path[0], dx = p.x - w.x, dy = p.y - w.y, d = Math.hypot(dx, dy);
    if (Math.abs(dx) > 0.2) w.face = dx < 0 ? -1 : 1;
    if (d > step) { place(w, w.x + (dx / d) * step, w.y + (dy / d) * step); w.moving = true; return false; }
    place(w, p.x, p.y);
    step -= d;
    w.path.shift();
  }
  w.moving = Math.hypot(w.x - last.x, w.y - last.y) > 0.05;
  return true;
}

// Recycling: which of a worker's bags belong to the house they are at, and the bag whose house
// is the shortest walk away, to take back first.
const bagsHere = w => w.bags.filter(b => b.x === w.bin.x && b.y === w.bin.y);
const nearestHome = w => w.bags.map(b => ({ b, d: G.map.nav(w, b).dist })).reduce((p, q) => (q.d < p.d ? q : p)).b;

function updateWorker(w, dt) {
  const stopped = G.lorry.stopped;
  if (w.pause > 0) { w.pause -= dt; w.moving = false; return; }
  switch (w.state) {
    case 'aboard': return;
    case 'toBin':                       // step 1: walk to the bin...
      if (moveTo(w, w.bin, dt)) { w.state = 'pickup'; w.timer = PICKUP_TIME; }
      break;
    case 'pickup':                      // ...and pick it up
      w.moving = false;
      if ((w.timer -= dt) <= 0) {
        w.bin.carried = true;
        // recycling: all this worker's bags at this house, then on to the next house if there is one
        for (const b of bagsHere(w)) b.carried = true;
        const next = w.bags.find(b => !b.carried);
        if (next) { w.bin = next; w.state = 'toBin'; } else { w.state = 'toLorry'; w.progress = 0; }
      }
      break;
    case 'toLorry': {                   // step 2: take it to the lorry and empty it (lorry must be stopped)
      w.atDock = moveTo(w, dockPoint(w.id), dt);
      if (w.atDock && stopped && !w.asked && needsHelp() === w) {
        w.asked = true;
        flash(`WORKER ${w.id + 1} NEEDS A HAND: SEND ANOTHER`);
      }
      if (w.atDock && stopped && mayTip(w) && (w.progress += dt) >= tipTime(w)) {
        const load = w.bags.length ? w.bags : [w.bin];
        for (const b of load) b.full = false;
        G.emptied += load.length;
        w.emptied += load.length;
        if (w.bags.length) w.bin = nearestHome(w);
        if (w.helper) Object.assign(w.helper, { state: 'toHome', atDock: false });
        w.helper = null;
        if (G.loader === w) G.loader = null;
        w.state = 'returnBin';
        w.atDock = false;
        sfx('empty');
      }
      break;
    }
    case 'returnBin':                   // step 3: put the bin back where it was
      if (moveTo(w, w.bin, dt)) { w.state = 'putdown'; w.timer = PUTDOWN_TIME; }
      break;
    case 'putdown':
      w.moving = false;
      if ((w.timer -= dt) <= 0) {
        const here = w.bags.length ? bagsHere(w) : [w.bin];
        for (const b of here) { b.carried = false; b.claimedBy = null; }
        w.bags = w.bags.filter(b => !here.includes(b));
        w.bin = w.bags.length ? nearestHome(w) : null;       // recycling: perhaps another house to visit
        w.state = w.bin ? 'returnBin' : 'toHome';
      }
      break;
    case 'help':                        // at the lorry, to help with a large bin
      w.atDock = moveTo(w, dockPoint(w.id), dt);
      break;
    case 'toHome':                      // step 4: back on board (lorry must be stopped)
      w.atDock = moveTo(w, dockPoint(w.id), dt);
      if (w.atDock && stopped) { w.state = 'aboard'; w.atDock = false; w.moving = false; sfx('board'); }
      break;
  }
}

// Which of the `ways` at `node` the lorry will take, or null if it has to wait there.
// At a junction it turns the way it is indicating if it can, and otherwise goes straight on.
function pickWay(node, ways) {
  if (!isJunction(G.map, node)) return Object.values(ways)[0] || null;   // a corner or cul-de-sac: just follow it
  return ways[G.lorry.indicator] || ways.straight || null;
}
const turnsAt = (node, ways, next) => isJunction(G.map, node) && next !== ways.straight;

function driveLorry(dt) {
  const L = G.lorry;
  L.waiting = L.atRed = false;
  L.reversing = keys.reverse && !keys.space;
  if (L.reversing) reverseLorry(dt); else driveOn(dt);
}
// How far the middle of the lorry is from a junction when it stops at the line.
const lineGap = () => G.map.roadHalf + 3 + LORRY_NOSE;

function driveOn(dt) {
  const L = G.lorry, route = G.route, line = route.total - lineGap();
  let limit = Infinity;
  if (route.to === 'out') {
    // The lorry waits at the exit for any crew still outside.
    if (G.workers.some(w => w.state !== 'aboard')) limit = route.total - G.map.holdBack;
  } else if (L.s <= line && isRed(G.map, route.to, route.segs.at(-1).dx)) {
    limit = line;
    L.atRed = L.s >= limit;
  } else {
    // Wait at the give-way line, or in the junction if the indicator was cancelled after it.
    const ways = waysOn(G.map, route.from, route.to);
    if (!pickWay(route.to, ways)) {
      limit = L.s <= line ? line : route.total;
      L.waiting = L.s >= limit;
      L.ways = ways;
    }
  }
  L.stopped = keys.space || L.s >= limit;
  if (L.stopped) return;

  L.s = Math.min(L.s + L.speed * dt, limit);
  while (route.to !== 'out' && L.s >= route.total) {
    const node = route.to, ways = waysOn(G.map, route.from, node), next = pickWay(node, ways);
    if (!next) break;
    route.extend(next);
    if (turnsAt(node, ways, next)) L.indicator = null;
  }
}

// The same rules going backwards. The back of the lorry (where the crew get on) leads, so the
// way is settled when that reaches the junction, and the rest of the lorry follows it.
function reverseLorry(dt) {
  const L = G.lorry, route = G.route, segs = route.segs, E = 1e-6;
  let i = segs.length - 1;
  while (i > 0 && L.s - DOCK_BACK < segs[i].start - E) i--;
  const seg = segs[i], line = seg.start + lineGap();
  const ways = waysBack(G.map, seg), next = seg.from === 'in' ? null : pickWay(seg.from, ways);
  let limit = -Infinity;
  if (seg.from === 'in') limit = seg.start;                  // as far back as the entrance
  else if (L.s >= line && isRed(G.map, seg.from, seg.dx)) {
    limit = line;
    L.atRed = L.s <= limit;
  } else if (!next) {
    limit = L.s >= line ? line : seg.start + DOCK_BACK;
    L.waiting = L.s <= limit;
    L.ways = ways;
  }
  L.stopped = L.s <= limit;
  if (L.stopped) return;

  L.s = Math.max(L.s - L.speed * REVERSE * dt, limit);
  if (next && L.s - DOCK_BACK < seg.start - E) {
    route.backOnto(i, next);
    if (turnsAt(seg.from, ways, next)) L.indicator = null;
  }
  route.retreat(L.s);
}

function update(dt) {
  if (!G || G.mode !== 'play' || G.paused) return;
  G.t += dt;
  if (G.msgT > 0) G.msgT -= dt;

  const L = G.lorry;
  if (G.home !== null) {                    // back at the depot, tipping the load out
    if (G.t - G.home >= UNLOAD_TIME) endGame();
    return;
  }
  if (G.ready > 0) {
    G.ready -= dt;
    L.stopped = true;
    L.reversing = false;
  } else {
    driveLorry(dt);
    if (keys.space) G.timeStopped += dt;
    else if (L.stopped) G.timeWaiting += dt;
  }
  if (L.reversing && !L.stopped) {
    G.timeReversing += dt;
    if ((L.beep -= dt) <= 0) { sfx('reverse'); L.beep += BEEP_EVERY; }
  } else L.beep = 0;

  chooseLoader();

  for (const w of G.workers) {
    updateWorker(w, dt);
    if (w.state !== 'aboard') w.timeOut += dt;
  }

  if (G.route.to === 'out' && L.s >= G.route.total) {
    if (!G.map.depot) { endGame(); return; }
    G.home = G.t;
    L.stopped = true; L.reversing = false; L.indicator = null;
    sfx('empty');
  }
}

function endGame() {
  if (G.level) { finishLevel(); return; }
  const total = G.bins.length;
  const pct = G.emptied / total;
  const rating = pct === 1 ? 'BIN BOSS!' : pct >= 0.75 ? 'TOP TIPPER' : pct >= 0.5 ? 'NOT RUBBISH' : 'WASTED';
  const key = bestKey(), before = G.map[key] || 0, isBest = G.emptied > before;
  G.map[key] = Math.max(before, G.emptied);
  G.result = { total, emptied: G.emptied, missed: total - G.emptied, time: G.t, rating, isBest };
  G.mode = 'over';
  sfx('end');
}

// ---------------------------------------------------------------- campaign
// A year is four seasons of a week each. Every week has the same six maps, Monday to Saturday: each
// day, hire a lorry and crew, play the map, then get a pay slip. Sunday sums up the week. All the money and
// stats are here; `python3 tests/balance.py` plays possible teams to check them.
const LORRIES = [
  { name: 'OLD FAITHFUL', cost: 40, speed: 24 },
  { name: 'CITY HAULER', cost: 44, speed: 34 },
  { name: 'TURBO TIPPER', cost: 48, speed: 46 },
];
// speed: walking, px/s (must stay below every lorry). range: longest walk to a bin, px.
// tip: seconds to empty a bin.
const CREW = [
  { name: 'ROOKIE', cost: 8, speed: 14, range: 45, tip: 1.8 },
  { name: 'STEADY', cost: 15, speed: 18, range: 70, tip: 1.0 },
  { name: 'STRONG', cost: 16, speed: 18, range: 60, tip: 0.3 },
  { name: 'SPRINTER', cost: 22, speed: 23, range: 70, tip: 1.0 },
  { name: 'RAMBLER', cost: 17, speed: 18, range: Infinity, tip: 0.9 },
  { name: 'VETERAN', cost: 26, speed: 23, range: 120, tip: 0.4 },
];
// shift: seconds before overtime starts. extra: added to the shift on a recycling day, when trips
// are longer. fine: per missed bin or bag. overtime: per 10s started.
const LEVELS = [
  { map: WEEK_MAPS[0], fee: 155, shift: 270, extra: 60, fine: 3, overtime: 5 },
  { map: WEEK_MAPS[1], fee: 165, shift: 300, extra: 60, fine: 3, overtime: 5 },
  { map: WEEK_MAPS[2], fee: 165, shift: 370, extra: 60, fine: 3, overtime: 5 },
  { map: WEEK_MAPS[3], fee: 180, shift: 440, extra: 70, fine: 3, overtime: 6 },
  { map: WEEK_MAPS[4], fee: 190, shift: 470, extra: 70, fine: 4, overtime: 6 },
  { map: WEEK_MAPS[5], fee: 215, shift: 500, extra: 80, fine: 4, overtime: 6 },
];
const DAYS = ['MONDAY', 'TUESDAY', 'WEDNESDAY', 'THURSDAY', 'FRIDAY', 'SATURDAY'];
const SEASON_WEEKS = 1, YEAR_WEEKS = SEASONS.length * SEASON_WEEKS;
const BAD_WEATHER = { AUTUMN: 'rain', WINTER: 'snow' }, BAD_CHANCE = 0.5;
const MAX_STREAK = 5;      // days in a row before a worker has to have one off
const MAX_DEBT = 100;      // the most that can be owed at the end of the year

const seasonOf = week => SEASONS[Math.floor(week / SEASON_WEEKS)];
// The day the campaign has reached. On Sunday, after the last map, it looks like Saturday.
const dayNo = () => Math.min(campaign.day, LEVELS.length - 1);
const isRecycling = () => campaign.days[dayNo()];
const campaignDay = () => ({ map: LEVELS[dayNo()].map, season: seasonOf(campaign.week), weather: campaign.weather[dayNo()] });
// Its terms, with the shift for the kind of day it is.
function todaysLevel() {
  const level = LEVELS[dayNo()];
  return isRecycling() ? { ...level, shift: level.shift + level.extra } : level;
}
const onLeave = i => campaign.streak[i] >= MAX_STREAK;
const MAX_CREW = 4;
const PASS_SHARE = 0.75;   // share of bins that must be emptied for the council to pay

const minimumBins = total => Math.ceil(total * PASS_SHARE);
const hireCost = team => LORRIES[team.lorry].cost + team.crew.reduce((sum, i) => sum + CREW[i].cost, 0);
const pounds = n => (n < 0 ? '-' : '') + '£' + Math.abs(n);
const clock = secs => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;
const overtimeCost = (level, time) => Math.max(0, Math.ceil((time - level.shift) / 10)) * level.overtime;

// The pay slip for a finished level.
function settle(level, team, emptied, total, time) {
  const passed = emptied >= minimumBins(total);
  const slip = {
    passed, emptied, total, time,
    fee: passed ? level.fee : 0,
    lorry: LORRIES[team.lorry].cost,
    crew: hireCost(team) - LORRIES[team.lorry].cost,
    fines: passed ? (total - emptied) * level.fine : 0,      // no fee, so nothing to deduct from
    overtime: overtimeCost(level, time),
  };
  slip.profit = slip.fee - slip.lorry - slip.crew - slip.fines - slip.overtime;
  return slip;
}

// One line for the pay slip on the biggest avoidable cost, or '' if there was none worth a
// mention. `route` is the list of nodes the lorry passed.
const SPARE_TIME = 15;     // seconds left over that suggest a cheaper team would have managed
function payTip(slip, level, team, route, item = 'BIN') {
  const missed = slip.total - slip.emptied, spare = level.shift - slip.time;
  const bins = n => `${n} ${item}${n === 1 ? '' : 'S'}`;
  if (!slip.passed) return `${bins(minimumBins(slip.total) - slip.emptied).replace(' ', ' MORE ')} WOULD HAVE EARNED ${pounds(level.fee)}`;
  if (slip.overtime > 0 && slip.overtime >= slip.fines) {
    // The same road driven twice in the same direction; once can be the best way round.
    const roads = route.slice(1).map((n, i) => route[i] + ' ' + n);
    const again = roads.length - new Set(roads).size;
    return `OVERTIME COST YOU ${pounds(slip.overtime)}` + (again > 1 ? '. TRY A SHORTER ROUTE' : '');
  }
  if (missed <= 1 && spare >= SPARE_TIME && (team.crew.length > 1 || team.lorry > 0))
    return `YOU HAD ${clock(spare)} TO SPARE. A CHEAPER TEAM MIGHT DO`;
  if (missed) return `MISSING ${bins(missed)} COST YOU ${pounds(slip.fines)}` + (spare >= SPARE_TIME ? `, WITH ${clock(spare)} TO SPARE` : '');
  return '';
}

// Progress is kept in this browser. `day` is 0 to 5, or 6 on Sunday; `week` counts from 0 through the
// year; `days` and `weather` are this week's; `streak` is how many days in a row each worker has
// done; `log` has a line for each day of the week so far; `best` is the best balance at the end of a
// year, or null; `team` is the last one hired.
const SAVE_KEY = 'binboss-year';
// Which days are for recycling, and the weather, are settled when a week starts, and saved, so going
// back to the title doesn't change them. One day, picked at random, always is; each of the others may be.
const RECYCLING_CHANCE = 1 / 5;
function recyclingDays() {
  const sure = Math.floor(Math.random() * LEVELS.length);
  return LEVELS.map((_, i) => i === sure || Math.random() < RECYCLING_CHANCE);
}
function weekWeather(week) {
  const bad = BAD_WEATHER[seasonOf(week)];
  return LEVELS.map(() => (bad && Math.random() < BAD_CHANCE ? bad : 'dry'));
}
// A week that hasn't started yet. The tests choose the days and the weather for themselves.
const newWeek = week => ({
  week, day: 0, streak: CREW.map(() => 0), log: [],
  days: window.BINBOSS_TEST ? LEVELS.map(() => false) : recyclingDays(),
  weather: window.BINBOSS_TEST ? LEVELS.map(() => 'dry') : weekWeather(week),
});
const newCampaign = best => ({ year: 1, balance: 0, best, ...newWeek(0), team: { lorry: 0, crew: [] } });
let campaign = loadCampaign();
let confirmReset = false;
const underWay = () => campaign.year > 1 || campaign.week > 0 || campaign.day > 0;

function loadCampaign() {
  try {
    const c = window.BINBOSS_TEST ? null : readSave(JSON.parse(localStorage.getItem(SAVE_KEY)));
    if (c) return c;
  } catch (e) { /* nothing saved, or storage unavailable */ }
  return newCampaign(null);
}
// The campaign in a save, or null if it is damaged. A save from when seasons were longer carries
// on in the same season; those from before `seasonWeeks` was saved had two weeks to a season.
function readSave(save) {
  if (!save) return null;
  const { seasonWeeks = 2, ...c } = save;
  if (seasonWeeks !== SEASON_WEEKS) c.week = Math.floor(c.week / seasonWeeks) * SEASON_WEEKS;
  return validSave(c) ? c : null;
}
function validSave(c) {
  const upTo = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  const list = (a, length, good) => Array.isArray(a) && a.length === length && a.every(good);
  return upTo(c.year, 1e6) && upTo(c.week, YEAR_WEEKS - 1) && upTo(c.day, LEVELS.length) && Number.isInteger(c.balance)
    && (c.best === null || Number.isInteger(c.best))
    && list(c.days, LEVELS.length, d => typeof d === 'boolean') && list(c.weather, LEVELS.length, w => !!WEATHER[w])
    && list(c.streak, CREW.length, n => upTo(n, LEVELS.length))
    && list(c.log, c.day, l => l && ['emptied', 'total', 'time', 'fee', 'hire', 'fines', 'overtime', 'profit'].every(k => Number.isFinite(l[k])))
    && !!LORRIES[c.team.lorry] && Array.isArray(c.team.crew) && c.team.crew.length <= MAX_CREW && c.team.crew.every(i => CREW[i]);
}
let saved = true;          // whether the last save worked: some browsers don't allow it
const saveText = () => JSON.stringify({ ...campaign, seasonWeeks: SEASON_WEEKS });
function saveCampaign() {
  if (window.BINBOSS_TEST || test.real) return;
  try { localStorage.setItem(SAVE_KEY, saveText()); saved = true; } catch (e) { saved = false; }
}

// Go on from the title screen or a pay slip: to the next day's hiring, or Sunday.
function openDay() { if (campaign.day >= LEVELS.length) openSunday(); else openHire(); }

function openHire() {
  G = freshState('hire', null, undefined, isRecycling(), campaignDay());
  saveCampaign();            // so that reloading the page doesn't change the kind of day
  // suggest the last team, without anybody who is on leave
  G.hire = { team: { lorry: campaign.team.lorry, crew: campaign.team.crew.filter(i => !onLeave(i)) }, row: 0, note: '' };
}

// Rows of the hiring screen, top to bottom, with their y positions.
const HIRE_ROWS = [
  ...LORRIES.map((_, i) => ({ kind: 'lorry', i, y: 78 + 11 * i })),
  ...CREW.map((_, i) => ({ kind: 'crew', i, y: 122 + 11 * i })),
  { kind: 'start', y: 207 },
];

function hireMove(step) {
  G.hire.row = (G.hire.row + step + HIRE_ROWS.length) % HIRE_ROWS.length;
  G.hire.note = '';
}

function hireChoose() {
  const { team } = G.hire, row = HIRE_ROWS[G.hire.row];
  const refuse = note => { G.hire.note = note; sfx('err'); };
  G.hire.note = '';
  if (row.kind === 'start') {
    if (!team.crew.length) return refuse('HIRE AT LEAST ONE WORKER FIRST');
    return startLevel(team);
  }
  if (row.kind === 'crew' && onLeave(row.i)) return refuse(`${CREW[row.i].name} HAS WORKED ${MAX_STREAK} DAYS AND IS ON LEAVE`);
  const next = { lorry: team.lorry, crew: [...team.crew] };
  if (row.kind === 'lorry') next.lorry = row.i;
  else if (team.crew.includes(row.i)) next.crew = team.crew.filter(i => i !== row.i);
  else if (team.crew.length >= MAX_CREW) return refuse('THE LORRY ONLY SEATS FOUR');
  else next.crew.push(row.i);
  G.hire.team = next;
  sfx('go');
}

function startLevel(team) {
  campaign.team = team;
  G = freshState('play', team, undefined, isRecycling(), campaignDay());
  G.level = todaysLevel();
}

// Pay up at the end of a day, whether or not it went well, and move on to the next.
function finishLevel() {
  const slip = settle(G.level, G.team, G.emptied, G.bins.length, G.home === null ? G.t : G.home);
  slip.tip = payTip(slip, G.level, G.team, routeNodes(), items(1));
  Object.assign(slip, { year: campaign.year, week: campaign.week, day: campaign.day, before: campaign.balance, after: campaign.balance + slip.profit });
  campaign.balance = slip.after;
  const { emptied, total, time, fee, fines, overtime, profit } = slip;
  campaign.log.push({ emptied, total, time, fee, hire: slip.lorry + slip.crew, fines, overtime, profit });
  campaign.streak = campaign.streak.map((n, i) => (G.team.crew.includes(i) ? n + 1 : 0));
  campaign.day++;
  G.slip = slip;
  G.mode = 'payslip';
  saveCampaign();
  savePlaytest(playtestReport(slip));
  sfx('end');
}

// ---- test days
// A hidden way to play any day of the campaign, for testing: T on the title screen, then choose the
// day, season, weather and kind of round. Only on a computer, with the page opened from disk. A
// stand-in campaign is used for the day, with the real one kept in `test.real` and nothing saved.
const test = { real: null, row: 0, day: 0, season: 0, bad: false, recycling: false, team: null };
const canTest = () => location.protocol === 'file:' && !touchFirst();
const testWeather = () => (test.bad && BAD_WEATHER[SEASONS[test.season]]) || 'dry';
function openTest() {
  if (!canTest()) return;
  if (test.real) { test.team = campaign.team; campaign = test.real; test.real = null; }
  confirmReset = false;
  G = freshState('test', null, undefined, test.recycling, { map: LEVELS[test.day].map, season: SEASONS[test.season], weather: testWeather() });
}
const TEST_ROWS = [
  { name: 'DAY', value: () => `${DAYS[test.day]}: ${LEVELS[test.day].map.name}`, change: n => { test.day = (test.day + n + LEVELS.length) % LEVELS.length; } },
  { name: 'SEASON', value: () => SEASONS[test.season], change: n => { test.season = (test.season + n + SEASONS.length) % SEASONS.length; } },
  { name: 'WEATHER', value: () => testWeather().toUpperCase(), change: () => { test.bad = !!BAD_WEATHER[SEASONS[test.season]] && !test.bad; } },
  { name: 'ROUND', value: () => (test.recycling ? 'RECYCLING DAY' : 'BIN DAY'), change: () => { test.recycling = !test.recycling; } },
];
function testMove(step) { test.row = (test.row + step + TEST_ROWS.length) % TEST_ROWS.length; }
function testChange(step) { TEST_ROWS[test.row].change(step); openTest(); }
function startTest() {
  test.real = campaign;
  campaign = { ...newCampaign(null), week: test.season * SEASON_WEEKS, day: test.day, team: test.team || campaign.team,
               days: LEVELS.map(() => test.recycling), weather: LEVELS.map(testWeather) };
  openHire();
}

// Sunday: how the week went and, after the last one of the year, whether the bank lets you go on.
const yearOver = () => campaign.week === YEAR_WEEKS - 1;
const isBust = () => yearOver() && campaign.balance < -MAX_DEBT;
function openSunday() {
  G = freshState('sunday', null, undefined, isRecycling(), campaignDay());
  saveCampaign();
}
function leaveSunday() {
  const { year, week, balance, best, team } = campaign;
  if (isBust()) { campaign = newCampaign(best); saveCampaign(); showCampaignTitle(); return; }
  campaign = yearOver() ? { year: year + 1, balance, best: best === null ? balance : Math.max(best, balance), ...newWeek(0), team }
    : { year, balance, best, ...newWeek(week + 1), team };
  openHire();
}

// The nodes the lorry has passed, starting with `in`.
const routeNodes = () => [...G.route.passed];

// ---- play-test files
// Everything worth knowing about a finished level, for tuning the campaign. The level, lorry
// and crew numbers are copied in, so old files still make sense after those are changed.
function playtestReport(slip) {
  const secs = t => Math.round(t * 10) / 10;
  const { passed, emptied, total, fee, lorry, crew, fines, overtime, profit, before, after } = slip;
  return {
    format: 2,
    test: !!test.real,           // a test day, not part of a campaign
    played: new Date().toISOString(),
    year: slip.year, week: slip.week + 1, day: DAYS[slip.day], season: G.season, weather: G.weather,
    map: G.map.name,
    binSeed: G.binSeed,          // which houses had bins, see binSpots
    controls: touch ? 'touch' : 'keys',
    shops: G.shops.length, largeBins: G.bins.filter(b => b.big).length,
    recycling: G.recycling,      // if so, `emptied` and `total` count bags
    settings: { ...G.level, map: undefined, passShare: PASS_SHARE },
    lorry: LORRIES[G.team.lorry],
    crew: G.team.crew.map((i, k) => ({
      ...CREW[i], range: CREW[i].range === Infinity ? 'any' : CREW[i].range,
      emptied: G.workers[k].emptied, secondsOut: secs(G.workers[k].timeOut), timesPaused: G.workers[k].timesPaused,
    })),
    result: { passed, emptied, total, seconds: secs(slip.time),
              secondsStopped: secs(G.timeStopped), secondsWaiting: secs(G.timeWaiting),
              secondsReversing: secs(G.timeReversing) },
    money: { fee, lorry, crew, fines, overtime, profit, balanceBefore: before, balanceAfter: after },
    route: routeNodes(),
  };
}

// Pages can't write to a folder, so the file goes to the browser's downloads. Only for a copy
// opened straight from disk: anyone playing a hosted copy shouldn't be sent files.
function savePlaytest(report) {
  if (window.BINBOSS_TEST || location.protocol !== 'file:') return;
  const now = new Date(), two = n => String(n).padStart(2, '0');
  const stamp = [now.getFullYear(), two(now.getMonth() + 1), two(now.getDate())].join('-') + '-' +
                [now.getHours(), now.getMinutes(), now.getSeconds()].map(two).join('');
  const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2) + '\n'], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `binboss-${stamp}-y${report.year}w${report.week}-${report.day.slice(0, 3).toLowerCase()}${report.test ? '-test' : ''}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

function resetCampaign() {
  if (!confirmReset) { confirmReset = true; return; }
  confirmReset = false;
  campaign = newCampaign(campaign.best);
  saveCampaign();
}

// ---------------------------------------------------------------- sound
let actx = null, muted = false;
const SFX = {
  go: [[660, 0.05], [880, 0.06]],
  err: [[150, 0.14]],
  empty: [[330, 0.05], [247, 0.05], [165, 0.12]],
  board: [[523, 0.05], [784, 0.08]],
  reverse: [[1050, 0.3, true]],          // a steady tone, rather than one that dies away
  end: [[523, 0.1], [659, 0.1], [784, 0.1], [1047, 0.25]],
};
// Tablets only allow sound once a finger has been lifted, and may stop it when the page is left.
function unlockSound() {
  if (window.BINBOSS_TEST || (!touch && !actx)) return;
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state !== 'running') actx.resume();
  } catch (e) { /* audio unavailable */ }
}
function sfx(kind) {
  if (muted || window.BINBOSS_TEST) return;
  try {
    if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)();
    let t = actx.currentTime;
    for (const [f, d, steady] of SFX[kind]) {
      const o = actx.createOscillator(), g = actx.createGain();
      o.type = 'square';
      o.frequency.value = f;
      g.gain.setValueAtTime(steady ? 0.025 : 0.05, t);
      if (steady) g.gain.setValueAtTime(0.025, t + d - 0.02);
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
setSkin(modern);

// The part of the map on screen: the lorry in the middle, except near the edges of the map.
function camera() {
  const { w, h } = G.map, p = G.route.pointAt(G.lorry.s);
  const along = (at, view, size) => skin.snap(Math.max(0, Math.min(size - view, at - view / 2)));
  return { x: along(p.x, W, w), y: along(p.y, MAP_H, h) };
}
// Copy what is on screen from a picture of the whole map.
function drawMapLayer(cv, cam) {
  const k = cv.width / G.map.w;
  ctx.drawImage(cv, cam.x * k, cam.y * k, W * k, MAP_H * k, cam.x, cam.y, W, MAP_H);
}

function render() {
  const cam = camera();
  ctx.save();
  ctx.translate(-cam.x, HUD_H - cam.y);
  const { ground, decks } = scenery(), above = lorryOnBridge();
  drawMapLayer(ground, cam);
  for (const { box, across } of stopLines(G.map)) skin.stopLine(box, signal(across, G.t));
  drawBins();
  if (G.recycling) drawBagMarkers();
  if (!above) skin.lorry();
  if (decks) {
    // whatever is under a bridge is hidden by it, but for the crew's numbers
    const under = G.workers.filter(isUnder);
    drawWorkers(under);
    drawMapLayer(decks, cam);
    for (const w of under) if (w.pause <= 0) skin.badge(w.id, w.x - 1, w.y - 13, false);
  }
  if (above) skin.lorry();
  for (const { x, y, across } of signalPosts(G.map)) skin.signal(x, y, signal(across, G.t));
  drawWorkers(G.workers.filter(w => !isUnder(w)));
  if (G.home !== null) drawUnloading();
  ctx.restore();
  drawSky();
  if (G.mode === 'play' && G.map.depot) drawPointers(cam);
  if (['hire', 'help', 'sunday', 'test'].includes(G.mode)) skin.hudBar();
  else drawHud();
  if (G.mode === 'title') drawTitle();
  if (G.mode === 'help') drawHelp();
  if (G.mode === 'sunday') drawSunday();
  if (G.mode === 'test') drawTest();
  if (G.mode === 'hire') drawHire();
  if (G.mode === 'over') drawResults();
  if (G.mode === 'payslip') drawPaySlip();
  if (G.paused) drawBanner('PAUSED', C.yellow);
  else if (G.mode === 'play' && G.ready > 0) drawBanner(G.recycling ? 'RECYCLING DAY!' : 'READY!', G.recycling ? C.green : C.yellow);
  if (G.mode === 'play' && G.home !== null) drawMessage('BACK AT THE DEPOT');
  else if (G.mode === 'play' && G.msgT > 0) drawMessage(G.msg);
  if (touch) syncPads();
}

// Back at the depot the load flies out of the lorry into the tip.
function drawUnloading() {
  const from = G.route.pointAt(G.lorry.s - LORRY_NOSE), [x, y, w, h] = G.map.depot.pit, r = rng(3), n = Math.min(60, G.emptied);
  for (let i = 0; i < n; i++) {
    const tx = x + 3 + r() * (w - 6), ty = y + 3 + r() * (h - 6), f = ((G.t - G.home) - i / n * UNLOAD_TIME * 0.65) / 0.7;
    if (f <= 0) continue;
    const at = Math.min(1, f);
    skin.junk(from.x + (tx - from.x) * at, from.y + (ty - from.y) * at - 56 * at * (1 - at), i);
  }
}

// Rain, snow and, in spring, a bird now and then. These follow the screen, not the map.
const BIRD_EVERY = 19, BIRD_TIME = 6;
function drawSky() {
  const t = performance.now() / 1000, wrap = (v, n) => ((v % n) + n) % n;
  const spots = rng(7);
  if (G.weather === 'rain') {
    ctx.fillStyle = 'rgba(25,40,70,0.16)'; ctx.fillRect(0, HUD_H, W, MAP_H);
    for (let i = 0; i < 110; i++) {
      const x = spots() * (W + 60), y = spots() * MAP_H, fall = wrap(y + t * (230 + 60 * spots()), MAP_H + 10);
      skin.drop(wrap(x - fall * 0.25, W), HUD_H + fall - 8);
    }
  }
  if (G.weather === 'snow') { ctx.fillStyle = 'rgba(50,70,105,0.2)'; ctx.fillRect(0, HUD_H, W, MAP_H); }
  if (G.weather === 'snow') for (let i = 0; i < 130; i++) {
    const x = spots() * W, y = spots() * MAP_H, size = 1 + spots(), sway = spots() * 6;
    skin.flake(wrap(x + 7 * Math.sin(t * 0.8 + sway) - t * 6, W), HUD_H + wrap(y + t * (16 + 9 * size), MAP_H), size);
  }
  if (G.season === 'SPRING' && G.mode === 'play') {
    const n = Math.floor(G.t / BIRD_EVERY), at = (G.t - n * BIRD_EVERY) / BIRD_TIME, r = rng(n * 7919 + 5);
    r();
    const face = r() < 0.5 ? -1 : 1, y0 = 40 + r() * 150, y1 = 40 + r() * 150;
    if (at < 1) skin.bird(face > 0 ? -12 + at * (W + 24) : W + 12 - at * (W + 24), y0 + (y1 - y0) * at + 4 * Math.sin(at * 9), face, Math.sin(G.t * 14));
  }
}

// On a map bigger than the screen: the way to the depot, and to crew who have been left behind.
function drawPointers(cam) {
  const edge = (x, y, m) => ({ x: Math.max(m, Math.min(W - m, x - cam.x)), y: HUD_H + Math.max(m, Math.min(MAP_H - m, y - cam.y)) });
  const seen = (x, y) => x > cam.x - 4 && x < cam.x + W + 4 && y > cam.y - 4 && y < cam.y + MAP_H + 4;
  const [x, y, w, h] = G.map.depot.yard, cx = x + w / 2, cy = y + h / 2;
  if (x + w < cam.x || x > cam.x + W || y + h < cam.y || y > cam.y + MAP_H) {
    const p = edge(cx, cy, 7), wide = textWidth('DEPOT') + 6, left = Math.max(3, Math.min(W - wide - 3, p.x - wide / 2));
    skin.plate(left, p.y - 5, wide, 9, '#17324a');
    drawText(ctx, 'DEPOT', left + 3, p.y - 3, C.yellow);
  }
  for (const w of G.workers) if (w.state !== 'aboard' && !seen(w.x, w.y)) { const p = edge(w.x, w.y, 8); skin.badge(w.id, p.x - 1, p.y - 1, false); }
}

// The streets and buildings, drawn once and kept. The ground only depends on the map, the skin,
// the season and whether it is wet; the buildings are drawn over it again whenever the shops move.
// Pictures of the big maps are large, so only one map's are kept, at no more than MAX_PIXELS each.
const MAX_PIXELS = 8e6;
let lastBig = null;
function scenery() {
  const m = G.map, full = res, sharp = Math.min(res, Math.sqrt(MAX_PIXELS / (m.w * m.h)));
  if (m.depot && lastBig !== m) { if (lastBig) lastBig.backgrounds = {}; lastBig = m; }
  look = G.season; wet = G.weather === 'rain';
  const key = `${skin.smooth ? `modern${res}` : 'classic'} ${look} ${wet}`, cache = m.backgrounds;
  const shops = G.shops.map(h => m.houses.indexOf(h)).join();
  if (cache[key] && cache[key].shops === shops) return cache[key];
  res = sharp;
  if (!cache[key]) {
    for (const old in cache) if (m.depot || (old.startsWith('modern') && skin.smooth)) delete cache[old];      // stale ones
    cache[key] = { empty: skin.ground(m), decks: m.bridges.length ? skin.decks(m) : null, shops: null };
  }
  const it = cache[key];
  it.shops = shops;
  it.ground = document.createElement('canvas');
  it.ground.width = it.empty.width; it.ground.height = it.empty.height;
  const g = it.ground.getContext('2d');
  g.drawImage(it.empty, 0, 0);
  g.scale(res, res);
  skin.buildings(g, m, G.shops);
  if (m.shops) it.empty = null;            // these shops never move
  res = full;
  return it;
}

const isUnder = w => w.state !== 'aboard' && !w.over && G.map.bridges.some(b => atBridge(b, w.x, w.y));
// Is the lorry on a road that goes over a bridge, close enough for it to matter?
function lorryOnBridge() {
  const p = G.route.pointAt(G.lorry.s);
  return G.map.bridges.some(b => b.across === Math.abs(p.dx) > 0.5 &&
    Math.abs(b.across ? p.y - b.y : p.x - b.x) < 2 && Math.abs(b.across ? p.x - b.x : p.y - b.y) < b.band + 20);
}

function drawBins() {
  for (const b of G.bins) {
    if (b.carried) continue;
    if (G.recycling && !b.big) { drawBag(b); continue; }
    drawBin(b, b.x, b.y);
    // marker showing which worker is heading for this bin
    if (b.claimedBy && b.claimedBy.state === 'toBin') {
      const bob = Math.floor(G.t * 4) % 2;
      skin.badge(b.claimedBy.id, b.x - 1, b.y - (b.big ? 13 : 11) - bob, false);
    }
  }
}
function drawBin(b, x, y) { if (b.big) skin.bigBin(x, y, b.full, G.recycling); else skin.bin(x, y, b.full); }

// Markers go on afterwards, so that no bag hides one.
function drawBag(b) { skin.bag(b.x + b.dx, b.y + b.dy, b.full); }
function drawBagMarkers() {
  const bob = Math.floor(G.t * 4) % 2;
  for (const w of G.workers) {
    if (w.state !== 'toBin' && w.state !== 'pickup') continue;
    const left = w.bags.filter(b => !b.carried);
    left.forEach((b, i) => {             // one marker for each house, side by side if two workers share it
      if (i && left[0].x === b.x && left[0].y === b.y) return;
      const others = G.workers.filter(o => o.bags.some(c => !c.carried && c.x === b.x && c.y === b.y));
      skin.badge(w.id, b.x - 1 + (others.indexOf(w) - (others.length - 1) / 2) * 7, b.y - 13 - bob, false);
    });
  }
}

function drawWorkers(workers) {
  for (const w of workers) {
    if (w.state === 'aboard') continue;
    const { x, y } = w;
    const tipping = w.state === 'toLorry' && w.atDock && G.lorry.stopped && mayTip(w);
    const held = w.bags.filter(b => b.carried).length;       // recycling: one bag in each hand
    const big = w.bin && w.bin.big;
    if (w.bin && w.bin.carried && !held && !tipping) drawBin(w.bin, x + (big ? -7.5 * w.face : w.face > 0 ? -4 : 5), y - (big ? 4 : 3));
    skin.worker(w);
    if (!tipping) for (let i = 0; i < held; i++) skin.bag(x + (i ? -4 : 4) * w.face, y - 0.5, true);     // only flat once put down
    if (tipping) {
      if (held) for (let i = 0; i < held; i++) skin.bag(x + (i - (held - 1) / 2) * 5 + Math.floor(G.t * 16) % 2, y - 10, true);
      else drawBin(w.bin, x + Math.floor(G.t * 16) % 2, y - (big ? 12 : 10));
      if (big && partner(w) === DRIVER) skin.worker({ ...DRIVER, x: x + 5, y, face: -1 });
      skin.progress(x, y - (big ? 2 : 0), Math.min(1, w.progress / tipTime(w)));
    } else if (w.pause <= 0 && !(w.state === 'help' && G.loader && G.loader.helper === w)) {      // that would hide the bin
      skin.badge(w.id, x - 1, y - 13, false);
    }
    if (w.pause > 0) skin.alert(x, y - (tipping ? 20 : 10));
    else if (needsHelp() === w && G.lorry.stopped) {
      skin.plate(x - 11, y - 26, 22, 9, C.black);
      drawText(ctx, 'HELP!', x - textWidth('HELP!') / 2, y - 24, C.yellow);
    }
  }
}

const STATUS = {
  aboard: ['ON BOARD', C.green], toBin: ['FETCH', C.white], pickup: ['FETCH', C.white],
  toLorry: ['TIP', C.orange], returnBin: ['RETURN', C.white], putdown: ['RETURN', C.white],
  toHome: ['BACK', C.orange], help: ['LOAD', C.orange],
};

// What a worker is up to, and its colour.
function statusOf(w) {
  if (['toLorry', 'toHome', 'help'].includes(w.state) && !G.lorry.stopped) return ['CHASE!', C.red];
  if (w.state !== 'toLorry' || !w.atDock || mayTip(w)) return STATUS[w.state];
  return needsHelp() === w ? ['HELP!', C.yellow] : ['QUEUE', C.grey];
}

function drawHud() {
  skin.hudBar();
  const total = G.bins.length;
  drawText(ctx, `${items()} ${String(G.emptied).padStart(2, '0')}/${total}`, 4, 2, C.white);
  if (G.level) {
    const now = G.home === null ? G.t : G.home, left = G.level.shift - now;
    if (left > 0) drawText(ctx, `SHIFT ${clock(Math.ceil(left))}`, 64, 2, left < 20 ? C.orange : C.white);
    else drawText(ctx, `OVERTIME ${pounds(overtimeCost(G.level, now))}`, 64, 2, C.red);
    const money = G.slip ? G.slip.after : campaign.balance;
    drawText(ctx, `${DAYS[G.slip ? G.slip.day : campaign.day].slice(0, 3)}, ${G.season}   BANK ${pounds(money)}`, 134, 2, money < 0 ? C.orange : C.grey);
  } else {
    drawText(ctx, `TIME ${clock(G.t)}`, 64, 2, C.white);
    drawText(ctx, `BEST ${String(G.map[bestKey()] || 0).padStart(2, '0')}`, 124, 2, C.grey);
  }
  if (G.mode === 'play') {
    // status between two indicator arrows; when waiting, the arrows show the possible turns
    const L = G.lorry;
    const [txt, col] = L.waiting ? ['INDICATE!', C.yellow]
      : L.atRed ? ['RED LIGHT', C.red] : L.stopped ? ['LORRY STOPPED', C.orange]
      : L.reversing ? ['REVERSING', C.orange] : ['LORRY MOVING', C.green];
    const ways = L.waiting ? L.ways : {};
    const arrow = side => (L.indicator === side && blinkOn() ? C.orange : ways[side] ? C.yellow : '#444');
    drawText(ctx, '<', 246, 2, arrow('left'));
    drawText(ctx, txt, 254 + skin.snap((53 - textWidth(txt)) / 2), 2, col);
    drawText(ctx, '>', 311, 2, arrow('right'));
  }
  for (const w of G.workers) {
    const x = 4 + w.id * 80;
    const [txt, col] = statusOf(w);
    skin.badge(w.id, x, 9, true);
    let tx = x + (skin.smooth ? 7 : 6);
    if (w.name) { drawText(ctx, w.name, tx, 9, C.grey); tx += textWidth(w.name) + 4; }
    drawText(ctx, txt, tx, 9, col);
  }
}

function drawBanner(txt, colour) {
  const w = textWidth(txt, 2) + 16;
  skin.panel(Math.round((W - w) / 2), 120, w, 22);
  centreText(ctx, txt, 126, colour, 2);
}

function drawMessage(txt) {
  const w = textWidth(txt) + 10;
  skin.panel(Math.round((W - w) / 2), 226, w, 11);
  centreText(ctx, txt, 229, C.yellow);
}

function drawTitle() {
  skin.panel(40, 44, 240, 176);
  centreText(ctx, 'BIN BOSS', 53, C.green, 4);
  centreText(ctx, 'THE BINS WONT EMPTY THEMSELVES', 80, C.yellow);
  const lines = [
    [touch ? 'HOLD STOP' : 'HOLD SPACE', 'STOP THE LORRY'],
    ['1 - 4', 'SEND A WORKER FOR A BIN'],
    ['ARROWS < >', 'INDICATE TO TURN AT JUNCTIONS'],
    [touch ? 'REVERSE' : 'HOLD DOWN', 'BACK UP, INDICATE TO TURN'],
    ['', 'TIPPING AND BOARDING ONLY'],
    ['', 'WHILE THE LORRY IS STOPPED'],
  ];
  lines.forEach(([k, v], i) => {
    drawText(ctx, k, 52, 94 + i * 9, C.orange);
    drawText(ctx, v, 104, 94 + i * 9, C.white);
  });
  centreText(ctx, `< ${onCampaign ? 'CAMPAIGN' : G.map.name} >`, 165, C.yellow, 2);
  const started = underWay();
  centreText(ctx, !onCampaign ? `FREE PLAY: ${freeRecycling ? 'RECYCLING DAY' : 'BIN DAY'}`
    : `YEAR ${campaign.year}, ${G.season}, ${DAYS[campaign.day] || 'SUNDAY'}   BANK ${pounds(campaign.balance)}${campaign.best === null ? '' : `   BEST ${pounds(campaign.best)}`}`, 180, C.white);
  if (!onCampaign && !touch) centreText(ctx, `UP OR DOWN: CHANGE TO ${freeRecycling ? 'BIN' : 'RECYCLING'} DAY`, 190, C.grey);
  if (onCampaign && started && (confirmReset || !touch))
    centreText(ctx, confirmReset ? `${touch ? 'TAP' : 'PRESS N'} AGAIN TO LOSE THIS CAMPAIGN` : 'N: START A NEW CAMPAIGN', 190, confirmReset ? C.red : C.grey);
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, `${touch ? 'TAP' : 'PRESS ENTER TO'} ${onCampaign && started ? 'CONTINUE' : 'START'}`, 201, C.green);
  centreText(ctx, touch ? 'TAP HOW TO PLAY FOR THE RULES' : 'H: HOW TO PLAY', 210, C.orange);
}

// ---- how to play
const HELP = [
  ['THE ROUND', [
    ['THE LORRY DRIVES ITSELF. YOU ARE IN CHARGE OF THE CREW.', ''],
    ['STOP', 'HOLD SPACE|HOLD THE STOP BUTTON', 'THE LORRY WAITS UNTIL YOU LET GO'],
    ['CREW', 'PRESS 1 TO 4|TAP A CREW BUTTON', 'ONE WORKER FETCHES THE NEAREST FULL BIN'],
    ['TURN', 'LEFT OR RIGHT ARROW|TAP AN ARROW', "INDICATE, THE DRIVER'S WAY, BEFORE A JUNCTION"],
    ['REVERSE', 'HOLD THE DOWN ARROW|HOLD REVERSE', 'SLOWLY! INDICATE TO TURN'],
    ['- CREW CAN ONLY TIP BINS AND CLIMB ABOARD WHILE THE LORRY', 'IS STOPPED. EMPTY BINS GO BACK WHERE THEY CAME FROM.'],
    ['- CALLING A WORKER WHO IS ALREADY OUT ONLY HOLDS THEM UP.', ''],
    ['- SHOPS HAVE LARGE BINS, WHICH TAKE TWO WORKERS TO EMPTY.', 'SEND A SECOND WHEN THE FIRST ASKS FOR HELP.'],
    ['- ON RECYCLING DAYS HOUSES PUT OUT BAGS. A WORKER CAN', 'CARRY TWO, AND TAKES THE EMPTY BAGS BACK.'],
    ['- RED LIGHTS STOP THE LORRY, SO THEY ARE A CHANCE TO WORK.', ''],
  ]],
  ['THE CAMPAIGN', [
    ['- YOU RUN ONE ROUND A DAY, MONDAY TO SATURDAY, EACH IN A', 'DIFFERENT PLACE. START AND FINISH AT THE DEPOT.'],
    ['- EACH DAY HIRE A LORRY AND UP TO FOUR CREW. THEY DIFFER IN', 'PRICE, SPEED, RANGE AND HOW FAST THEY TIP.'],
    [`- THE COUNCIL PAYS A FEE IF YOU EMPTY ${Math.round(PASS_SHARE * 100)}% OF THE BINS. YOU PAY`, 'FOR HIRE, MISSED BINS AND OVERTIME.'],
    [`- NOBODY WORKS MORE THAN ${MAX_STREAK} DAYS IN A ROW. WHOEVER WORKS`, 'MONDAY TO FRIDAY IS ON LEAVE ON SATURDAY.'],
    ['- SUNDAY IS A REST, AND SHOWS HOW THE WEEK WENT. THEN THE', 'SAME PLACES COME ROUND AGAIN, WITH DIFFERENT BINS OUT.'],
    ['- AT LEAST ONE DAY A WEEK IS A RECYCLING DAY.', ''],
    [`- EACH SEASON LASTS ${SEASON_WEEKS === 1 ? 'A WEEK' : `${SEASON_WEEKS} WEEKS`}. IN AUTUMN IT MAY RAIN AND IN`, 'WINTER IT MAY SNOW, WHICH SLOWS EVERYBODY DOWN.'],
    ['- YOU CAN GO INTO DEBT, BUT IF YOU OWE THE BANK MORE THAN', `${pounds(MAX_DEBT)} AT THE END OF WINTER, THE GAME IS OVER.`],
    ['- THE GAME IS SAVED AFTER EACH DAY, SO YOU CAN STOP THERE.', ''],
  ]],
];
function drawHelp() {
  const [title, lines] = HELP[G.page];
  skin.panel(12, 20, 296, 230);
  centreText(ctx, `HOW TO PLAY: ${title}`, 28, C.yellow, 2);
  let y = 47;
  for (const [a, b, c] of lines) {
    if (c) {                                 // a control: what it is called, what to press and what it does
      const [keyboard, tap] = b.split('|');
      drawText(ctx, a, 24, y, C.orange);
      drawText(ctx, touch ? tap : keyboard, 60, y, C.white);
      drawText(ctx, c, 60, y + 8, C.grey);
      y += 19;
      continue;
    }
    drawText(ctx, a, 24, y, C.white);
    if (b) drawText(ctx, b, 30, y + 8, C.white);
    y += b ? 20 : 12;
  }
  const last = G.page === HELP.length - 1;
  centreText(ctx, touch ? `PAGE ${G.page + 1} OF ${HELP.length}` : `${last ? 'ENTER: BACK TO THE TITLE' : 'ENTER: NEXT PAGE   ESC: BACK'}`, 238, C.green);
}

// ---- campaign screens
const WEATHER_NAMES = { dry: 'DRY', rain: 'RAIN, SO EVERYONE IS SLOWER', snow: 'SNOW, SO EVERYONE IS MUCH SLOWER' };
// Under a pay slip or Sunday's figures: whether it is safe to stop playing.
function drawSaved(y) {
  if (test.real) centreText(ctx, 'TEST DAY: NOTHING IS SAVED', y, C.grey);
  else if (saved) centreText(ctx, 'GAME SAVED. YOU CAN CONTINUE LATER', y, C.white);
  else centreText(ctx, 'THIS BROWSER WONT LET THE GAME BE SAVED', y, C.red);
}
function drawTest() {
  skin.panel(56, 72, 208, 112);
  centreText(ctx, 'TEST A DAY', 81, C.yellow, 2);
  TEST_ROWS.forEach(({ name, value }, i) => {
    const y = 102 + i * 13, here = i === test.row;
    if (here) skin.plate(64, y - 3, 192, 11, '#3f5a6b');
    drawText(ctx, name, 72, y, C.grey);
    drawText(ctx, here ? `< ${value()} >` : value(), 116, y, here ? C.white : C.green);
  });
  centreText(ctx, 'ARROWS: CHOOSE   ENTER: PLAY   ESC: BACK', 160, C.white);
  centreText(ctx, 'YOUR OWN CAMPAIGN IS LEFT ALONE', 170, C.grey);
}

// How good a value is on a bar, from 0.15 (worst on offer) to 1 (best).
function rate(value, all) {
  const cap = v => (v === Infinity ? 200 : v);
  const lo = Math.min(...all.map(cap)), hi = Math.max(...all.map(cap));
  return 0.15 + 0.85 * (cap(value) - lo) / (hi - lo);
}

function drawHire() {
  const { team, row, note } = G.hire, level = todaysLevel(), total = G.bins.length;
  const bar = (x, y, f) => {
    skin.plate(x, y + 1, 44, 3, '#3a4650');
    skin.plate(x, y + 1, 44 * f, 3, C.green);
  };
  skin.panel(12, 20, 296, 230);
  centreText(ctx, `${DAYS[campaign.day]}: ${G.map.name}`, 25, C.yellow, 2);
  centreText(ctx, `${G.season}, WEEK ${campaign.week + 1} OF ${YEAR_WEEKS}   WEATHER: ${WEATHER_NAMES[G.weather]}`, 39, G.weather === 'dry' ? C.white : '#9fd0ff');
  centreText(ctx, `${G.recycling ? 'RECYCLING DAY!   ' : ''}FEE ${pounds(level.fee)}   ${items()} ${total}   SHIFT ${clock(level.shift)}`, 46,
             G.recycling ? C.green : C.white);
  centreText(ctx, `${G.recycling ? 'COLLECT' : 'EMPTY'} AT LEAST ${minimumBins(total)} ${items()} OR THE COUNCIL WONT PAY`, 53, C.white);
  centreText(ctx, `MISSED ${items()} ${pounds(level.fine)} EACH   OVERTIME ${pounds(level.overtime)} PER 10 SECONDS`, 60, C.white);

  const COLS = [40, 93, 140, 196, 252], DAYS_AT = 115;
  const heads = (y, names) => names.forEach((n, i) => drawText(ctx, n, i ? COLS[i] : 24, y, C.grey));
  heads(68, ['LORRY', 'COST', 'SPEED']);
  heads(112, ['CREW, UP TO 4', 'COST', 'WALKING', 'RANGE', 'TIPPING']);
  drawText(ctx, 'DAYS', DAYS_AT, 112, C.grey);
  HIRE_ROWS.forEach((r, n) => {
    const here = n === row;
    if (r.kind === 'start') {
      skin.plate(90, r.y - 3, 140, 16, here ? '#2f7d3a' : '#33424d');
      centreText(ctx, 'START THE SHIFT', r.y, C.white, 2);
      return;
    }
    if (here) skin.plate(18, r.y - 3, 284, 11, '#3f5a6b');
    const item = (r.kind === 'lorry' ? LORRIES : CREW)[r.i];
    const slot = r.kind === 'crew' ? team.crew.indexOf(r.i) : -1;
    const hired = slot >= 0 || (r.kind === 'lorry' && team.lorry === r.i);
    if (slot >= 0) skin.badge(slot, 27, r.y, true);
    else if (hired) drawText(ctx, '>', 27, r.y, C.green);
    const away = r.kind === 'crew' && onLeave(r.i), colour = away ? C.grey : hired ? C.green : C.white;
    drawText(ctx, item.name, COLS[0], r.y, colour);
    drawText(ctx, pounds(item.cost), COLS[1], r.y, colour);
    if (r.kind === 'crew') drawText(ctx, `${campaign.streak[r.i]}/${MAX_STREAK}`, DAYS_AT, r.y, away ? C.red : campaign.streak[r.i] === MAX_STREAK - 1 ? C.orange : colour);
    if (away) { drawText(ctx, 'ON LEAVE TODAY', COLS[2], r.y, C.red); return; }
    if (r.kind === 'lorry') bar(COLS[2], r.y, rate(item.speed, LORRIES.map(l => l.speed)));
    else {
      bar(COLS[2], r.y, rate(item.speed, CREW.map(c => c.speed)));
      bar(COLS[3], r.y, rate(item.range, CREW.map(c => c.range)));
      bar(COLS[4], r.y, rate(-item.tip, CREW.map(c => -c.tip)));
    }
  });
  const cost = hireCost(team);
  centreText(ctx, `BANK ${pounds(campaign.balance)}   HIRE ${pounds(cost)}   PROFIT IF PERFECT ${pounds(level.fee - cost)}`,
             193, level.fee < cost ? C.orange : C.yellow);
  centreText(ctx, note || (touch ? 'TAP A LORRY AND CREW, THEN START' : 'UP AND DOWN: MOVE   ENTER: CHOOSE   ESC: BACK'), 234, note ? C.red : C.grey);
}

function drawPaySlip() {
  const s = G.slip;
  skin.panel(56, 44, 208, 172);
  centreText(ctx, s.passed ? 'PAY SLIP' : 'NOT PAID!', 53, s.passed ? C.yellow : C.red, 2);
  centreText(ctx, s.passed ? `${DAYS[s.day]}: ${s.emptied} OF ${s.total} ${items()} IN ${clock(s.time)}`
                           : `ONLY ${s.emptied} OF ${s.total} ${items()}, NEEDED ${minimumBins(s.total)}`, 70, C.white);
  const rows = [
    ['COUNCIL FEE', s.fee], ['LORRY HIRE', -s.lorry], ['CREW HIRE', -s.crew],
    [`MISSED ${items()} (${s.total - s.emptied})`, -s.fines], ['OVERTIME', -s.overtime],
    [s.profit < 0 ? 'LOSS' : 'PROFIT', s.profit], ['BANK BALANCE', s.after],
  ];
  rows.forEach(([name, n], i) => {
    const y = 84 + i * 10 + (i > 4 ? 5 : 0);
    const colour = i === 5 ? (n < 0 ? C.red : C.green) : i === 6 ? (n < 0 ? C.orange : C.yellow) : C.white;
    const value = pounds(n === 0 ? 0 : n);
    drawText(ctx, name, 80, y, colour);
    drawText(ctx, value, 240 - textWidth(value), y, colour);
  });
  skin.plate(80, 134, 160, 1, C.grey);
  if (s.tip) centreText(ctx, s.tip, 187, C.orange);
  const next = touch ? `TAP ${menuLabels()[0]}` : test.real ? 'PRESS ENTER FOR ANOTHER TEST' : s.day === LEVELS.length - 1 ? 'PRESS ENTER FOR SUNDAY' : 'PRESS ENTER FOR THE NEXT DAY';
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, next, 197, C.green);
  drawSaved(206);
}

function drawSunday() {
  const { log, week, year, balance } = campaign, sum = k => log.reduce((n, l) => n + l[k], 0);
  const bust = isBust(), done = yearOver(), profit = sum('profit');
  skin.panel(12, 20, 296, 230);
  centreText(ctx, bust ? 'GAME OVER' : done ? `END OF YEAR ${year}` : 'SUNDAY: A DAY OFF', 28, bust ? C.red : C.yellow, 2);
  centreText(ctx, `HOW THE WEEK WENT: ${G.season}, WEEK ${week + 1} OF ${YEAR_WEEKS}, YEAR ${year}`, 45, C.white);
  const RIGHT = [142, 162, 184, 207, 233, 269, 298];       // columns of figures, by their right-hand edges
  const line = (y, name, cells, colours) => {
    drawText(ctx, name, 22, y, colours[0]);
    cells.forEach((c, i) => drawText(ctx, c, RIGHT[i] - textWidth(c), y, i === cells.length - 1 ? colours[1] : colours[0]));
  };
  const money = l => [l.fee, -l.hire, -l.fines, -l.overtime, l.profit].map(n => pounds(n || 0));
  line(60, 'PLACE', ['BINS', 'TIME', 'FEE', 'HIRE', 'MISSED', 'OVERTIME', 'PROFIT'], [C.grey, C.grey]);
  log.forEach((l, i) => line(74 + i * 13, `${DAYS[i].slice(0, 3)} ${LEVELS[i].map.name}`, [`${l.emptied}/${l.total}`, clock(l.time), ...money(l)],
                             [l.fee ? C.white : C.orange, l.profit < 0 ? C.red : C.green]));
  skin.plate(22, 151, 276, 1, C.grey);
  const all = Object.fromEntries(['emptied', 'total', 'time', 'fee', 'hire', 'fines', 'overtime', 'profit'].map(k => [k, sum(k)]));
  line(157, 'THE WEEK', [`${all.emptied}/${all.total}`, clock(all.time), ...money(all)], [C.yellow, profit < 0 ? C.red : C.green]);
  const best = log.reduce((b, l, i) => (l.profit > log[b].profit ? i : b), 0), unpaid = log.filter(l => !l.fee).length;
  centreText(ctx, `BEST DAY: ${DAYS[best]}, ${pounds(log[best].profit)}${unpaid ? `   DAYS NOT PAID FOR: ${unpaid}` : ''}`, 172, C.white);
  centreText(ctx, `BANK BALANCE ${pounds(balance)}`, 186, balance < 0 ? C.orange : C.green, 2);
  const left = YEAR_WEEKS - 1 - week;
  centreText(ctx, bust ? `YOU OWE MORE THAN ${pounds(MAX_DEBT)}, SO THE BANK HAS CLOSED YOUR ACCOUNT`
    : done ? (campaign.best === null || balance > campaign.best ? 'YOUR BEST YEAR END YET! SPRING IS ON ITS WAY' : 'SPRING IS ON ITS WAY')
    : balance < -MAX_DEBT ? `PAY OFF ${pounds(-MAX_DEBT - balance)} OR MORE BY THE END OF THE YEAR` : `${left} MORE WEEK${left === 1 ? '' : 'S'} THIS YEAR`, 204, bust || balance < -MAX_DEBT ? C.red : C.white);
  if (!done && seasonOf(week + 1) !== G.season) centreText(ctx, `NEXT WEEK IT IS ${seasonOf(week + 1)}`, 213, C.yellow);
  if (!bust) drawSaved(224);
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, touch ? `TAP ${menuLabels()[0]}` : bust ? 'PRESS ENTER TO FINISH' : 'PRESS ENTER FOR MONDAY', 234, C.green);
}

function drawResults() {
  const r = G.result;
  skin.panel(56, 60, 208, 132);
  centreText(ctx, 'ROUND OVER', 70, C.yellow, 2);
  const m = Math.floor(r.time / 60), s = String(Math.floor(r.time % 60)).padStart(2, '0');
  const rows = [
    [G.recycling ? 'BAGS COLLECTED' : 'BINS EMPTIED', `${r.emptied}/${r.total}`],
    [`${items()} MISSED`, String(r.missed)],
    ['TIME', `${m}:${s}`],
  ];
  rows.forEach(([k, v], i) => {
    drawText(ctx, k, 80, 96 + i * 10, C.white);
    drawText(ctx, v, 240 - textWidth(v), 96 + i * 10, C.white);
  });
  centreText(ctx, r.rating, 132, r.emptied === r.total ? C.green : C.orange, 2);
  if (r.isBest) centreText(ctx, 'NEW BEST!', 152, C.yellow);
  if (Math.floor(performance.now() / 500) % 2) centreText(ctx, touch ? 'TAP PLAY AGAIN' : 'PRESS ENTER TO PLAY AGAIN', 168, C.green);
  if (!touch) centreText(ctx, 'ESC TO CHANGE MAP', 179, C.grey);
}

// ---------------------------------------------------------------- input
// What Enter, Escape and N do, shared with the touch buttons.
function proceed() {
  if (G.paused) G.paused = false;
  else if (G.mode === 'hire') hireChoose();
  else if (G.mode === 'payslip') { if (test.real) openTest(); else openDay(); }
  else if (G.mode === 'test') startTest();
  else if (G.mode === 'sunday') leaveSunday();
  else if (G.mode === 'help') { if (G.page < HELP.length - 1) G.page++; else goBack(); }
  else if (G.mode === 'title' && onCampaign) openDay();
  else if (G.mode === 'title' || G.mode === 'over') newGame();
}
function goBack() {
  if (test.real) openTest();                 // at any point in a test day
  else if (['hire', 'test', 'payslip', 'sunday'].includes(G.mode)) showCampaignTitle();
  else if (G.mode === 'help') G.mode = 'title';
  else if (G.mode === 'over') chooseMap(0);
}
function askReset() { resetCampaign(); showCampaignTitle(); }

function letGo() {
  for (const k in held) held[k].clear();
  keys.space = keys.reverse = false;
}

const DIGIT = /^(Digit|Numpad)([1-4])$/;
addEventListener('keydown', e => {
  if (touch && !touchFirst()) setTouch(false);        // a laptop with a touch screen, back on its keyboard
  if (e.code === 'Enter') { if (!e.repeat) proceed(); return; }
  if (e.code === 'Escape') { goBack(); return; }
  if (G.mode === 'hire') {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.code];
    if (step) { e.preventDefault(); hireMove(step); return; }
    if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) hireChoose(); return; }
  }
  if (G.mode === 'test') {
    const step = { ArrowUp: -1, ArrowDown: 1 }[e.code], change = { ArrowLeft: -1, ArrowRight: 1 }[e.code];
    if (step || change) { e.preventDefault(); if (step) testMove(step); else testChange(change); return; }
  }
  if (e.code === 'KeyT' && !e.repeat && G.mode === 'title') { openTest(); return; }                    // hidden: test days
  if (e.code === 'KeyH' && !e.repeat) { showHelp(); return; }
  if (e.code === 'KeyN' && !e.repeat && G.mode === 'title' && onCampaign) { askReset(); return; }
  if (e.code === 'Space') { e.preventDefault(); keys.space = true; return; }
  const m = DIGIT.exec(e.code);
  if (m) { e.preventDefault(); if (!e.repeat) dispatch(Number(m[2]) - 1); return; }
  if ((e.code === 'ArrowUp' || e.code === 'ArrowDown') && G.mode === 'title') {
    e.preventDefault();
    if (!e.repeat) toggleRecycling();
    return;
  }
  if (e.code === 'ArrowDown' && G.mode === 'play') { e.preventDefault(); keys.reverse = true; return; }
  if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
    e.preventDefault();
    if (e.repeat) return;
    const left = e.code === 'ArrowLeft';
    if (G.mode === 'title') chooseTitle(left ? -1 : 1);
    else indicate(left ? 'left' : 'right');
    return;
  }
  if (e.code === 'KeyG' && !e.repeat) { setSkin(skin === modern ? classic : modern); fit(); return; }   // hidden option
  if (e.code === 'KeyM') muted = !muted;
});
addEventListener('keyup', e => {
  if (e.code === 'Space') keys.space = false;
  if (e.code === 'ArrowDown') keys.reverse = false;
});
canvas.addEventListener('pointerdown', e => {
  if (G.mode !== 'hire') return;
  const box = canvas.getBoundingClientRect();
  const y = (e.clientY - box.top - canvas.clientTop) * H / canvas.clientHeight;
  const row = HIRE_ROWS.findIndex(r => y >= r.y - 3 && y < r.y + (r.kind === 'start' ? 13 : 8));
  if (row >= 0) { G.hire.row = row; hireChoose(); }
});
addEventListener('blur', letGo);

// ---------------------------------------------------------------- touch controls
// Two columns of buttons either side of the map: crew under the left thumb, stop and the
// indicators under the right. In menus the right-hand column holds the menu's buttons instead.
// They are only shown on a touch screen; index.html has their styles.
let touch = false;
const touchFirst = () => matchMedia('(pointer: coarse)').matches;
const pads = {};
const held = { space: new Set(), reverse: new Set() };       // the fingers on STOP and REVERSE
let padMode = '', padSince = 0;    // which buttons are showing, and since when

// The menu's buttons: go on, go back or change something, and how to play. '' hides one.
function menuLabels() {
  if (G.paused) return ['CARRY ON', '', ''];
  switch (G.mode) {
    case 'title': return [onCampaign && underWay() ? 'CONTINUE' : 'START', !onCampaign ? (freeRecycling ? 'BIN DAY' : 'RECYCLING DAY')
      : underWay() ? (confirmReset ? 'REALLY?' : 'NEW CAMPAIGN') : '', 'HOW TO PLAY'];
    case 'help': return [G.page < HELP.length - 1 ? 'NEXT PAGE' : 'DONE', G.page < HELP.length - 1 ? 'BACK' : '', ''];
    case 'sunday': return [isBust() ? 'FINISH' : 'MONDAY', 'TITLE', ''];
    case 'hire': return ['START', 'BACK', ''];
    case 'test': return ['PLAY', 'BACK', ''];
    case 'payslip': return test.real ? ['TEST AGAIN', '', ''] : [G.slip.day === LEVELS.length - 1 ? 'SUNDAY' : 'NEXT DAY', 'TITLE', ''];
    case 'over': return ['PLAY AGAIN', 'CHANGE MAP', ''];
  }
  return ['', '', ''];
}
const padKey = () => G.mode + G.paused;
function menuPress(n) {
  // Someone tapping away as a level ends shouldn't skip the pay slip.
  if (padKey() !== padMode || performance.now() - padSince < 600) return;
  if (n === 2) { showHelp(); return; }
  if (n) { if (G.mode === 'title') { if (onCampaign) askReset(); else toggleRecycling(); } else goBack(); return; }
  if (G.mode === 'hire') G.hire.row = HIRE_ROWS.length - 1;
  proceed();
}

function buildPads() {
  const make = (parent, tag, cls, html = '') => {
    const el = document.createElement(tag);
    el.className = cls;
    el.innerHTML = html;
    if (tag === 'button') { el.type = 'button'; el.tabIndex = -1; }
    parent.append(el);
    return el;
  };
  // in play, buttons act as soon as they are touched
  const onDown = (el, act) => el.addEventListener('pointerdown', e => { e.preventDefault(); act(e); if (touch) syncPads(); });
  // Menu buttons act on release, so sliding off one cancels it.
  const onTap = (el, act) => el.addEventListener('click', () => { el.blur(); act(); if (touch) syncPads(); });

  const left = pads.left = document.createElement('div'), right = pads.right = document.createElement('div');
  left.className = 'pad pad-left'; right.className = 'pad pad-right';
  left.hidden = right.hidden = true;
  canvas.before(left);
  canvas.after(right);
  pads.crew = CREW_COLOURS.map((colour, id) => {
    const el = make(left, 'button', 'crew', `<b>${id + 1}</b><span></span><i></i>`);
    el.style.setProperty('--crew', colour);
    if (id === 2) el.style.color = '#3b3000';
    onDown(el, () => dispatch(id));
    return el;
  });
  pads.mute = make(right, 'button', 'small');
  onTap(pads.mute, () => { muted = !muted; });
  const row = pads.arrows = make(right, 'div', 'arrows');
  pads.arrow = ['left', 'right'].map(side => {
    const el = make(row, 'button', 'arrow', side === 'left' ? '&#9664;' : '&#9654;');
    el.setAttribute('aria-label', side);
    onDown(el, () => { if (G.mode === 'title') chooseTitle(side === 'left' ? -1 : 1); else indicate(side); });
    return el;
  });
  pads.stop = make(right, 'button', 'stop', 'STOP');
  pads.reverse = make(right, 'button', 'reverse', 'REVERSE');
  for (const [el, k] of [[pads.stop, 'space'], [pads.reverse, 'reverse']])
    onDown(el, e => { if (!G.paused) { held[k].add(e.pointerId); keys[k] = true; } });
  pads.menu = [2, 1, 0].map(n => { const el = make(right, 'button', n ? 'menu' : 'menu go'); onTap(el, () => menuPress(n)); return el; }).reverse();
  pads.turn = make(document.body, 'div', 'turn', 'Turn the tablet sideways to play');
  pads.turn.hidden = true;
  for (const el of [left, right, canvas]) el.addEventListener('contextmenu', e => { if (touch) e.preventDefault(); });
}

// STOP and REVERSE are let go when the last finger leaves them, wherever that finger has slid to.
function liftFinger(e) {
  unlockSound();
  for (const k in held) if (held[k].delete(e.pointerId) && !held[k].size) keys[k] = false;
}
addEventListener('pointerup', liftFinger);
addEventListener('pointercancel', liftFinger);
addEventListener('pointerdown', e => { if (e.pointerType === 'touch' && !touch) setTouch(true); }, true);

function setTouch(on) {
  touch = on;
  letGo();
  if (!on) G.paused = false;           // there would be no button to carry on with
  document.body.classList.toggle('touch', on);
  pads.left.hidden = pads.right.hidden = pads.turn.hidden = !on;
  if (!window.BINBOSS_TEST) fit();
}

// On a tablet the game waits if it is left, or held upright, part of the way through a round.
function pauseGame() {
  if (!touch || G.mode !== 'play') return;
  G.paused = true;
  letGo();
}
document.addEventListener('visibilitychange', () => { if (document.hidden) pauseGame(); });

// Make the buttons match the game. Runs every frame, so only touches what has changed.
function syncPads() {
  const text = (el, t) => { if (el.textContent !== t) el.textContent = t; };
  const show = (el, on) => { if (el.hidden === on) el.hidden = !on; };
  const play = G.mode === 'play' && !G.paused, L = G.lorry;
  if (padKey() !== padMode) { padMode = padKey(); padSince = performance.now(); }
  pads.crew.forEach((el, id) => {
    const w = G.workers[id];
    show(el, play && !!w);
    if (!play || !w) return;
    const [status] = statusOf(w);
    text(el.children[1], w.name);
    text(el.children[2], w.pause > 0 ? 'WAIT!' : status);
    el.classList.toggle('out', w.state !== 'aboard');
    el.classList.toggle('chase', status === 'CHASE!');
  });
  text(pads.mute, muted ? 'SOUND OFF' : 'SOUND ON');
  show(pads.arrows, play || G.mode === 'title');
  const ways = play && L.waiting ? L.ways : {};
  ['left', 'right'].forEach((side, i) => {
    pads.arrow[i].classList.toggle('on', play && L.indicator === side && blinkOn());
    pads.arrow[i].classList.toggle('open', !!ways[side]);
  });
  show(pads.stop, play);
  pads.stop.classList.toggle('on', keys.space);
  show(pads.reverse, play);
  pads.reverse.classList.toggle('on', keys.reverse);
  menuLabels().forEach((label, n) => { show(pads.menu[n], !!label); text(pads.menu[n], label); });
}
buildPads();

// ---------------------------------------------------------------- scaling & loop
function fit() {
  // Not innerWidth: mobile browsers zoom out to fit a wide page, and that then reports the wider size.
  const { clientWidth: width, clientHeight: height } = document.documentElement;
  const upright = touch && height > width;
  if (upright) pauseGame();
  // room for a column of touch buttons each side, or for the line of help underneath
  const side = touch ? Math.min(150, Math.max(92, width * 0.115)) : 0;
  let scale = Math.max(1, Math.min((width - 2 * side - 8) / W, (height - (touch ? 12 : 60)) / (H + 8)));
  if (!touch) scale = Math.max(1, Math.min(scale, width / (W + 8)));
  if (skin.smooth) {
    // draw at the screen's own resolution so edges stay sharp
    const want = Math.min(8, Math.max(2, Math.ceil(scale * (window.devicePixelRatio || 1))));
    if (want !== res) setSkin(skin, want);
  } else scale = Math.floor(scale);
  canvas.style.width = `${W * scale}px`;
  canvas.style.height = `${H * scale}px`;
  const room = (width - W * scale - 8) / 2;
  document.body.style.setProperty('--side', `${Math.max(side, Math.min(200, room))}px`);
}

showCampaignTitle();
if (touchFirst()) setTouch(true);

// Hooks for tests and for poking at the game from the console.
window.BinBoss = {
  get G() { return G; }, keys, MAPS, LORRIES, CREW, LEVELS, WEEK_MAPS, todaysLevel, campaignDay, recyclingDays, weekWeather, validSave, readSave, saveText, newCampaign, camera, isBust, waysOn, waysBack, nearestBin, needsHelp, signal, settle, payTip, textWidth, playtestReport, minimumBins, hireCost, freshState,
  get campaign() { return campaign; }, set campaign(c) { campaign = c; }, set G(g) { G = g; },
  showCampaignTitle, openHire, openSunday, startLevel, chooseMap, indicate, newGame, update, dispatch, dockPoint, render, pads, setTouch, pauseGame, get touch() { return touch; },
  setSkin: name => setSkin(name === 'classic' ? classic : modern),
  consts: { MAX_BAGS, NEXT_HOUSE, LORRY_SPEED, WORKER_SPEED, EMPTY_TIME, STEP, REVERSE, BIG_TIP, RED_TIME, UNLOAD_TIME },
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
