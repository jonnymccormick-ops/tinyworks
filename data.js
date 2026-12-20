// Tinyworks Tycoon: worlds, prices and the save. No three.js in here, so node can test it.

export const SAVE_KEY = 'tinyworks-save-v2';
export const OFFLINE_CAP = 4 * 3600; // seconds of away earnings at most

// The same number shape in every world; each world has its own money.
const PRICE = [2, 5, 12, 30, 75, 180];        // paid per item sold
const MAKE = [1.6, 2.2, 2.8, 3.4, 4.0, 4.6];   // seconds per item at machine level 1
const BUILD = [0, 60, 300, 1200, 4500, 15000]; // cost to build each machine (the first is free)

function lines(defs) { return defs.map((d, i) => ({ ...d, price: PRICE[i], make: MAKE[i], build: BUILD[i] })); }

export const WORLDS = [
  {
    id: 'snack', name: 'Snack Factory', coin: 'coins',
    sky: [0xffe1b8, 0xffb6c8], ground: 0xf6d9a8, floor: 0xffe9c9, counterColor: 0xff8a5c,
    register: ['shop', 'cash-register'], hero: ['chars', 'character-male-b'], worker: ['chars', 'character-worker'], cashier: ['shop', 'character-employee'],
    customers: ['character-female-a', 'character-male-a', 'character-female-b', 'character-male-c', 'character-female-c', 'character-male-e', 'character-female-d'], customerKit: 'chars',
    lines: lines([
      { name: 'Cookies', item: ['food', 'cookie-chocolate'], src: ['factory', 'machine'], icon: 'cookie-chocolate' },
      { name: 'Donuts', item: ['food', 'donut-sprinkles'], src: ['factory', 'machine-window'], icon: 'donut-sprinkles' },
      { name: 'Burgers', item: ['food', 'burger-cheese'], src: ['factory', 'machine-fortified'], icon: 'burger-cheese' },
      { name: 'Pizza', item: ['food', 'pizza'], src: ['factory', 'machine'], icon: 'pizza' },
      { name: 'Ice cream', item: ['food', 'ice-cream'], src: ['factory', 'machine-window'], icon: 'ice-cream' },
      { name: 'Party cakes', item: ['food', 'cake-birthday'], src: ['factory', 'machine-fortified'], icon: 'cake-birthday' },
    ]),
  },
  {
    id: 'space', name: 'Space Mine', coin: 'credits',
    sky: [0x1b1442, 0x4a2a7a], ground: 0x5a4a80, floor: 0x7d6ea6, counterColor: 0x5fa8ff,
    register: ['space', 'machine_generator'], hero: ['space', 'astronautA'], worker: ['space', 'astronautB'], cashier: ['space', 'alien'],
    customers: ['astronautA', 'astronautB', 'alien'], customerKit: 'space',
    lines: lines([
      { name: 'Moon rocks', item: ['space', 'rocks_smallA'], src: ['space', 'rock_largeA'], icon: 'rocks_smallA' },
      { name: 'Star crystals', item: ['space', 'rock_crystals'], src: ['space', 'rock_crystalsLargeA'], icon: 'rock_crystals' },
      { name: 'Meteors', item: ['space', 'meteor'], src: ['space', 'meteor_detailed'], icon: 'meteor' },
      { name: 'Rocket fuel', item: ['space', 'barrel'], src: ['space', 'machine_barrelLarge'], icon: 'barrel' },
      { name: 'Moon rovers', item: ['space', 'rover'], src: ['space', 'hangar_smallA'], icon: 'rover' },
      { name: 'Satellites', item: ['space', 'satelliteDish'], src: ['space', 'satelliteDish_large'], icon: 'satelliteDish' },
    ]),
  },
  {
    id: 'camp', name: 'Survival Camp', coin: 'gold',
    sky: [0xbfe8ff, 0xd8f5c8], ground: 0x8fcf6a, floor: 0xd9c08f, counterColor: 0xb7794a,
    register: ['camp', 'chest'], hero: ['chars', 'character-male-c'], worker: ['chars', 'character-worker'], cashier: ['chars', 'character-knight'],
    customers: ['character-raider', 'character-soldier', 'character-female-d', 'character-male-a', 'character-female-b'], customerKit: 'chars',
    lines: lines([
      { name: 'Logs', item: ['camp', 'resource-wood'], src: ['camp', 'tree'], icon: 'resource-wood' },
      { name: 'Stones', item: ['camp', 'resource-stone'], src: ['camp', 'rock-a'], icon: 'resource-stone' },
      { name: 'Fish', item: ['camp', 'fish-large'], src: ['camp', 'campfire-fishing-stand'], icon: 'fish-large' },
      { name: 'Planks', item: ['camp', 'resource-planks'], src: ['camp', 'workbench'], icon: 'resource-planks' },
      { name: 'Metal', item: ['camp', 'metal-panel'], src: ['camp', 'workbench-anvil'], icon: 'metal-panel' },
      { name: 'Tents', item: ['camp', 'tent'], src: ['camp', 'tent-canvas'], icon: 'tent' },
    ]),
  },
];

