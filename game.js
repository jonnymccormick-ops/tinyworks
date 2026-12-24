// Tinyworks Tycoon: walk a little character around, carry goods to the counter, serve the queue,
// scoop up the cash and stand on squares to buy machines, upgrades and workers.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import * as D from './data.js';

const T = window.__TW_TEST__ || null; // node test hooks
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const easeBack = t => { const c = 1.9; t -= 1; return 1 + (c + 1) * t * t * t + c * t * t; };
const dist2 = (a, x, z) => (a.x - x) ** 2 + (a.z - z) ** 2;

// ---------- the floor plan (same in every world) ----------
// lines 1-4 are in the shop, 5-6 in the west wing, the two recipe stations in the back kitchen
const SLOTS = [[-0.7, -3.3], [-3.2, -3.3], [-0.7, 1.4], [-3.2, 1.4], [-5.7, -3.3], [-5.7, 1.4], [-2.4, -8.0], [1.6, -8.0]];
const TRAY = k => k < 6 ? { x: SLOTS[k][0] - 0.55, z: SLOTS[k][1] + 1.3 } : { x: SLOTS[k][0] + 0.8, z: SLOTS[k][1] + 1.45 };
const UPPAD = k => ({ x: SLOTS[k][0] + 0.7, z: SLOTS[k][1] + 1.3 });
const COUNTER = { x: 3.7, z: -1.7, w: 2.8, d: 1.0 };
const DROP = { x: 1.75, z: -1.7 };   // stand here to put things on the counter
const CASH = { x: 3.9, z: -2.85 };   // stand here to take payment
const PILE = { x: 2.3, z: -0.35 };   // money piles up here
const QX = 4.5, QZ0 = -0.6, QGAP = 0.95;
// the counters: the main one, and a second one in the south hall with its own queue
const CT = [
  { x: COUNTER.x, z: COUNTER.z, w: COUNTER.w, d: COUNTER.d, drop: DROP, cash: CASH, pile: PILE, qx: QX, qz0: QZ0, exit: { x: 9.5, z: QZ0 - 1.4 }, spawn: { x: QX, z: 8 } },
  { x: 0.6, z: 7.7, w: 2.8, d: 1.0, drop: { x: -1.35, z: 7.7 }, cash: { x: 0.8, z: 6.55 }, pile: { x: -0.75, z: 8.9 }, qx: 1.6, qz0: 8.85, exit: { x: -9.5, z: 9.9 }, spawn: { x: 1.6, z: 13 } },
];
const stockArr = ci => ci ? sw().stock2 : sw().stock;
// which counter should get more of product p: the one with less of it (taking turns when equal)
function pickCi(p, last) { const s = sw(); if (!s.counter2) return 0; if (s.stock2[p] !== s.stock[p]) return s.stock2[p] < s.stock[p] ? 1 : 0; return last ? 0 : 1; }
const activeCounters = () => sw().counter2 ? [0, 1] : [0];
const GPAD = { bag: [-3.9, 4.75], spd: [-2.3, 4.75], wk: [-0.7, 4.75], cash: [0.9, 4.75], world: [2.9, 4.7], west: [-3.95, 0.05], kitchen: [0.9, -4.6], drive: [2.7, 1.3], price: [1.6, 3.0], shop: [3.5, 3.0] };
const BELTPAD = k => ({ x: TRAY(k).x, z: TRAY(k).z + 1.0 });

// ---------- save ----------
let S;
const sw = () => S.worlds[S.world];
const W = () => D.WORLDS[S.world];
function readStored() { try { return localStorage.getItem(D.SAVE_KEY); } catch (e) { return null; } }
function snapshot() {
  const c = JSON.parse(JSON.stringify(S)); c.last = Date.now();
  const cw = c.worlds[S.world];
  // things being carried or flying go back on the counter, so nothing is lost
  for (const car of [player, ...workers]) if (car) { for (const p of car.stack) cw.stock[p]++; }
  for (const f of flyers) if (f.kind === 'stock' || f.kind === 'stack') cw.stock[f.p]++;
  for (const it of beltItems) cw.stock[it.p]++;
  for (const cu of customers) cw.pile += 0; // customers who haven't paid simply leave
  return c;
}
function save() {
  if (!S) return;
  S.last = Date.now();
  try { localStorage.setItem(D.SAVE_KEY, JSON.stringify(snapshot())); } catch (e) { /* private mode */ }
}

// ---------- sound ----------
const SFX = ['tap', 'pop', 'coin', 'ding', 'buy', 'boost', 'hire', 'unlock', 'world', 'welcome', 'launch', 'chop', 'mine', 'zap', 'gift', 'switch', 'clink'];
const VOL = { tap: .5, pop: .45, coin: .45, ding: .45, buy: .55, boost: .6, hire: .6, unlock: .6, world: .6, welcome: .6, launch: .35, chop: .4, mine: .3, zap: .25, gift: .6, switch: .5, clink: .35 };
let actx = null; const buf = {}; const lastPlay = {};
function audioInit() {
  if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  actx = new AC();
  try { const b = actx.createBuffer(1, 1, 22050), s = actx.createBufferSource(); s.buffer = b; s.connect(actx.destination); s.start(0); } catch (e) {}
  SFX.forEach(n => fetch(`./sfx/${n}.mp3`).then(r => r.arrayBuffer()).then(a => actx.decodeAudioData(a)).then(b => { buf[n] = b; }).catch(() => {}));
}
function play(n, { gap = 60, rate = 1, vol = 1 } = {}) {
  if (!actx || S.muted || !buf[n]) return;
  const now = performance.now(); if (now - (lastPlay[n] || 0) < gap) return; lastPlay[n] = now;
  const s = actx.createBufferSource(), g = actx.createGain();
  s.buffer = buf[n]; s.playbackRate.value = rate; g.gain.value = (VOL[n] || .5) * vol;
  s.connect(g).connect(actx.destination); s.start();
}

