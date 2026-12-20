// Tinyworks Tycoon: worlds, numbers and the save. No three.js in here, so node can test it.

export const SAVE_KEY = 'tinyworks-save-v1';
export const OFFLINE_CAP = 8 * 3600; // seconds of offline earnings at most
export const MILESTONES = [10, 25, 50, 100, 150, 200, 300, 400];

// The same number shape in every world; each world has its own coins.
const COST0 = [4, 60, 720, 8640, 103680, 1244160];
const GROW = [1.07, 1.15, 1.14, 1.13, 1.12, 1.11];
const TIME0 = [1, 3, 6, 12, 24, 64];
const REV0 = [1, 60, 540, 4320, 51840, 622080];
const MGR = [60, 1500, 18000, 150000, 1500000, 15000000];

function lines(defs) {
  return defs.map((d, i) => ({ ...d, cost0: COST0[i], grow: GROW[i], time0: TIME0[i], rev0: REV0[i], mgr: MGR[i] }));
}

export const WORLDS = [
  {
    id: 'snack', name: 'Snack Factory', coin: 'coins', unlock: 0,
    sky: [0xffe1b8, 0xffb6c8], ground: 0xf6d9a8, lane: 'conveyor-stripe', laneKit: 'factory',
    seller: 'Snack shop', sound: 'pop',
    helpers: ['character-female-a', 'character-male-a', 'character-female-b', 'character-male-b', 'character-female-c', 'character-male-c', 'character-female-d', 'character-male-e'],
    helperKit: 'chars', animatedHelpers: true,
    gift: ['food', 'pizza-box'],
    lines: lines([
      { name: 'Cookies', item: ['food', 'cookie-chocolate'], itemSize: 0.55, src: ['factory', 'machine'], icon: 'cookie-chocolate', mgrName: 'Chef Coco' },
      { name: 'Donuts', item: ['food', 'donut-sprinkles'], itemSize: 0.55, src: ['factory', 'machine-window'], icon: 'donut-sprinkles', mgrName: 'Sprinkles Sam' },
      { name: 'Burgers', item: ['food', 'burger-cheese'], itemSize: 0.55, src: ['factory', 'machine-fortified'], icon: 'burger-cheese', mgrName: 'Grill Gus' },
      { name: 'Pizza', item: ['food', 'pizza'], itemSize: 0.75, src: ['factory', 'machine'], icon: 'pizza', mgrName: 'Papa Pepperoni' },
      { name: 'Ice cream', item: ['food', 'ice-cream'], itemSize: 0.6, src: ['factory', 'machine-window'], icon: 'ice-cream', mgrName: 'Frosty Fran' },
      { name: 'Party cakes', item: ['food', 'cake-birthday'], itemSize: 0.7, src: ['factory', 'machine-fortified'], icon: 'cake-birthday', mgrName: 'Baker Bea' },
    ]),
  },
  {
    id: 'space', name: 'Space Mine', coin: 'credits', unlock: 1e12,
    sky: [0x1b1442, 0x4a2a7a], ground: 0x6b5b8f, lane: 'conveyor-stripe', laneKit: 'factory',
    seller: 'Cargo rocket', sound: 'zap',
    helpers: ['astronautA', 'astronautB', 'alien', 'astronautA'],
    helperKit: 'space', animatedHelpers: false,
    gift: ['space', 'barrel'],
    lines: lines([
      { name: 'Moon rocks', item: ['space', 'rocks_smallA'], itemSize: 0.7, src: ['space', 'rock_largeA'], srcSize: 1.15, icon: 'rocks_smallA', mgrName: 'Rocky Ray' },
      { name: 'Star crystals', item: ['space', 'rock_crystals'], itemSize: 0.72, src: ['space', 'rock_crystalsLargeA'], srcSize: 1.15, icon: 'rock_crystals', mgrName: 'Crystal Cleo' },
      { name: 'Meteors', item: ['space', 'meteor'], itemSize: 0.7, src: ['space', 'meteor_detailed'], srcSize: 1.15, icon: 'meteor', mgrName: 'Comet Kai' },
      { name: 'Rocket fuel', item: ['space', 'barrel'], itemSize: 0.6, src: ['space', 'machine_barrelLarge'], srcSize: 1.15, icon: 'barrel', mgrName: 'Fuel Fizz' },
      { name: 'Moon rovers', item: ['space', 'rover'], itemSize: 0.7, src: ['space', 'hangar_smallA'], srcSize: 1.15, icon: 'rover', mgrName: 'Rover Rex' },
      { name: 'Satellites', item: ['space', 'satelliteDish'], itemSize: 0.72, src: ['space', 'satelliteDish_large'], srcSize: 1.15, icon: 'satelliteDish', mgrName: 'Orbit Oona' },
    ]),
  },
  {
    id: 'camp', name: 'Survival Camp', coin: 'gold', unlock: 1e12,
    sky: [0xbfe8ff, 0xd8f5c8], ground: 0x8fcf6a, lane: 'floor-old', laneKit: 'camp',
    seller: 'Trading post', sound: 'chop',
    helpers: ['character-worker', 'character-knight', 'character-raider', 'character-soldier', 'character-male-c', 'character-female-d'],
    helperKit: 'chars', animatedHelpers: true,
    gift: ['camp', 'chest'],
    lines: lines([
      { name: 'Logs', item: ['camp', 'resource-wood'], itemSize: 0.55, src: ['camp', 'tree'], srcSize: 1.7, icon: 'resource-wood', mgrName: 'Lumber Lou', hit: 'chop' },
      { name: 'Stones', item: ['camp', 'resource-stone'], itemSize: 0.45, src: ['camp', 'rock-a'], srcSize: 1.3, icon: 'resource-stone', mgrName: 'Pebble Pip', hit: 'mine' },
      { name: 'Fish', item: ['camp', 'fish-large'], itemSize: 0.6, src: ['camp', 'campfire-fishing-stand'], srcSize: 1.1, icon: 'fish-large', mgrName: 'Fisher Finn' },
      { name: 'Planks', item: ['camp', 'resource-planks'], itemSize: 0.6, src: ['camp', 'workbench'], srcSize: 1.2, icon: 'resource-planks', mgrName: 'Carpenter Cal', hit: 'chop' },
      { name: 'Metal', item: ['camp', 'metal-panel'], itemSize: 0.55, src: ['camp', 'workbench-anvil'], srcSize: 1.2, icon: 'metal-panel', mgrName: 'Smith Sky', hit: 'mine' },
      { name: 'Tents', item: ['camp', 'tent'], itemSize: 0.65, src: ['camp', 'tent-canvas'], srcSize: 1.2, icon: 'tent', mgrName: 'Camper Kit' },
    ]),
  },
];