// ---- numbers ----
export const MAX_MACHINE_LVL = 6;
export const makeTime = (w, i, lvl) => WORLDS[w].lines[i].make * Math.pow(0.8, Math.max(0, lvl - 1));
export const trayCap = lvl => 6 + 2 * lvl;
export const upgradeCost = (w, i, lvl) => Math.round(Math.max(30, WORLDS[w].lines[i].build) * 0.6 * Math.pow(2.2, lvl - 1) + 25 * lvl);
export const BAG = [4, 6, 8, 10, 12, 15];
export const bagCost = lvl => [40, 150, 500, 1600, 5000][lvl];
export const MAX_WORKERS = 8;
export const workerCost = n => [120, 400, 1200, 3500, 9000, 20000, 45000, 90000][n];
export const workerCarry = bag => Math.max(3, BAG[bag] - 1); // workers carry a little less than you
export const CASHIER_COST = 350;
export const SPEED = [3.4, 4.0, 4.6, 5.2];
export const speedCost = lvl => [120, 700, 3000][lvl];
export const NEXT_WORLD_COST = 40000;
export const beltCost = (w, i) => Math.round(Math.max(150, WORLDS[w].lines[i].build * 1.5));
export const DRIVE_COST = 2500;
export const PRICE_UP = [1, 1.25, 1.6, 2];          // better recipes multiply prices
export const priceCost = lvl => [800, 4000, 20000][lvl];
export const SHOP = [{ q: 6, rate: 1 }, { q: 8, rate: 1.25 }, { q: 10, rate: 1.5 }]; // queue length, customers coming faster
export const shopCost = lvl => [1500, 9000][lvl];
export const VIP_MULT = 3, CAR_MULT = 1.5, RUSH_MULT = 1.5;

// Goals: done one after another, each pays a reward when you tap it.
export function goal(w, n) {
  const L = WORLDS[w].lines.map(l => l.name.toLowerCase());
  const list = [
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 20 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 30 },
    { text: 'Sell 25 things', kind: 'sold', target: 25, reward: 40 },
    { text: 'Hire a worker', kind: 'workers', target: 1, reward: 60 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 100 },
    { text: 'Serve a VIP', kind: 'vip', target: 1, reward: 150 },
    { text: 'Build a conveyor belt', kind: 'belts', target: 1, reward: 200 },
    { text: `Sell 50 ${L[1]}`, kind: 'soldP', p: 1, target: 50, reward: 300 },
    { text: 'Build 4 machines', kind: 'mach', target: 4, reward: 500 },
    { text: 'Open the drive-through', kind: 'drive', target: 1, reward: 800 },
    { text: 'Serve 10 cars', kind: 'cars', target: 10, reward: 1500 },
    { text: 'Serve 5 VIPs', kind: 'vip', target: 5, reward: 2500 },
    { text: 'Build all 6 machines', kind: 'mach', target: 6, reward: 4000 },
    { text: 'Sell 1,000 things', kind: 'sold', target: 1000, reward: 8000 },
  ];
  if (n < list.length) return list[n];
  const k = n - list.length + 1, t = 1000 * Math.pow(2, k);
  return { text: `Sell ${t.toLocaleString('en')} things`, kind: 'sold', target: t, reward: 8000 * Math.pow(2, k) };
}
export function goalProgress(sw, g) {
  switch (g.kind) {
    case 'soldP': return sw.soldBy[g.p] || 0;
    case 'sold': return sw.sold;
    case 'mach': return sw.mach.filter(Boolean).length;
    case 'workers': return sw.workers;
    case 'cashier': return sw.cashier ? 1 : 0;
    case 'vip': return sw.vip;
    case 'belts': return sw.belt.filter(Boolean).length;
    case 'drive': return sw.drive ? 1 : 0;
    case 'cars': return sw.cars;
  }
  return 0;
}