// ---------- three.js and models ----------
const view = $('view');
let renderer, scene, camera, root;
const loader = new GLTFLoader();
const cache = {}, loaded = {}, kits = {};
// Models are packed per kit into assets/<kit>.json as base64 GLB (the Claude page host can't serve .glb).
function getKit(kit) {
  if (!kits[kit]) kits[kit] = fetch(`./assets/${kit}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  return kits[kit];
}
function b64buf(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
function getModel(kit, name) {
  const k = kit + '/' + name;
  if (!cache[k]) cache[k] = getKit(kit).then(pack => new Promise((res, rej) => {
    if (!pack[name]) return rej(new Error('missing'));
    loader.parse(b64buf(pack[name]), `./assets/${kit}/`, g => {
      g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      const box = new THREE.Box3().setFromObject(g.scene);
      res({ scene: g.scene, anims: g.animations, box, skinned: !!g.scene.getObjectByProperty('isSkinnedMesh', true) });
    }, rej);
  })).catch(e => { console.warn('model failed', k, e); return null; });
  return cache[k];
}
// A copy of a model, standing on y=0, centred, with its biggest side = size.
// models built facing away from the camera's idea of forward, so people walk face first
const BACKWARDS = new Set(['space/astronautA', 'space/astronautB', 'space/alien']);
function inst(kit, name, size = 1, rot = 0) {
  const t = loaded[kit + '/' + name];
  const g = new THREE.Group();
  if (!t) { g.userData = { h: 0.3, anims: [] }; return g; }
  const m = t.skinned ? skClone(t.scene) : t.scene.clone();
  const s = t.box.getSize(new THREE.Vector3()), c = t.box.getCenter(new THREE.Vector3());
  const k = size / Math.max(s.x, s.y, s.z, 1e-3);
  m.position.set(-c.x * k, -t.box.min.y * k, -c.z * k); m.scale.setScalar(k);
  const inner = new THREE.Group(); inner.add(m); inner.rotation.y = rot + (BACKWARDS.has(kit + '/' + name) ? Math.PI : 0); g.add(inner);
  g.userData = { anims: t.anims, model: m, h: s.y * k };
  return g;
}
function animated(o) {
  if (!o.userData.anims || !o.userData.anims.length) return null;
  const mixer = new THREE.AnimationMixer(o.userData.model), acts = {};
  for (const n of ['idle', 'walk', 'sprint', 'holding-both', 'emote-yes', 'interact-right']) { const c = THREE.AnimationClip.findByName(o.userData.anims, n); if (c) acts[n] = mixer.clipAction(c); }
  if (acts['emote-yes']) { acts['emote-yes'].setLoop(THREE.LoopOnce); acts['emote-yes'].clampWhenFinished = true; }
  return { mixer, acts, cur: null };
}
function setAct(a, n) {
  if (!a || a.cur === n || !a.acts[n]) return;
  if (a.cur && a.acts[a.cur]) a.acts[a.cur].fadeOut(0.15);
  a.acts[n].reset().fadeIn(0.15).play(); a.cur = n;
}

function setupRenderer() {
  if (T && T.renderer) renderer = T.renderer;
  else {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    view.prepend(renderer.domElement);
  }
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1, 0.5, 200);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd8b48c, 1.6); hemi.name = 'hemi'; scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.name = 'sun';
  sun.position.set(-4, 12, 8); sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 10, bottom: -10, near: 1, far: 40 });
  scene.add(sun); scene.add(sun.target);
  root = new THREE.Group(); scene.add(root);
  new ResizeObserver(resize).observe(view);
  resize();
}
let camDist = 13;
function resize() {
  const w = view.clientWidth || 300, h = view.clientHeight || 300;
  if (renderer.setSize) renderer.setSize(w, h, false);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  camDist = 12.5 * clamp(1.15 / camera.aspect, 1, 1.75);
}
const camTarget = new THREE.Vector3();
function updateCamera(dt, snap) {
  const p = player ? player.o.position : new THREE.Vector3();
  const b = openBounds(), cx = (lo, hi, v) => lo > hi ? (lo + hi) / 2 : clamp(v, lo, hi);
  const goal = new THREE.Vector3(cx(b.x0 + 3.7, b.x1 - 3.1, p.x), 0, cx(b.z0 + 3.0, b.z1 - 3.0, p.z));
  if (snap) camTarget.copy(goal); else camTarget.lerp(goal, 1 - Math.exp(-dt * 4));
  const pitch = 0.98;
  camera.position.set(camTarget.x, Math.sin(pitch) * camDist, camTarget.z + Math.cos(pitch) * camDist);
  camera.lookAt(camTarget.x, 0, camTarget.z - 0.4);
}

// ---------- world state that lives only while playing ----------
let pileGroups = [], cashier2Obj = null;
let player = null, workers = [], customers = [], flyers = [], pads = {}, padTex = {}, machines = [], trays = [], counterStacks = [], pileGroup = null, cashierObj = null, arrow = null, decor = {}, mixers = [];
let spawnT = 2, gameT = 0;
const itemPool = {}; // product index -> list of spare item objects
function itemSize(p) { return D.prod(S.world, p).item[1] === 'pizza' ? 0.5 : 0.42; }
function getItem(p) {
  const pool = itemPool[p] || (itemPool[p] = []);
  let o = pool.pop();
  if (!o) { const l = D.prod(S.world, p); o = itemModel(l, itemSize(p)); o.userData.h = clamp(o.userData.h, 0.1, 0.32); root.add(o); }
  o.visible = true; o.rotation.set(0, 0, 0); o.scale.setScalar(1);
  return o;
}
function freeItem(p, o) { o.visible = false; (itemPool[p] || (itemPool[p] = [])).push(o); }
const itemH = p => { const pool = itemPool[p]; return pool && pool[0] ? pool[0].userData.h : 0.18; };

function worldModels(w) {
  const wd = D.WORLDS[w], list = [];
  wd.lines.forEach(l => list.push(l.item, l.src));
  list.push(wd.register, wd.hero, wd.worker, wd.cashier);
  wd.customers.forEach(c => list.push([wd.customerKit, c]));
  wd.recipes.forEach(r => list.push(r.item, r.src));
  list.push(wd.thief, wd.mechanic);
  const extra = {
    ghost: [['grave', 'crypt'], ['grave', 'gravestone-round'], ['grave', 'gravestone-cross'], ['grave', 'gravestone-bevel'], ['grave', 'gravestone-broken'], ['grave', 'cross'], ['grave', 'gravestone-decorative'], ['grave', 'pine'], ['grave', 'pine-crooked'], ['grave', 'pumpkin-carved'], ['grave', 'lightpost-double'], ['grave', 'character-ghost']],
    fort: [['tower', 'spawn-round'], ['tower', 'detail-tree-large'], ['tower', 'detail-tree'], ['tower', 'detail-rocks'], ['tower', 'detail-crystal-large'], ['tower', 'tower-round-base'], ['tower', 'tower-square-bottom-a'], ['tower', 'weapon-ballista'], ['tower', 'weapon-cannon'], ['tower', 'weapon-catapult'], ['tower', 'weapon-turret'], ['tower', 'weapon-ammo-arrow'], ['tower', 'weapon-ammo-cannonball'], ['tower', 'weapon-ammo-boulder'], ['tower', 'weapon-ammo-bullet'], ['tower', 'enemy-ufo-a'], ['tower', 'enemy-ufo-b'], ['tower', 'enemy-ufo-c'], ['tower', 'enemy-ufo-d'], ['arena', 'banner']],
    arcade: [['arcade', 'column'], ['arcade', 'arcade-machine'], ['arcade', 'pinball'], ['arcade', 'air-hockey'], ['arcade', 'basketball-game'], ['arcade', 'dance-machine'], ['arcade', 'claw-machine'], ['arcade', 'character-gamer']],
    hex: [['hex', 'water'], ['hex', 'unit-ship'], ...['building-farm', 'building-mill', 'building-mine', 'building-sheep', 'building-watermill', 'building-smelter', 'building-tower', 'building-market', 'building-wizard-tower', 'building-castle'].map(n => ['hex', n])],
    city: [['shops', 'building-skyscraper-a'], ['shops', 'building-skyscraper-b'], ['shops', 'detail-parasol-a'], ['shops', 'building-a'], ['shops', 'building-c'], ['shops', 'building-e'], ['shops', 'building-g']],
    snack: [['factory', 'robot-arm-a'], ['factory', 'robot-arm-b'], ['factory', 'box-small'], ['factory', 'box-large'], ['factory', 'cone'], ['shop', 'display-bread'], ['shop', 'display-fruit'], ['shop', 'shelf-boxes'], ['shop', 'freezers-standing'], ['shop', 'wall'], ['shop', 'wall-window'], ['shop', 'gacha-machine']],
    space: [['space', 'turret_single'], ['space', 'turret_double'], ['space', 'weapon_gun'], ['space', 'rock_largeA'], ['space', 'rocket_baseA'], ['space', 'rocket_fuelA'], ['space', 'rocket_sidesA'], ['space', 'rocket_topA'], ['space', 'platform_large'], ['space', 'crater'], ['space', 'craterLarge'], ['space', 'rock_largeB'], ['space', 'structure_detailed']],
    farm: [['camp', 'tree'], ['camp', 'fence'], ['camp', 'fence-doorway'], ['camp', 'grass-large'], ['camp', 'structure'], ['camp', 'structure-canvas'], ['camp', 'signpost'], ['camp', 'barrel'], ['camp', 'tool-hoe'], ['food', 'apple'], ['camp', 'tree-autumn'], ['camp', 'box-large']],
    pirate: [['pirate', 'palm-straight'], ['pirate', 'palm-bend'], ['pirate', 'rocks-sand-a'], ['pirate', 'rocks-sand-b'], ['pirate', 'ship-small'], ['pirate', 'hole'], ['pirate', 'boat-row-small'], ['pirate', 'cannon'], ['pirate', 'structure'], ['pirate', 'structure-roof'], ['pirate', 'tool-shovel'], ['pirate', 'flag-pirate-high'], ['pirate', 'barrel'], ['pirate', 'crate']],
    town: [['city', 'building-type-a'], ['city', 'building-type-c'], ['city', 'building-type-e'], ['city', 'building-type-g'], ['city', 'building-type-k'], ['city', 'building-type-m'], ['city', 'tree-large'], ['city', 'tree-small'], ['city', 'planter'], ['cars', 'delivery']],
    race: [['toycar', 'gate-finish'], ['cars', 'race'], ['cars', 'race-future'], ['cars', 'sedan'], ['cars', 'taxi'], ['cars', 'van'], ['cars', 'cone'], ['cars', 'debris-tire']],
    robot: [['factory', 'machine-fortified'], ['factory', 'pipe-large-long'], ['factory', 'structure-yellow-tall'], ['factory', 'robot-arm-a'], ['factory', 'robot-arm-b'], ['factory', 'warning-orange'], ['factory', 'box-large'], ['factory', 'cone'], ['factory', 'conveyor-stripe']],
    camp: [['camp', 'tool-axe'], ['camp', 'fence-doorway'], ['camp', 'tent-canvas'], ['camp', 'tree'], ['camp', 'structure-canvas'], ['camp', 'signpost'], ['camp', 'barrel'], ['camp', 'tree-autumn'], ['camp', 'grass-large'], ['camp', 'fence'], ['camp', 'campfire-pit'], ['camp', 'rock-flat-grass'], ['camp', 'box-large']],
  }[wd.id];
  return list.concat(extra, [BOSSES[wd.id].m]).filter(([k]) => k !== 'proc').concat(wd.lines.filter(l => l.src[0] === 'proc').map(l => ['food', l.src[1].split(':')[1]]));
}
async function loadWorld(w, onProg) {
  const list = worldModels(w); let n = 0;
  await Promise.all(list.map(([k, m]) => getModel(k, m).then(t => { if (t) loaded[k + '/' + m] = t; onProg && onProg(++n, list.length); })));
}
function add(obj, x, y, z, ry = 0) { obj.position.set(x, y, z); obj.rotation.y = ry; root.add(obj); return obj; }

// ---------- floor signs drawn on canvas ----------
const icons = {};
function iconImg(name) {
  if (!icons[name]) { const im = new Image(); im.src = `./icons/${name}.png`; im.onload = () => { for (const id in pads) if (pads[id].def.icon === name) pads[id].dirty = true; for (const m of mats) m.draw(); }; icons[name] = im; }
  return icons[name];
}
function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
function glyph(c, kind, cx, cy, s) {
  c.save(); c.translate(cx, cy); c.scale(s / 60, s / 60); c.lineWidth = 9; c.lineCap = 'round'; c.lineJoin = 'round'; c.strokeStyle = '#3a2340'; c.fillStyle = '#3a2340';
  if (kind === 'up') { c.beginPath(); c.moveTo(-18, 6); c.lineTo(0, -14); c.lineTo(18, 6); c.moveTo(0, -12); c.lineTo(0, 24); c.stroke(); }
  else if (kind === 'bag') { roundRect(c, -22, -8, 44, 36, 8); c.stroke(); c.beginPath(); c.arc(0, -8, 12, Math.PI, 0); c.stroke(); }
  else if (kind === 'shoe') { c.beginPath(); c.moveTo(-24, 18); c.lineTo(-24, -14); c.lineTo(-6, -14); c.lineTo(-2, 4); c.lineTo(22, 10); c.lineTo(22, 18); c.closePath(); c.stroke(); c.beginPath(); c.moveTo(-34, -6); c.lineTo(-44, -6); c.moveTo(-34, 6); c.lineTo(-48, 6); c.stroke(); }
  else if (kind === 'person') { c.beginPath(); c.arc(0, -14, 11, 0, 7); c.fill(); roundRect(c, -18, 2, 36, 26, 12); c.fill(); }
  else if (kind === 'coin') { c.fillStyle = '#ffd23f'; c.beginPath(); c.arc(0, 0, 24, 0, 7); c.fill(); c.lineWidth = 6; c.strokeStyle = '#e0a21b'; c.stroke(); }
  else if (kind === 'star') { c.fillStyle = '#ffd23f'; c.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 28, a = -Math.PI / 2 + i * Math.PI / 5; c.lineTo(Math.cos(a) * r, Math.sin(a) * r); } c.closePath(); c.fill(); c.lineWidth = 5; c.strokeStyle = '#c98a10'; c.stroke(); }
  else if (kind === 'belt') { c.strokeRect(-28, -10, 56, 20); c.beginPath(); for (let x = -18; x <= 18; x += 12) { c.moveTo(x, -10); c.lineTo(x + 6, 10); } c.stroke(); c.beginPath(); c.moveTo(18, -26); c.lineTo(30, -18); c.lineTo(18, -10); c.stroke(); }
  else if (kind === 'car') { roundRect(c, -30, -6, 60, 22, 6); c.fill(); roundRect(c, -18, -22, 34, 18, 6); c.fill(); c.fillStyle = '#fff'; c.beginPath(); c.arc(-16, 18, 8, 0, 7); c.arc(16, 18, 8, 0, 7); c.fill(); c.beginPath(); c.fillStyle = '#3a2340'; c.arc(-16, 18, 5, 0, 7); c.arc(16, 18, 5, 0, 7); c.fill(); }
  else if (kind === 'tag') { c.beginPath(); c.moveTo(-26, -6); c.lineTo(-6, -26); c.lineTo(26, -26); c.lineTo(26, 6); c.lineTo(6, 26); c.closePath(); c.stroke(); c.beginPath(); c.arc(14, -14, 4, 0, 7); c.fill(); }
  else if (kind === 'shop') { c.beginPath(); c.moveTo(-28, -6); c.lineTo(-20, -24); c.lineTo(20, -24); c.lineTo(28, -6); c.closePath(); c.stroke(); c.strokeRect(-22, -6, 44, 30); c.strokeRect(-6, 6, 12, 18); }
  else if (kind === 'door') { c.strokeRect(-20, -28, 40, 56); c.beginPath(); c.arc(10, 2, 4, 0, 7); c.fill(); }
  else if (kind === 'axe') { c.beginPath(); c.moveTo(-20, 28); c.lineTo(14, -20); c.stroke(); c.beginPath(); c.moveTo(4, -30); c.quadraticCurveTo(34, -30, 30, 0); c.lineTo(10, -14); c.closePath(); c.fill(); }
  else if (kind === 'shield') { c.beginPath(); c.moveTo(0, -28); c.lineTo(24, -18); c.quadraticCurveTo(24, 14, 0, 28); c.quadraticCurveTo(-24, 14, -24, -18); c.closePath(); c.stroke(); }
  else if (kind === 'laser') { c.fillRect(-26, 6, 30, 20); c.fillRect(-18, -6, 14, 14); c.fillRect(-6, -4, 24, 8); c.strokeStyle = '#ff3fa0'; c.lineWidth = 7; c.beginPath(); c.moveTo(22, 0); c.lineTo(40, 0); c.moveTo(24, -14); c.lineTo(36, -22); c.moveTo(24, 14); c.lineTo(36, 22); c.stroke(); }
  else if (kind === 'down') { c.beginPath(); c.moveTo(-18, -4); c.lineTo(0, 16); c.lineTo(18, -4); c.moveTo(0, 14); c.lineTo(0, -22); c.stroke(); }
  c.restore();
}
function drawPad(pad) {
  const { def } = pad, c = pad.ctx, S2 = 256, paid = sw().paid[def.id] || 0, cost = def.cost, f = cost > 0 ? clamp(paid / cost, 0, 1) : 1;
  c.clearRect(0, 0, S2, S2);
  roundRect(c, 8, 8, S2 - 16, S2 - 16, 34); c.fillStyle = def.big ? '#fff6d8' : '#ffffffee'; c.fill();
  c.save(); roundRect(c, 8, 8, S2 - 16, S2 - 16, 34); c.clip(); c.fillStyle = '#2fbf71aa'; c.fillRect(0, S2 - 8 - (S2 - 16) * f, S2, S2); c.restore();
  c.setLineDash([22, 14]); c.lineWidth = 10; c.strokeStyle = def.big ? '#ff6f3c' : '#3a2340'; roundRect(c, 13, 13, S2 - 26, S2 - 26, 30); c.stroke(); c.setLineDash([]);
  c.fillStyle = '#3a2340'; c.textAlign = 'center'; c.textBaseline = 'middle';
  c.font = `700 ${def.label.length > 11 ? 28 : 34}px Fredoka, system-ui, sans-serif`; c.fillText(def.label, S2 / 2, 52);
  if (def.icon) { const im = iconImg(def.icon); if (im.complete && im.naturalWidth) c.drawImage(im, S2 / 2 - 44, 74, 88, 88); }
  else glyph(c, def.glyph, S2 / 2, 118, 74);
  const left = Math.max(0, Math.ceil(cost - paid));
  glyph(c, 'coin', 70, 200, 40); c.font = '700 42px Fredoka, system-ui, sans-serif'; c.textAlign = 'left'; c.fillText(D.fmt(left), 98, 202);
  pad.tex.needsUpdate = true; pad.dirty = false;
}
const mats = [];
function makeMat(x, z, w, h, color, label, kind, rot = 0) {
  const cv = document.createElement('canvas'); cv.width = 256; cv.height = Math.round(256 * h / w);
  const c = cv.getContext && cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
  m.rotation.x = -Math.PI / 2; m.rotation.z = rot; m.position.set(x, 0.02, z); root.add(m);
  const mat = { m, draw() { if (!c) return; c.clearRect(0, 0, cv.width, cv.height); roundRect(c, 6, 6, cv.width - 12, cv.height - 12, 26); c.fillStyle = color; c.fill(); c.fillStyle = '#fff'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.font = '700 40px Fredoka, system-ui, sans-serif'; c.fillText(label, cv.width / 2, cv.height - 42); glyph(c, kind, cv.width / 2, cv.height / 2 - 26, 70); tex.needsUpdate = true; } };
  mat.draw(); mats.push(mat); return mat;
}

// ---------- building the world ----------
function clearWorld() {
  root.clear();
  boss = null; bossT = rnd(D.BOSS_FIRST[0], D.BOSS_FIRST[1]);
  ghosts = []; ghostLamps = []; lanternRing = null; ufos = []; towers = []; shots = []; heroGun = null; cabs = []; gamers = []; lands = []; hexBoat = null; sites = [];
  boats = []; shoreGuns = []; balls = []; sea = null; houses = []; vans = []; racers = []; pits = []; crows = []; scarecrows = []; genObj = null; solars = []; powerTag = null; pileTag = null; aliens = []; gjelly = []; cannons = []; beams = []; shieldObj = null; trees = []; huts = []; fireObj = null; fireTag = null;
  player = null; workers = []; customers = []; cars = []; roomWalls = {}; roomFloors = {}; beltItems = []; beltGroup = null; driveGroup = null; flyers = []; pads = {}; machines = []; trays = []; counterStacks = []; pileGroups = []; cashierObj = null; cashier2Obj = null; arrow = null; decor = {}; mixers = []; mats.length = 0;
  for (const k in itemPool) delete itemPool[k];
  $('tags').innerHTML = '';
}
function buildWorld() {
  clearWorld();
  const wd = W(), id = wd.id, s = sw();
  document.documentElement.style.setProperty('--sky1', '#' + new THREE.Color(wd.sky[0]).getHexString());
  document.documentElement.style.setProperty('--sky2', '#' + new THREE.Color(wd.sky[1]).getHexString());
  scene.getObjectByName('hemi').color.set(id === 'space' ? 0xc9b8ff : 0xffffff);
  scene.getObjectByName('hemi').intensity = 1.6; scene.getObjectByName('sun').intensity = 2.4; view.classList.remove('night');
  scene.getObjectByName('hemi').groundColor.set(wd.ground);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshLambertMaterial({ color: wd.ground }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; root.add(ground);
  const R = D.ROOMS.shop, floor = new THREE.Mesh(new THREE.PlaneGeometry(R.x1 - R.x0 + 0.8, R.z1 - R.z0 + 0.6), new THREE.MeshLambertMaterial({ color: wd.floor }));
  floor.rotation.x = -Math.PI / 2; floor.position.set((R.x0 + R.x1) / 2 + 0.4, 0.005, (R.z0 + R.z1) / 2 + 0.3); floor.receiveShadow = true; root.add(floor);
  roomWalls = {}; roomFloors = {}; buildRooms();
  buildDecor(id);
  if (id === 'space') buildSpace();
  if (id === 'camp' || id === 'farm') buildCamp();
  if (id === 'farm') buildFarm();
  if (id === 'robot') buildRobot();
  if (id === 'pirate') buildPirate();
  if (id === 'town') buildTown();
  if (id === 'race') buildRace();
  if (id === 'ghost') buildGhost();
  if (id === 'fort') buildFort();
  if (id === 'arcade') buildArcade();
  if (id === 'hex') buildHex();
  if (id === 'city') buildCity();
  // counters
  counterStacks = [[], []]; pileGroups = [];
  buildCounter(0); if (s.counter2) buildCounter(1);
  // machines and their trays
  [...wd.lines, ...wd.recipes].forEach((l, i) => {
    const [x, z] = SLOTS[i];
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const src = srcModel(l, id === 'snack' ? 1.35 : 1.25, id === 'snack' ? Math.PI / 2 : 0); g.add(src);
    const sign = itemModel(l, 0.6); sign.position.y = (src.userData.h || 1.2) + 0.45; g.add(sign);
    const tr = TRAY(i);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    tray.position.set(tr.x, 0.04, tr.z); tray.receiveShadow = true; root.add(tray);
    machines.push({ g, src, sign, tray, t: 0, bounce: 0, reveal: undefined });
    trays.push([]);
    if (i >= 6) { const m = INMAT(i); const mat = makeMat(m.x, m.z, 0.9, 0.9, '#7c5cff', 'Put in', 'down'); machines[i].inMat = mat.m; }
  });
  // characters
  const hero = inst(wd.hero[0], wd.hero[1], 0.85);
  if (id === 'camp') { const axe = inst('camp', 'tool-axe', 0.45); axe.position.set(0.2, hero.userData.h * 0.3, 0.05); axe.rotation.x = -0.5; hero.add(axe); }
  player = { o: add(hero, 0.6, 0, -0.6, 0), a: animated(hero), stack: [], incoming: 0, tick: 0, h: hero.userData.h };
  for (let k = 0; k < s.workers; k++) addWorker(false);
  if (s.cashier) addCashier(false);
  if (s.cashier2 && s.counter2) addCashier(false, 1);
  arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 14), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  arrow.rotation.x = Math.PI; arrow.visible = false; root.add(arrow);
  // rebuild piles from the save
  for (let i = 0; i < D.NP; i++) { syncTray(i); syncCounter(i); if (s.counter2) syncCounter(i, 1); }
  syncPile(); if (s.counter2) syncPile(1);
  refreshMachines(true);
  buildBelts(); buildDrive(); rush = { on: 0, next: rnd(120, 200) }; carT = 3; resetEvents();
  refreshPads();
  spawnT = 1.5;
  updateCamera(0, true);
}
function buildDecor(id) {
  if (id === 'snack') {
    for (let z = -4.5; z <= 4.5; z += 1) add(inst('shop', z % 2 ? 'wall-window' : 'wall', 1), 7.1, 0, z - 0.5, -Math.PI / 2);
    for (let x = -4.5; x <= 3.5; x += 1) add(inst('shop', x % 2 ? 'wall' : 'wall-window', 1), x, 0, -10.2);
    for (let z = -9.5; z <= -5.5; z += 1) add(inst('shop', 'wall', 1), 4.6, 0, z, -Math.PI / 2);
    add(inst('shop', 'freezers-standing', 1.1), -7.9, 0, -1.0, Math.PI / 2);
    add(inst('shop', 'shelf-boxes', 1), 2.3, 0, -4.9);
    add(inst('shop', 'gacha-machine', 0.9), 4.6, 0, -4.8);
    add(inst('shop', 'display-bread', 0.8), 2.4, 0, -2.9);
    add(inst('factory', 'robot-arm-a', 2.2), -7.9, 0, -6.2);
    add(inst('factory', 'robot-arm-b', 2.2), -7.2, 0, 5.0);
    add(inst('factory', 'box-large', 0.8), -1.9, 0, -4.95, 0.3);
    add(inst('factory', 'box-small', 0.55), -2.7, 0, -5.0, -0.2);
    add(inst('factory', 'cone', 0.45), 6.0, 0, 5.4);
  } else if (id === 'space') {
    add(inst('space', 'platform_large', 2.6), -9.6, 0, -8.4);
    const rocket = new THREE.Group(); let y = 0;
    for (const p of ['rocket_baseA', 'rocket_fuelA', 'rocket_sidesA', 'rocket_topA']) { const o = inst('space', p, 1.3); o.position.y = y; y += o.userData.h * 0.98; rocket.add(o); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 14), new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, opacity: 0.9 }));
    flame.rotation.x = Math.PI; flame.position.y = -0.5; flame.visible = false; rocket.add(flame);
    rocket.userData = { flame, t: 0, phase: 'wait', wait: 12, baseY: 0.1 };
    decor.rocket = add(rocket, -9.6, 0.1, -8.4);
    add(inst('space', 'structure_detailed', 1.5), 6.6, 0, -8.6);
    add(inst('space', 'craterLarge', 1.8), -7.6, 0.01, 4.6);
    add(inst('space', 'crater', 1.3), 1.0, 0.01, -10.6);
    add(inst('space', 'rock_largeB', 1.1), 7.4, 0, 8.4);
    const g = new THREE.BufferGeometry(), p = [];
    for (let i = 0; i < 300; i++) { const a = rnd(0, Math.PI * 2), r = rnd(14, 40); p.push(Math.cos(a) * r, rnd(-0.2, 0.05), Math.sin(a) * r - 6); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12 })));
  } else if (id === 'farm') {
    add(inst('camp', 'signpost', 0.9), 2.3, 0, -3.1);
    add(inst('camp', 'barrel', 0.55), -7.7, 0, -3.6);
    add(inst('camp', 'box-large', 0.6), -7.8, 0, -4.4);
    [[-7.8, -5.4], [-8.4, 0.6], [-7.6, 5.0], [0.5, -10.6], [-3.5, -10.8], [3.5, 10.9], [-3.0, 10.7]].forEach(([x, z], k) => add(inst('camp', k % 2 ? 'tree-autumn' : 'tree', rnd(1.4, 2.0)), x, 0, z, rnd(0, 6)));
    for (let x = -6.5; x <= 4.5; x += 1) add(inst('camp', 'fence', 1), x, 0, 10.3);
    for (let k = 0; k < 12; k++) add(inst('camp', 'grass-large', 0.5), rnd(-7.5, 5.5), 0, k % 2 ? rnd(-11, -10.2) : rnd(10.5, 11.2), rnd(0, 6));
  } else if (id === 'pirate') {
    add(inst('pirate', 'flag-pirate-high', 2.4), -7.6, 0, -5.4);
    add(inst('pirate', 'barrel', 0.6), -7.7, 0, -3.6); add(inst('pirate', 'crate', 0.6), -7.8, 0, -4.4);
    add(inst('pirate', 'palm-straight', 2.4), -8.4, 0, 3.6); add(inst('pirate', 'palm-bend', 2.4), 2.0, 0, -10.6, 2);
  } else if (id === 'town') {
    for (const [x, z] of [[-8.2, -5.0], [-8.4, 1.0], [0.5, -10.6], [-3.5, -10.8], [3.5, 10.9], [-3.0, 10.7]]) add(inst('city', 'tree-small', 1.5), x, 0, z, rnd(0, 6));
    add(inst('city', 'planter', 0.9), 2.3, 0, -4.9); add(inst('city', 'planter', 0.9), -7.8, 0, -3.0);
  } else if (id === 'race') {
    for (const [x, z] of [[-7.8, -5.2], [-7.6, 4.8], [2.3, -4.9]]) { for (let k = 0; k < 3; k++) add(inst('cars', 'debris-tire', 0.5), x, k * 0.18, z); }
    add(inst('cars', 'cone', 0.45), 3.4, 0, 10.6); add(inst('cars', 'cone', 0.45), -3.4, 0, 10.6);
  } else if (id === 'robot') {
    for (const [x, z] of [[-4.6, -5.4], [-4.6, 5.6], [6.2, -5.4], [6.2, 5.6]]) add(inst('factory', 'structure-yellow-tall', 1.6), x, 0, z);
    add(inst('factory', 'robot-arm-a', 2.0), -7.9, 0, -6.2);
    add(inst('factory', 'robot-arm-b', 2.0), -7.2, 0, 5.0);
    add(inst('factory', 'box-large', 0.8), -1.9, 0, -4.95, 0.3);
    add(inst('factory', 'warning-orange', 0.6), 2.3, 0, -4.9);
    for (const x of [-2, -1, 0, 1, 2]) add(inst('factory', 'conveyor-stripe', 1), x, 0, -10.4);
    add(inst('factory', 'cone', 0.45), 3.4, 0, 10.6); add(inst('factory', 'cone', 0.45), -3.4, 0, 10.6);
  } else {
    add(inst('camp', 'structure-canvas', 1.6), COUNTER.x, 0, COUNTER.z - 0.15);
    add(inst('camp', 'signpost', 0.9), 2.3, 0, -3.1);
    add(inst('camp', 'barrel', 0.55), -7.7, 0, -3.6);
    add(inst('camp', 'box-large', 0.6), -7.8, 0, -4.4);
    add(inst('camp', 'tent-canvas', 1.0), -7.9, 0, 3.0, 0.5);
    [[-7.8, -5.4], [-8.4, 0.6], [-7.6, 5.0], [0.5, -10.6], [-3.5, -10.8], [3.5, 10.9], [-3.0, 10.7]].forEach(([x, z], k) => add(inst('camp', k % 2 ? 'tree-autumn' : 'tree', rnd(1.4, 2.0)), x, 0, z, rnd(0, 6)));
    for (let k = 0; k < 14; k++) add(inst('camp', 'grass-large', 0.5), rnd(-7.5, 7.5), 0, k % 2 ? rnd(-11, -10.2) : rnd(10.4, 11), rnd(0, 6));
    for (let x = -6.5; x <= 4.5; x += 1) add(inst('camp', 'fence', 1), x, 0, 10.3);
    add(inst('camp', 'rock-flat-grass', 0.9), -7.6, 0, -2.6);
  }
}
function buildCounter(ci) {
  const wd = W(), c = CT[ci];
  const cm = new THREE.Mesh(new THREE.BoxGeometry(c.w, 0.75, c.d), new THREE.MeshLambertMaterial({ color: wd.counterColor }));
  cm.position.set(c.x, 0.375, c.z); cm.castShadow = cm.receiveShadow = true; root.add(cm);
  const top = new THREE.Mesh(new THREE.BoxGeometry(c.w + 0.12, 0.08, c.d + 0.12), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  top.position.set(c.x, 0.79, c.z); top.receiveShadow = true; root.add(top);
  add(inst(wd.register[0], wd.register[1], 0.65), c.x + 1.0, 0.83, c.z, Math.PI);
  makeMat(c.drop.x, c.drop.z, 1.2, 1.0, '#ff8a3c', 'Drop', 'down');
  makeMat(c.cash.x, c.cash.z, 1.2, 1.0, '#2fbf71', 'Serve', 'coin');
  makeMat(c.pile.x, c.pile.z, 1.25, 1.25, '#f0a81c', 'Money', 'coin');
  counterStacks[ci] = []; for (let i = 0; i < D.NP; i++) counterStacks[ci].push([]);
  pileGroups[ci] = new THREE.Group(); pileGroups[ci].position.set(c.pile.x, 0, c.pile.z); root.add(pileGroups[ci]);
  if (ci === 1 && W().id === 'camp') add(inst('camp', 'structure-canvas', 1.6), c.x, 0, c.z - 0.15);
}
function addWorker(pop) {
  const wd = W();
  const o = inst(wd.worker[0], wd.worker[1], 0.8);
  add(o, DROP.x - 0.6 - (workers.length % 4) * 0.4, 0, DROP.z + 0.8 + Math.floor(workers.length / 4) * 0.4);
  if (wd.id === 'space' && workers.length % 2 === 0) { const gun = inst('space', 'weapon_gun', 0.42); gun.position.set(0.17, o.userData.h * 0.42, 0.16); o.add(gun); }
  if (wd.id === 'camp' && workers.length % 2 === 0) { const axe = inst('camp', 'tool-axe', 0.45); axe.position.set(0.2, o.userData.h * 0.3, 0.05); axe.rotation.x = -0.5; o.add(axe); }
  const wk = { o, a: animated(o), stack: [], incoming: 0, tick: 0, state: 'idle', target: -1, wait: rnd(0.2, 1), h: o.userData.h };
  workers.push(wk);
  if (pop) { const at = toScreen(o.position); confetti(at.x, at.y, 20); }
}
function addCashier(pop, ci = 0) {
  const wd = W(), c = CT[ci];
  const o = inst(wd.cashier[0], wd.cashier[1], 0.8);
  const obj = { o: add(o, c.cash.x + 0.3, 0, c.cash.z - 0.2, 0), a: animated(o) };
  if (ci) cashier2Obj = obj; else cashierObj = obj;
  setAct(obj.a, 'idle');
  if (pop) { const at = toScreen(o.position); confetti(at.x, at.y, 20); }
}
// the jelly tank and the log pile only show up once a cannon or a hut is there to fill them
const fedByBuilding = () => isCamp() || isFarm() || isPirate() ? sw().huts.some(Boolean) : isSpace() ? sw().cannons.some(Boolean) : isGhost() ? sw().lamps.some(Boolean) : isFort() ? sw().towers.some(Boolean) : isHex() ? sw().land > 0 : true;
const slotOn = i => sw().mach[i] > 0 && !(D.prod(S.world, i).wild && !fedByBuilding());
function refreshMachines(first) {
  const s = sw();
  machines.forEach((m, i) => {
    const on = slotOn(i);
    if (!first && on && !m.g.visible) m.reveal = 0;
    m.g.visible = on; m.tray.visible = on; if (m.inMat) m.inMat.visible = on;
  });
}

// ---------- stacks of things (trays, counter, carried, money) ----------
function syncTray(i) {
  const n = Math.min(sw().tray[i], 16), arr = trays[i], tr = TRAY(i);
  while (arr.length > n) freeItem(i, arr.pop());
  while (arr.length < n) { const o = getItem(i); arr.push(o); }
  arr.forEach((o, k) => { const col = k % 4, row = Math.floor(k / 4); o.position.set(tr.x - 0.2 + (col % 2) * 0.4, 0.09 + row * itemH(i), tr.z - 0.2 + Math.floor(col / 2) * 0.4); o.rotation.y = 0.3 * k; });
}
function counterSpot(p, k, ci = 0) { const c = CT[ci]; return { x: c.x - 1.15 + (p % 4) * 0.5, y: 0.83 + k * itemH(p), z: c.z - 0.22 + Math.floor(p / 4) * 0.44 }; }
function syncCounter(p, ci = 0) {
  if (!counterStacks[ci] || !counterStacks[ci][p]) return;
  const n = Math.min(stockArr(ci)[p], 8), arr = counterStacks[ci][p];
  while (arr.length > n) freeItem(p, arr.pop());
  while (arr.length < n) arr.push(getItem(p));
  arr.forEach((o, k) => { const c = counterSpot(p, k, ci); o.position.set(c.x, c.y, c.z); o.rotation.y = 0.4 * k; });
}
const coinGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), coinMat = new THREE.MeshLambertMaterial({ color: 0xffcf33 });
function syncPile(ci = 0) {
  const pileGroup = pileGroups[ci]; if (!pileGroup) return;
  const v = ci ? sw().pile2 : sw().pile;
  const n = Math.min(40, Math.ceil(v > 0 ? Math.max(1, Math.log2(1 + v) * 3) : 0));
  while (pileGroup.children.length > n) pileGroup.remove(pileGroup.children[pileGroup.children.length - 1]);
  while (pileGroup.children.length < n) {
    const k = pileGroup.children.length, m = new THREE.Mesh(coinGeo, coinMat); m.castShadow = true;
    m.position.set(((k % 3) - 1) * 0.34, 0.03 + Math.floor(k / 9) * 0.065, ((Math.floor(k / 3) % 3) - 1) * 0.34); pileGroup.add(m);
  }
}
function placeStack(car) {
  const o = car.o, fx = Math.sin(o.rotation.y), fz = Math.cos(o.rotation.y);
  let y = (car.h || 0.8) * 0.5 + 0.05;
  car.vis = car.vis || [];
  while (car.vis.length > car.stack.length) { const v = car.vis.pop(); freeItem(v.p, v.o); }
  while (car.vis.length < car.stack.length) { const p = car.stack[car.vis.length]; car.vis.push({ p, o: getItem(p) }); }
  car.vis.forEach((v, k) => { if (v.p !== car.stack[k]) { freeItem(v.p, v.o); v.p = car.stack[k]; v.o = getItem(v.p); } v.o.position.set(o.position.x + fx * 0.32, o.position.y + y, o.position.z + fz * 0.32); v.o.rotation.y = o.rotation.y; y += itemH(v.p); });
}
function stackTop(car) { const o = car.o, fx = Math.sin(o.rotation.y), fz = Math.cos(o.rotation.y); return new THREE.Vector3(o.position.x + fx * 0.32, (car.h || 0.8) * 0.5 + 0.05 + car.stack.reduce((t, p) => t + itemH(p), 0), o.position.z + fz * 0.32); }

// an item flying from one place to another, then landing
function fly(p, from, toFn, dur, kind, onLand) {
  const o = getItem(p); o.position.copy(from);
  flyers.push({ o, p, from: from.clone(), toFn, t: 0, dur, kind, onLand });
}
function updateFlyers(dt) {
  for (let k = flyers.length - 1; k >= 0; k--) {
    const f = flyers[k]; f.t += dt;
    if (f.t < 0) { f.o.visible = false; continue; } f.o.visible = true;
    const q = clamp(f.t / f.dur, 0, 1), to = f.toFn();
    f.o.position.lerpVectors(f.from, to, q); f.o.position.y += Math.sin(q * Math.PI) * 0.7;
    f.o.rotation.y += dt * 8;
    if (q >= 1) { flyers.splice(k, 1); if (f.p >= 0) freeItem(f.p, f.o); else root.remove(f.o); f.onLand && f.onLand(); }
  }
}

// ---------- moving people ----------
const colliders = () => {
  const out = [];
  sw().mach.forEach((lvl, i) => { if (slotOn(i)) out.push({ c: true, x: SLOTS[i][0], z: SLOTS[i][1], r: 0.75 }); });
  if (isRobot()) out.push({ c: true, x: GEN.x, z: GEN.z, r: 1.15 });
  if (sw().counter2) { const c = CT[1]; out.push({ c: false, x0: c.x - c.w / 2 - 0.25, x1: c.x + c.w / 2 + 0.25, z0: c.z - c.d / 2 - 0.25, z1: c.z + c.d / 2 + 0.25 }); }
  out.push({ c: false, x0: COUNTER.x - COUNTER.w / 2 - 0.25, x1: COUNTER.x + COUNTER.w / 2 + 0.25, z0: COUNTER.z - COUNTER.d / 2 - 0.25, z1: COUNTER.z + COUNTER.d / 2 + 0.25 });
  return out;
};
function collide(p) {
  for (const c of colliders()) {
    if (c.c) { const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz); if (d < c.r && d > 1e-4) { p.x = c.x + dx / d * c.r; p.z = c.z + dz / d * c.r; } }
    else if (p.x > c.x0 && p.x < c.x1 && p.z > c.z0 && p.z < c.z1) {
      const dl = p.x - c.x0, dr = c.x1 - p.x, dt = p.z - c.z0, db = c.z1 - p.z, m = Math.min(dl, dr, dt, db);
      if (m === dl) p.x = c.x0; else if (m === dr) p.x = c.x1; else if (m === dt) p.z = c.z0; else p.z = c.z1;
    }
  }

}
function faceTo(o, dx, dz, dt, k = 12) {
  const want = Math.atan2(dx, dz); let d = want - o.rotation.y;
  d = Math.atan2(Math.sin(d), Math.cos(d)); o.rotation.y += d * Math.min(1, dt * k);
}
function walkTo(car, x, z, speed, dt) {
  const o = car.o, dx = x - o.position.x, dz = z - o.position.z, d = Math.hypot(dx, dz);
  if (d < 0.08) { moveAnim(car, false, dt); return true; }
  const st = Math.min(d, speed * dt);
  o.position.x += dx / d * st; o.position.z += dz / d * st; faceTo(o, dx, dz, dt);
  moveAnim(car, true, dt);
  return false;
}
function moveAnim(car, moving, dt) {
  if (car.a) setAct(car.a, moving ? 'walk' : car.stack && car.stack.length ? 'holding-both' : 'idle');
  else car.o.position.y = moving ? Math.abs(Math.sin(gameT * 9)) * 0.1 : 0;
}

// ---------- the player ----------
const keys = {}; const joy = { on: false, id: null, ox: 0, oy: 0, dx: 0, dy: 0 };
window.addEventListener('keydown', e => { keys[e.key.toLowerCase()] = true; audioInit(); });
window.addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
function inputDir() {
  let x = 0, z = 0;
  if (keys.a || keys.arrowleft) x -= 1; if (keys.d || keys.arrowright) x += 1;
  if (keys.w || keys.arrowup) z -= 1; if (keys.s || keys.arrowdown) z += 1;
  if (joy.on) { const m = Math.hypot(joy.dx, joy.dy); if (m > 8) { x = joy.dx / 55; z = joy.dy / 55; } }
  const m = Math.hypot(x, z); if (m > 1) { x /= m; z /= m; }
  return { x, z, m: Math.min(1, m) };
}
function updatePlayer(dt) {
  const s = sw(), car = player, o = car.o, inp = inputDir();
  if (inp.m > 0.05) {
    const sp = D.SPEED[s.speed] * (0.45 + 0.55 * inp.m);
    const px = o.position.x, pz = o.position.z;
    o.position.x += inp.x * sp * dt; o.position.z += inp.z * sp * dt;
    collide(o.position);
    if (hasField() && (px < GATE.x) !== (o.position.x < GATE.x) && !(o.position.z > GATE.z0 + 0.15 && o.position.z < GATE.z1 - 0.15)) o.position.x = px; // the force field
    if (!inRooms(o.position.x, o.position.z)) { if (inRooms(o.position.x, pz)) o.position.z = pz; else if (inRooms(px, o.position.z)) o.position.x = px; else { o.position.x = px; o.position.z = pz; } } faceTo(o, inp.x, inp.z, dt, 16); moveAnim(car, true, dt); car.moving = true;
  } else { moveAnim(car, false, dt); car.moving = false; }
  serveActions(car, dt, D.BAG[s.bag], true);
  // paying on squares
  for (const id in pads) {
    const pad = pads[id], d = pad.def, half = (d.big ? 0.75 : 0.55) + 0.1;
    if (Math.abs(o.position.x - d.x) < half && Math.abs(o.position.z - d.z) < half) { if (pad.armed) { pad.hold = (pad.hold || 0) + dt; if (pad.hold >= PAD_WAIT) payPad(pad, dt); } }
    else { pad.armed = true; pad.hold = 0; } // a new square only takes money once you've stepped onto it
  }
  // scoop up money
  for (const ci of activeCounters()) { const c = CT[ci]; if ((ci ? s.pile2 : s.pile) > 0 && dist2(o.position, c.pile.x, c.pile.z) < 0.9) collectPile(ci); }
  player.atCash = dist2(o.position, CASH.x, CASH.z) < 0.65;
  player.atCash2 = s.counter2 && dist2(o.position, CT[1].cash.x, CT[1].cash.z) < 0.65;
}
// shared by the player and workers: pick up at trays, drop at the counter
function serveActions(car, dt, cap, isPlayer) {
  const s = sw(), o = car.o;
  car.tick -= dt; if (car.tick > 0) return;
  // put ingredients into kitchen recipe stations
  if (feedRecipes(car, isPlayer)) { car.tick = 0.08; return; }
  // pick up
  for (let i = 0; i < D.NP; i++) {
    if (!s.mach[i] || s.tray[i] <= 0) continue;
    const tr = TRAY(i);
    if (dist2(o.position, tr.x, tr.z) < 1.0 && car.stack.length + car.incoming < cap) {
      s.tray[i]--; syncTray(i); car.incoming++;
      const from = new THREE.Vector3(tr.x, 0.3, tr.z);
      fly(i, from, () => stackTop(car), 0.22, 'stack', () => { car.incoming--; car.stack.push(i); });
      if (isPlayer) play('pop', { gap: 50, rate: 1 + car.stack.length * 0.05 });
      car.tick = 0.08; return;
    }
  }
  if (isPlayer && car.stack.length + car.incoming >= cap) car.full = true; else car.full = false;
  // drop at the counter
  const ci = activeCounters().find(k => dist2(o.position, CT[k].drop.x, CT[k].drop.z) < 1.1);
  if (car.stack.length && ci !== undefined) {
    const p = car.stack.pop(), st = stockArr(ci);
    const from = stackTop(car);
    fly(p, from, () => { const c = counterSpot(p, Math.min(st[p], 7), ci); return new THREE.Vector3(c.x, c.y, c.z); }, 0.22, ci ? 'stock2' : 'stock', () => { st[p]++; syncCounter(p, ci); });
    if (isPlayer) play('tap', { gap: 40, rate: 0.9 + Math.random() * 0.3 });
    car.tick = 0.07;
  }
}
// coins you carry stack up on your back; that's the money you spend on squares
const backCoinGeo = new THREE.CylinderGeometry(0.2, 0.2, 0.07, 18), coinMatDark = new THREE.MeshLambertMaterial({ color: 0xe0a21b });
function backCoins(v) { return v <= 0 ? 0 : Math.min(44, Math.ceil(Math.log(1 + v) / Math.log(1.32))); }
function backTop() { const o = player.o, fx = Math.sin(o.rotation.y), fz = Math.cos(o.rotation.y), n = player.cash ? player.cash.children.length : 0; return new THREE.Vector3(o.position.x - fx * 0.36, (player.h || 0.8) * 0.4 + Math.min(n, 22) * 0.07, o.position.z - fz * 0.36); }
function coinFly(from, toFn, dur, delay = 0, onLand = null) {
  const m = new THREE.Mesh(backCoinGeo, coinMat); m.position.copy(from); root.add(m);
  flyers.push({ o: m, p: -1, from: from.clone(), toFn, t: -delay, dur, kind: 'coin', onLand });
}
function updateBackCash(dt) {
  if (!player.cash) { player.cash = new THREE.Group(); root.add(player.cash); }
  const g = player.cash, n = backCoins(sw().coins), o = player.o;
  while (g.children.length > n) g.remove(g.children[g.children.length - 1]);
  while (g.children.length < n) { const m = new THREE.Mesh(backCoinGeo, g.children.length % 2 ? coinMatDark : coinMat); m.castShadow = true; g.add(m); }
  const fx = Math.sin(o.rotation.y), fz = Math.cos(o.rotation.y), sway = player.moving ? Math.sin(gameT * 9) * 0.02 : 0;
  g.position.set(o.position.x - fx * 0.36, o.position.y + (player.h || 0.8) * 0.4, o.position.z - fz * 0.36); g.rotation.y = o.rotation.y;
  g.children.forEach((m, k) => { const back = k >= 22, row = back ? Math.floor((k - 22) / 2) : k; m.position.set((back ? (k % 2 ? 0.1 : -0.1) : 0) + sway * row + (k % 3 - 1) * 0.015, row * 0.07 + (back ? 0.03 : 0), back ? -0.27 : -0.05); });
}
function collectPile(ci = 0) {
  const s = sw(), v = ci ? s.pile2 : s.pile;
  if (ci) s.pile2 = 0; else s.pile = 0;
  s.coins += v; syncPile(ci);
  const pl = new THREE.Vector3(CT[ci].pile.x, 0.2, CT[ci].pile.z), at = toScreen(pl.clone().setY(0.3));
  for (let k = 0; k < Math.min(10, 2 + Math.floor(Math.log2(1 + v))); k++) coinFly(pl, backTop, 0.3, k * 0.05);
  bumpWallet();
  floatText(at.x, at.y - 20, '+' + D.fmt(v));
  play('coin', { gap: 50 });
  refreshPads();
}

// ---------- workers ----------
function updateWorkers(dt) {
  const s = sw(), cap = D.workerCarry(s.bag), sp = 2.4;
  workers.forEach((wk, idx) => { wk.hunter = hasField() && !isTown() && idx % 2 === 0; });
  for (const wk of workers) {
    if (wk.a) wk.a.mixer.update(dt);
    if (wk.hunter && isRobot()) { if (updateBot(wk, dt, cap)) { placeStack(wk); continue; } }
    else if (wk.hunter && isRace()) { if (updateCrew(wk, dt, cap)) { placeStack(wk); continue; } }
    else if (wk.hunter && isGhost()) { updateGhostHunter(wk, dt, cap); placeStack(wk); continue; }
    else if (wk.hunter && isFort()) { updateSoldier(wk, dt, cap); placeStack(wk); continue; }
    else if (wk.hunter && isHex()) { updateVillager(wk, dt, cap); placeStack(wk); continue; }
    else if (wk.hunter && isArcade()) { if (updateAttendant(wk, dt, cap)) { placeStack(wk); continue; } }
    else if (wk.hunter && isCity()) { if (updateBuilder(wk, dt, cap)) { placeStack(wk); continue; } }
    else if (wk.hunter) { (isForest() ? updateJack : updateTrooper)(wk, dt, cap, workers.indexOf(wk)); placeStack(wk); continue; }
    if (wk.state === 'idle') {
      moveAnim(wk, false, dt);
      wk.wait -= dt; if (wk.wait > 0) continue;
      let best = -1, bc = 0;
      s.mach.forEach((lvl, i) => { if (lvl && s.tray[i] > bc && !workers.some(o => o !== wk && o.target === i && o.state === 'toTray')) { bc = s.tray[i]; best = i; } });
      if (best < 0 && workers.length) s.mach.forEach((lvl, i) => { if (lvl && s.tray[i] > bc) { bc = s.tray[i]; best = i; } });
      if (best >= 0) { wk.state = 'toTray'; wk.target = best; wk.ci = pickCi(best, wk.ci); } else wk.wait = 0.6;
    } else if (wk.state === 'toTray') {
      const tr = TRAY(wk.target);
      const there = walkTo(wk, tr.x + 0.55, tr.z + 0.3, sp, dt);
      if (there) { serveActions(wk, dt, cap, false); if (wk.stack.length + wk.incoming >= cap || (s.tray[wk.target] === 0 && wk.incoming === 0 && wk.stack.length)) wk.state = 'toCounter'; else if (s.tray[wk.target] === 0 && !wk.stack.length && !wk.incoming) { wk.state = 'idle'; wk.wait = 0.5; } }
    } else if (wk.state === 'toCounter') {
      const need = wk.stack.map(p => recNeed(p)).find(Boolean);
      if (need) { const m = INMAT(need.k); if (walkTo(wk, m.x + 0.3, m.z + 0.3, sp, dt)) { if (!feedRecipes(wk, false)) wk.skipRec = gameT; } if (!(wk.skipRec > gameT - 2)) { placeStack(wk); continue; } }
      const dp = CT[s.counter2 ? wk.ci || 0 : 0].drop, there = walkTo(wk, dp.x - 0.35, dp.z + 0.55, sp, dt);
      if (there) { serveActions(wk, dt, cap, false); if (!wk.stack.length) { wk.state = 'idle'; wk.wait = 0.2; wk.target = -1; } }
    }
    placeStack(wk);
  }
}

// ---------- customers, VIPs and drive-through cars ----------
const tags = $('tags');
const DRIVE_X = 6.0, DRIVE_Z0 = COUNTER.z, DRIVE_GAP = 1.7, MAX_CARS = 3;
let cars = [], rush = { on: 0, next: 150 }, driveGroup = null;
const exitOf = ci => ci === 0 && hasField() ? { x: QX + 1.3, z: 12 } : CT[ci].exit;
function builtLines() { return sw().mach.map((l, i) => l ? i : -1).filter(i => i >= 0); }
function pick(a) { return a[Math.floor(Math.random() * a.length)]; }
function makeWants(kind) {
  const s = sw(), built = builtLines();
  if (kind === 'vip') {
    const ps = built.length >= 2 ? [...built].sort(() => Math.random() - 0.5).slice(0, 2) : [built[0]];
    return ps.map(p => ({ p, qty: ps.length > 1 ? 2 + Math.floor(Math.random() * 2) : 4, got: 0 }));
  }
  if (kind === 'car') {
    const ps = built.length >= 2 && Math.random() < 0.5 ? [...built].sort(() => Math.random() - 0.5).slice(0, 2) : [pick(built)];
    return ps.map(p => ({ p, qty: 3 + Math.floor(Math.random() * 3), got: 0 }));
  }
  return [{ p: pick(built), qty: 1 + Math.floor(Math.random() * Math.min(4, 1 + Math.floor(s.sold / 12))), got: 0 }];
}
function makeTag(c) {
  const tag = document.createElement('div'); tag.className = 'tag' + (c.vip ? ' vip' : '') + (c.car ? ' car' : '');
  tags.appendChild(tag); c.tag = tag; drawTag(c);
}
function drawTag(c) {
  const wd = W(), s = sw();
  const done = c.wants.every(w => w.got >= w.qty);
  if (done && !(c.ci ? s.cashier2 : s.cashier) && c.state !== 'leave') { c.tag.innerHTML = '<span>Pay!</span>'; c.tag.classList.add('pay'); return; }
  c.tag.classList.remove('pay');
  let h = c.vip ? '<b class="crown">VIP</b>' : '';
  h += c.wants.map(w => `<img src="./icons/${D.prod(S.world, w.p).icon}.png" alt=""><span>${w.got}/${w.qty}</span>`).join('');
  if (c.vip && c.patience < 30) h += `<span class="tm">${Math.ceil(c.patience)}s</span>`;
  c.tag.innerHTML = h;
}
function spawnCustomer() {
  const s = sw(), wd = W();
  if (!builtLines().length) return;
  const vip = s.sold >= 15 && !customers.some(c => c.vip && c.state !== 'leave') && Math.random() < 0.12;
  const name = pick(wd.customers);
  const o = inst(wd.customerKit, name, vip ? 0.9 : 0.8);
  const q0 = customers.filter(c => c.state !== 'leave' && !c.ci).length, q1 = customers.filter(c => c.state !== 'leave' && c.ci === 1).length;
  const ci = s.counter2 && q1 < q0 ? 1 : 0;
  add(o, CT[ci].spawn.x + rnd(-0.2, 0.2), 0, CT[ci].spawn.z, Math.PI);
  const c = { o, a: animated(o), ci, wants: makeWants(vip ? 'vip' : 'walk'), vip, state: 'queue', tick: 0, stack: [], h: o.userData.h, patience: vip ? 120 : 1e9 };
  if (vip) {
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.14, 5, 1, true), new THREE.MeshLambertMaterial({ color: 0xffd23f, side: THREE.DoubleSide }));
    crown.position.y = o.userData.h + 0.06; o.add(crown);
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.38, 0.48, 24), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.8 }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; o.add(ring);
  }
  makeTag(c); customers.push(c);
}
function makeCar() {
  const wd = W(), g = new THREE.Group();
  const cols = { snack: [0xff6f3c, 0x3cc8ff, 0x7c5cff, 0x2fbf71, 0xff6fb5], space: [0xdfe6ff, 0xffd23f, 0x5fa8ff], camp: [0xb7794a, 0x8a5a33, 0xc9955a] }[wd.id];
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 1.6), new THREE.MeshLambertMaterial({ color: pick(cols) }));
  body.position.y = 0.38; body.castShadow = true; g.add(body);
  if (wd.id === 'camp') {
    const top = new THREE.Mesh(new THREE.CylinderGeometry(0.48, 0.48, 1.3, 12, 1, false, 0, Math.PI), new THREE.MeshLambertMaterial({ color: 0xfff3dd }));
    top.rotation.z = Math.PI / 2; top.rotation.y = Math.PI / 2; top.position.y = 0.6; top.castShadow = true; g.add(top);
  } else {
    const cab = new THREE.Mesh(new THREE.BoxGeometry(0.8, 0.36, 0.8), new THREE.MeshLambertMaterial({ color: wd.id === 'space' ? 0x8fe3ff : 0xe8f4ff }));
    cab.position.set(0, 0.76, 0.05); cab.castShadow = true; g.add(cab);
  }
  const wm = new THREE.MeshLambertMaterial({ color: 0x2b2233 });
  for (const [x, z] of [[-0.5, 0.5], [0.5, 0.5], [-0.5, -0.5], [0.5, -0.5]]) {
    const w = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.19, 0.14, 14), wm); w.rotation.z = Math.PI / 2; w.position.set(x, 0.19, z); g.add(w);
  }
  if (wd.id === 'space') g.position.y = 0.25; // it hovers
  return g;
}
function spawnCar() {
  if (!builtLines().length) return;
  const o = makeCar(); add(o, DRIVE_X, o.position.y, 9, Math.PI);
  const c = { o, car: true, wants: makeWants('car'), state: 'queue', tick: 0, stack: [], h: 1.0, patience: 1e9, baseY: o.position.y };
  makeTag(c); cars.push(c);
}
function wantTotal(c) { return c.wants.reduce((t, w) => t + w.qty, 0); }
function serveFront(c, dt) {
  const s = sw();
  c.tick -= dt;
  if (c.tick <= 0) {
    const ci = c.ci || 0, st = stockArr(ci);
    const w = c.wants.find(w => w.got < w.qty && st[w.p] > 0);
    if (w) {
      st[w.p]--; syncCounter(w.p, ci);
      const c0 = counterSpot(w.p, st[w.p], ci);
      fly(w.p, new THREE.Vector3(c0.x, c0.y, c0.z), () => c.car ? c.o.position.clone().setY(0.9) : stackTop(c), 0.25, 'buy', () => { if (!c.car) c.stack.push(w.p); c.landed = (c.landed || 0) + 1; });
      w.got++; c.tick = 0.2; drawTag(c);
    }
  }
  const done = c.wants.every(w => w.got >= w.qty) && (c.landed || 0) >= wantTotal(c);
  if (done && (c.ci ? s.cashier2 || player.atCash2 : s.cashier || player.atCash)) {
    const base = c.wants.reduce((t, w) => t + w.qty * D.prod(S.world, w.p).price, 0);
    const v = Math.round(base * D.PRICE_UP[s.price] * (c.vip ? D.VIP_MULT : 1) * (c.car ? D.CAR_MULT : 1) * (c.party ? D.PARTY_MULT : 1) * (rush.on > 0 ? D.RUSH_MULT : 1) * campMult());
    c.wants.forEach(w => { s.soldBy[w.p] += w.qty; });
    s.sold += wantTotal(c); if (challenge.on) { challenge.sold += wantTotal(c); challenge.coins += v; } if (c.vip) s.vip++; if (c.car) s.cars++; if (c.party) { s.parties++; const cc = toScreen(c.o.position); confetti(cc.x, cc.y, 40); }
    c.state = 'leave'; c.value = v;
    payToPile(v, c.car, c.ci || 0);
    if (c.a) setAct(c.a, 'emote-yes');
    play(c.vip || c.car ? 'gift' : 'coin', { gap: 40, rate: 1.2 });
    c.tag.className = 'tag happy'; c.tag.innerHTML = `<span>${c.party ? 'Party! ' : c.vip ? 'VIP ' : ''}+${D.fmt(v)}</span>`; setTimeout(() => { c.tag.style.opacity = '0'; }, 1000);
    refreshPads();
  }
}
function placeTag(c, y) {
  const at = toScreen(new THREE.Vector3(c.o.position.x, y, c.o.position.z)), r = view.getBoundingClientRect();
  c.tag.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
}
function updateCustomers(dt) {
  const s = sw(), shop = D.SHOP[s.shop];
  // rush hour now and then
  if (s.sold >= 30 && !challenge.on) {
    if (rush.on > 0) { rush.on -= dt; if (rush.on <= 0) { rush.next = rnd(150, 240); } }
    else { rush.next -= dt; if (rush.next <= 0) { rush.on = 40; play('world'); const c = centre(); floatText(c.x, c.y - 60, 'Rush hour!', true); } }
  }
  const rate = shop.rate * (rush.on > 0 || challenge.on ? 2 : 1);
  spawnT -= dt;
  const waiting = customers.filter(c => c.state !== 'leave').length;
  if (spawnT <= 0 && waiting < shop.q && !campClosed()) { spawnCustomer(); spawnT = rnd(2.2, 4.2) * (s.cashier ? 0.8 : 1) / (1 + 0.2 * (s.mach.filter(Boolean).length - 1) + 0.15 * s.workers) / rate; }
  if (s.drive && W().id === 'snack') {
    carT -= dt;
    if (carT <= 0 && cars.filter(c => c.state !== 'leave').length < MAX_CARS) { spawnCar(); carT = rnd(8, 14) / rate; }
  }
  // people leaving
  for (let k = customers.length - 1; k >= 0; k--) {
    const c = customers[k];
    if (c.a) c.a.mixer.update(dt);
    if (c.state === 'leave') {
      const ex = exitOf(c.ci || 0), gone = walkTo(c, ex.x, ex.z, 2.2, dt); placeStack(c); placeTag(c, (c.h || 0.8) + 0.35);
      if (gone || Math.abs(c.o.position.x) > 9.2) { root.remove(c.o); c.tag.remove(); for (const v of c.vis || []) freeItem(v.p, v.o); customers.splice(k, 1); }
    }
  }
  const qi = [0, 0];
  for (const c of customers) {
    if (c.state === 'leave') continue;
    const ci = c.ci || 0, slot = qi[ci]++, there = walkTo(c, CT[ci].qx, CT[ci].qz0 + slot * QGAP, 2.2, dt);
    if (there) faceTo(c.o, 0, -1, dt, 6);
    if (c.vip || c.party) { c.patience -= dt; if (c.patience <= 0) { c.state = 'leave'; c.tag.className = 'tag sad'; c.tag.innerHTML = '<span>Too slow!</span>'; setTimeout(() => { c.tag.style.opacity = '0'; }, 1200); continue; } if (Math.floor(c.patience) !== c.lastP) { c.lastP = Math.floor(c.patience); drawTag(c); } }
    if (slot === 0 && there) serveFront(c, dt);
    else if (c.wants.every(w => w.got >= w.qty)) drawTag(c);
    placeStack(c); placeTag(c, (c.h || 0.8) + 0.35);
  }
  // cars
  let ci = 0;
  for (let k = cars.length - 1; k >= 0; k--) {
    const c = cars[k];
    if (c.state === 'leave') {
      c.o.position.z -= 4 * dt; placeTag(c, 1.6);
      if (c.o.position.z < -9) { root.remove(c.o); c.tag.remove(); cars.splice(k, 1); }
    }
  }
  for (const c of cars) {
    if (c.state === 'leave') continue;
    const slot = ci++, gz = DRIVE_Z0 + slot * DRIVE_GAP;
    const dz = gz - c.o.position.z;
    if (Math.abs(dz) > 0.05) c.o.position.z += Math.sign(dz) * Math.min(Math.abs(dz), 3 * dt);
    else if (slot === 0) serveFront(c, dt);
    if (W().id === 'space') c.o.position.y = c.baseY + Math.sin(gameT * 3 + c.o.id) * 0.05;
    if (c.wants.every(w => w.got >= w.qty) && c.state !== 'leave') drawTag(c);
    placeTag(c, 1.6);
  }
  const rb = $('rush');
  if (rush.on > 0) { rb.textContent = `Rush hour! Customers pay more · ${Math.ceil(rush.on)}s`; rb.classList.add('on'); } else if (!(isCamp() && night.on) && !powerOut()) rb.classList.remove('on');
}
let carT = 3;
function payToPile(v, big, ci = 0) {
  const s = sw(), c = CT[ci], from = new THREE.Vector3(c.x + 1.0, 1.0, c.z);
  for (let k = 0; k < (big ? 3 : 1); k++) {
    const m = new THREE.Mesh(coinGeo, coinMat); m.position.copy(from); root.add(m);
    flyers.push({ o: m, p: -1, from, toFn: () => new THREE.Vector3(c.pile.x, 0.2, c.pile.z), t: -k * 0.08, dur: 0.35, kind: 'coin', onLand: k ? null : () => { if (ci) s.pile2 += v; else s.pile += v; syncPile(ci); } });
  }
}
function buildDrive() {
  if (driveGroup) { root.remove(driveGroup); driveGroup = null; }
  if (!sw().drive || W().id !== 'snack') return;
  driveGroup = new THREE.Group(); root.add(driveGroup);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 15), new THREE.MeshLambertMaterial({ color: W().id === 'space' ? 0x3d3358 : W().id === 'camp' ? 0xa7834f : 0x6f6a7a }));
  road.rotation.x = -Math.PI / 2; road.position.set(DRIVE_X, 0.012, 0.5); road.receiveShadow = true; driveGroup.add(road);
  for (let z = -6; z <= 7; z += 1.2) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.5), new THREE.MeshBasicMaterial({ color: 0xffffff })); d.rotation.x = -Math.PI / 2; d.position.set(DRIVE_X, 0.015, z); driveGroup.add(d); }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.12, 1.4), new THREE.MeshLambertMaterial({ color: W().counterColor }));
  roof.position.set(DRIVE_X - 0.2, 2.0, DRIVE_Z0); roof.castShadow = true; driveGroup.add(roof);
  for (const z of [-0.6, 0.6]) { const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.0, 0.1), new THREE.MeshLambertMaterial({ color: 0xffffff })); post.position.set(DRIVE_X + 0.65, 1.0, DRIVE_Z0 + z); driveGroup.add(post); }
}

// ---------- conveyor belts from machines to the counter ----------
const BELT_Y = 1.8, TRUNK_Z = -0.5, TRUNK_END_X = 2.9, BELT_SPEED = 2.0;
let beltGroup = null, beltItems = [], beltMats = [], beltTimers = [0, 0, 0, 0, 0, 0];
let beltTexBase = null;
function beltTexture() {
  if (beltTexBase !== null) return beltTexBase;
  const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
  const c = cv.getContext && cv.getContext('2d');
  if (!c) return (beltTexBase = undefined);
  c.fillStyle = '#4a4458'; c.fillRect(0, 0, 32, 32); c.fillStyle = '#6d6680'; c.fillRect(0, 0, 32, 12);
  beltTexBase = new THREE.CanvasTexture(cv); beltTexBase.wrapS = beltTexBase.wrapT = THREE.RepeatWrapping; beltTexBase.colorSpace = THREE.SRGBColorSpace;
  return beltTexBase;
}
const BRANCH_X = 1.9; // the belt to the second counter leaves the main one here and runs south
const KITCHEN_X = -0.05, KITCHEN_END_Z = -7.0; // and this one runs north to the recipe stations
const REC_WANT = 4; // keep this many of each ingredient in a recipe station
// a built recipe station that is short of ingredient p, counting what's already on its way
function recNeed(p, extra = 0) {
  const s = sw();
  for (let k = 6; k < 8; k++) {
    if (!s.mach[k]) continue;
    const j = D.prod(S.world, k).in.indexOf(p); if (j < 0) continue;
    const coming = beltItems.filter(it => it.rec && it.rec.k === k && it.rec.j === j).length + extra;
    if (s.recIn[k - 6][j] + coming < REC_WANT) return { k, j };
  }
  return null;
}
function beltPath(i, ci = 0) {
  const tr = TRAY(i);
  if (ci === 'k') return [new THREE.Vector3(tr.x, 0.25, tr.z), new THREE.Vector3(tr.x, BELT_Y, tr.z), new THREE.Vector3(tr.x, BELT_Y, TRUNK_Z), new THREE.Vector3(KITCHEN_X, BELT_Y, TRUNK_Z), new THREE.Vector3(KITCHEN_X, BELT_Y, KITCHEN_END_Z)];
  if (ci) return [new THREE.Vector3(tr.x, 0.25, tr.z), new THREE.Vector3(tr.x, BELT_Y, tr.z), new THREE.Vector3(tr.x, BELT_Y, TRUNK_Z), new THREE.Vector3(BRANCH_X, BELT_Y, TRUNK_Z), new THREE.Vector3(BRANCH_X, BELT_Y, CT[1].z - 0.15)];
  return [new THREE.Vector3(tr.x, 0.25, tr.z), new THREE.Vector3(tr.x, BELT_Y, tr.z), new THREE.Vector3(tr.x, BELT_Y, TRUNK_Z), new THREE.Vector3(TRUNK_END_X, BELT_Y, TRUNK_Z), new THREE.Vector3(TRUNK_END_X, BELT_Y, COUNTER.z + 0.15)];
}
function beltSegment(a, b) {
  const len = a.distanceTo(b); if (len < 0.01) return;
  const base = beltTexture();
  const top = new THREE.MeshLambertMaterial({ color: base ? 0xffffff : 0x55506a });
  if (base) { top.map = base.clone(); top.map.repeat.set(1, len * 3); top.map.needsUpdate = true; beltMats.push(top.map); }
  const side = new THREE.MeshLambertMaterial({ color: 0xffc83d });
  const m = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.1, len), [side, side, top, side, side, side]);
  m.position.copy(a).add(b).multiplyScalar(0.5); m.position.y -= 0.08;
  m.lookAt(b.x, m.position.y, b.z); m.castShadow = true; beltGroup.add(m);
}
function beltPost(x, z, h = BELT_Y - 0.13) {
  const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, h, 0.12), new THREE.MeshLambertMaterial({ color: 0xffc83d }));
  p.position.set(x, h / 2, z); p.castShadow = true; beltGroup.add(p);
}
function buildBelts() {
  if (beltGroup) root.remove(beltGroup);
  beltGroup = new THREE.Group(); root.add(beltGroup); beltMats = [];
  const s = sw(), on = s.belt.map((b, i) => b && s.mach[i] > 0);
  if (!on.some(Boolean)) return;
  let minX = TRUNK_END_X;
  on.forEach((b, i) => {
    if (!b) return;
    const pth = beltPath(i); minX = Math.min(minX, pth[0].x);
    const lift = new THREE.Mesh(new THREE.BoxGeometry(0.34, BELT_Y, 0.34), new THREE.MeshLambertMaterial({ color: 0x8f86a8 }));
    lift.position.set(pth[0].x, BELT_Y / 2, pth[0].z - 0.3); lift.castShadow = true; beltGroup.add(lift);
    beltSegment(pth[1], pth[2]);
  });
  const a = new THREE.Vector3(minX, BELT_Y, TRUNK_Z), b = new THREE.Vector3(TRUNK_END_X, BELT_Y, TRUNK_Z), c = new THREE.Vector3(TRUNK_END_X, BELT_Y, COUNTER.z + 0.15);
  beltSegment(a, b); beltSegment(b, c);
  for (let x = minX + 0.6; x < TRUNK_END_X; x += 2.2) beltPost(x, TRUNK_Z);
  beltPost(TRUNK_END_X, TRUNK_Z);
  if (s.mach[6] && on.some((b, i) => b && i < 4)) { beltSegment(new THREE.Vector3(KITCHEN_X, BELT_Y, TRUNK_Z), new THREE.Vector3(KITCHEN_X, BELT_Y, KITCHEN_END_Z)); beltPost(KITCHEN_X, -1.9); beltPost(KITCHEN_X, -6.4); }
  if (s.counter2) { beltSegment(new THREE.Vector3(BRANCH_X, BELT_Y, TRUNK_Z), new THREE.Vector3(BRANCH_X, BELT_Y, CT[1].z - 0.15)); beltPost(BRANCH_X, 2.1); beltPost(BRANCH_X, 6.0); }
}
function updateBelts(dt) {
  const s = sw();
  for (const t of beltMats) t.offset.y -= dt * 2;
  s.belt.forEach((b, i) => {
    if (!b || !s.mach[i]) return;
    beltTimers[i] -= dt;
    if (beltTimers[i] <= 0 && s.tray[i] > 0) {
      beltTimers[i] = 0.45; s.tray[i]--; syncTray(i);
      const rec = recNeed(i);
      const ci = rec ? 'k' : pickCi(i, beltTimers.last && beltTimers.last[i]); if (!rec) (beltTimers.last || (beltTimers.last = []))[i] = ci;
      const pth = beltPath(i, ci), o = getItem(i);
      let total = 0; for (let k = 1; k < pth.length; k++) total += pth[k].distanceTo(pth[k - 1]);
      beltItems.push({ o, p: i, pth, d: 0, total, ci: rec ? 0 : ci, rec });
    }
  });
  for (let k = beltItems.length - 1; k >= 0; k--) {
    const it = beltItems[k]; it.d += BELT_SPEED * dt * (it.d < BELT_Y ? 1.6 : 1);
    if (it.d >= it.total) {
      beltItems.splice(k, 1);
      const p = it.p, from = it.o.position.clone(); freeItem(p, it.o);
      if (it.rec) { const { k, j } = it.rec; fly(p, from, () => new THREE.Vector3(SLOTS[k][0], 1.0, SLOTS[k][1]), 0.45, 'feed', () => { s.recIn[k - 6][j] = Math.min(8, s.recIn[k - 6][j] + 1); }); continue; }
      const ci = it.ci || 0, st = stockArr(ci);
      fly(p, from, () => { const c = counterSpot(p, Math.min(st[p], 7), ci); return new THREE.Vector3(c.x, c.y, c.z); }, 0.25, ci ? 'stock2' : 'stock', () => { st[p]++; syncCounter(p, ci); });
      continue;
    }
    let d = it.d, k2 = 1;
    while (k2 < it.pth.length - 1 && d > it.pth[k2].distanceTo(it.pth[k2 - 1])) { d -= it.pth[k2].distanceTo(it.pth[k2 - 1]); k2++; }
    const a = it.pth[k2 - 1], b = it.pth[k2], seg = a.distanceTo(b);
    it.o.position.lerpVectors(a, b, Math.min(1, d / seg)); it.o.position.y += 0.02; it.o.rotation.y += dt;
  }
}

// ---------- squares to stand on and pay ----------
function padDefs() {
  const s = sw(), w = S.world, wd = W(), out = [];
  const built = s.mach.slice(0, 6).filter(Boolean).length;
  if (s.mach[3] && !s.rooms.west) out.push({ id: 'west', x: GPAD.west[0], z: GPAD.west[1], cost: D.ROOMS.west.cost, label: 'West wing', glyph: 'door', done: () => { s.rooms.west = true; buildRooms(); play('world'); } });
  if (s.mach[4] && !s.rooms.kitchen) out.push({ id: 'kitchen', x: GPAD.kitchen[0], z: GPAD.kitchen[1], cost: D.ROOMS.kitchen.cost, label: 'Back kitchen', glyph: 'door', done: () => { s.rooms.kitchen = true; buildRooms(); play('world'); } });
  if (s.rooms.kitchen) for (let k = 6; k < 8; k++) if (!s.mach[k] && (k === 6 || s.mach[6])) { const r = D.prod(w, k); out.push({ id: `m${k}`, x: SLOTS[k][0], z: SLOTS[k][1] + 0.2, cost: r.build, label: r.name, icon: r.icon, big: true, done: () => { s.mach[k] = 1; refreshMachines(); buildBelts(); play('unlock'); } }); }
  if (s.cashier && !s.counter2 && built >= 4) out.push({ id: 'counter2', x: GPAD.cash[0], z: GPAD.cash[1], cost: D.ROOMS.south.cost, label: 'Second counter', glyph: 'shop', big: true, done: () => { s.rooms.south = true; s.counter2 = true; buildRooms(); buildCounter(1); buildBelts(); play('world'); } });
  if (s.counter2 && !s.cashier2) out.push({ id: 'cash2', x: 2.6, z: 6.4, cost: D.CASHIER2_COST, label: 'Cashier 2', glyph: 'coin', done: () => { s.cashier2 = true; addCashier(true, 1); play('hire'); } });
  if (s.sold >= 20 && !s.mech && (s.fixed || 0) >= 1) out.push({ id: 'mech', x: 0.6, z: 3.6, cost: D.MECHANIC_COST, label: 'Mechanic', glyph: 'person', done: () => { s.mech = true; addMechanic(); play('hire'); } });
  for (let i = 1; i < 6; i++) if (!s.mach[i] && s.mach[i - 1] && (i < 4 || s.rooms.west)) {
    const [x, z] = SLOTS[i];
    out.push({ id: `m${i}`, x, z: z + 0.2, cost: wd.lines[i].build, label: wd.lines[i].name, icon: wd.lines[i].icon, big: true, done: () => { s.mach[i] = 1; refreshMachines(); play('unlock'); } });
  }
  if (s.sold >= 3) s.mach.forEach((lvl, i) => {
    if (i < 6 && lvl && lvl < D.MAX_MACHINE_LVL) { const u = UPPAD(i); out.push({ id: `u${i}-${lvl}`, x: u.x, z: u.z, cost: D.upgradeCost(w, i, lvl), label: wd.lines[i].aliens ? 'More aliens' : wd.lines[i].ghost ? 'More ghosts' : wd.lines[i].ufo ? 'More UFOs' : wd.lines[i].land ? 'Richer land' : wd.lines[i].dig ? 'More treasure' : wd.lines[i].chop || wd.lines[i].pick ? 'Faster trees' : `Faster ${lvl + 1}`, glyph: 'up', done: () => { s.mach[i]++; play('boost'); } }); }
  });
  if (s.sold >= 5 && s.bag < D.BAG.length - 1) out.push({ id: `bag-${s.bag}`, x: GPAD.bag[0], z: GPAD.bag[1], cost: D.bagCost(s.bag), label: `Carry ${D.BAG[s.bag + 1]}`, glyph: 'bag', done: () => { s.bag++; play('boost'); } });
  if (built >= 2 && s.speed < D.SPEED.length - 1) out.push({ id: `spd-${s.speed}`, x: GPAD.spd[0], z: GPAD.spd[1], cost: D.speedCost(s.speed), label: 'Run faster', glyph: 'shoe', done: () => { s.speed++; play('boost'); } });
  if (s.sold >= 5 && s.workers < D.MAX_WORKERS) out.push({ id: `wk-${s.workers}`, x: GPAD.wk[0], z: GPAD.wk[1], cost: D.workerCost(s.workers), label: wd.id !== 'snack' ? (s.workers % 2 || wd.id === 'town' ? 'Helper' : { space: 'Laser trooper', camp: 'Lumberjack', farm: 'Fruit picker', robot: 'Robot helper', pirate: 'Deckhand', race: 'Pit crew', town: 'Helper', ghost: 'Ghost hunter', fort: 'Soldier', arcade: 'Attendant', hex: 'Villager', city: 'Builder' }[wd.id]) : s.workers ? `Worker ${s.workers + 1}` : 'Hire worker', glyph: 'person', done: () => { s.workers++; addWorker(true); play('hire'); } });
  if (s.sold >= 8 && !s.cashier) out.push({ id: 'cash', x: GPAD.cash[0], z: GPAD.cash[1], cost: D.CASHIER_COST, label: 'Hire cashier', glyph: 'coin', done: () => { s.cashier = true; addCashier(true); play('hire'); } });
  if (s.sold >= 15) s.mach.forEach((lvl, i) => { if (i < 6 && slotOn(i) && !s.belt[i]) { const b = BELTPAD(i); out.push({ id: `belt${i}`, x: b.x, z: b.z, cost: D.beltCost(w, i), label: 'Belt', glyph: 'belt', done: () => { s.belt[i] = true; buildBelts(); play('boost'); } }); } });
  if (wd.id === 'space') {
    if (s.zapped >= 3 && s.shield < D.SHIELD.length - 1) out.push({ id: `shield-${s.shield}`, x: GPAD.drive[0], z: GPAD.drive[1], cost: D.shieldCost(s.shield), label: 'Bigger shield', glyph: 'shield', done: () => { s.shield++; play('boost'); } });
    CANNON_AT.forEach(([x, z], k) => {
      if (!s.cannons[k] && (k ? s.cannons[k - 1] : s.sold >= 10)) out.push({ id: `can${k}`, x, z, cost: D.cannonCost(k, 0), label: 'Laser cannon', glyph: 'laser', big: true, done: () => { s.cannons[k] = 1; buildCannons(); refreshMachines(); refreshPads(); play('unlock'); } });
      if (s.cannons[k] === 1 && s.sold >= 40) out.push({ id: `can${k}-2`, x: x - 1.25, z: z + 0.6, cost: D.cannonCost(k, 1), label: 'Double laser', glyph: 'laser', done: () => { s.cannons[k] = 2; buildCannons(); play('boost'); } });
    });
  }
  if (wd.id === 'farm') SCARE_AT.forEach(([x, z], k) => {
    if (!s.scare[k] && (k ? s.scare[k - 1] : s.shooed >= 1)) out.push({ id: `scare${k}`, x, z, cost: D.scareCost(k), label: 'Scarecrow', glyph: 'person', big: true, done: () => { s.scare[k] = 1; buildScarecrows(); play('unlock'); } });
  });
  if (wd.id === 'robot') {
    if (s.charged >= 3 && s.gen < D.GEN_CAP.length - 1) out.push({ id: `gen-${s.gen}`, x: GPAD.drive[0], z: GPAD.drive[1], cost: D.genCost(s.gen), label: 'Bigger generator', glyph: 'up', done: () => { s.gen++; play('boost'); } });
    SOLAR_AT.forEach(([x, z], k) => {
      if (!s.solar[k] && (k ? s.solar[k - 1] : s.sold >= 10)) out.push({ id: `sol${k}`, x: x - 1.4, z, cost: D.solarCost(k), label: 'Solar panel', glyph: 'star', big: true, done: () => { s.solar[k] = 1; buildSolars(); play('unlock'); } });
    });
  }
  if (wd.id === 'pirate') SHORE_AT.forEach(([x, z], k) => {
    if (!s.shore[k] && (k ? s.shore[k - 1] : s.sold >= 12)) out.push({ id: `shore${k}`, x: x - 0.2, z, cost: D.shoreCannonCost(k), label: 'Shore cannon', glyph: 'star', big: true, done: () => { s.shore[k] = 1; buildShoreGuns(); play('unlock'); } });
  });
  if (wd.id === 'town') VAN_PARK.forEach(([x, z], k) => {
    if (!s.vans[k] && (k ? s.vans[k - 1] : s.delivered >= 1)) out.push({ id: `van${k}`, x, z, cost: D.vanCost(k), label: 'Delivery van', glyph: 'car', big: true, done: () => { s.vans[k] = 1; buildVans(); play('unlock'); } });
  });
  if (wd.id === 'race' && s.boxes < D.BOXES && s.pits >= 3) { const [x, z] = PIT_AT[s.boxes]; out.push({ id: `box${s.boxes}`, x: x - 0.4, z, cost: D.boxCost(s.boxes), label: 'Pit box', glyph: 'car', big: true, done: () => { s.boxes++; buildPits(); play('unlock'); } }); }
  if (wd.id === 'camp' || wd.id === 'farm' || wd.id === 'pirate') {
    if (s.chopped >= 3 && s.axe < D.AXE.length - 1) out.push({ id: `axe-${s.axe}`, x: GPAD.drive[0], z: GPAD.drive[1], cost: D.axeCost(s.axe), label: wd.id === 'farm' ? 'Faster picking' : wd.id === 'pirate' ? 'Bigger shovel' : 'Sharper axe', glyph: wd.id === 'camp' ? 'axe' : 'up', done: () => { s.axe++; play('boost'); } });
    HUT_AT.forEach(([x, z], k) => {
      if (!s.huts[k] && (k ? s.huts[k - 1] : s.sold >= 10)) out.push({ id: `hut${k}`, x, z, cost: D.hutCost(k, 0), label: wd.id === 'farm' ? 'Picker shed' : wd.id === 'pirate' ? 'Digger shack' : 'Woodcutter hut', icon: wd.id === 'farm' ? 'apple' : wd.id === 'pirate' ? 'chest' : 'tent-canvas', big: true, done: () => { s.huts[k] = 1; buildHuts(); refreshMachines(); refreshPads(); play('unlock'); } });
      if (s.huts[k] === 1 && s.sold >= 40) out.push({ id: `hut${k}-2`, x: x - 1.25, z: z + 0.6, cost: D.hutCost(k, 1), label: wd.id === 'farm' ? 'Bigger shed' : 'Bigger hut', glyph: 'up', done: () => { s.huts[k] = 2; buildHuts(); play('boost'); } });
    });
  }
  if (wd.id === 'ghost') {
    if (s.ghosts >= 3 && s.lamp < D.LANTERN.length - 1) out.push({ id: `lamp-${s.lamp}`, x: GPAD.drive[0], z: GPAD.drive[1], cost: D.lanternCost(s.lamp), label: 'Brighter lantern', glyph: 'star', done: () => { s.lamp++; play('boost'); } });
    LAMP_AT.forEach(([x, z], k) => { if (!s.lamps[k] && (k ? s.lamps[k - 1] : s.sold >= 10)) out.push({ id: `glamp${k}`, x: x - 0.2, z, cost: D.lampCost(k), label: 'Ghost lamp', glyph: 'star', big: true, done: () => { s.lamps[k] = 1; buildLamps(); refreshMachines(); refreshPads(); play('unlock'); } }); });
  }
  if (wd.id === 'fort') {
    if (s.ufos >= 3 && s.gun < D.GUN.length - 1) out.push({ id: `gun-${s.gun}`, x: GPAD.drive[0], z: GPAD.drive[1], cost: D.gunCost(s.gun), label: 'Bigger blaster', glyph: 'laser', done: () => { s.gun++; play('boost'); } });
    TOWER_AT.forEach(([x, z], k) => {
      if (!s.towers[k] && (k ? s.towers[k - 1] : s.ufos >= 3)) out.push({ id: `tower${k}`, x, z, cost: D.towerCost(k, 0), label: TOWER_KIND[k].name, glyph: 'star', big: true, done: () => { s.towers[k] = 1; buildTowers(); refreshMachines(); refreshPads(); play('unlock'); } });
      if (s.towers[k] === 1 && s.sold >= 40) out.push({ id: `tower${k}-2`, x: x - 1.25, z: z + 0.6, cost: D.towerCost(k, 1), label: `Stronger ${TOWER_KIND[k].name.toLowerCase()}`, glyph: 'up', done: () => { s.towers[k] = 2; buildTowers(); play('boost'); } });
    });
  }
  if (wd.id === 'arcade') CAB_AT.forEach(([x, z], k) => {
    if (!s.cabs[k] && (k ? s.cabs[k - 1] : s.sold >= 3)) out.push({ id: `cab${k}`, x: x - 0.2, z, cost: D.cabCost(k), label: CAB_NAMES[k], glyph: 'star', big: true, done: () => { s.cabs[k] = 1; buildCabs(); play('unlock'); } });
  });
  if (wd.id === 'hex' && s.land < D.LANDS) { const { x, z } = hexPos(s.land); out.push({ id: `land${s.land}`, x, z, cost: D.landCost(s.land), label: 'New land', glyph: 'star', big: true, done: () => { s.land++; buildLands(); const l = lands[lands.length - 1]; if (l) l.reveal = 0; refreshMachines(); refreshPads(); play('world'); } }); }
  if (wd.id === 'city') SITE_AT.forEach(([x, z], k) => {
    if (s.sites[k] < 0 && (k ? s.sites[k - 1] >= 1 : s.sold >= 3)) out.push({ id: `site${k}`, x, z, cost: D.siteCost(k), label: 'Building site', glyph: 'shop', big: true, done: () => { s.sites[k] = 0; buildSites(); play('unlock'); } });
  });
  if (wd.id === 'snack' && built >= 3 && !s.drive) out.push({ id: 'drive', x: GPAD.drive[0], z: GPAD.drive[1], cost: D.DRIVE_COST, label: 'Drive-through', glyph: 'car', big: true, done: () => { s.drive = true; buildDrive(); play('unlock'); } });
  if (built >= 2 && s.price < D.PRICE_UP.length - 1) out.push({ id: `price-${s.price}`, x: GPAD.price[0], z: GPAD.price[1], cost: D.priceCost(s.price), label: { snack: 'Tastier food', space: 'Shinier rocks', camp: 'Better tools', farm: 'Juicier fruit', robot: 'Shinier parts', pirate: 'Shinier gold', town: 'Fancier wrapping', race: 'Better parts', ghost: 'Spookier stock', fort: 'Better gear', arcade: 'Shinier prizes', hex: 'Royal quality', city: 'Stronger bricks' }[wd.id], glyph: 'tag', done: () => { s.price++; play('boost'); } });
  if (built >= 3 && s.shop < D.SHOP.length - 1) out.push({ id: `shop-${s.shop}`, x: GPAD.shop[0], z: GPAD.shop[1], cost: D.shopCost(s.shop), label: 'Bigger shop', glyph: 'shop', done: () => { s.shop++; play('boost'); } });
  if (s.mach[5] && D.WORLDS[w + 1] && !S.worlds[w + 1].open) out.push({ id: 'world', x: GPAD.world[0], z: GPAD.world[1], cost: D.NEXT_WORLD_COST, label: D.WORLDS[w + 1].name, glyph: 'star', big: true, done: () => { S.worlds[w + 1].open = true; save(); setTimeout(() => goWorld(w + 1, true), 400); } });
  return out;
}
function refreshPads() {
  if (!root) return;
  const defs = padDefs(), ids = new Set(defs.map(d => d.id));
  for (const id in pads) if (!ids.has(id)) { root.remove(pads[id].mesh); delete pads[id]; }
  for (const d of defs) {
    if (pads[d.id]) { pads[d.id].def = d; continue; }
    const cv = document.createElement('canvas'); cv.width = cv.height = 256;
    const ctx = cv.getContext && cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const size = d.big ? 1.5 : 1.1;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshBasicMaterial({ map: tex, transparent: true }));
    mesh.rotation.x = -Math.PI / 2; mesh.position.set(d.x, 0.025, d.z); root.add(mesh);
    const half = (d.big ? 0.75 : 0.55) + 0.1, under = player && Math.abs(player.o.position.x - d.x) < half && Math.abs(player.o.position.z - d.z) < half;
    const pad = { def: d, mesh, tex, ctx: ctx || null, dirty: true, born: 0, armed: !under };
    pads[d.id] = pad;
  }
  for (const id in pads) if (pads[id].ctx) drawPad(pads[id]);
}
let payFx = 0;
const PAD_WAIT = 0.5, PAD_TIME = 2.2; // stand still this long before paying starts; a square takes this long to fill
function payPad(pad, dt) {
  const s = sw(), d = pad.def, paid = s.paid[d.id] || 0, left = d.cost - paid;
  if (left <= 0) { finishPad(pad); return; }
  if (s.coins <= 0) return;
  const rate = Math.max(d.cost / PAD_TIME, 6);
  const take = Math.min(left, s.coins, Math.max(1, rate * dt));
  s.coins -= take; s.paid[d.id] = paid + take;
  pad.dirty = true;
  payFx -= dt;
  if (payFx <= 0) { payFx = 0.12; coinFly(backTop(), () => new THREE.Vector3(d.x, 0.1, d.z), 0.3); play('coin', { gap: 80, rate: 1.5, vol: 0.5 }); }
  if (s.paid[d.id] >= d.cost - 1e-6) finishPad(pad);
}
function finishPad(pad) {
  const s = sw(), d = pad.def;
  delete s.paid[d.id];
  const at = toScreen(new THREE.Vector3(d.x, 0.3, d.z));
  confetti(at.x, at.y, 30); floatText(at.x, at.y - 30, d.label + '!', true);
  root.remove(pad.mesh); delete pads[d.id];
  d.done();
  refreshPads(); save();
}

// ---------- machines making things ----------
function updateMachines(dt) {
  const s = sw(), w = S.world;
  machines.forEach((m, i) => {
    const lvl = s.mach[i];
    if (!lvl) return;
    m.sign.rotation.y += dt * 1.2; m.sign.position.y = (m.src.userData.h || 1.2) + 0.45 + Math.sin(gameT * 2 + i) * 0.06;
    let sy = 1, sxz = 1;
    const rec = i >= 6, ready = rec ? s.recIn[i - 6][0] > 0 && s.recIn[i - 6][1] > 0 : !broken[i] && !D.prod(w, i).wild && !(i > 0 && powerOut());
    if (ready && s.tray[i] < D.trayCap(lvl)) {
      m.t += dt;
      if (m.t >= (rec ? D.prod(w, i).make : D.makeTime(w, i, lvl))) {
        m.t = 0; m.bounce = 1;
        if (isRobot() && i > 0) s.power = Math.max(0, s.power - D.POWER_USE);
        if (rec) { s.recIn[i - 6][0]--; s.recIn[i - 6][1]--; }
        else if (Math.random() < 0.03) { spawnGold(i); return; }
        const tr = TRAY(i), from = new THREE.Vector3(SLOTS[i][0], 1.0, SLOTS[i][1]);
        fly(i, from, () => new THREE.Vector3(tr.x, 0.2, tr.z), 0.3, 'tray', () => { s.tray[i] = Math.min(D.trayCap(lvl) + 2, s.tray[i] + 1); syncTray(i); });
        const hit = W().id === 'robot' ? 'clink' : W().id === 'camp' ? (i === 1 || i === 4 ? 'mine' : 'chop') : W().id === 'space' ? 'zap' : 'pop';
        if (dist2(player.o.position, SLOTS[i][0], SLOTS[i][1]) < 16) play(hit, { gap: 120, rate: rnd(0.9, 1.15), vol: 0.6 });
      }
    }
    if (m.bounce > 0) { m.bounce = Math.max(0, m.bounce - dt * 4); const b = Math.sin(m.bounce * Math.PI) * 0.1; sy = 1 - b; sxz = 1 + b * 0.6; }
    if (m.reveal !== undefined) { m.reveal += dt * 1.6; const r = Math.min(1, m.reveal), e = easeBack(r); sy *= e; sxz *= e; if (r >= 1) m.reveal = undefined; }
    m.src.scale.set(sxz, Math.max(0.01, sy), sxz);
  });
}

// ---------- the guide arrow for the next thing to do ----------
let goalT = 0, goal = null;
function pickGoal() {
  const s = sw(), car = player;
  const front = customers.find(c => c.state !== 'leave' && !c.ci);
  const near = (x, z) => dist2(car.o.position, x, z) < 1.2;
  if (powerOut()) return { x: car.stack.includes(0) ? GEN.x : TRAY(0).x, z: car.stack.includes(0) ? GEN.z : TRAY(0).z, msg: car.stack.includes(0) ? 'Put the batteries in the generator' : 'Power cut! Grab batteries for the generator', always: true };
  if (isTown()) { const h = houses.find(h => h.order && !h.order.van && h.order.wants.some(w => w.got < w.qty && car.stack.includes(w.p))); if (h) { const d = doorOf(h); return dist2(car.o.position, d.x, d.z) < 0.8 ? null : { x: d.x, z: d.z, msg: 'Take the order to the house on the orange Deliver mat' }; } }
  if (isRace()) { const p = pits.find(p => p.car && p.car.state === 'wait' && p.car.wants.some(w => w.got < w.qty && car.stack.includes(w.p))); if (p) return dist2(car.o.position, p.x - 1.8, p.z) < 0.8 ? null : { x: p.x - 1.8, z: p.z, msg: 'Stand on the red Pit mat to fix the race car' }; }
  if (isGhost()) { const hg = ghosts.find(g => g.haunt && g.state === 'haunt'); if (hg) return { x: hg.o.position.x, z: hg.o.position.z, msg: 'A ghost is heading for your customers! Catch it with your lantern', always: true }; }
  if (isArcade() && car.stack.includes(0)) { const c = cabs.filter(c => sw().cabTok[c.k] < D.CAB_TOKENS / 2)[0]; if (c) { const m = cabMat(c); return dist2(car.o.position, m.x, m.z) < 0.6 ? null : { x: m.x, z: m.z, msg: 'Put tokens in the game on the pink Tokens mat' }; } }
  if (isCity() && car.stack.includes(0)) { const st = sites.find(st => st.floors < D.MAX_FLOORS); if (st) { const m = siteMat(st); return dist2(car.o.position, m.x, m.z) < 0.6 ? null : { x: m.x, z: m.z, msg: 'Take bricks to the building site on the orange Bricks mat' }; } }
  if (isCity()) { const st = sites.find(st => st.rent > 0 && !car.stack.length); if (st && sw().rents < 3) { const m = siteMat(st); return { x: m.x, z: m.z, msg: 'Collect the rent from your building' }; } }
  if (isArcade()) { const c = cabs.find(c => c.coins > 0); if (c && sw().plays < 5) { const m = cabMat(c); return { x: m.x, z: m.z, msg: 'Collect the coins from the game' }; } }
  if (boss && boss.state === 'in') return { x: boss.o.position.x, z: boss.o.position.z, msg: `${BOSSES[W().id].name} is heading for your counter! Stand next to it to fight it`, always: true };
  const crow = isFarm() && s.shooed < 3 && crows.find(c => c.state === 'eat');
  if (crow) return { x: crow.tree.x, z: crow.tree.z, msg: 'A crow is eating your apples! Run to the tree to shoo it', always: true };
  const raider = isSpace() && aliens.find(a => a.raid && a.state !== 'rise');
  if (isCamp() && s.sold >= 3 && s.fuel <= 2 && (night.on || car.stack.includes(0))) return { x: FIRE.x, z: FIRE.z, msg: car.stack.includes(0) ? 'Put logs on the campfire' : 'The campfire is going out! Chop some logs for it', always: night.on };
  if (raider) return { x: raider.o.position.x, z: raider.o.position.z, msg: 'An alien is eating your stock! Walk into it to zap it', always: true };
  const th = thieves.filter(t => t.state !== 'caught').sort((a, b) => dist2(car.o.position, a.o.position.x, a.o.position.z) - dist2(car.o.position, b.o.position.x, b.o.position.z))[0];
  if (th) return { x: th.o.position.x, z: th.o.position.z, msg: thieves.length > 1 ? 'Thieves! Catch them!' : 'Catch the thief!', always: true };
  const bk = Object.keys(broken)[0]; if (bk !== undefined && !(mechanic)) return { x: SLOTS[bk][0], z: SLOTS[bk][1], msg: 'A machine is jammed. Stand next to it to fix it', always: true };
  for (const c of customers) { if (c.state === 'leave') continue; const ci = c.ci || 0; if (c.wants.every(w => w.got >= w.qty) && !(ci ? s.cashier2 : s.cashier) && !(ci ? car.atCash2 : car.atCash)) return { x: CT[ci].cash.x, z: CT[ci].cash.z, msg: 'Stand on the green Serve mat to take their money' }; }
  if (s.pile >= 6 && !car.stack.length) return { x: PILE.x, z: PILE.z, msg: 'Pick up your money' };
  if (s.pile2 >= 6 && !car.stack.length) return { x: CT[1].pile.x, z: CT[1].pile.z, msg: 'Pick up your money' };
  const fw = front && front.wants.find(w => w.got < w.qty && s.stock[w.p] === 0);
  if (fw && !car.stack.includes(fw.p) && s.tray[fw.p] > 0 && !s.belt[fw.p]) { const tr = TRAY(fw.p); if (!near(tr.x, tr.z)) return { x: tr.x, z: tr.z, msg: `The customer wants ${D.prod(S.world, fw.p).name.toLowerCase()}` }; }
  if (car.stack.length && (car.full || !s.tray.some((n, i) => s.mach[i] && n > 0) || car.stack.length >= 3)) return near(DROP.x, DROP.z) ? null : { x: DROP.x, z: DROP.z, msg: 'Put it on the counter at the orange Drop mat' };
  const wl = D.prod(S.world, 0);
  if (wl.wild && slotOn(0) && !s.belt[0] && s.tray[0] >= D.trayCap(s.mach[0]) && !car.full && !car.stack.length) { const tr = TRAY(0); return near(tr.x, tr.z) ? null : { x: tr.x, z: tr.z, msg: `The ${isCamp() ? 'log pile' : isFarm() ? 'apple barrel' : isPirate() ? 'treasure pile' : isGhost() ? 'ghost jar shelf' : isFort() ? 'crystal pile' : isHex() ? 'gold cart' : 'jelly tank'} is full. Carry it to the counter, or buy a belt or a helper`, always: true }; }
  const pd = Object.values(pads).map(p => p.def).filter(d => s.coins + (s.paid[d.id] || 0) >= d.cost).sort((a, b) => a.cost - b.cost)[0];
  if (pd && !car.stack.length) return { x: pd.x, z: pd.z, msg: `Stand on the square to buy ${pd.label}` };
  if (!car.full) {
    let best = -1, bc = 0; s.tray.forEach((n, i) => { if (s.mach[i] && n > bc) { bc = n; best = i; } });
    if (best >= 0) { const tr = TRAY(best); return near(tr.x, tr.z) ? null : { x: tr.x, z: tr.z, msg: s.sold < 3 ? `Walk to the ${D.prod(S.world, best).name.toLowerCase()} to pick them up` : '' }; }
    if (isForest()) {
      const t = standingTree(car.o.position.x, car.o.position.z, 40);
      if (t) return dist2(car.o.position, t.x, t.z) < 1.8 ? null : { x: t.x, z: t.z, msg: s.chopped < 5 ? (isPirate() ? 'Stand on a red X to dig up treasure' : isFarm() ? 'Stand next to an apple tree to pick its apples' : 'Stand next to a tree to chop it') : '' };
    }
    if (isGhost()) { const g = ghosts.filter(g => g.state !== 'rise').sort((a, b) => dist2(car.o.position, a.o.position.x, a.o.position.z) - dist2(car.o.position, b.o.position.x, b.o.position.z))[0]; if (g) return { x: g.o.position.x, z: g.o.position.z, msg: s.ghosts < 5 ? 'Stand next to a ghost and your lantern catches it in a jar' : '' }; }
    if (isFort()) { const u = ufos.filter(u => u.state === 'path').sort((a, b) => b.i - a.i)[0]; if (u) return { x: u.o.position.x, z: u.o.position.z, msg: s.ufos < 5 ? 'Walk near a UFO and your blaster zaps it for crystals' : '' }; }
    if (isHex()) { const l = lands.filter(l => l.pile > 0).sort((a, b) => b.pile - a.pile)[0]; if (l) return dist2(car.o.position, l.x, l.z) < 1.3 ? null : { x: l.x, z: l.z, msg: s.gathered < 10 ? 'Walk onto your land to collect its royal gold' : '' }; }
    if (isSpace()) {
      let gj = null, gd = 1e9; for (const g of gjelly) { const d = dist2(car.o.position, g.o.position.x, g.o.position.z); if (d < gd) { gd = d; gj = g; } }
      if (gj) return { x: gj.o.position.x, z: gj.o.position.z, msg: 'Walk over the royal jelly to pick it up' };
      const a = nearestAlien(car.o.position.x, car.o.position.z, 40);
      if (a) return { x: a.o.position.x, z: a.o.position.z, msg: s.zapped < 5 ? 'Walk into an alien. Your shield zaps it and you get its royal jelly' : '' };
    }
  }
  return null;
}
function updateGuide(dt) {
  goalT -= dt; if (goalT <= 0) { goalT = 0.25; goal = pickGoal(); const helpful = sw().sold < 40 || S.world > 0 && sw().sold < 20 || (goal && goal.always); $('hint').textContent = goal && helpful ? goal.msg || '' : ''; }
  const show = goal && (sw().sold < 60 || goal.always);
  arrow.visible = !!show;
  if (show) { arrow.position.set(goal.x, 1.4 + Math.abs(Math.sin(gameT * 4)) * 0.35, goal.z); arrow.rotation.y += dt * 3; }
}

// ---------- decoration that moves ----------
function updateDecor(dt) {
  const r = decor.rocket && decor.rocket.userData;
  if (r) {
    r.t += dt;
    if (r.phase === 'wait') { r.flame.visible = false; decor.rocket.position.y = r.baseY; if (r.t > r.wait) { r.phase = 'up'; r.t = 0; play('launch', { gap: 2000 }); } }
    else if (r.phase === 'up') { r.flame.visible = true; r.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1); decor.rocket.position.y = r.baseY + r.t * r.t * 3; if (r.t > 2.6) { r.phase = 'down'; r.t = 0; } }
    else { r.flame.visible = r.t < 2.2; const p = Math.min(1, r.t / 2.4); decor.rocket.position.y = r.baseY + Math.pow(1 - p, 3) * 16; if (p >= 1) { r.phase = 'wait'; r.t = 0; r.wait = rnd(14, 22); } }
  }
  if (decor.fire) { decor.fire.intensity = 3.5 + Math.sin(gameT * 13) * 0.6 + Math.random() * 0.5; decor.flame.scale.set(1, 0.85 + Math.random() * 0.35, 1); }
  for (const id in pads) { const p = pads[id]; p.born = Math.min(1, p.born + dt * 2.5); const e = easeBack(p.born); p.mesh.scale.set(e, e, 1); if (p.dirty && p.ctx) drawPad(p); }
}

// ---------- goals with rewards ----------
let goalUiT = 0;
function updateGoal(dt) {
  goalUiT -= dt; if (goalUiT > 0) return; goalUiT = 0.25;
  const s = sw(), g = D.goal(S.world, s.goal), n = Math.min(D.goalProgress(s, g), g.target), done = n >= g.target;
  const el = $('goal');
  el.classList.toggle('done', done);
  el.querySelector('.gt').textContent = done ? `Done! Tap for ${D.fmt(g.reward)}` : g.text;
  el.querySelector('.gn').textContent = done ? '' : `${D.fmt(n)}/${D.fmt(g.target)}`;
  el.querySelector('i').style.width = (n / g.target * 100) + '%';
  if (done && !el.dataset.dinged) { el.dataset.dinged = '1'; play('ding'); }
}
$('goal').addEventListener('click', () => {
  audioInit();
  const s = sw(), g = D.goal(S.world, s.goal);
  if (D.goalProgress(s, g) < g.target) { play('tap'); return; }
  s.coins += g.reward; s.goal++; delete $('goal').dataset.dinged;
  const r = $('goal').getBoundingClientRect(); flyCoins(r.left + r.width / 2, r.top + r.height / 2, 8); confetti(r.left + r.width / 2, r.top + r.height / 2, 30);
  play('unlock'); goalUiT = 0; refreshPads(); save();
});

// ---------- rooms you open up ----------
let roomWalls = {}, roomFloors = {};
const roomOpen = id => id === 'shop' || !!sw().rooms[id];
function inRooms(x, z) {
  if (hasField() && inField(x, z)) return true;
  for (const id in D.ROOMS) { if (!roomOpen(id)) continue; const r = D.ROOMS[id]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true; }
  return false;
}
function openBounds() {
  const b = { x0: 99, x1: -99, z0: 99, z1: -99 };
  for (const id in D.ROOMS) if (roomOpen(id)) { const r = D.ROOMS[id]; b.x0 = Math.min(b.x0, r.x0); b.x1 = Math.max(b.x1, r.x1); b.z0 = Math.min(b.z0, r.z0); b.z1 = Math.max(b.z1, r.z1); }
  if (hasField()) { b.x1 = Math.max(b.x1, FIELD.x1); b.z0 = Math.min(b.z0, FIELD.z0); b.z1 = Math.max(b.z1, FIELD.z1); }
  return b;
}
function buildRooms() {
  const wd = W();
  for (const id of ['west', 'kitchen', 'south']) {
    const r = D.ROOMS[id], open = roomOpen(id);
    if (!roomFloors[id]) {
      const f = new THREE.Mesh(new THREE.PlaneGeometry(r.x1 - r.x0, r.z1 - r.z0), new THREE.MeshLambertMaterial({ color: wd.floor }));
      f.rotation.x = -Math.PI / 2; f.position.set((r.x0 + r.x1) / 2, 0.004, (r.z0 + r.z1) / 2); f.receiveShadow = true; root.add(f); roomFloors[id] = f;
    }
    roomFloors[id].material.color.set(wd.floor); if (!open) roomFloors[id].material.color.multiplyScalar(0.72);
    if (!open && !roomWalls[id]) {
      const g = id === 'west' ? new THREE.BoxGeometry(0.22, 0.9, r.z1 - r.z0) : new THREE.BoxGeometry(r.x1 - r.x0, 0.9, 0.22);
      const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: new THREE.Color(wd.counterColor).lerp(new THREE.Color(0xffffff), 0.35) }));
      if (id === 'west') m.position.set(r.x1, 0.45, (r.z0 + r.z1) / 2); else m.position.set((r.x0 + r.x1) / 2, 0.45, id === 'south' ? r.z0 : r.z1);
      m.castShadow = m.receiveShadow = true; root.add(m); roomWalls[id] = m;
    }
    if (open && roomWalls[id]) { root.remove(roomWalls[id]); delete roomWalls[id]; }
  }
}

// ---------- recipe stations in the back kitchen ----------
const INMAT = k => ({ x: SLOTS[k][0] - 0.8, z: SLOTS[k][1] + 1.45 });
let kitchenTags = [];
function feedRecipes(car, isPlayer) {
  const s = sw();
  for (let k = 6; k < 8; k++) {
    if (!s.mach[k]) continue;
    const m = INMAT(k);
    if (dist2(car.o.position, m.x, m.z) > 1.0) continue;
    const ins = D.prod(S.world, k).in;
    for (let j = 0; j < 2; j++) {
      if (s.recIn[k - 6][j] >= 8) continue;
      const idx = car.stack.lastIndexOf(ins[j]);
      if (idx < 0) continue;
      const p = car.stack.splice(idx, 1)[0], from = stackTop(car);
      s.recIn[k - 6][j]++; // counted now so it can't be given twice
      fly(p, from, () => new THREE.Vector3(SLOTS[k][0], 1.0, SLOTS[k][1]), 0.25, 'feed', null);
      if (isPlayer) play('tap', { gap: 40, rate: 1.2 });
      return true;
    }
  }
  return false;
}
function updateKitchenTags() {
  const s = sw(), r = view.getBoundingClientRect();
  for (let k = 6; k < 8; k++) {
    let t = kitchenTags[k - 6];
    if (!s.mach[k]) { if (t) t.style.display = 'none'; continue; }
    if (!t) { t = kitchenTags[k - 6] = document.createElement('div'); t.className = 'tag'; tags.appendChild(t); }
    const ins = D.prod(S.world, k).in, wd = W();
    t.style.display = '';
    t.innerHTML = ins.map((p, j) => `<img src="./icons/${D.prod(S.world, p).icon}.png" alt=""><span>${s.recIn[k - 6][j]}</span>`).join('<span>+</span>');
    const m = INMAT(k), at = toScreen(new THREE.Vector3(m.x, 0.9, m.z));
    t.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
  }
}

// ---------- party orders, breakdowns, thieves and golden items ----------
let party = null, partyT = 120, brkT = 80, broken = {}, smoke = [], mechanic = null, thieves = [], thiefT = 60, golds = [];
const goldMat = new THREE.MeshStandardMaterial({ color: 0xffcf33, metalness: 0.7, roughness: 0.25, emissive: 0x6b4a00 });
const smokeGeo = new THREE.SphereGeometry(0.18, 10, 8);
function resetEvents() {
  party = null; partyT = rnd(100, 160); brkT = rnd(60, 100); broken = {}; smoke = []; mechanic = null; thieves = []; thiefT = rnd(45, 80); golds = []; kitchenTags = [];
  if (sw().mech) addMechanic();
}
function addMechanic() {
  const wd = W(), o = inst(wd.mechanic[0], wd.mechanic[1], 0.8);
  mechanic = { o: add(o, 0.6, 0, 3.6), a: animated(o), stack: [], h: o.userData.h, target: -1, fix: 0, home: { x: 0.6, z: 3.6 } };
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, 0.12, 14), new THREE.MeshLambertMaterial({ color: 0xffc83d }));
  cap.position.y = o.userData.h + 0.02; o.add(cap);
}
function startParty() {
  const s = sw(), built = builtLines().filter(p => p < 6);
  if (!built.length) return;
  const ps = built.length >= 2 ? [...built].sort(() => Math.random() - 0.5).slice(0, 2) : [built[0]];
  const wd = W(), o = inst(wd.customerKit, pick(wd.customers), 0.9);
  add(o, QX, 0, 8, Math.PI);
  const balloon = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), new THREE.MeshLambertMaterial({ color: pick([0xff6fb5, 0x3cc8ff, 0xffd23f, 0x7c5cff]) }));
  balloon.position.set(0.25, o.userData.h + 0.75, 0); o.add(balloon);
  const string = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.6, 4), new THREE.MeshBasicMaterial({ color: 0x3a2340 }));
  string.position.set(0.2, o.userData.h + 0.3, 0); o.add(string);
  const c = { o, a: animated(o), wants: ps.map(p => ({ p, qty: 6 + Math.floor(Math.random() * 5), got: 0 })), party: true, state: 'queue', tick: 0, stack: [], h: o.userData.h, patience: 150 };
  makeTag(c); c.tag.classList.add('party');
  customers.unshift(c); party = c;
  play('world'); const cc = centre(); floatText(cc.x, cc.y - 60, 'Party order!', true);
}
function updateEvents(dt) {
  const s = sw(), w = S.world;
  // party orders
  if (s.sold >= 40 && !party) { partyT -= dt; if (partyT <= 0) { startParty(); partyT = rnd(150, 240); } }
  if (party && (party.state === 'leave' || !customers.includes(party))) party = null;
  const pb = $('party');
  if (party) {
    const left = Math.max(0, Math.ceil(party.patience)), mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0');
    pb.innerHTML = `Party order! ${party.wants.map(x => `${x.qty - x.got} <img src="./icons/${D.prod(w, x.p).icon}.png" alt="">`).join(' + ')} · ${mm}:${ss}`;
    pb.classList.add('on');
  } else pb.classList.remove('on');
  // breakdowns
  if (s.sold >= 20) {
    brkT -= dt;
    if (brkT <= 0) {
      brkT = rnd(70, 120);
      const ok = builtLines().filter(i => i < 6 && !broken[i] && !D.prod(w, i).wild);
      if (ok.length) { const i = pick(ok); broken[i] = { fix: 0, puff: 0, tag: null }; play('clink', { rate: 0.6 }); }
    }
  }
  for (const k in broken) {
    const i = +k, b = broken[i], m = machines[i];
    b.puff -= dt;
    if (b.puff <= 0) { b.puff = 0.25; const p = new THREE.Mesh(smokeGeo, new THREE.MeshLambertMaterial({ color: 0x9a94a6, transparent: true, opacity: 0.8 })); p.position.set(SLOTS[i][0] + rnd(-0.2, 0.2), (m.src.userData.h || 1.2) * 0.8, SLOTS[i][1]); root.add(p); smoke.push({ m: p, t: 0 }); }
    m.src.rotation.z = Math.sin(gameT * 30) * 0.03;
    const near = dist2(player.o.position, SLOTS[i][0], SLOTS[i][1]) < 2.4 || (mechanic && mechanic.target === i && dist2(mechanic.o.position, SLOTS[i][0], SLOTS[i][1]) < 2.4);
    if (near) b.fix += dt / (mechanic && mechanic.target === i ? 2 : 1.3);
    if (!b.tag) { b.tag = document.createElement('div'); b.tag.className = 'tag sad'; tags.appendChild(b.tag); }
    b.tag.innerHTML = `<span>${b.fix > 0 ? `Fixing ${Math.round(b.fix * 100)}%` : 'Fix me!'}</span>`;
    const at = toScreen(new THREE.Vector3(SLOTS[i][0], (m.src.userData.h || 1.2) + 1.1, SLOTS[i][1])), r = view.getBoundingClientRect();
    b.tag.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
    if (b.fix >= 1) {
      b.tag.remove(); delete broken[i]; m.src.rotation.z = 0; m.bounce = 1; s.fixed = (s.fixed || 0) + 1;
      const a2 = toScreen(new THREE.Vector3(SLOTS[i][0], 1.2, SLOTS[i][1])); confetti(a2.x, a2.y, 16); floatText(a2.x, a2.y - 20, 'Fixed!', true); play('boost');
      if (mechanic && mechanic.target === i) mechanic.target = -1;
      refreshPads();
    }
  }
  for (let k = smoke.length - 1; k >= 0; k--) { const p = smoke[k]; p.t += dt; p.m.position.y += dt * 0.8; p.m.scale.setScalar(1 + p.t * 1.5); p.m.material.opacity = Math.max(0, 0.8 - p.t * 0.6); if (p.t > 1.3) { root.remove(p.m); smoke.splice(k, 1); } }
  // the mechanic walks to whatever is broken
  if (mechanic) {
    if (mechanic.a) mechanic.a.mixer.update(dt);
    if (mechanic.target < 0) { const b = Object.keys(broken).map(Number)[0]; if (b !== undefined) mechanic.target = b; }
    if (mechanic.target >= 0 && broken[mechanic.target]) walkTo(mechanic, SLOTS[mechanic.target][0] + 0.9, SLOTS[mechanic.target][1] + 0.9, 2.6, dt);
    else { mechanic.target = -1; walkTo(mechanic, mechanic.home.x, mechanic.home.z, 2.6, dt); }
  }
  // thieves
  const stockTotal = s.stock.reduce((a, b) => a + b, 0);
  if (!['space', 'farm', 'pirate', 'ghost', 'fort', 'hex'].includes(W().id) && s.sold >= 15 && stockTotal >= 2 && thieves.length < MAX_THIEVES) {
    thiefT -= dt;
    if (thiefT <= 0) {
      const n = s.sold >= 80 && Math.random() < 0.35 ? 2 + (s.sold >= 200 && Math.random() < 0.4 ? 1 : 0) : 1;
      for (let k = 0; k < n && thieves.length < MAX_THIEVES; k++) spawnThief(k);
      if (n > 1) { const c = centre(); floatText(c.x, c.y - 60, `${n} thieves!`, true); }
      thiefT = rnd(35, 70);
    }
  }
  for (const t of [...thieves]) updateThief(t, dt);
  // golden items
  for (let k = golds.length - 1; k >= 0; k--) {
    const g = golds[k]; g.t += dt;
    g.o.rotation.y += dt * 2.5; g.o.position.y = 0.35 + Math.sin(g.t * 4) * 0.1;
    if (g.t > 22) g.o.visible = Math.floor(g.t * 6) % 2 === 0;
    if (g.t > 25) { root.remove(g.o); golds.splice(k, 1); continue; }
    if (dist2(player.o.position, g.o.position.x, g.o.position.z) < 0.7) {
      const v = Math.round(D.prod(w, g.p).price * D.GOLD_MULT * D.PRICE_UP[s.price]);
      s.coins += v; s.golds++;
      const at = toScreen(g.o.position); flyCoins(at.x, at.y, 10); confetti(at.x, at.y, 20); floatText(at.x, at.y - 20, 'Gold! +' + D.fmt(v), true); play('gift');
      root.remove(g.o); golds.splice(k, 1); refreshPads();
    }
  }
  updateKitchenTags();
}
function spawnGold(i) {
  const l = D.prod(S.world, i), o = inst(l.item[0], l.item[1], 0.55);
  o.traverse(m => { if (m.isMesh) m.material = goldMat; });
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.3, depthWrite: false }));
  glow.position.y = 0.15; o.add(glow);
  const [x, z] = SLOTS[i]; o.position.set(x + 0.9, 0.35, z + 1.0);
  root.add(o); golds.push({ o, p: i, t: 0 });
  play('gift', { rate: 1.3 });
}
const MAX_THIEVES = 3;
const THIEF_SPOTS = [[2.6, -0.8], [3.4, -0.8], [5.7, -1.7]];
const thiefHome = () => W().id !== 'snack' ? { x: QX + 1.3, z: 12 } : { x: 7.2, z: 7.5 };
function spawnThief(k = 0, from = null) {
  const wd = W(), o = inst(wd.thief[0], wd.thief[1], 0.75), home = from || thiefHome();
  add(o, home.x + k * 0.6, 0, home.z - 1 + k * 0.4, Math.PI);
  const mask = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.08, 0.05), new THREE.MeshBasicMaterial({ color: 0x1a1020 }));
  mask.position.set(0, o.userData.h * 0.78, 0.2); o.add(mask);
  const used = thieves.map(t => t.spot), spot = THIEF_SPOTS.findIndex((_, i) => !used.includes(i));
  const thief = { o, a: animated(o), stack: [], h: o.userData.h, state: 'in', tick: 0, spot: Math.max(0, spot), home: from, tag: document.createElement('div') };
  thief.tag.className = 'tag sad'; thief.tag.innerHTML = '<span>Thief! Catch them!</span>'; tags.appendChild(thief.tag);
  thieves.push(thief);
  return thief;
  play('clink', { rate: 0.7 });
}
function updateThief(t, dt) {
  const s = sw();
  if (t.a) t.a.mixer.update(dt);
  const go = hasField() ? walkVia : walkTo;
  if (t.state === 'in') { const [sx, sz] = THIEF_SPOTS[t.spot]; if (go(t, sx, sz, 2.1, dt)) t.state = 'steal'; }
  else if (t.state === 'steal') {
    t.tick -= dt;
    if (t.tick <= 0) {
      t.tick = 0.55;
      let best = -1, bc = 0; s.stock.forEach((n, p) => { if (n > bc) { bc = n; best = p; } });
      if (best >= 0 && t.stack.length < 4) { s.stock[best]--; syncCounter(best); const c0 = counterSpot(best, s.stock[best]); fly(best, new THREE.Vector3(c0.x, c0.y, c0.z), () => stackTop(t), 0.25, 'steal', () => t.stack.push(best)); play('clink', { gap: 100 }); }
      else t.state = 'run';
    }
  } else if (t.state === 'run' || t.state === 'caught') {
    const home = t.home || thiefHome(), there = go(t, home.x, home.z, t.state === 'caught' ? 3.2 : 2.3, dt);
    if (there) { root.remove(t.o); t.tag.remove(); for (const v of t.vis || []) freeItem(v.p, v.o); thieves.splice(thieves.indexOf(t), 1); return; }
  }
  placeStack(t);
  const at = toScreen(new THREE.Vector3(t.o.position.x, (t.h || 0.8) + 0.4, t.o.position.z)), r = view.getBoundingClientRect();
  t.tag.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
  if (t.state !== 'caught' && dist2(player.o.position, t.o.position.x, t.o.position.z) < 1.4) {
    // caught: everything goes back on the counter
    for (const p of t.stack) { s.stock[p]++; syncCounter(p); }
    const n = t.stack.length; t.stack = []; t.state = 'caught'; s.caught++;
    const v = 10 + 5 * n; s.coins += v;
    t.tag.className = 'tag happy'; t.tag.innerHTML = `<span>Caught! +${v}</span>`;
    const a2 = toScreen(t.o.position); confetti(a2.x, a2.y, 20); flyCoins(a2.x, a2.y, 4); play('gift'); refreshPads();
  }
}

// ---------- Space Mine: the alien field, your shield, laser troopers and laser cannons ----------
const isSpace = () => W().id === 'space';
const FIELD = { x0: 6.3, x1: 14.6, z0: -6.4, z1: 6.4 };
const NESTS = [[10.9, -4.0], [12.9, 0.9], [10.5, 4.7]];
const CANNON_AT = [[8.4, -2.1], [8.4, 3.9], [11.5, -0.6]];
const GATE = { x: 6.3, z0: 0.6, z1: 3.4, cz: 2.0 };
const RAID_TO = { x: 5.8, z: -1.35 };
let aliens = [], gjelly = [], cannons = [], beams = [], shieldObj = null, alienT = 1.5, raidT = 70;
const jellyMat = new THREE.MeshStandardMaterial({ color: 0x63de58, roughness: 0.2, metalness: 0, emissive: 0x1d6012 });
const shineMat = new THREE.MeshBasicMaterial({ color: 0xeaffdc });
const beamMat = new THREE.MeshBasicMaterial({ color: 0x6ff3ff, transparent: true, opacity: 0.9, depthWrite: false });
const beamGeo = new THREE.CylinderGeometry(0.035, 0.035, 1, 6, 1, true);
// a blob of royal jelly, made here because no kit has one
function procModel(name, size) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const b = new THREE.Mesh(new THREE.SphereGeometry(0.5, 18, 12), jellyMat); b.scale.set(1, 0.62, 1); b.position.y = 0.31; b.castShadow = true; inner.add(b);
  const t = new THREE.Mesh(new THREE.SphereGeometry(0.28, 14, 10), jellyMat); t.position.y = 0.62; inner.add(t);
  const sh = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), shineMat); sh.position.set(-0.2, 0.5, 0.3); inner.add(sh);
  inner.scale.setScalar(size); g.userData = { h: 0.86 * size, anims: [] };
  return g;
}
function itemModel(l, size) {
  const o = l.item[0] === 'proc' ? (l.item[1] === 'battery' ? procBattery(size) : procModel(l.item[1], size)) : inst(l.item[0], l.item[1], size);
  if (l.tint) o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.color.set(l.tint); } }); // plain white models, like the bricks
  return o;
}
function inField(x, z) { return x >= FIELD.x0 && x <= FIELD.x1 && z >= FIELD.z0 && z <= FIELD.z1; }
function beam(a, b, color) {
  const m = new THREE.Mesh(beamGeo, color ? new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, depthWrite: false }) : beamMat);
  const d = b.clone().sub(a), len = d.length();
  m.position.copy(a).add(b).multiplyScalar(0.5); m.scale.set(1, len, 1);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  root.add(m); beams.push({ m, t: 0 });
}
function buildSpace() {
  aliens = []; gjelly = []; cannons = []; beams = []; alienT = 1.2; raidT = rnd(60, 90);
  const wd = W();
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.x1 - FIELD.x0, FIELD.z1 - FIELD.z0), new THREE.MeshLambertMaterial({ color: new THREE.Color(wd.ground).multiplyScalar(0.8) }));
  fg.rotation.x = -Math.PI / 2; fg.position.set((FIELD.x0 + FIELD.x1) / 2, 0.003, (FIELD.z0 + FIELD.z1) / 2); fg.receiveShadow = true; root.add(fg);
  NESTS.forEach(([x, z], k) => add(inst('space', 'craterLarge', 2.0), x, 0.01, z, k));
  [[13.9, -5.6], [14.0, 5.7], [7.3, 5.8], [13.6, 3.2]].forEach(([x, z], k) => add(inst('space', k % 2 ? 'rock_largeA' : 'rock_largeB', rnd(0.8, 1.2)), x, 0, z, k * 2));
  // the force-field fence with a gate in it
  const ff = new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.35, depthWrite: false, side: THREE.DoubleSide });
  const post = new THREE.MeshLambertMaterial({ color: 0xdfe6ff });
  for (const [z0, z1] of [[FIELD.z0 + 1.2, GATE.z0], [GATE.z1, FIELD.z1 - 1.0]]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(z1 - z0, 0.7), ff); wall.rotation.y = Math.PI / 2; wall.position.set(GATE.x, 0.42, (z0 + z1) / 2); root.add(wall);
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / Math.max(1, Math.round((z1 - z0) / 1.6))) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.9, 8), post); p.position.set(GATE.x, 0.45, z); p.castShadow = true; root.add(p); }
  }
  for (const z of [GATE.z0, GATE.z1]) { // the gate: two tall glowing posts
    const p2 = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.14, 1.5, 10), post); p2.position.set(GATE.x, 0.75, z); p2.castShadow = true; root.add(p2);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.17, 12, 8), new THREE.MeshBasicMaterial({ color: 0x6fd3ff })); lamp.position.set(GATE.x, 1.6, z); root.add(lamp);
  }
  buildCannons();
  shieldObj = new THREE.Group();
  const sph = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.12, depthWrite: false }));
  sph.position.y = 0.35; shieldObj.add(sph);
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0x6fd3ff, transparent: true, opacity: 0.6, depthWrite: false }));
  ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; shieldObj.add(ring);
  shieldObj.userData = { sph, ring, glow: 0 }; root.add(shieldObj);
}
function buildCannons() {
  for (const c of cannons) root.remove(c.g);
  cannons = [];
  const s = sw();
  CANNON_AT.forEach(([x, z], k) => {
    const lvl = s.cannons[k]; if (!lvl) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.62, 0.14, 20), new THREE.MeshLambertMaterial({ color: 0x8f86a8 })); base.position.y = 0.07; base.receiveShadow = true; g.add(base);
    const head = inst('space', lvl > 1 ? 'turret_double' : 'turret_single', 0.95); head.position.y = 0.14; g.add(head);
    const range = new THREE.Mesh(new THREE.RingGeometry(D.CANNON_RANGE - 0.06, D.CANNON_RANGE, 48), new THREE.MeshBasicMaterial({ color: 0xff6fb5, transparent: true, opacity: 0.16, depthWrite: false }));
    range.rotation.x = -Math.PI / 2; range.position.y = 0.02; g.add(range);
    cannons.push({ g, head, k, t: rnd(0, 1), x, z, reveal: 0 });
  });
}
function spawnAlien(big, raid) {
  const [nx, nz] = pick(NESTS);
  const o = inst('space', 'alien', big ? 1.15 : 0.82);
  add(o, nx + rnd(-0.4, 0.4), -0.6, nz + rnd(-0.4, 0.4), rnd(0, 6));
  const hp = big ? D.ALIEN.bigHp : D.ALIEN.hp;
  const a = { o, hp, max: hp, big, state: 'rise', t: 0, tx: nx, tz: nz, wait: 0, hit: 0, raid: !!raid, eat: 0, h: o.userData.h, stack: [] };
  if (big) { const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.15, 5, 1, true), new THREE.MeshLambertMaterial({ color: 0xffd23f, side: THREE.DoubleSide })); crown.position.y = o.userData.h + 0.05; o.add(crown); }
  aliens.push(a);
  return a;
}
function dropJelly(x, z) {
  const o = getItem(0); o.position.set(x + rnd(-0.3, 0.3), 0.05, z + rnd(-0.3, 0.3));
  gjelly.push({ o, t: 0 });
  if (gjelly.length > 24) { const g = gjelly.shift(); freeItem(0, g.o); }
}
// someone or something zapped an alien: count it and hand out its jelly
function killAlien(a, by, who) {
  const s = sw(), k = aliens.indexOf(a); if (k < 0) return;
  aliens.splice(k, 1); s.zapped++;
  const pos = a.o.position.clone(); root.remove(a.o);
  const at = toScreen(pos.clone().setY(0.5)); confetti(at.x, at.y, a.big ? 24 : 12);
  play('pop', { gap: 40, rate: a.big ? 0.6 : 0.8 });
  if (a.raid) { s.raids++; floatText(at.x, at.y - 30, 'Raid stopped!', true); play('gift'); }
  const n = a.big ? 3 : 1;
  for (let j = 0; j < n; j++) {
    const from = pos.clone().setY(0.5);
    if (by === 'player' && player.stack.length + player.incoming < D.BAG[s.bag]) {
      player.incoming++;
      fly(0, from, () => stackTop(player), 0.3, 'stack', () => { player.incoming--; player.stack.push(0); });
    } else if (by === 'cannon' && s.tray[0] < D.trayCap(s.mach[0])) {
      const tr = TRAY(0); s.tray[0]++; // counted now so it can't overfill
      fly(0, from, () => new THREE.Vector3(tr.x, 0.2, tr.z), 0.9, 'tray', () => syncTray(0));
    } else dropJelly(pos.x, pos.z);
  }
  refreshPads();
}
function nearestAlien(x, z, maxD, filter) {
  let best = null, bd = maxD * maxD;
  for (const a of aliens) { if (a.state === 'rise' || (filter && !filter(a))) continue; const d = (a.o.position.x - x) ** 2 + (a.o.position.z - z) ** 2; if (d < bd) { bd = d; best = a; } }
  return best;
}
// walk somewhere, going through the gate when crossing the fence
function walkVia(car, x, z, sp, dt) {
  const p = car.o.position, inA = p.x > GATE.x - 0.05, inB = x > GATE.x - 0.05;
  if (inA !== inB) {
    // line up with the gate on this side, then walk straight through it
    const inGap = p.z > GATE.z0 + 0.3 && p.z < GATE.z1 - 0.3 && Math.abs(p.x - GATE.x) < 0.6;
    if (!inGap) walkTo(car, GATE.x + (inA ? 0.5 : -0.5), GATE.cz, sp, dt);
    else walkTo(car, GATE.x + (inB ? 0.6 : -0.6), Math.min(GATE.z1 - 0.4, Math.max(GATE.z0 + 0.4, p.z)), sp, dt);
    return false;
  }
  return walkTo(car, x, z, sp, dt);
}
function updateSpace(dt) {
  const s = sw(), lvl = Math.max(1, s.mach[0]);
  // more aliens creep out of the craters
  alienT -= dt;
  if (alienT <= 0) {
    alienT = D.alienEvery(lvl) * rnd(0.8, 1.2);
    if (aliens.length < D.maxAliens(lvl)) spawnAlien(s.zapped >= 20 && Math.random() < 0.12);
  }
  // now and then one goes for the counter
  const stockTotal = s.stock.reduce((a, b) => a + b, 0);
  if (s.sold >= 20 && !aliens.some(a => a.raid) && stockTotal >= 3) {
    raidT -= dt;
    if (raidT <= 0) {
      raidT = rnd(70, 120);
      const a = spawnAlien(true, true);
      const c = centre(); floatText(c.x, c.y - 60, 'Alien raid!', true); play('clink', { rate: 0.6 });
    }
  }
  // your shield
  const sh = D.SHIELD[s.shield], pp = player.o.position, su = shieldObj.userData;
  shieldObj.position.set(pp.x, 0, pp.z); shieldObj.scale.setScalar(sh.r);
  su.glow = Math.max(0, su.glow - dt * 3);
  su.sph.material.opacity = 0.1 + su.glow * 0.18 + Math.sin(gameT * 4) * 0.02;
  su.ring.material.opacity = 0.45 + su.glow * 0.4;
  // the aliens themselves
  for (let k = aliens.length - 1; k >= 0; k--) {
    const a = aliens[k], o = a.o; a.t += dt;
    if (a.state === 'rise') { o.position.y = -0.6 + Math.min(1, a.t / 0.7) * 0.6; if (a.t >= 0.7) { a.state = a.raid ? 'raid' : 'wander'; o.position.y = 0; } continue; }
    const sp = (a.big ? 0.55 : D.ALIEN.speed) * (a.raid ? 1.6 : 1);
    if (a.state === 'wander') {
      a.wait -= dt;
      if (a.wait <= 0) {
        const there = walkTo(a, a.tx, a.tz, sp, dt);
        if (there) { a.wait = rnd(0.5, 2.5); a.tx = rnd(FIELD.x0 + 0.9, FIELD.x1 - 0.5); a.tz = rnd(FIELD.z0 + 0.6, FIELD.z1 - 0.6); }
      }
    } else if (a.state === 'raid') {
      if (o.position.x > GATE.x - 0.2) walkTo(a, GATE.x - 0.6, GATE.cz, sp, dt);
      else if (walkTo(a, RAID_TO.x, RAID_TO.z, sp, dt)) { a.state = 'eat'; a.eat = 0.6; }
    } else if (a.state === 'eat') {
      faceTo(o, -1, 0, dt, 6);
      a.eat -= dt;
      if (a.eat <= 0) {
        a.eat = 0.9;
        let best = -1, bc = 0; s.stock.forEach((n, p) => { if (n > bc) { bc = n; best = p; } });
        if (best >= 0) { s.stock[best]--; syncCounter(best); const c0 = counterSpot(best, s.stock[best]); fly(best, new THREE.Vector3(c0.x, c0.y, c0.z), () => o.position.clone().setY(a.h * 0.7), 0.3, 'eaten', null); play('clink', { gap: 120, rate: 1.4 }); }
        else { a.state = 'home'; }
      }
    } else if (a.state === 'home') {
      if (o.position.x < GATE.x + 0.4) walkTo(a, GATE.x + 0.8, GATE.cz, sp, dt);
      else { a.state = 'wander'; a.raid = false; a.wait = 0; }
    }
    // a happy little hop
    if (a.state !== 'eat') o.position.y = Math.abs(Math.sin(a.t * 6)) * 0.12;
    // zapped by your shield
    const d = Math.hypot(pp.x - o.position.x, pp.z - o.position.z);
    if (d < sh.r + (a.big ? 0.35 : 0.2)) {
      a.hp -= sh.dps * dt; a.hit = 0.15; su.glow = 1;
      if (d > 0.01) { o.position.x -= (pp.x - o.position.x) / d * 0.6 * dt; o.position.z -= (pp.z - o.position.z) / d * 0.6 * dt; }
      play('zap', { gap: 260, vol: 0.35, rate: rnd(1.1, 1.3) });
      if (a.hp <= 0) { killAlien(a, 'player'); continue; }
    }
    a.hit = Math.max(0, a.hit - dt);
    o.scale.setScalar(a.hit > 0 ? 1 + Math.sin(gameT * 50) * 0.1 : 1);
  }
  // jelly on the ground: walk over it to pick it up
  for (let k = gjelly.length - 1; k >= 0; k--) {
    const g = gjelly[k]; g.t += dt;
    g.o.position.y = 0.05 + Math.abs(Math.sin(g.t * 3)) * 0.06; g.o.rotation.y += dt;
    if (dist2(pp, g.o.position.x, g.o.position.z) < 0.6 && player.stack.length + player.incoming < D.BAG[s.bag]) {
      gjelly.splice(k, 1); const from = g.o.position.clone(); freeItem(0, g.o);
      player.incoming++; fly(0, from, () => stackTop(player), 0.22, 'stack', () => { player.incoming--; player.stack.push(0); });
      play('pop', { gap: 50, rate: 1 + player.stack.length * 0.05 });
    }
  }
  // laser cannons
  for (const c of cannons) {
    const lv = s.cannons[c.k]; c.t -= dt;
    if (c.reveal < 1) { c.reveal = Math.min(1, c.reveal + dt * 1.6); c.head.scale.setScalar(easeBack(c.reveal)); }
    const a = nearestAlien(c.x, c.z, D.CANNON_RANGE);
    if (!a) continue;
    const want = Math.atan2(a.o.position.x - c.x, a.o.position.z - c.z) + Math.PI;
    let dr = want - c.head.rotation.y; dr = Math.atan2(Math.sin(dr), Math.cos(dr)); c.head.rotation.y += dr * Math.min(1, dt * 10);
    if (c.t <= 0) {
      c.t = D.CANNON_RATE[lv];
      beam(new THREE.Vector3(c.x, 0.5, c.z), a.o.position.clone().setY(a.h * 0.5), 0xff6fb5);
      a.hp -= D.CANNON_DMG; a.hit = 0.15;
      if (dist2(pp, c.x, c.z) < 64) play('zap', { gap: 120, vol: 0.3, rate: 1.5 });
      if (a.hp <= 0) killAlien(a, 'cannon');
    }
  }
  for (let k = beams.length - 1; k >= 0; k--) { const b = beams[k]; b.t += dt; b.m.material.opacity = Math.max(0, 0.9 - b.t * 7); if (b.t > 0.14) { root.remove(b.m); beams.splice(k, 1); } }
}
// a laser trooper: zaps aliens, picks up their jelly and takes it to the counter
function updateTrooper(wk, dt, cap, idx) {
  const s = sw(), p = wk.o.position, T2 = D.TROOPER;
  wk.cool = (wk.cool || 0) - dt;
  if (wk.state === 'toCounter') {
    const dp = CT[s.counter2 ? wk.ci || 0 : 0].drop;
    if (walkVia(wk, dp.x - 0.35, dp.z + 0.55, 2.6, dt)) { serveActions(wk, dt, cap, false); if (!wk.stack.length) { wk.state = 'hunt'; wk.ci = pickCi(0, wk.ci); } }
    return;
  }
  wk.state = 'hunt';
  if (wk.stack.length + wk.incoming >= cap) { wk.state = 'toCounter'; return; }
  // jelly lying about
  let gj = null, gd = 1e9; for (const g of gjelly) { const d = dist2(p, g.o.position.x, g.o.position.z); if (d < gd) { gd = d; gj = g; } }
  const raider = aliens.find(a => a.raid && a.state !== 'rise');
  const a = raider || nearestAlien(p.x, p.z, 30);
  if (gj && (gd < 4 || !a)) {
    if (walkVia(wk, gj.o.position.x, gj.o.position.z, 2.6, dt) || gd < 0.25) {
      gjelly.splice(gjelly.indexOf(gj), 1); const from = gj.o.position.clone(); freeItem(0, gj.o);
      wk.incoming++; fly(0, from, () => stackTop(wk), 0.22, 'stack', () => { wk.incoming--; wk.stack.push(0); });
    }
    return;
  }
  if (a) {
    const ap = a.o.position, d = Math.hypot(ap.x - p.x, ap.z - p.z);
    if (d > T2.range) { walkVia(wk, ap.x, ap.z, 2.6, dt); return; }
    faceTo(wk.o, ap.x - p.x, ap.z - p.z, dt, 12); moveAnim(wk, false, dt);
    if (wk.cool <= 0) {
      wk.cool = T2.rate;
      beam(new THREE.Vector3(p.x, (wk.h || 0.8) * 0.55, p.z).addScaledVector(new THREE.Vector3(ap.x - p.x, 0, ap.z - p.z).normalize(), 0.35), ap.clone().setY(a.h * 0.5));
      a.hp -= T2.dmg; a.hit = 0.15;
      if (dist2(player.o.position, p.x, p.z) < 49) play('zap', { gap: 120, vol: 0.3, rate: 1.7 });
      if (a.hp <= 0) killAlien(a, 'trooper');
    }
    return;
  }
  if (wk.stack.length) { wk.state = 'toCounter'; return; }
  walkVia(wk, GATE.x + 1.2, GATE.cz - 1 + (idx % 4) * 0.6, 2.2, dt);
}

// ---------- Survival Camp: the forest, chopping, woodcutter huts and the campfire at night ----------
const isCamp = () => W().id === 'camp';
const hasField = () => W().id !== 'snack';
const TREES_AT = [[9.4, -5.3], [11.9, -4.9], [13.7, -3.2], [10.9, -2.0], [13.2, -0.4], [9.9, 0.9], [12.4, 2.2], [9.2, 4.1], [11.5, 5.0], [13.8, 4.6], [7.6, 5.6]];
const HUT_AT = [[8.3, 2.3], [12.0, -1.1], [10.8, 3.5]];
const FIRE = { x: 7.9, z: -2.5 };
let trees = [], huts = [], fireObj = null, night = { t: 0, on: false, lit: true, fade: 0 }, fireTag = null;
function buildCamp() {
  trees = []; huts = []; night = { t: rnd(40, 70), on: false, lit: true, fade: 0 }; fireTag = null; fireObj = null;
  const farm = isFarm();
  const wd = W();
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.x1 - FIELD.x0, FIELD.z1 - FIELD.z0), new THREE.MeshLambertMaterial({ color: new THREE.Color(wd.ground).multiplyScalar(0.86) }));
  fg.rotation.x = -Math.PI / 2; fg.position.set((FIELD.x0 + FIELD.x1) / 2, 0.003, (FIELD.z0 + FIELD.z1) / 2); fg.receiveShadow = true; root.add(fg);
  // a wooden fence with a gate in it
  for (let z = FIELD.z0 + 0.5; z < FIELD.z1 - 0.4; z += 1) if (z + 0.5 < GATE.z0 || z - 0.5 > GATE.z1) add(inst('camp', 'fence', 1), GATE.x, 0, z, Math.PI / 2);
  add(inst('camp', 'fence-doorway', GATE.z1 - GATE.z0 - 0.4), GATE.x, 0, GATE.cz, Math.PI / 2);
  for (let k = 0; k < 10; k++) add(inst('camp', 'grass-large', 0.45), rnd(FIELD.x0 + 0.6, FIELD.x1), 0, rnd(FIELD.z0, FIELD.z1), rnd(0, 6));
  TREES_AT.forEach(([x, z], k) => {
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const o = inst('camp', !farm && k % 3 === 1 ? 'tree-autumn' : 'tree', farm ? 2.0 : rnd(1.7, 2.1)); o.rotation.y = rnd(0, 6); g.add(o);
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.22, 10), new THREE.MeshLambertMaterial({ color: 0x9a6a3e })); stump.position.y = 0.11; stump.visible = false; g.add(stump);
    const apples = [];
    if (farm) for (let a = 0; a < D.TREE_FRUIT; a++) { const ap = inst('food', 'apple', 0.3), ang = a * Math.PI / 2 + 0.4; ap.position.set(Math.cos(ang) * 0.5, (o.userData.h || 2) * (0.5 + (a % 2) * 0.15), Math.sin(ang) * 0.5); g.add(ap); apples.push(ap); }
    trees.push({ g, o, stump, apples, x, z, logs: farm ? D.TREE_FRUIT : D.TREE_LOGS, down: 0, shake: 0, chop: 0, grow: 1 });
  });
  if (farm) { buildHuts(); return; }
  // the big campfire
  const fg2 = new THREE.Group(); fg2.position.set(FIRE.x, 0, FIRE.z); root.add(fg2);
  fg2.add(inst('camp', 'campfire-pit', 1.2));
  const flames = [];
  for (const [dx, dz, h, c] of [[0, 0, 0.9, 0xff8a2a], [0.12, 0.08, 0.6, 0xffc83d], [-0.12, -0.06, 0.55, 0xffd85c]]) { const f = new THREE.Mesh(new THREE.ConeGeometry(0.22, h, 10), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.92 })); f.position.set(dx, 0.25 + h / 2, dz); fg2.add(f); flames.push(f); }
  const light = new THREE.PointLight(0xff9a3a, 0, 9); light.position.y = 1.1; fg2.add(light);
  fireObj = { g: fg2, flames, light, burn: 0, feed: 0 };
  buildHuts();
}
function buildHuts() {
  for (const h of huts) root.remove(h.g);
  huts = [];
  const s = sw();
  HUT_AT.forEach(([x, z], k) => {
    const lvl = s.huts[k]; if (!lvl) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const tent = isPirate() ? inst('pirate', lvl > 1 ? 'structure-roof' : 'structure', 1.3) : isFarm() ? inst('camp', lvl > 1 ? 'structure-canvas' : 'structure', lvl > 1 ? 1.4 : 1.2) : inst('camp', lvl > 1 ? 'structure-canvas' : 'tent-canvas', lvl > 1 ? 1.4 : 1.1); g.add(tent);
    const axe = isPirate() ? inst('pirate', 'tool-shovel', 0.55) : inst('camp', isFarm() ? 'tool-hoe' : 'tool-axe', 0.5); axe.position.set(0.55, 0, 0.45); axe.rotation.z = 0.4; g.add(axe);
    huts.push({ g, axe, k, x, z, t: rnd(0, 1), reveal: 0, swing: 0 });
  });
}
function standingTree(x, z, maxD) {
  let best = null, bd = maxD * maxD;
  for (const t of trees) { if (t.logs <= 0) continue; const d = (t.x - x) ** 2 + (t.z - z) ** 2; if (d < bd) { bd = d; best = t; } }
  return best;
}
// one log comes off a tree; it falls over when its logs are gone
function chopLog(t) {
  const s = sw(); t.logs--; t.shake = 1; s.chopped++;
  if (t.dig) { t.down = D.digRespawn(Math.max(1, s.mach[0])); play('chop', { rate: 0.8 }); return new THREE.Vector3(t.x, 0.5, t.z); }
  if (isFarm()) { // apples come off one by one; the tree stays
    const ap = t.apples[t.logs]; let from = new THREE.Vector3(t.x, 1.4, t.z);
    if (ap) { ap.visible = false; from = ap.getWorldPosition(new THREE.Vector3()); }
    if (t.logs <= 0) t.down = D.treeRegrow(Math.max(1, s.mach[0]));
    return from;
  }
  if (t.logs <= 0) { t.down = D.treeRegrow(Math.max(1, s.mach[0])); t.grow = 0; play('chop', { rate: 0.7 }); }
  return new THREE.Vector3(t.x, 1.0, t.z);
}
function addToFire(car, isPlayer) {
  const s = sw();
  if (s.fuel > D.FIRE_MAX - 1 || dist2(car.o.position, FIRE.x, FIRE.z) > 1.6) return false;
  const idx = car.stack.lastIndexOf(0); if (idx < 0) return false;
  car.stack.splice(idx, 1); s.fuel = Math.min(D.FIRE_MAX, s.fuel + 1); s.fed++;
  fly(0, stackTop(car), () => new THREE.Vector3(FIRE.x, 0.3, FIRE.z), 0.25, 'fire', null);
  if (isPlayer) play('tap', { gap: 40, rate: 0.8 });
  return true;
}
function updateCamp(dt) {
  const s = sw(), pp = player.o.position;
  // trees: shaking, falling over and growing back
  for (const t of trees) {
    if (t.dig) { // a dug-up X comes back somewhere else on the beach
      if (t.logs <= 0) {
        t.down -= dt; t.o.visible = false; t.stump.visible = t.down > 3;
        if (t.down <= 0) { const [nx, nz] = digSpotPos(); t.x = nx; t.z = nz; t.g.position.set(nx, 0, nz); t.logs = 1; t.grow = 0.01; t.o.visible = true; }
      }
      if (t.grow < 1) { t.grow = Math.min(1, t.grow + dt * 1.5); t.o.scale.setScalar(Math.max(0.01, easeBack(t.grow))); }
      t.shake = Math.max(0, t.shake - dt * 4); t.o.rotation.y = Math.sin(gameT * 30) * 0.2 * t.shake;
      continue;
    }
    if (t.logs <= 0 && t.apples.length) { // fruit grows back on the same tree
      t.down -= dt;
      if (t.down <= 0) { t.logs = D.TREE_FRUIT; t.apples.forEach(a => { a.visible = true; a.scale.setScalar(0.01); }); t.grow = 0.01; }
    } else if (t.logs <= 0) {
      t.down -= dt;
      t.o.visible = t.down <= 0; t.stump.visible = t.down > 0;
      if (t.down <= 0) { t.logs = D.TREE_LOGS; t.grow = 0.01; }
    }
    if (t.apples.length) { if (t.grow < 1) { t.grow = Math.min(1, t.grow + dt * 1.5); t.apples.forEach(a => a.visible && a.scale.setScalar(Math.max(0.01, easeBack(t.grow)))); } }
    else
    if (t.grow < 1 && t.logs > 0) { t.grow = Math.min(1, t.grow + dt * 1.2); const e = easeBack(t.grow); t.o.scale.setScalar(Math.max(0.01, e)); }
    t.shake = Math.max(0, t.shake - dt * 4); t.o.rotation.z = Math.sin(gameT * 40) * 0.06 * t.shake;
  }
  // you chop the tree you stand next to
  if (!player.stack.length || player.stack.length + player.incoming < D.BAG[s.bag]) {
    const t = standingTree(pp.x, pp.z, 1.35);
    if (t && player.stack.length + player.incoming < D.BAG[s.bag]) {
      t.chop += dt / (isPirate() ? D.DIG[s.axe] : isFarm() ? D.PICK[s.axe] : D.AXE[s.axe]); t.shake = Math.max(t.shake, 0.4);
      if (t.chop >= 1) {
        t.chop = 0; const from = chopLog(t);
        player.incoming++; fly(0, from, () => stackTop(player), 0.3, 'stack', () => { player.incoming--; player.stack.push(0); });
        play(isFarm() ? 'pop' : 'chop', { gap: 90, rate: rnd(0.9, 1.15) });
      }
    }
  }
  if (isCamp()) updateFire(dt);
  updateHuts(dt);
}
function updateFire(dt) {
  const s = sw();
  // feeding the fire
  fireObj.feed -= dt;
  if (fireObj.feed <= 0 && addToFire(player, true)) fireObj.feed = 0.15;
  // the fire burns down, faster at night
  if (s.sold >= 3 || night.on) {
    fireObj.burn += dt;
    const per = night.on ? D.FIRE_BURN.night : D.FIRE_BURN.day;
    if (fireObj.burn >= per) { fireObj.burn = 0; s.fuel = Math.max(0, s.fuel - 1); }
  }
  const f = s.fuel / D.FIRE_MAX;
  fireObj.flames.forEach((fl, k) => { fl.visible = s.fuel > 0; fl.scale.set(0.6 + f * 0.6, (0.5 + f * 0.8) * (0.85 + Math.random() * 0.3), 0.6 + f * 0.6); });
  fireObj.light.intensity = s.fuel > 0 ? (2 + f * 6) * (night.on ? 1.6 : 0.6) + Math.random() * 0.6 : 0;
  // day and night
  if (s.sold >= 10) {
    night.t -= dt;
    if (night.t <= 0) {
      if (!night.on) { night.on = true; night.t = D.NIGHT_LEN; night.lit = s.fuel > 0; play('world', { rate: 0.7 }); const c = centre(); floatText(c.x, c.y - 60, 'Night time!', true); }
      else {
        night.on = false; night.t = D.DAY_LEN;
        if (night.lit) { s.nights++; const v = Math.round(40 * Math.pow(1.6, Math.min(12, s.nights))); s.coins += v; const c = centre(); floatText(c.x, c.y - 60, `Cosy night! +${D.fmt(v)}`, true); flyCoins(c.x, c.y, 8); play('gift'); refreshPads(); }
        else { const c = centre(); floatText(c.x, c.y - 60, 'Morning!', true); }
      }
    }
    if (night.on && s.fuel <= 0) night.lit = false;
  }
  night.fade = clamp(night.fade + (night.on ? dt : -dt) * 0.8, 0, 1);
  const hemi = scene.getObjectByName('hemi'), sun = scene.getObjectByName('sun');
  hemi.intensity = 1.6 - night.fade * 1.05; sun.intensity = 2.4 - night.fade * 2.0;
  hemi.color.setRGB(1 - night.fade * 0.45, 1 - night.fade * 0.35, 1);
  view.classList.toggle('night', night.fade > 0.5);
  const nb = $('rush');
  if (night.on) { nb.textContent = s.fuel > 0 ? `Night time! Campers pay more while the fire burns · ${Math.ceil(night.t)}s` : 'The fire is out! Put logs on it so campers come back'; nb.classList.add('on'); }
  // a tag over the fire
  if (!fireTag) { fireTag = document.createElement('div'); fireTag.className = 'tag'; tags.appendChild(fireTag); }
  const low = s.fuel <= 2;
  fireTag.className = 'tag' + (low ? ' sad' : '');
  fireTag.innerHTML = `<img src="./icons/campfire-pit.png" alt=""><span>${low ? (s.fuel ? 'Add logs!' : 'Fire is out!') : `${Math.ceil(s.fuel)}/${D.FIRE_MAX}`}</span>`;
  const at = toScreen(new THREE.Vector3(FIRE.x, 1.7, FIRE.z)), r = view.getBoundingClientRect();
  fireTag.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
}
// woodcutter huts (picker sheds on the farm) take from the nearest tree and send it to the pile
function updateHuts(dt) {
  const s = sw(), pp = player.o.position;
  for (const h of huts) {
    const lv = s.huts[h.k]; h.t -= dt;
    if (h.reveal < 1) { h.reveal = Math.min(1, h.reveal + dt * 1.6); h.g.scale.setScalar(Math.max(0.01, easeBack(h.reveal))); }
    h.swing = Math.max(0, h.swing - dt * 3); h.axe.rotation.z = 0.4 + Math.sin(h.swing * Math.PI) * 1.2;
    if (h.t > 0) continue;
    h.t = D.HUT_RATE[lv];
    const t = standingTree(h.x, h.z, 5);
    if (!t || s.tray[0] >= D.trayCap(s.mach[0])) continue;
    const from = chopLog(t); h.swing = 1; s.tray[0]++;
    const tr = TRAY(0); fly(0, from, () => new THREE.Vector3(tr.x, 0.2, tr.z), 1.0, 'tray', () => syncTray(0));
    if (dist2(pp, h.x, h.z) < 49) play(isFarm() ? 'pop' : 'chop', { gap: 150, vol: 0.5, rate: 1.2 });
  }
}
// customers only come at night if the campfire is burning
const campClosed = () => isCamp() && night.on && sw().fuel <= 0;
const campMult = () => isCamp() && night.on && sw().fuel > 0 ? D.NIGHT_MULT : 1;
// a lumberjack: chops trees, keeps the fire going and takes logs to the counter
function updateJack(wk, dt, cap, idx) {
  const s = sw(), p = wk.o.position;
  if (wk.state === 'toFire') {
    if (walkVia(wk, FIRE.x - 0.7, FIRE.z + 0.6, 2.6, dt)) { wk.tick -= dt; if (wk.tick <= 0) { wk.tick = 0.15; if (!addToFire(wk, false)) wk.state = wk.stack.length ? 'toCounter' : 'chop'; } }
    return;
  }
  if (wk.state === 'toCounter') {
    const dp = CT[s.counter2 ? wk.ci || 0 : 0].drop;
    if (walkVia(wk, dp.x - 0.35, dp.z + 0.55, 2.6, dt)) { serveActions(wk, dt, cap, false); if (!wk.stack.length) { wk.state = 'chop'; wk.ci = pickCi(0, wk.ci); } }
    return;
  }
  wk.state = 'chop';
  if (isCamp() && s.fuel <= 3 && wk.stack.includes(0)) { wk.state = 'toFire'; return; }
  if (wk.stack.length + wk.incoming >= cap) { wk.state = isCamp() && s.fuel <= 5 ? 'toFire' : 'toCounter'; return; }
  const t = (wk.tree && wk.tree.logs > 0) ? wk.tree : standingTree(p.x, p.z, 30);
  wk.tree = t;
  if (!t) { if (wk.stack.length) wk.state = 'toCounter'; else moveAnim(wk, false, dt); return; }
  const dx = p.x - t.x, dz = p.z - t.z, d = Math.hypot(dx, dz) || 1;
  if (d > 1.0) { walkVia(wk, t.x + dx / d * 0.85, t.z + dz / d * 0.85, 2.6, dt); return; }
  faceTo(wk.o, t.x - p.x, t.z - p.z, dt, 10); moveAnim(wk, false, dt);
  t.chop += dt / D.JACK_CHOP; t.shake = Math.max(t.shake, 0.4);
  if (t.chop >= 1) {
    t.chop = 0; const from = chopLog(t);
    wk.incoming++; fly(0, from, () => stackTop(wk), 0.3, 'stack', () => { wk.incoming--; wk.stack.push(0); });
    if (dist2(player.o.position, p.x, p.z) < 49) play(isFarm() ? 'pop' : 'chop', { gap: 150, vol: 0.5 });
  }
}

// a tag over the log pile or jelly tank: how full it is, and a nudge when it's full
let pileTag = null;
function updatePileTag() {
  const s = sw(), l = D.prod(S.world, 0);
  if (!l.wild || !slotOn(0)) { if (pileTag) pileTag.style.display = 'none'; return; }
  if (!pileTag || !pileTag.isConnected) { pileTag = document.createElement('div'); tags.appendChild(pileTag); }
  const cap = D.trayCap(s.mach[0]), full = s.tray[0] >= cap;
  pileTag.style.display = ''; pileTag.className = 'tag' + (full ? ' sad' : '');
  pileTag.innerHTML = `<img src="./icons/${l.icon}.png" alt=""><span>${full ? 'Full! Take to counter' : `${Math.min(s.tray[0], cap)}/${cap}`}</span>`;
  const tr = TRAY(0), at = toScreen(new THREE.Vector3(tr.x, 1.1, tr.z)), r = view.getBoundingClientRect();
  pileTag.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
}

// ---------- Fruit Farm: crows that eat the apples, and scarecrows ----------
const isFarm = () => W().id === 'farm';
const isRobot = () => W().id === 'robot';
const isForest = () => isCamp() || isFarm() || isPirate();
const SCARE_AT = [[8.3, -3.4], [11.3, 1.5], [8.4, 4.9]];
let crows = [], scarecrows = [], crowT = 10;
const crowMat = new THREE.MeshLambertMaterial({ color: 0x2b2633 }), beakMat = new THREE.MeshLambertMaterial({ color: 0xffa630 });
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffffff }), pupilMat = new THREE.MeshBasicMaterial({ color: 0x111111 });
function makeCrow() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), crowMat); body.scale.set(1, 0.85, 1.3); g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 12, 8), crowMat); head.position.set(0, 0.17, 0.22); g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.055, 0.17, 8), beakMat); beak.rotation.x = Math.PI / 2; beak.position.set(0, 0.15, 0.42); g.add(beak);
  for (const sx of [-1, 1]) {
    const e = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), eyeMat); e.position.set(sx * 0.075, 0.23, 0.32); g.add(e);
    const pu = new THREE.Mesh(new THREE.SphereGeometry(0.025, 6, 5), pupilMat); pu.position.set(sx * 0.08, 0.235, 0.365); g.add(pu);
  }
  const wings = [];
  for (const sx of [-1, 1]) { const w = new THREE.Group(); w.position.set(sx * 0.17, 0.06, 0); const m = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.03, 0.24), crowMat); m.position.x = sx * 0.18; w.add(m); g.add(w); wings.push(w); }
  const tail = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.03, 0.2), crowMat); tail.position.set(0, 0.03, -0.33); tail.rotation.x = -0.3; g.add(tail);
  g.userData.wings = wings;
  return g;
}
function makeScarecrow() {
  const g = new THREE.Group(), wood = new THREE.MeshLambertMaterial({ color: 0x9a6a3e });
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.07, 1.9, 8), wood); post.position.y = 0.95; post.castShadow = true; g.add(post);
  const arms = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.08, 0.08), wood); arms.position.y = 1.35; g.add(arms);
  const shirt = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.55, 0.3), new THREE.MeshLambertMaterial({ color: 0xe2574c })); shirt.position.y = 1.25; shirt.castShadow = true; g.add(shirt);
  for (const sx of [-1, 1]) { const straw = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.22, 6), new THREE.MeshLambertMaterial({ color: 0xf2cf5b })); straw.rotation.z = sx * Math.PI / 2; straw.position.set(sx * 0.72, 1.35, 0); g.add(straw); }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.22, 14, 10), new THREE.MeshLambertMaterial({ color: 0xf0d9a8 })); head.position.y = 1.75; g.add(head);
  for (const sx of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 5), pupilMat); e.position.set(sx * 0.08, 1.79, 0.2); g.add(e); }
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.04, 16), new THREE.MeshLambertMaterial({ color: 0xe8b84a })); brim.position.y = 1.9; g.add(brim);
  const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.3, 14), new THREE.MeshLambertMaterial({ color: 0xe8b84a })); hat.position.y = 2.06; g.add(hat);
  return g;
}
function buildFarm() {
  crows = []; crowT = 12; buildScarecrows();
}
function buildScarecrows() {
  for (const sc of scarecrows) root.remove(sc.g);
  scarecrows = [];
  SCARE_AT.forEach(([x, z], k) => {
    if (!sw().scare[k]) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const body = makeScarecrow(); g.add(body);
    const ring = new THREE.Mesh(new THREE.RingGeometry(D.SCARE_RANGE - 0.06, D.SCARE_RANGE, 48), new THREE.MeshBasicMaterial({ color: 0xe8b84a, transparent: true, opacity: 0.25, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.02; g.add(ring);
    scarecrows.push({ g, body, x, z, shake: 0, reveal: 0 });
  });
}
const scaredBy = (x, z) => scarecrows.find(sc => (sc.x - x) ** 2 + (sc.z - z) ** 2 < D.SCARE_RANGE ** 2);
function fruitTree(not) { const ok = trees.filter(t => t.logs > 0 && t !== not && !crows.some(c => c.tree === t && c.state !== 'away')); return ok.length ? pick(ok) : null; }
function spawnCrow() {
  const t = fruitTree(); if (!t) return;
  const o = makeCrow(); o.position.set(t.x + rnd(6, 9), 6, t.z + rnd(-4, 4)); root.add(o);
  crows.push({ o, tree: t, state: 'in', eat: 2.5, t: 0 });
  play('clink', { rate: 1.8, gap: 300, vol: 0.4 });
}
function shoo(c, byPlayer) {
  const s = sw(); c.state = 'away'; c.t = 0; s.shooed++;
  const at = toScreen(c.o.position);
  if (byPlayer) { s.coins += 2; floatText(at.x, at.y - 20, 'Shoo! +2'); } else floatText(at.x, at.y - 20, 'Shoo!');
  play('pop', { gap: 60, rate: 1.6 }); refreshPads();
}
function updateFarm(dt) {
  const s = sw(), pp = player.o.position;
  if (s.sold >= 8) {
    crowT -= dt;
    if (crowT <= 0) { crowT = D.crowEvery(s.sold) * rnd(0.8, 1.2); if (crows.length < D.MAX_CROWS) spawnCrow(); }
  }
  for (let k = crows.length - 1; k >= 0; k--) {
    const c = crows[k], o = c.o, w = o.userData.wings; c.t += dt;
    const flap = c.state === 'eat' ? Math.sin(c.t * 3) * 0.15 : Math.sin(c.t * 22) * 0.7;
    w[0].rotation.z = flap; w[1].rotation.z = -flap;
    if (c.state === 'in') {
      const tx = c.tree.x, ty = 2.05, tz = c.tree.z, d = Math.hypot(tx - o.position.x, ty - o.position.y, tz - o.position.z);
      faceTo(o, tx - o.position.x, tz - o.position.z, dt, 8);
      if (d < 0.15) { const sc = scaredBy(tx, tz); if (sc) { sc.shake = 1; shoo(c, false); } else { c.state = 'eat'; c.eat = 2.5; } }
      else { const st = Math.min(d, 3.2 * dt); o.position.x += (tx - o.position.x) / d * st; o.position.y += (ty - o.position.y) / d * st; o.position.z += (tz - o.position.z) / d * st; }
    } else if (c.state === 'eat') {
      o.position.y = 2.05 + Math.abs(Math.sin(c.t * 5)) * 0.05;
      c.eat -= dt;
      if (c.eat <= 0) {
        c.eat = 3;
        if (c.tree.logs > 0) { c.tree.logs--; c.tree.shake = 0.6; if (c.tree.apples[c.tree.logs]) c.tree.apples[c.tree.logs].visible = false; if (c.tree.logs <= 0) c.tree.down = D.treeRegrow(Math.max(1, s.mach[0])); play('pop', { gap: 200, rate: 0.6, vol: 0.4 }); }
        else { const t2 = fruitTree(c.tree); if (t2) { c.tree = t2; c.state = 'in'; } else { c.state = 'away'; c.t = 0; } }
      }
      const sc = scaredBy(c.tree.x, c.tree.z);
      if (sc) { sc.shake = 1; shoo(c, false); }
      else if (Math.hypot(pp.x - c.tree.x, pp.z - c.tree.z) < 1.8) shoo(c, true);
    } else {
      o.position.x += 4 * dt; o.position.y += 2.5 * dt; o.rotation.y = Math.PI / 2;
      if (c.t > 3) { root.remove(o); crows.splice(k, 1); }
    }
  }
  for (const sc of scarecrows) {
    if (sc.reveal < 1) { sc.reveal = Math.min(1, sc.reveal + dt * 1.6); sc.body.scale.setScalar(Math.max(0.01, easeBack(sc.reveal))); }
    sc.shake = Math.max(0, sc.shake - dt * 2); sc.body.rotation.z = Math.sin(gameT * 25) * 0.12 * sc.shake;
  }
}

// ---------- Robot Factory: the generator, batteries and solar panels ----------
const GEN = { x: 8.7, z: -1.4 };
const SOLAR_AT = [[11.9, -4.2], [11.9, 0.4], [11.9, 4.6]];
let genObj = null, solars = [], powerTag = null, genFeedT = 0;
function procBattery(size) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.28, 0.7, 18), new THREE.MeshLambertMaterial({ color: 0x3ccf6a })); body.position.y = 0.35; body.castShadow = true; inner.add(body);
  const band = new THREE.Mesh(new THREE.CylinderGeometry(0.285, 0.285, 0.22, 18), new THREE.MeshLambertMaterial({ color: 0x2b2633 })); band.position.y = 0.11; inner.add(band);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.09, 12), new THREE.MeshLambertMaterial({ color: 0xc9ccd6 })); cap.position.y = 0.74; inner.add(cap);
  inner.scale.setScalar(size); g.userData = { h: 0.78 * size, anims: [] };
  return g;
}
function procBed(crop, size) {
  const g = new THREE.Group(), inner = new THREE.Group(); g.add(inner);
  const soil = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.22, 1.2), new THREE.MeshLambertMaterial({ color: 0x7a4f2e })); soil.position.y = 0.11; soil.castShadow = soil.receiveShadow = true; inner.add(soil);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.12, 1.3), new THREE.MeshLambertMaterial({ color: 0xb7794a })); rim.position.y = 0.06; inner.add(rim);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) { const c = inst('food', crop, 0.34); c.position.set(-0.36 + i * 0.36, 0.22, -0.36 + j * 0.36); c.rotation.y = (i + j) * 1.3; inner.add(c); }
  inner.scale.setScalar(size / 1.3); g.userData = { h: 0.55 * size, anims: [] };
  return g;
}
function srcModel(l, size, rot) {
  if (l.src[0] !== 'proc') return inst(l.src[0], l.src[1], size, rot);
  const [kind, crop] = l.src[1].split(':');
  return kind === 'bed' ? procBed(crop, size) : new THREE.Group();
}
function buildRobot() {
  solars = []; powerTag = null; genFeedT = 0;
  const wd = W();
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.x1 - FIELD.x0, FIELD.z1 - FIELD.z0), new THREE.MeshLambertMaterial({ color: new THREE.Color(wd.ground).multiplyScalar(0.85) }));
  fg.rotation.x = -Math.PI / 2; fg.position.set((FIELD.x0 + FIELD.x1) / 2, 0.003, (FIELD.z0 + FIELD.z1) / 2); fg.receiveShadow = true; root.add(fg);
  // a yellow safety rail with a gap for the gate
  const rail = new THREE.MeshLambertMaterial({ color: 0xffb020 }), postM = new THREE.MeshLambertMaterial({ color: 0x5c6478 });
  for (const [z0, z1] of [[FIELD.z0 + 1.2, GATE.z0], [GATE.z1, FIELD.z1 - 1.0]]) {
    const r = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.08, z1 - z0), rail); r.position.set(GATE.x, 0.75, (z0 + z1) / 2); root.add(r);
    const r2 = r.clone(); r2.position.y = 0.4; root.add(r2);
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / Math.max(1, Math.round((z1 - z0) / 1.5))) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.9, 0.12), postM); p.position.set(GATE.x, 0.45, z); p.castShadow = true; root.add(p); }
  }
  // the generator
  const g = new THREE.Group(); g.position.set(GEN.x, 0, GEN.z); root.add(g);
  const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.4, 0.12, 24), new THREE.MeshLambertMaterial({ color: 0x5c6478 })); pad.position.y = 0.06; pad.receiveShadow = true; g.add(pad);
  const body = inst('factory', 'machine-fortified', 2.0); body.position.y = 0.12; g.add(body);
  const core = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffe066 })); core.position.y = (body.userData.h || 1.6) + 0.5; g.add(core);
  const light = new THREE.PointLight(0xffd23f, 3, 7); light.position.y = core.position.y; g.add(light);
  add(inst('factory', 'pipe-large-long', 1.6), GEN.x - 1.6, 0, GEN.z - 1.4, Math.PI / 2);
  genObj = { g, core, light };
  buildSolars();
}
function buildSolars() {
  for (const p of solars) root.remove(p.g);
  solars = [];
  SOLAR_AT.forEach(([x, z], k) => {
    if (!sw().solar[k]) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.09, 0.9, 8), new THREE.MeshLambertMaterial({ color: 0xc9ccd6 })); post.position.y = 0.45; g.add(post);
    const panel = new THREE.Group(); panel.position.y = 0.95; panel.rotation.x = -0.55; g.add(panel);
    const frame = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.06, 1.0), new THREE.MeshLambertMaterial({ color: 0xc9ccd6 })); panel.add(frame);
    for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) { const cell = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.07, 0.44), new THREE.MeshLambertMaterial({ color: 0x2a4a9a, emissive: 0x0a1430 })); cell.position.set(-0.48 + i * 0.48, 0.01, -0.23 + j * 0.46); panel.add(cell); }
    solars.push({ g, panel, x, z, t: rnd(0, 3), reveal: 0, glow: 0 });
  });
}
function feedGen(car, isPlayer) {
  const s = sw(), cap = D.GEN_CAP[s.gen];
  if (s.power > cap - 1 || dist2(car.o.position, GEN.x, GEN.z) > 3.2) return false;
  const idx = car.stack.lastIndexOf(0); if (idx < 0) return false;
  car.stack.splice(idx, 1); s.power = Math.min(cap, s.power + D.BATTERY_POWER); s.charged++; if (s.charged === 3) refreshPads();
  fly(0, stackTop(car), () => new THREE.Vector3(GEN.x, 1.4, GEN.z), 0.25, 'gen', null);
  if (isPlayer) play('zap', { gap: 60, rate: 1.4, vol: 0.5 });
  return true;
}
const powerOut = () => isRobot() && sw().power <= 0;
function updateRobot(dt) {
  const s = sw(), cap = D.GEN_CAP[s.gen];
  genFeedT -= dt;
  if (genFeedT <= 0 && feedGen(player, true)) genFeedT = 0.15;
  for (const p of solars) {
    if (p.reveal < 1) { p.reveal = Math.min(1, p.reveal + dt * 1.6); p.g.scale.setScalar(Math.max(0.01, easeBack(p.reveal))); }
    p.t += dt; p.glow = Math.max(0, p.glow - dt * 2);
    if (p.t >= D.SOLAR_EVERY) { p.t = 0; if (s.power < cap) { s.power = Math.min(cap, s.power + 1); p.glow = 1; beam(new THREE.Vector3(p.x, 1.0, p.z), new THREE.Vector3(GEN.x, 1.6, GEN.z), 0xffe066); } }
  }
  for (let k = beams.length - 1; k >= 0; k--) { const b = beams[k]; b.t += dt; b.m.material.opacity = Math.max(0, 0.9 - b.t * 4); if (b.t > 0.25) { root.remove(b.m); beams.splice(k, 1); } }
  const f = s.power / cap;
  genObj.core.scale.setScalar(0.4 + f * 0.7 + Math.sin(gameT * 6) * 0.04 * f);
  genObj.core.material.color.setHex(s.power > 0 ? 0xffe066 : 0x5c6478);
  genObj.light.intensity = s.power > 0 ? 1 + f * 4 : 0;
  if (!powerTag || !powerTag.isConnected) { powerTag = document.createElement('div'); tags.appendChild(powerTag); }
  const low = s.power <= cap * 0.2;
  powerTag.className = 'tag' + (low ? ' sad' : '');
  powerTag.innerHTML = `<img src="./icons/battery.png" alt=""><span>${s.power <= 0 ? 'No power!' : low ? 'Low power' : `${Math.floor(s.power)}/${cap}`}</span>`;
  const at = toScreen(new THREE.Vector3(GEN.x, 3.2, GEN.z)), r = view.getBoundingClientRect();
  powerTag.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
  const nb = $('rush');
  if (s.power <= 0) { nb.textContent = 'Power cut! The machines have stopped. Put batteries in the generator'; nb.classList.add('on'); }
}
// a robot helper: when the power runs low it takes batteries to the generator, otherwise it carries like any helper
function updateBot(wk, dt, cap) {
  const s = sw(), capP = D.GEN_CAP[s.gen];
  if (wk.state === 'toGen') {
    if (walkVia(wk, GEN.x - 1.1, GEN.z + 0.9, 2.6, dt)) { wk.tick -= dt; if (wk.tick <= 0) { wk.tick = 0.15; if (!feedGen(wk, false)) { wk.state = wk.stack.length ? 'toCounter' : 'idle'; wk.wait = 0.2; } } }
    return true;
  }
  if (wk.state === 'toBat') {
    const tr = TRAY(0);
    if (walkTo(wk, tr.x + 0.55, tr.z + 0.3, 2.4, dt)) {
      serveActions(wk, dt, cap, false);
      if (!wk.incoming && (wk.stack.length >= cap || s.tray[0] === 0 || wk.stack.length >= 4)) wk.state = wk.stack.includes(0) ? 'toGen' : 'idle';
    }
    return true;
  }
  if (wk.state === 'idle' && !wk.stack.length && s.power < capP * 0.5 && s.tray[0] > 0) { wk.state = 'toBat'; return true; }
  return false;
}

// ---------- shared bits for the newer worlds ----------
const isPirate = () => W().id === 'pirate';
const isTown = () => W().id === 'town';
const isRace = () => W().id === 'race';
function fieldGround(color) {
  const fg = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.x1 - FIELD.x0, FIELD.z1 - FIELD.z0), new THREE.MeshLambertMaterial({ color }));
  fg.rotation.x = -Math.PI / 2; fg.position.set((FIELD.x0 + FIELD.x1) / 2, 0.003, (FIELD.z0 + FIELD.z1) / 2); fg.receiveShadow = true; root.add(fg);
  return fg;
}
// a simple fence along the field's edge, with a gap for the gate
function fenceLine(postColor, railColor) {
  const postM = new THREE.MeshLambertMaterial({ color: postColor }), railM = new THREE.MeshLambertMaterial({ color: railColor });
  for (const [z0, z1] of [[FIELD.z0 + 1.2, GATE.z0], [GATE.z1, FIELD.z1 - 1.0]]) {
    for (const y of [0.35, 0.65]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, z1 - z0), railM); r.position.set(GATE.x, y, (z0 + z1) / 2); root.add(r); }
    for (let z = z0; z <= z1 + 0.01; z += (z1 - z0) / Math.max(1, Math.round((z1 - z0) / 1.4))) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.85, 0.12), postM); p.position.set(GATE.x, 0.42, z); p.castShadow = true; root.add(p); }
  }
}
function attachTag(cls) { const t = document.createElement('div'); t.className = 'tag' + (cls ? ' ' + cls : ''); tags.appendChild(t); return t; }
function moveTag(t, x, y, z) { const at = toScreen(new THREE.Vector3(x, y, z)), r = view.getBoundingClientRect(); t.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`; }
const wantsHtml = (wants, left) => wants.map(w => `<img src="./icons/${D.prod(S.world, w.p).icon}.png" alt=""><span>${w.got}/${w.qty}</span>`).join('') + (left !== undefined && left < 20 ? `<span class="tm">${Math.ceil(left)}s</span>` : '');
// hand over one wanted thing from a stack of carried things
function giveWant(car, wants, x, z, isPlayer) {
  for (const w of wants) {
    if (w.got >= w.qty) continue;
    const idx = car.stack.lastIndexOf(w.p); if (idx < 0) continue;
    car.stack.splice(idx, 1); w.got++;
    fly(w.p, stackTop(car), () => new THREE.Vector3(x, 0.8, z), 0.25, 'give', null);
    if (isPlayer) play('tap', { gap: 40, rate: 1.1 });
    return true;
  }
  return false;
}
function orderWants(max) {
  const built = builtLines().filter(p => p < 6 || sw().mach[p]); if (!built.length) return [];
  const ps = built.length >= 2 && Math.random() < 0.45 ? [...built].sort(() => Math.random() - 0.5).slice(0, 2) : [pick(built)];
  return ps.map(p => ({ p, qty: 1 + Math.floor(Math.random() * Math.min(max, 1 + Math.floor(sw().sold / 25))), got: 0 }));
}
function payOut(v, x, z, label) {
  const s = sw(); s.coins += v;
  const from = new THREE.Vector3(x, 1.2, z);
  for (let k = 0; k < Math.min(8, 2 + Math.floor(Math.log2(1 + v))); k++) coinFly(from, backTop, 0.45, k * 0.05);
  const at = toScreen(from); floatText(at.x, at.y - 20, `${label} +${D.fmt(v)}`, true); bumpWallet(); play('gift', { gap: 60 });
  refreshPads();
}

// ---------- Pirate Cove: digging for treasure, rowboat raids and shore cannons ----------
const SHORE_AT = [[13.4, -4.3], [13.4, 0.3], [13.4, 4.8]];
const DIG_AREA = { x0: 7.4, x1: 12.4, z0: -5.8, z1: 5.8 };
let boats = [], shoreGuns = [], balls = [], boatT = 60, sea = null;
function digSpotPos() {
  for (let k = 0; k < 40; k++) {
    const x = rnd(DIG_AREA.x0, DIG_AREA.x1), z = rnd(DIG_AREA.z0, DIG_AREA.z1);
    if (z > GATE.z0 - 0.6 && z < GATE.z1 + 0.6 && x < 8.2) continue;
    if (HUT_AT.some(([hx, hz]) => (hx - x) ** 2 + (hz - z) ** 2 < 2.2)) continue;
    if (trees.some(t => (t.x - x) ** 2 + (t.z - z) ** 2 < 2.0)) continue;
    return [x, z];
  }
  return [rnd(DIG_AREA.x0, DIG_AREA.x1), rnd(DIG_AREA.z0, DIG_AREA.z1)];
}
function makeX() {
  const g = new THREE.Group(), red = new THREE.MeshLambertMaterial({ color: 0xd9342b });
  const mound = new THREE.Mesh(new THREE.SphereGeometry(0.45, 16, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0xe0c182 })); mound.scale.y = 0.35; g.add(mound);
  for (const r of [Math.PI / 4, -Math.PI / 4]) { const b = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.05, 0.13), red); b.position.y = 0.16; b.rotation.y = r; g.add(b); }
  g.userData = { h: 0.2, anims: [] };
  return g;
}
function buildPirate() {
  boats = []; balls = []; boatT = rnd(45, 70);
  fieldGround(0xf3dc9e);
  sea = new THREE.Mesh(new THREE.PlaneGeometry(40, 70), new THREE.MeshLambertMaterial({ color: 0x3cb5e0, transparent: true, opacity: 0.92 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set(FIELD.x1 + 20, 0.01, 0); root.add(sea);
  const foam = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 70), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 }));
  foam.rotation.x = -Math.PI / 2; foam.position.set(FIELD.x1 + 0.2, 0.02, 0); root.add(foam); sea.userData.foam = foam;
  fenceLine(0x8a5a33, 0xc99a62);
  for (const [x, z, n] of [[7.0, -5.9, 'palm-straight'], [14.0, -6.0, 'palm-bend'], [14.1, 6.0, 'palm-straight'], [7.1, 6.0, 'palm-bend']]) add(inst('pirate', n, 2.4), x, 0, z, rnd(0, 6));
  add(inst('pirate', 'rocks-sand-a', 1.0), 12.8, 0, -6.0); add(inst('pirate', 'rocks-sand-b', 0.9), 9.0, 0, 6.1);
  add(inst('pirate', 'ship-small', 4.5), 24, 0, -8, 1.2);
  trees = []; huts = [];
  for (let k = 0; k < D.DIG_SPOTS; k++) {
    const [x, z] = digSpotPos(); const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const o = makeX(); g.add(o);
    const stump = inst('pirate', 'hole', 0.9); stump.visible = false; g.add(stump);
    trees.push({ g, o, stump, apples: [], x, z, logs: 1, down: 0, shake: 0, chop: 0, grow: 1, dig: true });
  }
  buildHuts(); buildShoreGuns();
}
function buildShoreGuns() {
  for (const c of shoreGuns) root.remove(c.g);
  shoreGuns = [];
  SHORE_AT.forEach(([x, z], k) => {
    if (!sw().shore[k]) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.66, 0.14, 18), new THREE.MeshLambertMaterial({ color: 0x8a5a33 })); plat.position.y = 0.07; g.add(plat);
    const gun = inst('pirate', 'cannon', 1.0); gun.position.y = 0.14; g.add(gun);
    const ring = new THREE.Mesh(new THREE.RingGeometry(D.SHORE_RANGE - 0.08, D.SHORE_RANGE, 60), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2; ring.position.y = 0.03; g.add(ring);
    shoreGuns.push({ g, gun, x, z, t: rnd(0, 1), reveal: 0 });
  });
}
function spawnBoat() {
  const z = rnd(-4.5, 4.5), o = new THREE.Group();
  const hull = inst('pirate', 'boat-row-small', 1.9); o.add(hull);
  const wd = W(), crew = [];
  for (const dz of [-0.3, 0.35]) { const c = inst(wd.thief[0], wd.thief[1], 0.6); c.position.set(0, 0.25, dz); o.add(c); crew.push(c); }
  o.position.set(FIELD.x1 + 14, 0.05, z + rnd(-3, 3)); o.lookAt(FIELD.x1 + 0.6, 0.05, z); root.add(o);
  const b = { o, crew, hp: 2, state: 'in', land: { x: FIELD.x1 + 0.7, z }, t: 0, raiders: [], tag: attachTag('sad') };
  b.tag.innerHTML = '<span>Pirates!</span>';
  boats.push(b);
  play('clink', { rate: 0.6 }); const c = centre(); floatText(c.x, c.y - 60, 'Pirate raid!', true);
}
function sinkBoat(b) {
  const s = sw(); b.state = 'sink'; b.t = 0; s.sunk++;
  const at = toScreen(b.o.position.clone().setY(0.6)); confetti(at.x, at.y, 24); floatText(at.x, at.y - 30, 'Sunk!', true); play('gift');
  b.tag.className = 'tag happy'; b.tag.innerHTML = '<span>Sunk!</span>';
  s.coins += 15; refreshPads();
}
function updatePirate(dt) {
  const s = sw();
  if (sea.userData.foam) sea.userData.foam.material.opacity = 0.5 + Math.sin(gameT * 2) * 0.2;
  if (s.sold >= 15 && boats.length < 2) { boatT -= dt; if (boatT <= 0) { boatT = D.raidEvery(s.sold) * rnd(0.8, 1.2); spawnBoat(); } }
  for (let k = boats.length - 1; k >= 0; k--) {
    const b = boats[k], o = b.o; b.t += dt;
    if (b.state === 'in') {
      const dx = b.land.x - o.position.x, dz = b.land.z - o.position.z, d = Math.hypot(dx, dz);
      if (d < 0.1) {
        b.state = 'landed';
        b.crew.forEach((c, i) => { c.visible = false; const t = spawnThief(i, { x: o.position.x - 0.4, z: o.position.z + (i ? 0.5 : -0.5) }); b.raiders.push(t); });
      } else { const st = Math.min(d, 1.5 * dt); o.position.x += dx / d * st; o.position.z += dz / d * st; o.rotation.z = Math.sin(b.t * 3) * 0.05; }
    } else if (b.state === 'landed') {
      if (b.raiders.every(t => !thieves.includes(t))) { b.state = 'out'; b.t = 0; b.crew.forEach(c => { c.visible = true; }); }
    } else if (b.state === 'out') {
      o.position.x += 2 * dt; o.rotation.y = Math.PI / 2;
      if (o.position.x > FIELD.x1 + 16) { root.remove(o); b.tag.remove(); boats.splice(k, 1); continue; }
    } else if (b.state === 'sink') {
      o.position.y -= dt * 0.6; o.rotation.z += dt * 0.8;
      if (b.t > 2) { root.remove(o); b.tag.remove(); boats.splice(k, 1); continue; }
    }
    b.tag.style.display = b.state === 'landed' ? 'none' : '';
    moveTag(b.tag, o.position.x, 1.6, o.position.z);
  }
  // shore cannons fire at boats on their way in
  for (const c of shoreGuns) {
    if (c.reveal < 1) { c.reveal = Math.min(1, c.reveal + dt * 1.6); c.gun.scale.setScalar(Math.max(0.01, easeBack(c.reveal))); }
    c.t -= dt;
    const tgt = boats.filter(b => b.state === 'in' && b.hp > 0).sort((a, b2) => dist2(a.o.position, c.x, c.z) - dist2(b2.o.position, c.x, c.z))[0];
    if (!tgt || dist2(tgt.o.position, c.x, c.z) > D.SHORE_RANGE ** 2) continue;
    c.gun.rotation.y = Math.atan2(tgt.o.position.x - c.x, tgt.o.position.z - c.z) - Math.PI / 2;
    if (c.t > 0) continue;
    c.t = D.SHORE_RATE;
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.14, 10, 8), new THREE.MeshLambertMaterial({ color: 0x2b2633 }));
    ball.position.set(c.x, 0.7, c.z); root.add(ball);
    balls.push({ m: ball, from: new THREE.Vector3(c.x, 0.7, c.z), b: tgt, t: 0, dur: 0.8 });
    if (dist2(player.o.position, c.x, c.z) < 100) play('launch', { gap: 300, vol: 0.4, rate: 1.6 });
  }
  for (let k = balls.length - 1; k >= 0; k--) {
    const bl = balls[k]; bl.t += dt;
    const q = Math.min(1, bl.t / bl.dur), to = bl.b.o.position;
    bl.m.position.lerpVectors(bl.from, to, q); bl.m.position.y += Math.sin(q * Math.PI) * 2.2;
    if (q >= 1) {
      root.remove(bl.m); balls.splice(k, 1);
      if (bl.b.state === 'in') { bl.b.hp--; bl.b.o.rotation.x = 0.2; play('pop', { gap: 60, rate: 0.6 }); if (bl.b.hp <= 0) sinkBoat(bl.b); }
    }
  }
}