// Boosts: one-off buys that multiply what a line (or every line) earns.
export function boostsFor(w) {
  const L = WORLDS[w].lines;
  const out = [];
  const adj = ['Shiny', 'Super', 'Mega', 'Ultra'];
  L.forEach((l, i) => {
    [[250, 3], [25000, 3], [2.5e6, 5]].forEach(([k, m], j) => {
      out.push({ id: `${i}-${j}`, line: i, mult: m, cost: l.cost0 * k * (i ? 10 : 50), name: `${adj[j]} ${l.name.toLowerCase()}` });
    });
  });
  [[2e5, 2], [5e6, 3], [2e8, 3], [1e10, 5]].forEach(([c, m], j) => out.push({ id: `all-${j}`, line: -1, mult: m, cost: c, name: ['Faster belts', 'Turbo belts', 'Rainbow belts', 'Golden belts'][j] }));
  return out.sort((a, b) => a.cost - b.cost);
}
export const BOOSTS = WORLDS.map((_, w) => boostsFor(w));

export function newWorld(w) {
  return { coins: 0, earned: 0, lines: WORLDS[w].lines.map((_, i) => ({ lvl: i === 0 ? 1 : 0, mgr: false, prog: 0, run: false })), boosts: [], open: w === 0 };
}

export function newSave() {
  return { v: 1, world: 0, worlds: WORLDS.map((_, w) => newWorld(w)), muted: false, buyMode: 1, last: Date.now(), giftsCaught: 0, seenHelp: false };
}