// What a world earns a second while nobody is playing it (needs a cashier and a worker).
export function awayRate(sw, w) {
  const belts = sw.belt.filter(Boolean).length;
  if (!sw.open || !sw.cashier || !(sw.workers || belts)) return 0;
  const built = sw.mach.map((lvl, i) => [lvl, i]).filter(([lvl]) => lvl > 0);
  if (!built.length) return 0;
  const share = Math.min(1, (sw.workers + belts) / built.length);
  return 0.35 * share * PRICE_UP[sw.price] * built.reduce((t, [lvl, i]) => t + WORLDS[w].lines[i].price / makeTime(w, i, lvl), 0);
}

export function newWorld(w) {
  return { open: w === 0, coins: w === 0 ? 0 : 50, mach: [1, 0, 0, 0, 0, 0], tray: [0, 0, 0, 0, 0, 0], stock: [0, 0, 0, 0, 0, 0], pile: 0, paid: {}, bag: 0, speed: 0, workers: 0, cashier: false, sold: 0, soldBy: [0, 0, 0, 0, 0, 0], belt: [false, false, false, false, false, false], drive: false, price: 0, shop: 0, goal: 0, vip: 0, cars: 0 };
}
export function newSave() {
  return { v: 2, world: 0, worlds: WORLDS.map((_, w) => newWorld(w)), muted: false, last: Date.now(), seenHelp: false };
}
const num = x => { x = +x; return Number.isFinite(x) && x > 0 ? x : 0; };
const int = (x, lo, hi) => Math.min(hi, Math.max(lo, Math.floor(num(x))));
export function loadSave(raw) {
  const s = newSave();
  if (!raw) return s;
  try {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || o.v !== 2 || !Array.isArray(o.worlds)) return s;
    s.world = int(o.world, 0, WORLDS.length - 1); s.muted = !!o.muted; s.last = +o.last || Date.now(); s.seenHelp = !!o.seenHelp;
    o.worlds.forEach((ow, w) => {
      if (!ow || w >= WORLDS.length) return;
      const sw = s.worlds[w];
      sw.open = w === 0 || !!ow.open; sw.coins = num(ow.coins); sw.pile = num(ow.pile); sw.sold = num(ow.sold);
      sw.bag = int(ow.bag, 0, BAG.length - 1); sw.speed = int(ow.speed, 0, SPEED.length - 1);
      sw.workers = int(ow.workers, 0, MAX_WORKERS); sw.cashier = !!ow.cashier;
      sw.drive = !!ow.drive; sw.price = int(ow.price, 0, PRICE_UP.length - 1); sw.shop = int(ow.shop, 0, SHOP.length - 1);
      sw.goal = int(ow.goal, 0, 999); sw.vip = int(ow.vip, 0, 1e9); sw.cars = int(ow.cars, 0, 1e9);
      for (let i = 0; i < 6; i++) {
        sw.mach[i] = int(ow.mach && ow.mach[i], i === 0 ? 1 : 0, MAX_MACHINE_LVL);
        sw.tray[i] = int(ow.tray && ow.tray[i], 0, 40); sw.stock[i] = int(ow.stock && ow.stock[i], 0, 60);
        sw.soldBy[i] = int(ow.soldBy && ow.soldBy[i], 0, 1e12); sw.belt[i] = !!(ow.belt && ow.belt[i]) && sw.mach[i] > 0;
      }
      if (ow.paid && typeof ow.paid === 'object') for (const k of Object.keys(ow.paid).slice(0, 40)) if (/^[a-z0-9-]{1,20}$/.test(k)) sw.paid[k] = num(ow.paid[k]);
    });
    if (!s.worlds[s.world].open) s.world = 0;
  } catch (e) { return newSave(); }
  return s;
}

export function awayEarnings(save, now = Date.now()) {
  const secs = Math.min(Math.max((now - save.last) / 1000, 0), OFFLINE_CAP);
  return { secs, perWorld: save.worlds.map((sw, w) => awayRate(sw, w) * secs) };
}

const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
export function fmt(n) {
  if (!Number.isFinite(n)) return '∞';
  if (n < 1000) return Math.floor(n).toString();
  let k = 0;
  while (n >= 1000 && k < SUF.length - 1) { n /= 1000; k++; }
  return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + SUF[k];
}