// ---------- Delivery Town: houses order things and you, or a van, take them round ----------
const HOUSE_AT = [[8.2, -4.5, -1], [8.2, 4.9, -1], [12.9, -4.9, 1], [12.9, -1.6, 1], [12.9, 1.7, 1], [12.9, 5.0, 1]];
const ROAD_X = 10.55;
const VAN_PARK = [[ROAD_X, -2.4], [ROAD_X, -0.6], [ROAD_X, 1.2]];
const HOUSE_MODELS = ['building-type-a', 'building-type-c', 'building-type-e', 'building-type-g', 'building-type-k', 'building-type-m'];
let houses = [], vans = [], orderT = 8;
const doorOf = h => ({ x: h.x - h.side * 1.6, z: h.z });
function buildTown() {
  houses = []; vans = []; orderT = 6;
  fieldGround(0x8fd17a);
  const road = new THREE.Mesh(new THREE.PlaneGeometry(1.9, FIELD.z1 - FIELD.z0), new THREE.MeshLambertMaterial({ color: 0x6f6a7a }));
  road.rotation.x = -Math.PI / 2; road.position.set(ROAD_X, 0.008, 0); road.receiveShadow = true; root.add(road);
  for (let z = FIELD.z0 + 0.4; z < FIELD.z1; z += 1.2) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.1, 0.5), new THREE.MeshBasicMaterial({ color: 0xffffff })); d.rotation.x = -Math.PI / 2; d.position.set(ROAD_X, 0.012, z); root.add(d); }
  fenceLine(0xffffff, 0xffffff);
  HOUSE_AT.forEach(([x, z, side], k) => {
    const o = inst('city', HOUSE_MODELS[k], 2.4, side > 0 ? -Math.PI / 2 : Math.PI / 2); add(o, x, 0, z);
    const door = { x: x - side * 1.6, z };
    const path = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.9), new THREE.MeshLambertMaterial({ color: 0xd8d2c4 })); path.rotation.x = -Math.PI / 2; path.position.set(door.x, 0.009, z); root.add(path);
    const mat = makeMat(door.x, z, 0.9, 0.9, '#ff8a3c', 'Deliver', 'down'); mat.m.visible = false;
    houses.push({ o, x, z, side, mat, order: null, tag: null, give: 0 });
  });
  for (const [x, z] of [[7.0, 0.0], [14.2, -6.0], [14.2, 6.1], [7.1, -6.1]]) add(inst('city', 'tree-large', 1.8), x, 0, z, rnd(0, 6));
  buildVans();
}
function buildVans() {
  for (const v of vans) root.remove(v.o);
  vans = [];
  VAN_PARK.forEach(([x, z], k) => {
    if (!sw().vans[k]) return;
    const o = inst('cars', 'delivery', 1.5); add(o, x, 0, z, 0);
    vans.push({ o, k, home: { x, z }, state: 'park', house: null, load: [], reveal: 0 });
  });
}
function startOrder() {
  const free = houses.filter(h => !h.order); if (!free.length) return;
  const h = pick(free), wants = orderWants(4); if (!wants.length) return;
  h.order = { wants, left: D.ORDER_TIME, van: null };
  h.tag = attachTag(); h.mat.m.visible = true;
  play('ding', { rate: 1.2 });
}
function finishOrder(h, byVan) {
  const s = sw(), o = h.order;
  const base = o.wants.reduce((t, w) => t + w.qty * D.prod(S.world, w.p).price, 0);
  const v = Math.round(base * D.DELIVERY_MULT * D.PRICE_UP[s.price]);
  o.wants.forEach(w => { s.soldBy[w.p] += w.qty; s.sold += w.qty; });
  s.delivered++;
  payOut(v, h.x, h.z, byVan ? 'Van delivery' : 'Delivered!');
  const at = toScreen(new THREE.Vector3(h.x, 1.5, h.z)); confetti(at.x, at.y, 24);
  h.tag.remove(); h.tag = null; h.order = null; h.mat.m.visible = false;
}
function updateTown(dt) {
  const s = sw(), pp = player.o.position;
  if (s.sold >= 3) { orderT -= dt; if (orderT <= 0) { orderT = D.orderEvery(s.sold) * rnd(0.8, 1.2); startOrder(); } }
  for (const h of houses) {
    if (!h.order) continue;
    const o = h.order, d = doorOf(h);
    o.left -= dt;
    if (o.left <= 0 && !o.van) { h.tag.className = 'tag sad'; h.tag.innerHTML = '<span>Too late!</span>'; const t = h.tag; setTimeout(() => t.remove(), 1200); h.tag = null; h.order = null; h.mat.m.visible = false; continue; }
    // you hand things over standing on the doorstep
    h.give -= dt;
    if (h.give <= 0 && dist2(pp, d.x, d.z) < 0.8 && giveWant(player, o.wants, h.x, h.z, true)) h.give = 0.12;
    if (o.wants.every(w => w.got >= w.qty)) { finishOrder(h, false); continue; }
    h.tag.className = 'tag' + (o.left < 15 ? ' sad' : '');
    h.tag.innerHTML = (o.van ? '<b class="crown">VAN</b>' : '') + wantsHtml(o.wants, o.van ? undefined : o.left);
    moveTag(h.tag, h.x, 2.6, h.z);
  }
  // vans take an order when the counter has everything it needs
  for (const v of vans) {
    if (v.reveal < 1) { v.reveal = Math.min(1, v.reveal + dt * 1.6); v.o.scale.setScalar(Math.max(0.01, easeBack(v.reveal))); }
    if (v.state === 'park') {
      const h = houses.find(h => h.order && !h.order.van && h.order.wants.every(w => s.stock[w.p] >= w.qty - w.got));
      if (h) {
        h.order.van = v; v.house = h; v.state = 'load'; v.load = [];
        h.order.wants.forEach(w => { const n = w.qty - w.got; s.stock[w.p] -= n; syncCounter(w.p); for (let j = 0; j < n; j++) v.load.push(w.p); w.got = w.qty; });
        play('hire', { gap: 200, rate: 1.3 });
      }
    } else if (v.state === 'load') {
      v.state = 'go';
    } else if (v.state === 'go' || v.state === 'back') {
      const tz = v.state === 'go' ? v.house.z + (v.house.side > 0 ? 0 : 0) : v.home.z;
      const dz = tz - v.o.position.z;
      v.o.rotation.y = dz > 0 ? 0 : Math.PI;
      if (Math.abs(dz) > 0.05) v.o.position.z += Math.sign(dz) * Math.min(Math.abs(dz), 4.5 * dt);
      else if (v.state === 'go') { const h = v.house; if (h.order) finishOrder(h, true); v.house = null; v.state = 'back'; }
      else { v.state = 'park'; v.o.rotation.y = 0; }
    }
  }
}