export function loadSave(raw) {
  const s = newSave();
  if (!raw) return s;
  try {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || !Array.isArray(o.worlds)) return s;
    s.world = Math.min(Math.max(o.world | 0, 0), WORLDS.length - 1);
    s.muted = !!o.muted; s.buyMode = [1, 10, 0].includes(o.buyMode) ? o.buyMode : 1;
    s.last = +o.last || Date.now(); s.giftsCaught = o.giftsCaught | 0; s.seenHelp = !!o.seenHelp;
    o.worlds.forEach((ow, w) => {
      if (!ow || w >= WORLDS.length) return;
      const sw = s.worlds[w];
      sw.coins = num(ow.coins); sw.earned = num(ow.earned); sw.open = w === 0 || !!ow.open;
      sw.boosts = Array.isArray(ow.boosts) ? ow.boosts.filter(id => BOOSTS[w].some(b => b.id === id)) : [];
      (ow.lines || []).forEach((ol, i) => {
        if (!ol || i >= sw.lines.length) return;
        sw.lines[i] = { lvl: Math.max(i === 0 ? 1 : 0, Math.floor(num(ol.lvl))), mgr: !!ol.mgr, prog: Math.min(Math.max(num(ol.prog), 0), 0.999), run: !!ol.run };
      });
    });
    if (!s.worlds[s.world].open) s.world = 0;
  } catch (e) { return newSave(); }
  return s;
}
function num(x) { x = +x; return Number.isFinite(x) && x > 0 ? x : 0; }

// ---- line maths ----
export function lineCost(w, i, lvl, n = 1) {
  const l = WORLDS[w].lines[i];
  // sum of a geometric series: cost0 * g^lvl * (g^n - 1) / (g - 1)
  return l.cost0 * Math.pow(l.grow, lvl) * (Math.pow(l.grow, n) - 1) / (l.grow - 1);
}
export function maxBuy(w, i, lvl, coins) {
  const l = WORLDS[w].lines[i];
  const c = l.cost0 * Math.pow(l.grow, lvl);
  if (coins < c) return 0;
  return Math.max(0, Math.floor(Math.log(coins * (l.grow - 1) / c + 1) / Math.log(l.grow)));
}
export function nextMilestone(lvl) { return MILESTONES.find(m => m > lvl) || null; }
export function speedDoubles(lvl) { return MILESTONES.filter(m => lvl >= m).length; }
export function lineTime(w, i, lvl) { return Math.max(0.2, WORLDS[w].lines[i].time0 / Math.pow(2, speedDoubles(lvl))); }
export function lineMult(sw, w, i) {
  let m = 1;
  for (const b of BOOSTS[w]) if (sw.boosts.includes(b.id) && (b.line === i || b.line === -1)) m *= b.mult;
  return m;
}
export function lineValue(sw, w, i) {
  const ln = sw.lines[i];
  return WORLDS[w].lines[i].rev0 * ln.lvl * lineMult(sw, w, i);
}
export function lineRate(sw, w, i) { // coins per second while running
  const ln = sw.lines[i];
  if (!ln.lvl) return 0;
  return lineValue(sw, w, i) / lineTime(w, i, ln.lvl);
}
export function idleRate(sw, w) { // coins per second from managed lines
  return sw.lines.reduce((t, ln, i) => t + (ln.mgr ? lineRate(sw, w, i) : 0), 0);
}
export function nextWorldCost(w) { return WORLDS[w + 1] ? WORLDS[w + 1].unlock : null; }

// Offline earnings for every world, in seconds since last save.
export function offlineEarnings(save, now = Date.now()) {
  const secs = Math.min(Math.max((now - save.last) / 1000, 0), OFFLINE_CAP);
  return { secs, perWorld: save.worlds.map((sw, w) => sw.open ? idleRate(sw, w) * secs : 0) };
}

const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi', 'Sx', 'Sp', 'Oc', 'No', 'Dc'];
export function fmt(n) {
  if (!Number.isFinite(n)) return '∞';
  if (n < 1000) return n < 10 && n % 1 ? n.toFixed(1) : Math.floor(n).toString();
  let k = 0;
  while (n >= 1000 && k < SUF.length - 1) { n /= 1000; k++; }
  return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + SUF[k];
}