// ---------- Pit Stop: race cars lap the track and pull into the pit lane for parts ----------
const TRACK = { x: 11.8, z: 0, rx: 2.3, rz: 5.0 };
const PIT_AT = [[7.6, -4.4], [7.6, -2.0], [7.6, 4.6]];
const CAR_MODELS = ['race', 'race-future', 'sedan', 'taxi', 'van'];
let racers = [], pitT = 6, pits = [];
function buildRace() {
  racers = []; pits = []; pitT = 5;
  fieldGround(0x86c96a);
  const tm = new THREE.MeshLambertMaterial({ color: 0x5c5866 });
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1.0, 64), tm); ring.scale.set(TRACK.rx * 1.18, TRACK.rz * 1.1, 1);
  ring.rotation.x = -Math.PI / 2; ring.position.set(TRACK.x, 0.01, TRACK.z); ring.receiveShadow = true; root.add(ring);
  const kerb = new THREE.Mesh(new THREE.RingGeometry(0.985, 1.0, 64), new THREE.MeshBasicMaterial({ color: 0xffffff })); kerb.scale.copy(ring.scale); kerb.rotation.x = -Math.PI / 2; kerb.position.set(TRACK.x, 0.013, TRACK.z); root.add(kerb);
  add(inst('toycar', 'gate-finish', 2.6), TRACK.x + TRACK.rx, 0, TRACK.z, 0);
  const lane = new THREE.Mesh(new THREE.PlaneGeometry(1.2, FIELD.z1 - FIELD.z0 - 1.2), tm); lane.rotation.x = -Math.PI / 2; lane.position.set(8.5, 0.009, 0); root.add(lane);
  fenceLine(0xe2392f, 0xffffff);
  for (const [x, z] of [[14.1, -6.0], [14.1, 6.0], [8.6, 6.1]]) add(inst('cars', 'cone', 0.5), x, 0, z);
  for (let k = 0; k < 4; k++) racers.push({ o: add(inst('cars', CAR_MODELS[k % CAR_MODELS.length], 1.2), TRACK.x, 0, TRACK.z), a: k * Math.PI / 2, sp: rnd(0.55, 0.8), state: 'lap' });
  buildPits();
}
function buildPits() {
  for (const p of pits) { if (p.mat) root.remove(p.mat.m); if (p.tag) p.tag.remove(); }
  pits = [];
  PIT_AT.forEach(([x, z], k) => {
    if (k >= sw().boxes) return;
    const mat = makeMat(x - 0.9, z, 0.9, 0.9, '#e2392f', 'Pit', 'down');
    const line = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 1.6), new THREE.MeshBasicMaterial({ color: 0xffd23f, transparent: true, opacity: 0.5 })); line.rotation.x = -Math.PI / 2; line.position.set(x + 0.9, 0.012, z); root.add(line);
    pits.push({ k, x: x + 0.9, z, mat, car: null, tag: null, give: 0 });
  });
}
function trackPos(a) { return { x: TRACK.x + Math.cos(a) * TRACK.rx, z: TRACK.z + Math.sin(a) * TRACK.rz }; }
function updateRace(dt) {
  const s = sw(), pp = player.o.position;
  if (s.sold >= 3) { pitT -= dt; if (pitT <= 0) { pitT = D.pitEvery(s.sold) * rnd(0.8, 1.2); const p = pits.find(p => !p.car), r = racers.find(r => r.state === 'lap'); if (p && r && builtLines().length) { r.state = 'in'; r.pit = p; p.car = r; r.wants = orderWants(3); r.left = D.PIT_WAIT; p.tag = attachTag(); } } }
  for (const r of racers) {
    const o = r.o;
    if (r.state === 'lap') {
      const prev = trackPos(r.a); r.a += r.sp * dt; const p = trackPos(r.a);
      o.position.set(p.x, 0, p.z); o.rotation.y = Math.atan2(p.x - prev.x, p.z - prev.z);
    } else if (r.state === 'in' || r.state === 'out') {
      const tgt = r.state === 'in' ? { x: r.pit.x, z: r.pit.z } : trackPos(r.a);
      const dx = tgt.x - o.position.x, dz = tgt.z - o.position.z, d = Math.hypot(dx, dz);
      if (d < 0.08) { if (r.state === 'in') { r.state = 'wait'; o.rotation.y = Math.PI; } else r.state = 'lap'; }
      else { const st = Math.min(d, 5 * dt); o.position.x += dx / d * st; o.position.z += dz / d * st; o.rotation.y = Math.atan2(dx, dz); }
    } else if (r.state === 'wait') {
      const p = r.pit; r.left -= dt;
      p.give -= dt;
      if (p.give <= 0 && dist2(pp, p.x - 1.8, p.z) < 0.8 && giveWant(player, r.wants, p.x, p.z, true)) p.give = 0.12;
      const done = r.wants.every(w => w.got >= w.qty);
      if (done || r.left <= 0) {
        if (done) {
          const base = r.wants.reduce((t, w) => t + w.qty * D.prod(S.world, w.p).price, 0), v = Math.round(base * D.PIT_MULT * D.PRICE_UP[s.price]);
          r.wants.forEach(w => { s.soldBy[w.p] += w.qty; s.sold += w.qty; }); s.pits++;
          payOut(v, p.x, p.z, 'Pit stop!');
        } else { const at = toScreen(o.position); floatText(at.x, at.y - 20, 'Too slow!'); }
        p.tag.remove(); p.tag = null; p.car = null; r.pit = null; r.state = 'out'; r.a = Math.PI; play('launch', { gap: 300, vol: 0.4, rate: 1.4 });
        continue;
      }
      p.tag.className = 'tag' + (r.left < 12 ? ' sad' : '');
      p.tag.innerHTML = wantsHtml(r.wants, r.left);
      moveTag(p.tag, p.x, 1.8, p.z);
    }
  }
}
// a pit crew member: carries what a waiting race car wants from the machines to its pit
function updateCrew(wk, dt, cap) {
  const s = sw();
  const need = pits.filter(p => p.car && p.car.state === 'wait').map(p => ({ p, w: p.car.wants.find(w => w.got < w.qty && (wk.stack.includes(w.p) || s.tray[w.p] > 0)) })).find(x => x.w);
  if (!need) { if (wk.state === 'crew') { wk.state = wk.stack.length ? 'toCounter' : 'idle'; wk.wait = 0.2; } return false; }
  wk.state = 'crew';
  const { p, w } = need;
  if (!wk.stack.includes(w.p)) { const tr = TRAY(w.p); if (walkTo(wk, tr.x + 0.55, tr.z + 0.3, 2.6, dt)) serveActions(wk, dt, cap, false); return true; }
  if (walkVia(wk, p.x - 1.8, p.z, 2.6, dt)) { wk.tick -= dt; if (wk.tick <= 0) { wk.tick = 0.15; giveWant(wk, p.car.wants, p.x, p.z, false); } }
  return true;
}

// ---------- shared bits for the last five worlds ----------
const isGhost = () => W().id === 'ghost';
const isFort = () => W().id === 'fort';
const isArcade = () => W().id === 'arcade';
const isHex = () => W().id === 'hex';
const isCity = () => W().id === 'city';
function fadeBeams(dt) { for (let k = beams.length - 1; k >= 0; k--) { const b = beams[k]; b.t += dt; b.m.material.opacity = Math.max(0, 0.9 - b.t * 5); if (b.t > 0.2) { root.remove(b.m); beams.splice(k, 1); } } }
// hand one of the first product (ghost jars, crystals, gold) to whoever earned it: a carrier's stack, else its tray
function handOut(from, by) {
  const s = sw(), car = by === 'player' ? player : by && by.stack ? by : null;
  const cap = car === player ? D.BAG[s.bag] : D.workerCarry(s.bag);
  if (car && car.stack.length + car.incoming < cap) {
    car.incoming++;
    fly(0, from, () => stackTop(car), 0.3, 'stack', () => { car.incoming--; car.stack.push(0); });
    return true;
  }
  if (slotOn(0) && s.tray[0] < D.trayCap(s.mach[0])) {
    const tr = TRAY(0); s.tray[0]++; // counted now so it can't overfill
    fly(0, from, () => new THREE.Vector3(tr.x, 0.2, tr.z), 0.9, 'tray', () => syncTray(0));
    return true;
  }
  return false;
}
// take one of product 0 from a carrier's stack and send it to (x, z)
function giveOne(car, x, z, isPlayer) {
  const idx = car.stack.lastIndexOf(0); if (idx < 0) return false;
  car.stack.splice(idx, 1);
  fly(0, stackTop(car), () => new THREE.Vector3(x, 0.6, z), 0.25, 'give', null);
  if (isPlayer) play('tap', { gap: 40, rate: 1.2 });
  return true;
}
// a helper who fetches product 0 from its tray and takes it somewhere that needs it
function updateFeeder(wk, dt, cap, spot, give) {
  const s = sw();
  if (!spot) { if (wk.state === 'feed') { wk.state = wk.stack.length ? 'toCounter' : 'idle'; wk.wait = 0.2; } return false; }
  if (!wk.stack.includes(0)) {
    if (s.tray[0] <= 0 && !wk.incoming) { if (wk.state === 'feed') { wk.state = wk.stack.length ? 'toCounter' : 'idle'; wk.wait = 0.5; } return false; }
    wk.state = 'feed';
    const tr = TRAY(0); if (walkTo(wk, tr.x + 0.55, tr.z + 0.3, 2.6, dt)) serveActions(wk, dt, cap, false);
    return true;
  }
  wk.state = 'feed';
  if (walkVia(wk, spot.x, spot.z, 2.6, dt)) { wk.tick = (wk.tick || 0) - dt; if (wk.tick <= 0) { wk.tick = 0.15; give(wk); } }
  return true;
}
// a helper who earns product 0 out in the field and brings it back to the counter
function fieldTrip(wk, dt, cap) {
  const s = sw();
  if (wk.state === 'toCounter') {
    const dp = CT[s.counter2 ? wk.ci || 0 : 0].drop;
    if (walkVia(wk, dp.x - 0.35, dp.z + 0.55, 2.6, dt)) { serveActions(wk, dt, cap, false); if (!wk.stack.length) { wk.state = 'hunt'; wk.ci = pickCi(0, wk.ci); } }
    return true;
  }
  if (wk.stack.length + wk.incoming >= cap) { wk.state = 'toCounter'; return true; }
  wk.state = 'hunt';
  return false;
}
function coinStack(n) {
  const g = new THREE.Group(), m = new THREE.MeshLambertMaterial({ color: 0xffc928 });
  for (let k = 0; k < n; k++) { const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 14), m); c.position.set((k % 3 - 1) * 0.2, 0.04 + Math.floor(k / 3) * 0.07, 0); g.add(c); }
  return g;
}
function setCoins(holder, n) {
  if (holder.coinObj) root.remove(holder.coinObj);
  holder.coinObj = null;
  if (n > 0) { holder.coinObj = coinStack(Math.min(9, n)); holder.coinObj.position.set(holder.cx, 0, holder.cz); root.add(holder.coinObj); }
}

// ---------- Haunted Hollow: catch ghosts with your lantern, ghost lamps catch them too ----------
const CRYPT_AT = [[13.6, -4.6], [13.8, 0.4], [13.6, 5.0]];
const LAMP_AT = [[9.0, -3.6], [9.2, 4.0], [11.8, 0.6]];
let ghosts = [], ghostLamps = [], ghostT = 3, hauntT = 40, lanternRing = null;
function buildGhost() {
  ghosts = []; ghostLamps = []; ghostT = 2; hauntT = rnd(35, 50);
  view.classList.add('night');
  scene.getObjectByName('hemi').intensity = 1.15; scene.getObjectByName('sun').intensity = 1.3;
  fieldGround(0x3b4636);
  fenceLine(0x2b2633, 0x3a3444);
  CRYPT_AT.forEach(([x, z]) => add(inst('grave', 'crypt', 2.0, -Math.PI / 2), x, 0, z));
  const stones = ['gravestone-round', 'gravestone-cross', 'gravestone-bevel', 'gravestone-broken', 'cross', 'gravestone-decorative'];
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    const x = 7.9 + i * 1.35 + rnd(-0.2, 0.2), z = -5.2 + j * 3.3 + rnd(-0.3, 0.3);
    if (LAMP_AT.some(([lx, lz]) => (lx - x) ** 2 + (lz - z) ** 2 < 2.2) || (x < 8.4 && z > 0.4 && z < 3.6)) continue;
    add(inst('grave', pick(stones), 0.75), x, 0, z, -Math.PI / 2 + rnd(-0.2, 0.2));
  }
  for (const [x, z] of [[14.3, -6.0], [14.3, 6.1], [7.0, -6.0], [7.0, 6.0], [11.0, 6.1]]) add(inst('grave', pick(['pine', 'pine-crooked']), 2.2), x, 0, z, rnd(0, 6));
  for (const [x, z] of [[7.3, 0.2], [7.3, 3.8]]) add(inst('grave', 'pumpkin-carved', 0.5), x, 0, z, -Math.PI / 2);
  lanternRing = new THREE.Mesh(new THREE.RingGeometry(0.9, 1.0, 40), new THREE.MeshBasicMaterial({ color: 0xffe38a, transparent: true, opacity: 0.35, depthWrite: false }));
  lanternRing.rotation.x = -Math.PI / 2; lanternRing.position.y = 0.03; root.add(lanternRing);
  buildLamps();
}
function buildLamps() {
  for (const l of ghostLamps) root.remove(l.g);
  ghostLamps = [];
  LAMP_AT.forEach(([x, z], k) => {
    if (!sw().lamps[k]) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const post = inst('grave', 'lightpost-double', 1.9); g.add(post);
    const glow = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 8), new THREE.MeshBasicMaterial({ color: 0xffe38a }));
    glow.position.y = 1.7; g.add(glow);
    const range = new THREE.Mesh(new THREE.RingGeometry(D.LAMP_RANGE - 0.06, D.LAMP_RANGE, 48), new THREE.MeshBasicMaterial({ color: 0xffe38a, transparent: true, opacity: 0.16, depthWrite: false }));
    range.rotation.x = -Math.PI / 2; range.position.y = 0.02; g.add(range);
    ghostLamps.push({ g, glow, k, x, z, t: rnd(0, 1), reveal: 0 });
  });
}
function spawnGhost(haunt) {
  const [cx, cz] = pick(CRYPT_AT);
  const o = inst('grave', 'character-ghost', 0.85); add(o, cx - 1.0, -0.6, cz + rnd(-0.3, 0.3), -Math.PI / 2);
  o.traverse(m => { if (m.isMesh) { m.material = m.material.clone(); m.material.transparent = true; m.material.opacity = 0.82; } });
  const g = { o, a: animated(o), state: 'rise', t: 0, tx: cx - 2, tz: cz, catch: 0, haunt: !!haunt, h: o.userData.h, stack: [] };
  ghosts.push(g);
  return g;
}
function catchGhost(g, by) {
  const s = sw(), k = ghosts.indexOf(g); if (k < 0) return;
  ghosts.splice(k, 1); s.ghosts++;
  const pos = g.o.position.clone(); root.remove(g.o);
  const at = toScreen(pos.clone().setY(0.6)); confetti(at.x, at.y, 12);
  play('pop', { gap: 40, rate: 1.3 });
  if (g.haunt) { floatText(at.x, at.y - 30, 'Ghost caught!', true); play('gift'); }
  handOut(pos.setY(0.6), by);
  refreshPads();
}
function updateGhost(dt) {
  const s = sw(), lvl = Math.max(1, s.mach[0]), pp = player.o.position, L = D.LANTERN[s.lamp];
  fadeBeams(dt);
  lanternRing.position.x = pp.x; lanternRing.position.z = pp.z; lanternRing.scale.setScalar(L.r);
  ghostT -= dt;
  if (ghostT <= 0) { ghostT = D.ghostEvery(lvl) * rnd(0.8, 1.2); if (ghosts.filter(g => !g.haunt).length < D.maxGhosts(lvl)) spawnGhost(false); }
  if (s.sold >= 12) {
    hauntT -= dt;
    if (hauntT <= 0) { hauntT = D.hauntEvery(s.sold) * rnd(0.8, 1.2); spawnGhost(true); const c = centre(); floatText(c.x, c.y - 60, 'A ghost is heading for the shop!', true); play('clink', { rate: 0.5 }); }
  }
  for (const g of [...ghosts]) {
    g.t += dt; if (g.a) g.a.mixer.update(dt);
    const p = g.o.position;
    if (g.state === 'rise') { p.y = Math.min(0.25, -0.6 + g.t * 0.9); if (g.t > 1) g.state = g.haunt ? 'haunt' : 'wander'; continue; }
    if (g.state === 'wander') {
      if (walkTo(g, g.tx, g.tz, 0.55, dt)) { g.tx = rnd(7.4, 14.0); g.tz = rnd(-5.8, 5.8); }
    } else if (g.state === 'haunt') {
      const front = customers.find(c => c.state !== 'leave' && !c.ci);
      if (walkVia(g, CT[0].qx - 0.7, CT[0].qz0 + 0.3, 0.95, dt)) {
        if (front) { front.state = 'leave'; front.tag.className = 'tag sad'; front.tag.innerHTML = '<span>Boo! Eek!</span>'; s.spooked++; play('clink', { rate: 0.4 }); }
        const at = toScreen(p.clone().setY(1)); floatText(at.x, at.y - 20, 'Boo!', true);
        g.state = 'flee'; g.tx = CRYPT_AT[0][0] - 1; g.tz = CRYPT_AT[0][1];
      }
    } else if (g.state === 'flee') {
      if (walkVia(g, g.tx, g.tz, 1.2, dt)) { g.state = 'wander'; g.haunt = false; }
    }
    p.y = 0.25 + Math.sin(gameT * 3 + g.t) * 0.1;
    // your lantern catches ghosts that stay close for a moment
    if (dist2(pp, p.x, p.z) < L.r * L.r) { g.catch += dt; if (g.catch >= L.t) { catchGhost(g, 'player'); continue; } }
    else g.catch = Math.max(0, g.catch - dt);
    g.o.scale.setScalar(Math.max(0.4, 1 - 0.5 * g.catch / L.t));
  }
  for (const lp of ghostLamps) {
    if (lp.reveal < 1) { lp.reveal = Math.min(1, lp.reveal + dt * 1.6); lp.g.scale.setScalar(Math.max(0.01, easeBack(lp.reveal))); }
    lp.glow.material.color.setHSL(0.13, 1, 0.6 + Math.sin(gameT * 4 + lp.k) * 0.1);
    lp.t -= dt; if (lp.t > 0) continue;
    const g = ghosts.filter(g => g.state !== 'rise' && dist2(g.o.position, lp.x, lp.z) < D.LAMP_RANGE ** 2).sort((a, b) => dist2(a.o.position, lp.x, lp.z) - dist2(b.o.position, lp.x, lp.z))[0];
    if (!g) continue;
    lp.t = D.LAMP_RATE;
    beam(new THREE.Vector3(lp.x, 1.7, lp.z), g.o.position.clone().setY(0.6), 0xffe38a);
    catchGhost(g, 'lamp');
  }
}
function updateGhostHunter(wk, dt, cap) {
  if (fieldTrip(wk, dt, cap)) return true;
  const p = wk.o.position;
  const g = ghosts.find(g => g.haunt && g.state === 'haunt') || ghosts.filter(g => g.state !== 'rise').sort((a, b) => dist2(a.o.position, p.x, p.z) - dist2(b.o.position, p.x, p.z))[0];
  if (!g) { if (wk.stack.length) wk.state = 'toCounter'; else walkVia(wk, 9.8, 1.8, 2.2, dt); return true; }
  walkVia(wk, g.o.position.x, g.o.position.z, 2.5, dt);
  if (dist2(p, g.o.position.x, g.o.position.z) < 0.9) { wk.cool = (wk.cool || 0) + dt; if (wk.cool > D.HUNTER_CATCH) { wk.cool = 0; catchGhost(g, wk); } }
  return true;
}

// ---------- Fort Defence: UFOs march down the path; towers and your blaster stop them ----------
const UFO_PATH = [[15.4, -5.2], [12.8, -5.2], [12.8, -1.6], [9.6, -1.6], [9.6, 4.6], [7.4, 4.6], [7.4, 2.0], [5.6, 2.0]];
const TOWER_AT = [[11.2, -3.5], [8.1, -0.2], [11.3, 1.5], [8.5, 3.2]];
const TOWER_KIND = [{ w: 'weapon-ballista', ammo: 'weapon-ammo-arrow', name: 'Ballista' }, { w: 'weapon-cannon', ammo: 'weapon-ammo-cannonball', name: 'Cannon' }, { w: 'weapon-catapult', ammo: 'weapon-ammo-boulder', name: 'Catapult' }, { w: 'weapon-turret', ammo: 'weapon-ammo-bullet', name: 'Turret' }];
let ufos = [], towers = [], shots = [], waveT = 4, waveLeft = 0, waveGap = 0, heroGun = null, gunT = 0;
function buildFort() {
  ufos = []; towers = []; shots = []; waveT = 4; waveLeft = 0; waveGap = 0; gunT = 0;
  fieldGround(0x6cb85c);
  fenceLine(0x8a6a4a, 0xb08a5a);
  const pathM = new THREE.MeshLambertMaterial({ color: 0xd9b77a });
  for (let k = 0; k < UFO_PATH.length - 1; k++) {
    const [x0, z0] = UFO_PATH[k], [x1, z1] = UFO_PATH[k + 1];
    const seg = new THREE.Mesh(new THREE.PlaneGeometry(Math.abs(x1 - x0) + 1.0, Math.abs(z1 - z0) + 1.0), pathM);
    seg.rotation.x = -Math.PI / 2; seg.position.set((x0 + x1) / 2, 0.006 + k * 0.0004, (z0 + z1) / 2); seg.receiveShadow = true; root.add(seg);
  }
  add(inst('tower', 'spawn-round', 1.6), 14.6, 0, -5.2);
  for (const [x, z, n] of [[13.9, 2.8, 'detail-tree-large'], [11.6, 5.6, 'detail-tree'], [14.2, 5.6, 'detail-rocks'], [10.9, -5.9, 'detail-crystal-large'], [7.2, -5.6, 'detail-tree-large'], [14.1, -1.4, 'detail-crystal']]) add(inst('tower', n, 1.1), x, 0, z, rnd(0, 6));
  add(inst('arena', 'banner', 1.3), 6.6, 0, 0.3, -Math.PI / 2); add(inst('arena', 'banner', 1.3), 6.6, 0, 3.7, -Math.PI / 2);
  buildTowers();
  heroGun = inst('blaster', 'blaster-a', 0.45, Math.PI / 2);
}
function buildTowers() {
  for (const t of towers) root.remove(t.g);
  towers = [];
  TOWER_AT.forEach(([x, z], k) => {
    const lvl = sw().towers[k]; if (!lvl) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const base = inst('tower', lvl > 1 ? 'tower-square-bottom-a' : 'tower-round-base', lvl > 1 ? 1.3 : 1.1); g.add(base);
    const top = inst('tower', TOWER_KIND[k].w, 1.0); top.position.y = base.userData.h * 0.98; g.add(top);
    const T = D.TOWER[k], range = new THREE.Mesh(new THREE.RingGeometry(T.range - 0.06, T.range, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.18, depthWrite: false }));
    range.rotation.x = -Math.PI / 2; range.position.y = 0.02; g.add(range);
    towers.push({ g, top, k, lvl, x, z, y: base.userData.h + 0.4, t: rnd(0, 1), reveal: 0 });
  });
}
function spawnUfo(big) {
  const kinds = ['enemy-ufo-a', 'enemy-ufo-b', 'enemy-ufo-c'];
  const o = inst('tower', big ? 'enemy-ufo-d' : pick(kinds), big ? 1.2 : 0.9);
  const [x, z] = UFO_PATH[0]; add(o, x, 0.7, z);
  const hp = big ? D.UFO.bigHp : D.UFO.hp;
  ufos.push({ o, hp, max: hp, big, i: 1, state: 'path', t: 0, hit: 0 });
}
function killUfo(u, by) {
  const s = sw(), k = ufos.indexOf(u); if (k < 0) return;
  ufos.splice(k, 1); s.ufos++;
  const pos = u.o.position.clone(); root.remove(u.o);
  const at = toScreen(pos.clone().setY(0.6)); confetti(at.x, at.y, u.big ? 24 : 12);
  play('pop', { gap: 40, rate: u.big ? 0.6 : 0.9 });
  for (let j = 0; j < (u.big ? 3 : 1); j++) handOut(pos.clone().setY(0.6), by);
  refreshPads();
}
function hitUfo(u, dmg, by) { u.hp -= dmg; u.hit = 0.15; if (u.hp <= 0) killUfo(u, by); }
function updateFort(dt) {
  const s = sw(), pp = player.o.position, G = D.GUN[s.gun];
  fadeBeams(dt);
  if (heroGun && heroGun.parent !== player.o) { heroGun.position.set(0.28, (player.h || 0.8) * 0.45, 0.18); player.o.add(heroGun); }
  // waves
  if (waveLeft > 0) { waveGap -= dt; if (waveGap <= 0) { waveGap = 1.3; waveLeft--; spawnUfo(s.ufos >= 25 && waveLeft === 0 && Math.random() < 0.5); } }
  else { waveT -= dt; if (waveT <= 0) { waveT = D.waveEvery(s.sold) * Math.pow(0.85, Math.max(0, s.mach[0] - 1)) * rnd(0.85, 1.15); waveLeft = D.waveSize(s.sold); if (s.ufos >= 3) { const c = centre(); floatText(c.x, c.y - 60, 'UFOs are coming!', true); } } }
  for (const u of [...ufos]) {
    const p = u.o.position; u.t += dt;
    u.o.rotation.y += dt * 2;
    if (u.hit > 0) { u.hit -= dt; u.o.scale.setScalar(1.15); } else u.o.scale.setScalar(1);
    if (u.state === 'path') {
      const [tx, tz] = UFO_PATH[u.i], dx = tx - p.x, dz = tz - p.z, d = Math.hypot(dx, dz), st = D.UFO.speed * dt;
      if (d <= st) { p.x = tx; p.z = tz; u.i++; if (u.i >= UFO_PATH.length) u.state = 'steal'; }
      else { p.x += dx / d * st; p.z += dz / d * st; }
      p.y = 0.7 + Math.sin(u.t * 3) * 0.08;
    } else if (u.state === 'steal') {
      const dx = COUNTER.x - p.x, dz = COUNTER.z - p.z, d = Math.hypot(dx, dz);
      if (d > 0.1) { const st = Math.min(d, 1.4 * dt); p.x += dx / d * st; p.z += dz / d * st; p.y = Math.min(1.6, p.y + dt); }
      else {
        let n = 0;
        for (let j = 0; j < (u.big ? 4 : 2); j++) { let best = -1, bc = 0; s.stock.forEach((c, q) => { if (c > bc) { bc = c; best = q; } }); if (best < 0) break; s.stock[best]--; syncCounter(best); n++; }
        s.stolen += n;
        const at = toScreen(p.clone()); floatText(at.x, at.y - 20, n ? `A UFO took ${n}!` : 'Nothing to take!', true); play('clink', { rate: 0.6 });
        u.state = 'away';
      }
    } else if (u.state === 'away') {
      p.y += dt * 3; if (p.y > 9) { root.remove(u.o); ufos.splice(ufos.indexOf(u), 1); continue; }
    }
    // your blaster
    if (u.state !== 'away' && dist2(pp, p.x, p.z) < G.r * G.r) {
      gunT -= dt;
      if (gunT <= 0) { gunT = 0.25; beam(new THREE.Vector3(pp.x, 0.5, pp.z), p.clone(), 0xff7a2f); play('zap', { gap: 120, vol: 0.3, rate: 1.4 }); }
      hitUfo(u, G.dps * dt, 'player');
    }
  }
  // towers fire
  for (const t of towers) {
    if (t.reveal < 1) { t.reveal = Math.min(1, t.reveal + dt * 1.6); t.g.scale.setScalar(Math.max(0.01, easeBack(t.reveal))); }
    const T = D.TOWER[t.k]; t.t -= dt;
    const u = ufos.filter(u => u.state === 'path' && dist2(u.o.position, t.x, t.z) < T.range ** 2).sort((a, b) => b.i - a.i)[0];
    if (!u) continue;
    t.top.rotation.y = Math.atan2(u.o.position.x - t.x, u.o.position.z - t.z);
    if (t.t > 0) continue;
    t.t = T.rate / (t.lvl > 1 ? 1.6 : 1);
    const m = inst('tower', TOWER_KIND[t.k].ammo, 0.3); m.position.set(t.x, t.y, t.z); root.add(m);
    shots.push({ m, from: new THREE.Vector3(t.x, t.y, t.z), u, t: 0, dur: 0.45, dmg: T.dmg * (t.lvl > 1 ? 1.8 : 1), arc: t.k === 2 ? 1.2 : 0.3 });
  }
  for (let k = shots.length - 1; k >= 0; k--) {
    const sh = shots[k]; sh.t += dt;
    const q = Math.min(1, sh.t / sh.dur), to = sh.u.o.position;
    sh.m.position.lerpVectors(sh.from, to, q); sh.m.position.y += Math.sin(q * Math.PI) * sh.arc;
    if (q >= 1) { root.remove(sh.m); shots.splice(k, 1); if (ufos.includes(sh.u)) hitUfo(sh.u, sh.dmg, 'tower'); }
  }
}
function updateSoldier(wk, dt, cap) {
  if (fieldTrip(wk, dt, cap)) return true;
  const p = wk.o.position, S2 = D.SOLDIER;
  wk.cool = (wk.cool || 0) - dt;
  const u = ufos.filter(u => u.state !== 'away').sort((a, b) => dist2(a.o.position, p.x, p.z) - dist2(b.o.position, p.x, p.z))[0];
  if (!u) { if (wk.stack.length) wk.state = 'toCounter'; else walkVia(wk, 8.4, 1.6, 2.2, dt); return true; }
  const up = u.o.position, d = Math.hypot(up.x - p.x, up.z - p.z);
  if (d > S2.range) { walkVia(wk, up.x, up.z, 2.6, dt); return true; }
  faceTo(wk.o, up.x - p.x, up.z - p.z, dt, 12); moveAnim(wk, false, dt);
  if (wk.cool <= 0) { wk.cool = S2.rate; beam(new THREE.Vector3(p.x, 0.5, p.z), up.clone(), 0x5fd0ff); hitUfo(u, S2.dmg, wk); }
  return true;
}

// ---------- Arcade Hall: gamers play the games, which need tokens ----------
const CAB_AT = [[8.6, -4.2], [8.6, -0.4], [8.6, 4.4], [12.6, -4.2], [12.6, -0.4], [12.6, 4.4]];
const CAB_MODELS = ['arcade-machine', 'pinball', 'air-hockey', 'basketball-game', 'dance-machine', 'claw-machine'];
const CAB_NAMES = ['Arcade game', 'Pinball', 'Air hockey', 'Hoops', 'Dance machine', 'Claw machine'];
let cabs = [], gamers = [], gamerT = 4;
const cabMat = c => ({ x: c.x - 1.3, z: c.z - 0.6 });
const cabSpot = c => ({ x: c.x - 0.95, z: c.z + 0.55 });
function buildArcade() {
  cabs = []; gamers = []; gamerT = 4;
  fieldGround(0x4a3a7a);
  // a checked carpet
  const tileM = new THREE.MeshLambertMaterial({ color: 0x5c4a96 });
  for (let x = 6.8; x < 14.6; x += 1.6) for (let z = -6.0; z < 6.2; z += 1.6) if ((Math.round(x / 1.6) + Math.round(z / 1.6)) % 2 === 0) { const t = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 0.8), tileM); t.rotation.x = -Math.PI / 2; t.position.set(x, 0.006, z); root.add(t); }
  fenceLine(0xff4fa3, 0x3cc8ff);
  for (const [x, z] of [[14.3, -6.0], [14.3, 6.0], [7.0, -6.0], [7.0, 6.0]]) add(inst('arcade', 'column', 1.6), x, 0, z);
  buildCabs();
}
function buildCabs() { // adds the games bought since last time
  CAB_AT.forEach(([x, z], k) => {
    if (!sw().cabs[k] || cabs.some(c => c.k === k)) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const o = inst('arcade', CAB_MODELS[k], 1.5, -Math.PI / 2); g.add(o);
    const c = { g, k, x, z, coins: 0, player: null, reveal: 0, give: 0, tag: attachTag() };
    const m = cabMat(c); c.mat = makeMat(m.x, m.z, 0.9, 0.9, '#ff4fa3', 'Tokens', 'down');
    c.cx = m.x; c.cz = m.z + 0.75;
    cabs.push(c);
  });
}
function spawnGamer() {
  const s = sw(), free = cabs.filter(c => !c.player);
  if (!free.length) return;
  const c = pick(free);
  const kind = Math.random() < 0.4 ? ['arcade', 'character-gamer'] : ['plat', pick(W().customers)];
  const o = inst(kind[0], kind[1], 0.75); add(o, 14.6, 0, rnd(-1, 1), -Math.PI / 2);
  const gm = { o, a: animated(o), cab: c, state: 'in', t: 0, wait: 0, h: o.userData.h, stack: [] };
  c.player = gm; gamers.push(gm);
}
function updateArcade(dt) {
  const s = sw(), pp = player.o.position;
  if (cabs.length) { gamerT -= dt; if (gamerT <= 0) { gamerT = D.gamerEvery(cabs.length) * rnd(0.8, 1.2); spawnGamer(); } }
  for (const c of cabs) {
    if (c.reveal < 1) { c.reveal = Math.min(1, c.reveal + dt * 1.6); c.g.scale.setScalar(Math.max(0.01, easeBack(c.reveal))); }
    const m = cabMat(c), on = dist2(pp, m.x, m.z) < 0.6;
    c.give -= dt;
    if (on && c.give <= 0 && s.cabTok[c.k] < D.CAB_TOKENS && giveOne(player, c.x, c.z, true)) { c.give = 0.12; s.cabTok[c.k]++; s.tokens++; }
    if (on && c.coins > 0) { payOut(c.coins, c.x, c.z, CAB_NAMES[c.k]); c.coins = 0; setCoins(c, 0); }
    const n = s.cabTok[c.k];
    c.tag.className = 'tag' + (n === 0 ? ' sad' : '');
    c.tag.innerHTML = `<img src="./icons/${D.prod(S.world, 0).icon}.png" alt=""><span>${n}/${D.CAB_TOKENS}</span>`;
    moveTag(c.tag, c.x, 2.1, c.z);
  }
  for (const gm of [...gamers]) {
    if (gm.a) gm.a.mixer.update(dt);
    const c = gm.cab, sp = cabSpot(c);
    if (gm.state === 'in') { if (walkTo(gm, sp.x, sp.z, 2.0, dt)) { gm.state = 'wait'; gm.wait = 0; } }
    else if (gm.state === 'wait') {
      faceTo(gm.o, 1, 0, dt, 8); moveAnim(gm, false, dt);
      if (s.cabTok[c.k] > 0) { s.cabTok[c.k]--; gm.state = 'play'; gm.t = 0; }
      else if ((gm.wait += dt) > 25) { gm.state = 'out'; const at = toScreen(gm.o.position.clone().setY(1)); floatText(at.x, at.y, 'No tokens!'); }
    } else if (gm.state === 'play') {
      gm.t += dt; moveAnim(gm, false, dt); gm.o.position.y = Math.abs(Math.sin(gm.t * 8)) * 0.06;
      if (gm.t >= D.PLAY_TIME) {
        gm.o.position.y = 0; s.plays++;
        c.coins += Math.round(D.cabPay(c.k) * D.PRICE_UP[s.price]); setCoins(c, Math.ceil(c.coins / D.cabPay(c.k)));
        play('ding', { gap: 100, rate: 1.4 }); gm.state = 'out'; refreshPads();
      }
    } else if (gm.state === 'out') {
      if (c.player === gm) c.player = null;
      if (walkTo(gm, 14.8, rnd(-0.5, 0.5), 2.0, dt)) { root.remove(gm.o); gamers.splice(gamers.indexOf(gm), 1); }
    }
  }
}
function updateAttendant(wk, dt, cap) {
  const s = sw();
  const c = cabs.filter(c => s.cabTok[c.k] < D.CAB_TOKENS / 2).sort((a, b) => s.cabTok[a.k] - s.cabTok[b.k])[0];
  const spot = c && cabMat(c);
  return updateFeeder(wk, dt, cap, spot, w => {
    if (s.cabTok[c.k] < D.CAB_TOKENS && giveOne(w, c.x, c.z, false)) { s.cabTok[c.k]++; s.tokens++; }
    else if (!w.stack.includes(0) || s.cabTok[c.k] >= D.CAB_TOKENS) w.state = 'idle';
  });
}

// ---------- Hex Kingdom: buy land, each piece makes royal gold ----------
const HEX_R = 1.25, HEX_W = Math.sqrt(3) * HEX_R, HEX_C = { x: 10.6, z: 0.2 };
const HEX_CELLS = [[0, 0], [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1], [1, 1], [-1, -1], [-1, 2]];
const LAND_MODELS = ['building-farm', 'building-mill', 'building-mine', 'building-sheep', 'building-watermill', 'building-smelter', 'building-tower', 'building-market', 'building-wizard-tower', 'building-castle'];
const hexPos = k => { const [q, r] = HEX_CELLS[k]; return { x: HEX_C.x + 1.5 * HEX_R * r, z: HEX_C.z + HEX_W * (q + r / 2) }; };
let lands = [], hexBoat = null;
function buildHex() {
  lands = [];
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.x1 - FIELD.x0 + 6, FIELD.z1 - FIELD.z0 + 4), new THREE.MeshLambertMaterial({ color: 0x4aa3d8 }));
  sea.rotation.x = -Math.PI / 2; sea.position.set((FIELD.x0 + FIELD.x1) / 2 + 3, 0.004, (FIELD.z0 + FIELD.z1) / 2); root.add(sea);
  fenceLine(0x8a5a33, 0xc99a62);
  // a little jetty from the gate to the island
  const jetty = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.08, 1.4), new THREE.MeshLambertMaterial({ color: 0xb08050 })); jetty.position.set(7.4, 0.04, GATE.cz); root.add(jetty);
  for (let k = 0; k < D.LANDS; k++) { const { x, z } = hexPos(k); const w = inst('hex', 'water', 2.6); add(w, x, -0.05, z); }
  hexBoat = inst('hex', 'unit-ship', 1.0); add(hexBoat, 14.5, 0.05, 0);
  buildLands();
}
function buildLands() {
  for (const l of lands) { root.remove(l.g); if (l.coinObj) root.remove(l.coinObj); }
  lands = [];
  for (let k = 0; k < sw().land; k++) {
    const { x, z } = hexPos(k), g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const b = inst('hex', LAND_MODELS[k], 2.5); g.add(b);
    lands.push({ g, k, x, z, pile: 0, t: rnd(0, D.LAND_RATE), reveal: 1, cx: x - 0.8, cz: z + 0.6 });
  }
}
function updateHex(dt) {
  const s = sw(), pp = player.o.position;
  if (hexBoat) { const a = gameT * 0.12; hexBoat.position.set(HEX_C.x + Math.cos(a) * 5.2, 0.05, HEX_C.z + Math.sin(a) * 6.6); hexBoat.rotation.y = -a; }
  for (const l of lands) {
    if (l.reveal < 1) { l.reveal = Math.min(1, l.reveal + dt * 1.4); l.g.position.y = -0.6 * (1 - l.reveal); l.g.scale.setScalar(Math.max(0.01, easeBack(l.reveal))); }
    l.t -= dt;
    if (l.t <= 0) {
      l.t = D.LAND_RATE * Math.pow(0.85, Math.max(0, s.mach[0] - 1));
      if (l.pile < D.LAND_CAP) { l.pile++; setCoins(l, l.pile); }
      else handOut(new THREE.Vector3(l.x, 0.8, l.z), null); // a full pile goes to the cart by itself
    }
    if (l.pile > 0 && dist2(pp, l.x, l.z) < 1.3) {
      l.give = (l.give || 0) - dt;
      if (l.give <= 0 && player.stack.length + player.incoming < D.BAG[s.bag]) { l.give = 0.1; l.pile--; s.gathered++; setCoins(l, l.pile); handOut(new THREE.Vector3(l.cx, 0.3, l.cz), 'player'); }
    }
  }
}
function updateVillager(wk, dt, cap) {
  if (fieldTrip(wk, dt, cap)) return true;
  const p = wk.o.position, l = lands.filter(l => l.pile > 0).sort((a, b) => b.pile - a.pile)[0];
  if (!l) { if (wk.stack.length) wk.state = 'toCounter'; else walkVia(wk, 8.3, 1.4, 2.2, dt); return true; }
  if (walkVia(wk, l.x - 0.6, l.z, 2.6, dt)) {
    wk.tick = (wk.tick || 0) - dt;
    if (wk.tick <= 0) { wk.tick = 0.15; l.pile--; sw().gathered++; setCoins(l, l.pile); handOut(new THREE.Vector3(l.cx, 0.3, l.cz), wk); }
  }
  return true;
}

// ---------- Brick City: carry bricks to building sites; finished floors pay rent ----------
const SITE_AT = [[9.0, -3.7], [12.6, -3.7], [9.0, 3.6], [12.6, 3.6]];
const SITE_MODELS = ['building-a', 'building-c', 'building-e', 'building-g'];
let sites = [];
const siteMat = st => ({ x: st.x - 1.75, z: st.z + 0.9 });
function buildCity() {
  sites = [];
  fieldGround(0x8d8d99);
  const walkM = new THREE.MeshLambertMaterial({ color: 0xd6d0c4 });
  for (const [x, z, w, d] of [[10.8, 0, 8.6, 1.3], [10.8, -6.1, 8.6, 0.5], [10.8, 6.1, 8.6, 0.5]]) { const sw2 = new THREE.Mesh(new THREE.PlaneGeometry(w, d), walkM); sw2.rotation.x = -Math.PI / 2; sw2.position.set(x, 0.007, z); root.add(sw2); }
  for (let x = 7.4; x < 14.6; x += 1.2) { const d = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.1), new THREE.MeshBasicMaterial({ color: 0xffffff })); d.rotation.x = -Math.PI / 2; d.position.set(x, 0.009, 0); root.add(d); }
  fenceLine(0xf28c28, 0xffffff);
  add(inst('shops', 'building-skyscraper-a', 4.2), 15.6, 0, -2.0, -Math.PI / 2);
  add(inst('shops', 'building-skyscraper-b', 4.2), 15.6, 0, 3.2, -Math.PI / 2);
  add(inst('shops', 'detail-parasol-a', 0.9), 7.1, 0, -1.2);
  buildSites();
}
function buildSites() { // adds the sites bought since last time
  SITE_AT.forEach(([x, z], k) => {
    const floors = sw().sites[k]; if (floors < 0 || sites.some(st => st.k === k)) return;
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const lot = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 2.8), new THREE.MeshLambertMaterial({ color: 0xb59a74 })); lot.rotation.x = -Math.PI / 2; lot.position.y = 0.01; g.add(lot);
    const st = { g, k, x, z, floors, rent: 0, rt: D.RENT_TIME, give: 0, bld: null, scaf: null, reveal: 0, tag: attachTag() };
    const m = siteMat(st); st.mat = makeMat(m.x, m.z, 0.9, 0.9, '#f28c28', 'Bricks', 'down');
    st.cx = m.x; st.cz = m.z + 0.8;
    sites.push(st); dressSite(st);
  });
}
function dressSite(st) {
  if (st.bld) st.g.remove(st.bld); if (st.scaf) st.g.remove(st.scaf);
  st.bld = null; st.scaf = null;
  if (st.floors > 0) {
    st.bld = inst('shops', SITE_MODELS[st.k], 2.5, -Math.PI / 2);
    st.bld.scale.y *= 0.3 + 0.7 * st.floors / D.MAX_FLOORS; st.g.add(st.bld);
  }
  if (st.floors < D.MAX_FLOORS) {
    const sc = new THREE.Group(), pm = new THREE.MeshLambertMaterial({ color: 0xf2b134 }), h = 0.5 + (st.floors + 1) * 0.55;
    for (const [px, pz] of [[-1.1, -1.1], [1.1, -1.1], [-1.1, 1.1], [1.1, 1.1]]) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.08, h, 0.08), pm); p.position.set(px, h / 2, pz); sc.add(p); }
    const top = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.06, 2.3), new THREE.MeshLambertMaterial({ color: 0xc9b089, transparent: true, opacity: 0.7 })); top.position.y = h; sc.add(top);
    st.scaf = sc; st.g.add(sc);
  }
}
function addBrick(st) {
  const s = sw(); s.siteBricks[st.k]++;
  if (s.siteBricks[st.k] >= D.floorBricks(st.floors)) {
    s.siteBricks[st.k] = 0; st.floors++; s.sites[st.k] = st.floors; s.floorsBuilt++;
    dressSite(st); st.reveal = 0;
    const at = toScreen(new THREE.Vector3(st.x, 2, st.z)); confetti(at.x, at.y, 30); floatText(at.x, at.y - 20, st.floors >= D.MAX_FLOORS ? 'Building finished!' : `Floor ${st.floors} done!`, true); play('unlock');
    refreshPads();
  }
}
function updateCity(dt) {
  const s = sw(), pp = player.o.position;
  for (const st of sites) {
    if (st.reveal < 1) { st.reveal = Math.min(1, st.reveal + dt * 1.6); st.g.scale.setScalar(Math.max(0.01, easeBack(st.reveal))); }
    const m = siteMat(st), on = dist2(pp, m.x, m.z) < 0.6, need = st.floors < D.MAX_FLOORS;
    st.give -= dt;
    if (on && need && st.give <= 0 && giveOne(player, st.x, st.z, true)) { st.give = 0.12; addBrick(st); }
    if (st.floors > 0) {
      st.rt -= dt;
      if (st.rt <= 0) { st.rt = D.RENT_TIME; if (st.rent < D.rentPay(st.k, st.floors) * D.RENT_CAP) { st.rent += Math.round(D.rentPay(st.k, st.floors) * D.PRICE_UP[s.price]); setCoins(st, Math.ceil(st.rent / D.rentPay(st.k, st.floors))); } }
      if (on && st.rent > 0) { payOut(st.rent, st.x, st.z, 'Rent'); st.rent = 0; s.rents++; setCoins(st, 0); }
    }
    st.tag.className = 'tag';
    st.tag.innerHTML = need ? `<img src="./icons/${D.prod(S.world, 0).icon}.png" alt=""><span>${s.siteBricks[st.k]}/${D.floorBricks(st.floors)}</span>` : '<span>Finished</span>';
    moveTag(st.tag, st.x, 0.8 + (st.floors + 1) * 0.55, st.z);
  }
}
function updateBuilder(wk, dt, cap) {
  const st = sites.filter(st => st.floors < D.MAX_FLOORS).sort((a, b) => a.floors - b.floors)[0];
  return updateFeeder(wk, dt, cap, st && siteMat(st), w => {
    if (st.floors < D.MAX_FLOORS && giveOne(w, st.x, st.z, false)) addBrick(st);
    else w.state = 'idle';
  });
}

// ---------- boss battles: now and then a big boss heads for your counter ----------
const BOSSES = {
  snack: { m: ['chars', 'character-raider'], name: 'Giant Snack Thief' },
  space: { m: ['space', 'alien'], name: 'Alien Queen' },
  camp: { m: ['chars', 'character-raider'], name: 'Bandit Boss' },
  farm: { m: ['chars', 'character-male-e'], name: 'Farmer Grumble' },
  robot: { m: ['chars', 'character-robot'], name: 'Mega Robot' },
  pirate: { m: ['chars', 'character-raider'], name: 'Pirate Captain' },
  town: { m: ['cars', 'van'], name: 'Runaway Van' },
  race: { m: ['cars', 'race-future'], name: 'Rival Racer' },
  ghost: { m: ['grave', 'character-vampire'], name: 'Count Spooky' },
  fort: { m: ['tower', 'enemy-ufo-d'], name: 'UFO Mothership' },
  arcade: { m: ['arcade', 'character-gamer'], name: 'Champion Gamer' },
  hex: { m: ['chars', 'character-knight'], name: 'Black Knight' },
  city: { m: ['chars', 'character-worker'], name: 'Wrecking Boss' },
};
let boss = null, bossT = 200, bossZap = 0;
function resetBoss() { boss = null; bossT = rnd(D.BOSS_FIRST[0], D.BOSS_FIRST[1]); }
function spawnBoss() {
  const s = sw(), b = BOSSES[W().id], fly = W().id === 'fort';
  const o = inst(b.m[0], b.m[1], fly ? 2.6 : 2.1);
  const from = hasField() ? { x: 13.4, z: 0.4 } : { x: CT[0].spawn.x, z: CT[0].spawn.z + 4 };
  add(o, from.x, fly ? 1.2 : 0, from.z, -Math.PI / 2);
  const built = s.mach.slice(0, 6).filter(Boolean).length, hp = D.bossHp(built);
  boss = { o, a: animated(o), hp, max: hp, state: 'in', t: 0, hit: 0, fly, h: o.userData.h, stack: [], tag: attachTag('boss') };
  play('world'); const c = centre(); floatText(c.x, c.y - 70, `${b.name} is coming!`, true);
}
function bossTag() {
  const pct = Math.max(0, boss.hp / boss.max) * 100;
  boss.tag.innerHTML = `<span>${BOSSES[W().id].name}</span><b class="hp"><i style="width:${pct.toFixed(0)}%"></i></b>`;
  moveTag(boss.tag, boss.o.position.x, (boss.h || 1.5) + (boss.fly ? 1.4 : 0.35), boss.o.position.z);
}
function endBoss() { root.remove(boss.o); boss.tag.remove(); boss = null; bossT = rnd(D.BOSS_EVERY[0], D.BOSS_EVERY[1]); }
function updateBoss(dt) {
  const s = sw();
  if (!boss) {
    if (s.sold < 25 || challenge.on) return;
    bossT -= dt; if (bossT <= 0) spawnBoss();
    return;
  }
  if (boss.a) boss.a.mixer.update(dt);
  const p = boss.o.position, pp = player.o.position;
  boss.t += dt;
  if (boss.state === 'in') {
    if (boss.fly) { const dx = COUNTER.x - p.x, dz = COUNTER.z - p.z, d = Math.hypot(dx, dz); if (d > 0.1) { const st = Math.min(d, D.BOSS_SPEED * dt); p.x += dx / d * st; p.z += dz / d * st; } else boss.state = 'grab'; p.y = 1.2 + Math.sin(boss.t * 2) * 0.12; boss.o.rotation.y += dt; }
    else if (walkVia(boss, CT[0].qx - 0.9, CT[0].qz0 - 0.2, D.BOSS_SPEED, dt)) boss.state = 'grab';
    // stand next to the boss to fight it
    if (dist2(pp, p.x, p.z) < D.BOSS_REACH ** 2) {
      boss.hp -= dt; boss.hit = 0.12;
      bossZap -= dt; if (bossZap <= 0) { bossZap = 0.22; beam(new THREE.Vector3(pp.x, 0.6, pp.z), new THREE.Vector3(p.x, (boss.fly ? 1.2 : 0) + (boss.h || 1.5) * 0.5, p.z), 0xffd23f); play('zap', { gap: 120, vol: 0.3, rate: 1.2 }); }
    }
    if (boss.hp <= 0) {
      const v = D.bossPrize(S.world, s); s.bosses++;
      const at = toScreen(p.clone().setY(1.2)); confetti(at.x, at.y, 60); floatText(at.x, at.y - 40, 'Boss beaten!', true);
      payOut(v, p.x, p.z, 'Boss prize');
      endBoss(); refreshPads(); return;
    }
  } else if (boss.state === 'grab') {
    let n = 0;
    for (let q = 0; q < D.NP; q++) { const take = Math.ceil(s.stock[q] / 2); if (take) { s.stock[q] -= take; syncCounter(q); n += take; } }
    const at = toScreen(p.clone().setY(1.2)); floatText(at.x, at.y - 30, n ? `The boss grabbed ${n} things!` : 'The boss found nothing to grab', true); play('clink', { rate: 0.5 });
    boss.state = 'away';
  } else if (boss.state === 'away') {
    if (boss.fly) { p.y += dt * 3; if (p.y > 9) { endBoss(); return; } }
    else if (walkTo(boss, CT[0].exit.x, CT[0].exit.z, 1.6, dt) || Math.abs(p.x) > 9.2) { endBoss(); return; }
  }
  boss.o.scale.setScalar(boss.hit > 0 ? 1.08 : 1); boss.hit -= dt;
  bossTag();
}

// ---------- rush mode: three minutes to sell as much as you can ----------
const challenge = { on: false, t: 0, sold: 0, coins: 0 };
function showRush() {
  const s = sw();
  showModal(`<h2>Rush mode</h2><p>You have 3 minutes to sell as much as you can. Customers come twice as fast, so keep the counter full!</p><p>Your best in the ${W().name}: <b>${s.rushBest}</b> things.</p><button class="go" data-rush>Start!</button><button class="ghost" data-close>Not now</button>`);
}
function startRush() {
  challenge.on = true; challenge.t = D.RUSH_TIME; challenge.sold = 0; challenge.coins = 0;
  rush.on = 0; if (boss) endBoss();
  play('world'); const c = centre(); floatText(c.x, c.y - 60, 'Go go go!', true);
  $('chal').classList.add('on');
}
function stopRush(show) {
  if (!challenge.on) return;
  challenge.on = false; $('chal').classList.remove('on');
  if (!show) return;
  const s = sw(), rec = challenge.sold > s.rushBest;
  if (rec) s.rushBest = challenge.sold;
  save(); refreshPads();
  play(rec ? 'unlock' : 'ding'); if (rec) { const c = centre(); confetti(c.x, c.y, 60); }
  showModal(`<h2>${rec ? 'New record!' : "Time's up!"}</h2><p>You sold <b>${challenge.sold}</b> things for <b>${D.fmt(challenge.coins)}</b> ${W().coin}.</p><p>Your best in the ${W().name}: <b>${s.rushBest}</b> things.</p><button class="go" data-rush>Go again</button><button class="ghost" data-close>Done</button>`);
}
function updateRush(dt) {
  if (!challenge.on) return;
  challenge.t -= dt;
  const m = Math.floor(Math.max(0, challenge.t) / 60), sec = Math.floor(Math.max(0, challenge.t) % 60);
  $('chal').innerHTML = `<span class="ct">${m}:${String(sec).padStart(2, '0')}</span><span>Sold <b>${challenge.sold}</b></span>`;
  $('chal').classList.toggle('low', challenge.t < 20);
  if (challenge.t <= 0) stopRush(true);
}

// ---------- the loop ----------
let last = performance.now(), saveT = 0, uiT = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; gameT += dt;
  // other open worlds keep earning if they have a cashier and a worker
  S.worlds.forEach((o, k) => { if (k !== S.world) o.coins += D.awayRate(o, k) * dt; });
  updatePlayer(dt); placeStack(player); updateBackCash(dt);
  if (player.a) player.a.mixer.update(dt);
  if (cashierObj && cashierObj.a) cashierObj.a.mixer.update(dt);
  if (cashier2Obj && cashier2Obj.a) cashier2Obj.a.mixer.update(dt);
  if (isSpace()) updateSpace(dt);
  if (isForest()) updateCamp(dt);
  if (isFarm()) updateFarm(dt);
  if (isRobot()) updateRobot(dt);
  if (isPirate()) updatePirate(dt);
  if (isTown()) updateTown(dt);
  if (isRace()) updateRace(dt);
  if (isGhost()) updateGhost(dt);
  if (isFort()) updateFort(dt);
  if (isArcade()) updateArcade(dt);
  if (isHex()) updateHex(dt);
  if (isCity()) updateCity(dt);
  updateBoss(dt); updateRush(dt);
  if (!isSpace() && !isRobot() && !isGhost() && !isFort()) fadeBeams(dt);
  updatePileTag();
  updateWorkers(dt); updateCustomers(dt); updateMachines(dt); updateBelts(dt); updateFlyers(dt); updateGuide(dt); updateDecor(dt); updateGoal(dt); updateEvents(dt);
  updateCamera(dt);
  renderer.render(scene, camera);
  uiT -= dt; if (uiT <= 0) { uiT = 0.1; updateHUD(); }
  saveT -= dt; if (saveT <= 0) { saveT = 4; save(); }
  if (!T) requestAnimationFrame(frame);
}
let maxTag = null;
function updateHUD() {
  const s = sw();
  $('coins').textContent = D.fmt(s.coins);
  $('rate').textContent = W().coin;
  if (!maxTag) { maxTag = document.createElement('div'); maxTag.className = 'tag max'; maxTag.textContent = 'Full!'; }
  if (player.full && player.stack.length) {
    if (!maxTag.parentNode) tags.appendChild(maxTag);
    const at = toScreen(new THREE.Vector3(player.o.position.x, 2.1, player.o.position.z)), r = view.getBoundingClientRect();
    maxTag.style.transform = `translate(${at.x - r.left}px,${at.y - r.top}px) translate(-50%,-100%)`;
  } else if (maxTag.parentNode) maxTag.remove();
}

// ---------- joystick ----------
const joyEl = $('joy');
view.addEventListener('pointerdown', e => {
  audioInit();
  if (joy.on || e.target.closest('button') || e.target.closest('#goal')) return;
  joy.on = true; joy.id = e.pointerId; joy.ox = e.clientX; joy.oy = e.clientY; joy.dx = joy.dy = 0;
  const r = view.getBoundingClientRect();
  joyEl.style.left = (e.clientX - r.left) + 'px'; joyEl.style.top = (e.clientY - r.top) + 'px'; joyEl.classList.add('on'); joyEl.firstElementChild.style.transform = '';
  try { view.setPointerCapture(e.pointerId); } catch (err) {}
});
view.addEventListener('pointermove', e => {
  if (!joy.on || e.pointerId !== joy.id) return;
  let dx = e.clientX - joy.ox, dy = e.clientY - joy.oy; const m = Math.hypot(dx, dy);
  if (m > 55) { dx *= 55 / m; dy *= 55 / m; }
  joy.dx = dx; joy.dy = dy; joyEl.firstElementChild.style.transform = `translate(${dx}px,${dy}px)`;
});
const joyEnd = e => { if (e.pointerId !== joy.id) return; joy.on = false; joy.dx = joy.dy = 0; joyEl.classList.remove('on'); };
view.addEventListener('pointerup', joyEnd); view.addEventListener('pointercancel', joyEnd);

// ---------- effects ----------
const fx = $('fx');
const tmpV = new THREE.Vector3();
function toScreen(v) {
  tmpV.copy(v).project(camera);
  const r = view.getBoundingClientRect();
  return { x: r.left + (tmpV.x + 1) / 2 * r.width, y: r.top + (1 - tmpV.y) / 2 * r.height };
}
const COIN_SVG = '<svg viewBox="0 0 40 40" width="26" height="26"><circle cx="20" cy="21" r="17" fill="#e0a21b"/><circle cx="20" cy="19" r="17" fill="#ffd23f"/><circle cx="20" cy="19" r="11" fill="none" stroke="#e8a91f" stroke-width="3"/></svg>';
let flying = 0;
function coinEl() { const c = document.createElement('div'); c.className = 'fc'; c.innerHTML = COIN_SVG; fx.appendChild(c); flying++; return c; }
function walletXY() { const t = $('coinicon').getBoundingClientRect(); return { x: t.left + t.width / 2, y: t.top + t.height / 2 }; }
function flyCoins(x, y, n) {
  const { x: tx, y: ty } = walletXY();
  for (let k = 0; k < n; k++) {
    if (flying > 40) break;
    const c = coinEl(), sx = x + rnd(-14, 14), sy = y + rnd(-10, 10), mx = sx + rnd(-60, 60), my = sy - rnd(40, 90);
    const a = c.animate([{ transform: `translate(${sx}px,${sy}px) scale(.4)` }, { transform: `translate(${mx}px,${my}px) scale(1.15)`, offset: 0.35 }, { transform: `translate(${tx}px,${ty}px) scale(.7)` }], { duration: 600 + k * 60, easing: 'cubic-bezier(.4,0,.7,1)' });
    a.onfinish = () => { c.remove(); flying--; bumpWallet(); };
  }
}
function flyCoinsTo(x, y) {
  if (flying > 40) return;
  const { x: sx, y: sy } = walletXY(), c = coinEl();
  const a = c.animate([{ transform: `translate(${sx}px,${sy}px) scale(.8)` }, { transform: `translate(${(sx + x) / 2}px,${Math.min(sy, y) - 40}px) scale(1)`, offset: 0.5 }, { transform: `translate(${x}px,${y}px) scale(.5)` }], { duration: 380, easing: 'ease-in' });
  a.onfinish = () => { c.remove(); flying--; };
}
function bumpWallet() { const w = $('wallet'); w.classList.remove('bump'); void w.offsetWidth; w.classList.add('bump'); }
function floatText(x, y, txt, big) {
  const d = document.createElement('div'); d.className = 'fl' + (big ? ' big' : ''); d.textContent = txt; fx.appendChild(d);
  const a = d.animate([{ transform: `translate(${x}px,${y}px) translate(-50%,-50%) scale(.6)`, opacity: 1 }, { transform: `translate(${x}px,${y - 30}px) translate(-50%,-50%) scale(1.1)`, opacity: 1, offset: .3 }, { transform: `translate(${x}px,${y - 70}px) translate(-50%,-50%) scale(1)`, opacity: 0 }], { duration: big ? 1500 : 1000, easing: 'ease-out' });
  a.onfinish = () => d.remove();
}
function confetti(x, y, n = 24) {
  const cols = ['#ff6f3c', '#ffd23f', '#2fbf71', '#7c5cff', '#ff6fb5', '#3cc8ff'];
  for (let k = 0; k < n; k++) {
    const d = document.createElement('div'); d.className = 'cf'; d.style.background = cols[k % cols.length]; fx.appendChild(d);
    const ang = rnd(0, Math.PI * 2), r = rnd(60, 180);
    const a = d.animate([{ transform: `translate(${x}px,${y}px) rotate(0)`, opacity: 1 }, { transform: `translate(${x + Math.cos(ang) * r}px,${y + Math.sin(ang) * r - 40}px) rotate(${rnd(-400, 400)}deg)`, opacity: 1, offset: .6 }, { transform: `translate(${x + Math.cos(ang) * r * 1.1}px,${y + Math.sin(ang) * r + 120}px) rotate(${rnd(-700, 700)}deg)`, opacity: 0 }], { duration: rnd(900, 1400), easing: 'cubic-bezier(.2,.7,.4,1)' });
    a.onfinish = () => d.remove();
  }
}
function centre() { const r = view.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; }

// ---------- worlds ----------
let switching = false;
async function goWorld(k, isNew) {
  if (switching || (k === S.world && !isNew)) return;
  switching = true; play('switch');
  const ld = $('loading'); $('lmsg').textContent = `Off to the ${D.WORLDS[k].name}…`; $('lbar').style.width = '0'; ld.classList.remove('off');
  save();
  await loadWorld(k, (n, tot) => { $('lbar').style.width = (n / tot * 100) + '%'; });
  stopRush(false);
  S.world = k; buildWorld(); $('wname').textContent = W().name; save();
  ld.classList.add('off'); switching = false;
  if (isNew) { play('world'); const c = centre(); confetti(c.x, c.y, 40); showModal(`<h2>Welcome to the ${W().name}!</h2><p>${INTRO[W().id]}</p><p>Your other worlds keep earning if they have a cashier and a worker.</p><button class="go" data-close>Let's go!</button>`); }
}
function showWorlds() {
  const rows = D.WORLDS.map((w2, k) => {
    const o = S.worlds[k];
    if (k === S.world) return `<div class="here">${w2.name}<small>You are here</small></div>`;
    if (o.open) return `<button data-go="${k}">${w2.name}<small>${D.fmt(o.coins)} ${w2.coin}</small></button>`;
    return `<div>${w2.name}<small>${k > 0 && S.worlds[k - 1].open ? `Build all 6 machines in the ${D.WORLDS[k - 1].name}, then pay ${D.fmt(D.NEXT_WORLD_COST)} on the star square` : 'Locked'}</small></div>`;
  }).join('');
  showModal(`<h2>Worlds</h2><div class="wl">${rows}</div><button class="go" data-close>Close</button>`);
}
const INTRO = {
  ghost: 'Ghosts drift out of the crypts after dark. Stand next to one and your lantern catches it in a jar to sell. Some ghosts sneak into the shop to scare customers, so catch them first, then build ghost lamps.',
  fort: 'UFOs fly down the dirt path towards your shop and try to take your stock. Walk near them and your blaster zaps them for crystals, then build towers along the path.',
  arcade: 'Make tokens and prizes. Buy arcade games for the hall, and put tokens in them on the pink mat. Gamers play the games and leave coins for you to collect.',
  hex: 'Your kingdom is a little island. Buy new pieces of land and each one makes royal gold. Walk onto the land to collect it, then sell it with the other things you make.',
  city: 'Make bricks and sell them. Start a building site, carry bricks to it to build floor after floor, and collect the rent from every finished floor.',
  snack: 'Make snacks, carry them to the counter and sell them. Watch out for sneaky thieves!',
  space: 'Aliens live in the craters past the blue force field. Walk into them and your shield zaps them for royal jelly. Sell the jelly, then hire laser troopers and build laser cannons.',
  farm: 'Pick apples in the orchard and grow vegetables to sell. Shoo the crows away before they eat your apples, and build scarecrows to keep them off.',
  pirate: 'Dig up treasure on the beach wherever you see a red X. Watch the sea: pirates row in to raid your counter, so build shore cannons to sink their boats.',
  town: 'Houses in the street order things. Carry the order to their doorstep before the timer runs out for double pay, then buy delivery vans to do it for you.',
  race: 'Race cars lap the track and pull into your pit lane for new parts. Make the parts, carry them to the car before it gives up, and get paid double.',
  robot: 'Make batteries and robot parts. Every machine except the battery maker runs on power, so keep the generator topped up with batteries, or the factory stops.',
  camp: 'Chop trees in the forest for logs and sell them. When night falls, keep the campfire burning so campers keep coming.',
};
const HELP_EXTRA = {
  ghost: '<li><b>Stand next to a ghost</b> and your lantern catches it in a jar. A <b>brighter lantern</b> reaches further. <b>Ghost hunters</b> and <b>ghost lamps</b> catch them too. Catch ghosts heading for the shop before they scare customers.</li>',
  fort: '<li><b>Walk near a UFO</b> and your blaster zaps it for crystals. UFOs that reach the end of the path take things from your counter. Build a <b>ballista, cannon, catapult and turret</b> along the path, and hire <b>soldiers</b>.</li>',
  arcade: '<li><b>Buy arcade games</b> in the hall. Stand on the pink <b>Tokens</b> mat to fill a game with tokens and pick up its coins. <b>Attendants</b> fill the games for you.</li>',
  hex: '<li><b>Buy new land</b> on the square at the edge of the island. Each piece makes <b>royal gold</b>: walk onto it to collect it. Full land sends gold to the cart, and <b>villagers</b> collect it too.</li>',
  city: '<li><b>Start a building site</b>, then stand on its orange <b>Bricks</b> mat to add bricks. Each finished floor pays <b>rent</b>: stand on the mat to collect it. <b>Builders</b> carry bricks for you.</li>',
  snack: '<li><b>Drive-through</b> cars buy lots at once. Catch <b>thieves</b> by running into them.</li>',
  space: '<li><b>Walk into the aliens</b> past the blue force field. Your shield zaps them and they drop <b>royal jelly</b>. A bigger shield zaps faster.</li><li><b>Laser troopers</b> hunt aliens and bring the jelly back. <b>Laser cannons</b> zap aliens near them and beam the jelly to the jelly tank.</li><li>If an alien <b>raids</b> your counter, run over and zap it!</li>',
  farm: '<li><b>Stand next to an apple tree</b> in the orchard to pick its apples. They grow back.</li><li><b>Crows</b> land on trees and eat the apples. Run to the tree to shoo them. <b>Scarecrows</b> keep crows away from trees near them.</li><li><b>Fruit pickers</b> pick apples for you, and <b>picker sheds</b> send apples to the apple barrel.</li>',
  pirate: '<li><b>Stand on a red X</b> on the beach to dig up treasure. Each X moves somewhere new once it is dug.</li><li><b>Pirates row in</b> from the sea and try to steal from your counter. Catch them, or build <b>shore cannons</b> to sink their boats first.</li><li><b>Deckhands</b> dig for you, and <b>digger shacks</b> send treasure to the treasure pile.</li>',
  town: '<li>Houses in the street <b>order things</b>. Carry what they want to the orange <b>Deliver</b> mat at their door before the timer runs out. Deliveries pay double.</li><li><b>Delivery vans</b> take orders for you when the counter has everything the house wants.</li>',
  race: '<li>Race cars <b>pull into the pit lane</b> and show what they need. Carry it to the red <b>Pit</b> mat next to the car before it gives up. Pit stops pay double.</li><li><b>Pit crew</b> carry parts to the cars for you, and you can open more <b>pit boxes</b> for more cars.</li>',
  robot: '<li>Every machine except the battery maker needs <b>power</b>. Carry batteries to the big <b>generator</b> in the yard to charge it. If it runs out, the machines stop.</li><li><b>Solar panels</b> charge the generator slowly by themselves, and <b>robot helpers</b> bring it batteries when it runs low.</li><li>Catch <b>rogue robots</b> before they get away with your parts.</li>',
  camp: '<li>Catch <b>thieves</b> by running into them before they get away with your logs and fish.</li><li><b>Stand next to a tree</b> in the forest to chop it for logs. A sharper axe chops faster.</li><li><b>At night</b> campers only come while the <b>campfire</b> burns, and they pay more. Walk to it with logs to add them. Keep it going all night for a bonus.</li><li><b>Lumberjacks</b> chop trees and keep the fire going. <b>Woodcutter huts</b> chop trees nearby and send the logs to the log pile.</li>',
};
function showHelp() {
  const wd = W(), first = wd.lines[0].name.toLowerCase();
  showModal(`<h2>How to play</h2><ol>
    <li><b>Move</b>: drag anywhere on the screen (or use the arrow keys).</li>
    <li>${wd.id === 'space' ? '<b>Zap aliens</b> for royal jelly, and <b>walk to a machine</b> to pick up what it makes' : wd.id === 'camp' ? '<b>Chop trees</b> for logs, and <b>walk to a machine</b> to pick up what it makes' : wd.id === 'farm' ? '<b>Pick apples</b> from the trees, and <b>walk to a vegetable patch</b> to pick up what it grows' : wd.id === 'pirate' ? '<b>Dig up treasure</b> on the beach, and <b>walk to a machine</b> to pick up what it makes' : `<b>Walk to a machine</b> to pick up the ${first} it makes`}. They stack up in your arms.</li>
    <li><b>Walk to the orange Drop mat</b> to put them on the counter.</li>
    <li>Customers take what they want. <b>Stand on the green Serve mat</b> so they can pay.</li>
    <li><b>Walk onto the yellow Money mat</b> by the counter to pick up the coins. They pile up on your back.</li>
    <li><b>Stand still on a square</b> to spend the coins on your back on it (walking across one quickly doesn't spend anything): new machines, faster machines, a bigger stack, running shoes and a cashier.</li>
    <li><b>Hire workers</b> on the person square (up to 8). They carry from the machines to the counter for you, and carry more when you buy a bigger stack.</li>
    <li><b>Belts</b> carry things from a machine to the counter by themselves.</li>${HELP_EXTRA[wd.id]}
    <li><b>Bosses</b> turn up now and then and head for your counter. Stand next to one to fight it and win a big prize, or it grabs half your stock.</li>
    <li><b>Rush mode</b> (the stopwatch button) gives you 3 minutes to sell as much as you can. Try to beat your best!</li>
    <li><b>VIPs</b> with a gold crown pay 3 times as much, but they won't wait forever. In <b>rush hour</b> everyone pays more.</li>
    <li>Tap the <b>goal</b> at the top when it turns green to collect a reward.</li>
    <li>Build all six machines, then buy the star square to open a new world.</li></ol>
    <button class="go" data-close>Got it!</button>`);
}
function showModal(html) { $('mbox').innerHTML = html; $('modal').classList.add('on'); }
function hideModal() { $('modal').classList.remove('on'); }
$('modal').addEventListener('click', e => {
  const g = e.target.closest('[data-go]'); if (g) { hideModal(); goWorld(+g.dataset.go); return; }
  if (e.target.closest('[data-collect]') || (pendingAway && e.target.id === 'modal')) { collectAway(); hideModal(); return; }
  if (e.target.closest('[data-rush]')) { audioInit(); hideModal(); startRush(); return; }
  if (e.target.closest('[data-close]') || e.target.id === 'modal') { audioInit(); play('tap'); hideModal(); }
});
let pendingAway = null;
function offerAway() {
  const off = D.awayEarnings(S); S.last = Date.now();
  const tot = off.perWorld.reduce((a, b) => a + b, 0);
  if (off.secs < 30 || tot < 1) return false;
  pendingAway = off.perWorld;
  const mins = Math.round(off.secs / 60);
  const away = mins >= 60 ? `${Math.floor(mins / 60)} hour${mins >= 120 ? 's' : ''}` : `${Math.max(1, mins)} minute${mins === 1 ? '' : 's'}`;
  const rows = off.perWorld.map((v, k) => v >= 1 ? `<div><b>${D.fmt(v)}</b> ${D.WORLDS[k].coin} in the ${D.WORLDS[k].name}</div>` : '').join('');
  showModal(`<h2>Welcome back!</h2><p>You were away for ${away}. Your workers kept selling:</p><div class="rows">${rows}</div><button class="go" data-collect>Collect</button>`);
  return true;
}
function collectAway() {
  if (!pendingAway) return;
  audioInit();
  pendingAway.forEach((v, k) => { S.worlds[k].coins += v; });
  pendingAway = null;
  const c = centre(); flyCoins(c.x, c.y, 14); confetti(c.x, c.y, 30); play('welcome'); save();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
  else { last = performance.now(); if (!$('modal').classList.contains('on')) offerAway(); }
});
window.addEventListener('pagehide', save);

// ---------- top buttons ----------
const SPK_ON = '<svg viewBox="0 0 24 24" fill="#3a2340"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5c1.6 1.8 1.6 5.2 0 7M18.5 6c3 3.3 3 8.7 0 12" stroke="#3a2340" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
const SPK_OFF = '<svg viewBox="0 0 24 24" fill="#3a2340"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" stroke="#3a2340" stroke-width="2.2" stroke-linecap="round"/></svg>';
function drawMute() { $('bmute').innerHTML = S.muted ? SPK_OFF : SPK_ON; }
$('bmute').addEventListener('click', () => { audioInit(); S.muted = !S.muted; drawMute(); play('tap'); save(); });
$('bworld').addEventListener('click', () => { audioInit(); play('tap'); showWorlds(); });
$('bhelp').addEventListener('click', () => { audioInit(); play('tap'); showHelp(); });
$('brush').addEventListener('click', () => { audioInit(); play('tap'); if (challenge.on) return; showRush(); });
['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));

// ---------- start ----------
async function start(hot) {
  S = D.loadSave(hot && hot.v === 2 ? hot : readStored());
  window.claude?.hot?.snapshot?.(() => snapshot());
  drawMute();
  setupRenderer();
  await loadWorld(S.world, (n, tot) => { $('lbar').style.width = (n / tot * 100) + '%'; });
  buildWorld(); $('wname').textContent = W().name;
  $('loading').classList.add('off');
  // redraw the floor signs once the rounded font has loaded
  document.fonts?.ready?.then(() => { for (const id in pads) pads[id].dirty = true; for (const m of mats) m.draw(); });
  if (!offerAway() && !S.seenHelp) { S.seenHelp = true; showHelp(); }
  last = performance.now();
  if (!T) requestAnimationFrame(frame);
  if (T && T.ready) T.ready({ S: () => S, frame, goWorld, scene: () => scene, camera: () => camera, player: () => player, workers: () => workers, customers: () => customers, pads: () => pads, keys, joy, save, refreshPads, inst, itemModel, D, thieves: () => thieves, boss: () => boss, challenge, startRush, spawnBoss, ghosts: () => ghosts, ghostLamps: () => ghostLamps, ufos: () => ufos, towers: () => towers, cabs: () => cabs, gamers: () => gamers, lands: () => lands, sites: () => sites, crows: () => crows, boats: () => boats, houses: () => houses, vans: () => vans, racers: () => racers, pits: () => pits, aliens: () => aliens, gjelly: () => gjelly, cannons: () => cannons, trees: () => trees, huts: () => huts, night: () => night });
}
if (window.claude?.hot?.ready) window.claude.hot.ready(d => start(d)); else start(window.claude?.hot?.data);
