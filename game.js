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
const SLOTS = [[-0.7, -3.3], [-3.2, -3.3], [-5.7, -3.3], [-0.7, 1.4], [-3.2, 1.4], [-5.7, 1.4]];
const TRAY = k => ({ x: SLOTS[k][0] - 0.55, z: SLOTS[k][1] + 1.3 });
const UPPAD = k => ({ x: SLOTS[k][0] + 0.7, z: SLOTS[k][1] + 1.3 });
const COUNTER = { x: 3.7, z: -1.7, w: 2.8, d: 1.0 };
const DROP = { x: 1.75, z: -1.7 };   // stand here to put things on the counter
const CASH = { x: 3.9, z: -2.85 };   // stand here to take payment
const PILE = { x: 2.3, z: -0.35 };   // money piles up here
const QX = 4.5, QZ0 = -0.6, QGAP = 0.95;
const BOUND = { x0: -7.2, x1: 6.3, z0: -5.2, z1: 5.4 };
const GPAD = { bag: [-5.6, 4.75], spd: [-3.8, 4.75], wk: [-2.0, 4.75], cash: [-0.2, 4.75], world: [1.9, 4.6], drive: [2.7, 1.3], price: [1.6, 3.0], shop: [3.5, 3.0] };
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
function inst(kit, name, size = 1, rot = 0) {
  const t = loaded[kit + '/' + name];
  const g = new THREE.Group();
  if (!t) { g.userData = { h: 0.3, anims: [] }; return g; }
  const m = t.skinned ? skClone(t.scene) : t.scene.clone();
  const s = t.box.getSize(new THREE.Vector3()), c = t.box.getCenter(new THREE.Vector3());
  const k = size / Math.max(s.x, s.y, s.z, 1e-3);
  m.position.set(-c.x * k, -t.box.min.y * k, -c.z * k); m.scale.setScalar(k);
  const inner = new THREE.Group(); inner.add(m); inner.rotation.y = rot; g.add(inner);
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
  const goal = new THREE.Vector3(clamp(p.x, -3.5, 3.2), 0, clamp(p.z, -2.2, 2.4));
  if (snap) camTarget.copy(goal); else camTarget.lerp(goal, 1 - Math.exp(-dt * 4));
  const pitch = 0.98;
  camera.position.set(camTarget.x, Math.sin(pitch) * camDist, camTarget.z + Math.cos(pitch) * camDist);
  camera.lookAt(camTarget.x, 0, camTarget.z - 0.4);
}

// ---------- world state that lives only while playing ----------
let player = null, workers = [], customers = [], flyers = [], pads = {}, padTex = {}, machines = [], trays = [], counterStacks = [], pileGroup = null, cashierObj = null, arrow = null, decor = {}, mixers = [];
let spawnT = 2, gameT = 0;
const itemPool = {}; // product index -> list of spare item objects
function itemSize(p) { return W().lines[p].item[1] === 'pizza' ? 0.5 : 0.42; }
function getItem(p) {
  const pool = itemPool[p] || (itemPool[p] = []);
  let o = pool.pop();
  if (!o) { const l = W().lines[p]; o = inst(l.item[0], l.item[1], itemSize(p)); o.userData.h = clamp(o.userData.h, 0.1, 0.32); root.add(o); }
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
  const extra = {
    snack: [['factory', 'robot-arm-a'], ['factory', 'robot-arm-b'], ['factory', 'box-small'], ['factory', 'box-large'], ['factory', 'cone'], ['shop', 'display-bread'], ['shop', 'display-fruit'], ['shop', 'shelf-boxes'], ['shop', 'freezers-standing'], ['shop', 'wall'], ['shop', 'wall-window'], ['shop', 'gacha-machine']],
    space: [['space', 'rocket_baseA'], ['space', 'rocket_fuelA'], ['space', 'rocket_sidesA'], ['space', 'rocket_topA'], ['space', 'platform_large'], ['space', 'crater'], ['space', 'craterLarge'], ['space', 'rock_largeB'], ['space', 'structure_detailed']],
    camp: [['camp', 'structure-canvas'], ['camp', 'signpost'], ['camp', 'barrel'], ['camp', 'tree-autumn'], ['camp', 'grass-large'], ['camp', 'fence'], ['camp', 'campfire-pit'], ['camp', 'rock-flat-grass'], ['camp', 'box-large']],
  }[wd.id];
  return list.concat(extra);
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
  player = null; workers = []; customers = []; cars = []; beltItems = []; beltGroup = null; driveGroup = null; flyers = []; pads = {}; machines = []; trays = []; counterStacks = []; pileGroup = null; cashierObj = null; arrow = null; decor = {}; mixers = []; mats.length = 0;
  for (const k in itemPool) delete itemPool[k];
  $('tags').innerHTML = '';
}
function buildWorld() {
  clearWorld();
  const wd = W(), id = wd.id, s = sw();
  document.documentElement.style.setProperty('--sky1', '#' + new THREE.Color(wd.sky[0]).getHexString());
  document.documentElement.style.setProperty('--sky2', '#' + new THREE.Color(wd.sky[1]).getHexString());
  scene.getObjectByName('hemi').color.set(id === 'space' ? 0xc9b8ff : 0xffffff);
  scene.getObjectByName('hemi').groundColor.set(wd.ground);
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshLambertMaterial({ color: wd.ground }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; root.add(ground);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(BOUND.x1 - BOUND.x0 + 1.2, BOUND.z1 - BOUND.z0 + 1.0), new THREE.MeshLambertMaterial({ color: wd.floor }));
  floor.rotation.x = -Math.PI / 2; floor.position.set((BOUND.x0 + BOUND.x1) / 2, 0.005, (BOUND.z0 + BOUND.z1) / 2); floor.receiveShadow = true; root.add(floor);
  buildDecor(id);
  // counter
  const cm = new THREE.Mesh(new THREE.BoxGeometry(COUNTER.w, 0.75, COUNTER.d), new THREE.MeshLambertMaterial({ color: wd.counterColor }));
  cm.position.set(COUNTER.x, 0.375, COUNTER.z); cm.castShadow = cm.receiveShadow = true; root.add(cm);
  const top = new THREE.Mesh(new THREE.BoxGeometry(COUNTER.w + 0.12, 0.08, COUNTER.d + 0.12), new THREE.MeshLambertMaterial({ color: 0xffffff }));
  top.position.set(COUNTER.x, 0.79, COUNTER.z); top.receiveShadow = true; root.add(top);
  add(inst(wd.register[0], wd.register[1], 0.65), COUNTER.x + 1.0, 0.83, COUNTER.z, Math.PI);
  makeMat(DROP.x, DROP.z, 1.2, 1.0, '#ff8a3c', 'Drop', 'down');
  makeMat(CASH.x, CASH.z, 1.2, 1.0, '#2fbf71', 'Serve', 'coin');
  for (let i = 0; i < 6; i++) counterStacks.push([]);
  pileGroup = new THREE.Group(); pileGroup.position.set(PILE.x, 0, PILE.z); root.add(pileGroup);
  // machines and their trays
  wd.lines.forEach((l, i) => {
    const [x, z] = SLOTS[i];
    const g = new THREE.Group(); g.position.set(x, 0, z); root.add(g);
    const src = inst(l.src[0], l.src[1], id === 'snack' ? 1.35 : 1.25, id === 'snack' ? Math.PI / 2 : 0); g.add(src);
    const sign = inst(l.item[0], l.item[1], 0.6); sign.position.y = (src.userData.h || 1.2) + 0.45; g.add(sign);
    const tr = TRAY(i);
    const tray = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.08, 0.9), new THREE.MeshLambertMaterial({ color: 0xffffff }));
    tray.position.set(tr.x, 0.04, tr.z); tray.receiveShadow = true; root.add(tray);
    machines.push({ g, src, sign, tray, t: 0, bounce: 0, reveal: undefined });
    trays.push([]);
  });
  // characters
  const hero = inst(wd.hero[0], wd.hero[1], 0.85);
  player = { o: add(hero, 0.6, 0, -0.6, 0), a: animated(hero), stack: [], incoming: 0, tick: 0, h: hero.userData.h };
  for (let k = 0; k < s.workers; k++) addWorker(false);
  if (s.cashier) addCashier(false);
  arrow = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.5, 14), new THREE.MeshBasicMaterial({ color: 0xffd23f }));
  arrow.rotation.x = Math.PI; arrow.visible = false; root.add(arrow);
  // rebuild piles from the save
  for (let i = 0; i < 6; i++) { syncTray(i); syncCounter(i); }
  syncPile();
  refreshMachines(true);
  buildBelts(); buildDrive(); rush = { on: 0, next: rnd(120, 200) }; carT = 3;
  refreshPads();
  spawnT = 1.5;
  updateCamera(0, true);
}
function buildDecor(id) {
  if (id === 'snack') {
    for (let z = -4.5; z <= 4.5; z += 1) add(inst('shop', z % 2 ? 'wall-window' : 'wall', 1), 7.1, 0, z - 0.5, -Math.PI / 2);
    for (let x = -6.5; x <= 4.5; x += 1) add(inst('shop', x % 2 ? 'wall' : 'wall-window', 1), x, 0, -5.9);
    add(inst('shop', 'freezers-standing', 1.1), -7.9, 0, -1.0, Math.PI / 2);
    add(inst('shop', 'shelf-boxes', 1), 2.0, 0, -5.1);
    add(inst('shop', 'gacha-machine', 0.9), 4.4, 0, -4.9);
    add(inst('shop', 'display-bread', 0.8), 2.4, 0, -2.9);
    add(inst('factory', 'robot-arm-a', 2.2), -7.0, 0, -5.0);
    add(inst('factory', 'robot-arm-b', 2.2), -7.2, 0, 5.0);
    add(inst('factory', 'box-large', 0.8), 0.9, 0, -5.0, 0.3);
    add(inst('factory', 'box-small', 0.55), 0.2, 0, -5.1, -0.2);
    add(inst('factory', 'cone', 0.45), 6.0, 0, 5.4);
  } else if (id === 'space') {
    add(inst('space', 'platform_large', 2.6), 8.6, 0, -3.6);
    const rocket = new THREE.Group(); let y = 0;
    for (const p of ['rocket_baseA', 'rocket_fuelA', 'rocket_sidesA', 'rocket_topA']) { const o = inst('space', p, 1.3); o.position.y = y; y += o.userData.h * 0.98; rocket.add(o); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 14), new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, opacity: 0.9 }));
    flame.rotation.x = Math.PI; flame.position.y = -0.5; flame.visible = false; rocket.add(flame);
    rocket.userData = { flame, t: 0, phase: 'wait', wait: 12, baseY: 0.1 };
    decor.rocket = add(rocket, 8.6, 0.1, -3.6);
    add(inst('space', 'structure_detailed', 1.5), -7.0, 0, -5.4);
    add(inst('space', 'craterLarge', 1.8), -7.6, 0.01, 4.6);
    add(inst('space', 'crater', 1.3), 1.0, 0.01, -5.8);
    add(inst('space', 'rock_largeB', 1.1), 6.6, 0, 5.4);
    const g = new THREE.BufferGeometry(), p = [];
    for (let i = 0; i < 300; i++) { const a = rnd(0, Math.PI * 2), r = rnd(14, 40); p.push(Math.cos(a) * r, rnd(-0.2, 0.05), Math.sin(a) * r - 6); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12 })));
  } else {
    add(inst('camp', 'structure-canvas', 1.6), COUNTER.x, 0, COUNTER.z - 0.15);
    add(inst('camp', 'signpost', 0.9), 2.0, 0, -3.0);
    add(inst('camp', 'barrel', 0.55), -7.7, 0, -3.6);
    add(inst('camp', 'box-large', 0.6), -7.8, 0, -4.4);
    add(inst('camp', 'campfire-pit', 0.7), -7.6, 0, 3.0);
    decor.fire = new THREE.PointLight(0xff9a3a, 4, 4); decor.fire.position.set(-7.6, 0.6, 3.0); root.add(decor.fire);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 8), new THREE.MeshBasicMaterial({ color: 0xffb03a })); fl.position.set(-7.6, 0.3, 3.0); root.add(fl); decor.flame = fl;
    [[-7.8, -5.4], [-8.4, 0.6], [-7.6, 5.0], [7.6, -5.6], [7.9, 5.4], [0.5, -6.2], [-3.5, -6.3], [3.5, 6.4], [-3.0, 6.2]].forEach(([x, z], k) => add(inst('camp', k % 2 ? 'tree-autumn' : 'tree', rnd(1.4, 2.0)), x, 0, z, rnd(0, 6)));
    for (let k = 0; k < 14; k++) add(inst('camp', 'grass-large', 0.5), rnd(-7.5, 7.5), 0, k % 2 ? rnd(-6.2, -5.4) : rnd(5.6, 6.4), rnd(0, 6));
    for (let x = -6.5; x <= 4.5; x += 1) add(inst('camp', 'fence', 1), x, 0, 5.9);
    add(inst('camp', 'rock-flat-grass', 0.9), -7.6, 0, -2.6);
  }
}
function addWorker(pop) {
  const wd = W();
  const o = inst(wd.worker[0], wd.worker[1], 0.8);
  add(o, DROP.x - 0.6 - (workers.length % 4) * 0.4, 0, DROP.z + 0.8 + Math.floor(workers.length / 4) * 0.4);
  const wk = { o, a: animated(o), stack: [], incoming: 0, tick: 0, state: 'idle', target: -1, wait: rnd(0.2, 1), h: o.userData.h };
  workers.push(wk);
  if (pop) { const at = toScreen(o.position); confetti(at.x, at.y, 20); }
}
function addCashier(pop) {
  const wd = W();
  const o = inst(wd.cashier[0], wd.cashier[1], 0.8);
  cashierObj = { o: add(o, CASH.x + 0.3, 0, CASH.z - 0.2, 0), a: animated(o) };
  setAct(cashierObj.a, 'idle');
  if (pop) { const at = toScreen(o.position); confetti(at.x, at.y, 20); }
}
function refreshMachines(first) {
  const s = sw();
  machines.forEach((m, i) => {
    const on = s.mach[i] > 0;
    if (!first && on && !m.g.visible) m.reveal = 0;
    m.g.visible = on; m.tray.visible = on;
  });
}

// ---------- stacks of things (trays, counter, carried, money) ----------
function syncTray(i) {
  const n = Math.min(sw().tray[i], 16), arr = trays[i], tr = TRAY(i);
  while (arr.length > n) freeItem(i, arr.pop());
  while (arr.length < n) { const o = getItem(i); arr.push(o); }
  arr.forEach((o, k) => { const col = k % 4, row = Math.floor(k / 4); o.position.set(tr.x - 0.2 + (col % 2) * 0.4, 0.09 + row * itemH(i), tr.z - 0.2 + Math.floor(col / 2) * 0.4); o.rotation.y = 0.3 * k; });
}
function counterSpot(p, k) { return { x: COUNTER.x - 1.1 + (p % 3) * 0.55, y: 0.83 + k * itemH(p), z: COUNTER.z - 0.22 + Math.floor(p / 3) * 0.44 }; }
function syncCounter(p) {
  const n = Math.min(sw().stock[p], 8), arr = counterStacks[p];
  while (arr.length > n) freeItem(p, arr.pop());
  while (arr.length < n) arr.push(getItem(p));
  arr.forEach((o, k) => { const c = counterSpot(p, k); o.position.set(c.x, c.y, c.z); o.rotation.y = 0.4 * k; });
}
const coinGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.06, 16), coinMat = new THREE.MeshLambertMaterial({ color: 0xffcf33 });
function syncPile() {
  const n = Math.min(40, Math.ceil(sw().pile > 0 ? Math.max(1, Math.log2(1 + sw().pile) * 3) : 0));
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
  sw().mach.forEach((lvl, i) => { if (lvl) out.push({ c: true, x: SLOTS[i][0], z: SLOTS[i][1], r: 0.75 }); });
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
  p.x = clamp(p.x, BOUND.x0, BOUND.x1); p.z = clamp(p.z, BOUND.z0, BOUND.z1);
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
    o.position.x += inp.x * sp * dt; o.position.z += inp.z * sp * dt;
    collide(o.position); faceTo(o, inp.x, inp.z, dt, 16); moveAnim(car, true, dt);
  } else moveAnim(car, false, dt);
  serveActions(car, dt, D.BAG[s.bag], true);
  // paying on squares
  for (const id in pads) {
    const pad = pads[id], d = pad.def, half = (d.big ? 0.75 : 0.55) + 0.1;
    if (Math.abs(o.position.x - d.x) < half && Math.abs(o.position.z - d.z) < half) payPad(pad, dt);
  }
  // scoop up money
  if (s.pile > 0 && dist2(o.position, PILE.x, PILE.z) < 0.9) collectPile();
  player.atCash = dist2(o.position, CASH.x, CASH.z) < 0.65;
}
// shared by the player and workers: pick up at trays, drop at the counter
function serveActions(car, dt, cap, isPlayer) {
  const s = sw(), o = car.o;
  car.tick -= dt; if (car.tick > 0) return;
  // pick up
  for (let i = 0; i < 6; i++) {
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
  if (car.stack.length && dist2(o.position, DROP.x, DROP.z) < 1.1) {
    const p = car.stack.pop();
    const from = stackTop(car);
    fly(p, from, () => { const c = counterSpot(p, Math.min(s.stock[p], 7)); return new THREE.Vector3(c.x, c.y, c.z); }, 0.22, 'stock', () => { s.stock[p]++; syncCounter(p); });
    if (isPlayer) play('tap', { gap: 40, rate: 0.9 + Math.random() * 0.3 });
    car.tick = 0.07;
  }
}
function collectPile() {
  const s = sw(), v = s.pile;
  s.pile = 0; s.coins += v; syncPile();
  const at = toScreen(new THREE.Vector3(PILE.x, 0.3, PILE.z));
  flyCoins(at.x, at.y, Math.min(10, 2 + Math.floor(Math.log2(1 + v))));
  floatText(at.x, at.y - 20, '+' + D.fmt(v));
  play('coin', { gap: 50 });
  refreshPads();
}

// ---------- workers ----------
function updateWorkers(dt) {
  const s = sw(), cap = D.workerCarry(s.bag), sp = 2.4;
  for (const wk of workers) {
    if (wk.a) wk.a.mixer.update(dt);
    if (wk.state === 'idle') {
      moveAnim(wk, false, dt);
      wk.wait -= dt; if (wk.wait > 0) continue;
      let best = -1, bc = 0;
      s.mach.forEach((lvl, i) => { if (lvl && s.tray[i] > bc && !workers.some(o => o !== wk && o.target === i && o.state === 'toTray')) { bc = s.tray[i]; best = i; } });
      if (best < 0 && workers.length) s.mach.forEach((lvl, i) => { if (lvl && s.tray[i] > bc) { bc = s.tray[i]; best = i; } });
      if (best >= 0) { wk.state = 'toTray'; wk.target = best; } else wk.wait = 0.6;
    } else if (wk.state === 'toTray') {
      const tr = TRAY(wk.target);
      const there = walkTo(wk, tr.x + 0.55, tr.z + 0.3, sp, dt);
      if (there) { serveActions(wk, dt, cap, false); if (wk.stack.length + wk.incoming >= cap || (s.tray[wk.target] === 0 && wk.incoming === 0 && wk.stack.length)) wk.state = 'toCounter'; else if (s.tray[wk.target] === 0 && !wk.stack.length && !wk.incoming) { wk.state = 'idle'; wk.wait = 0.5; } }
    } else if (wk.state === 'toCounter') {
      const there = walkTo(wk, DROP.x - 0.35, DROP.z + 0.55, sp, dt);
      if (there) { serveActions(wk, dt, cap, false); if (!wk.stack.length) { wk.state = 'idle'; wk.wait = 0.2; wk.target = -1; } }
    }
    placeStack(wk);
  }
}

// ---------- customers, VIPs and drive-through cars ----------
const tags = $('tags');
const DRIVE_X = 6.0, DRIVE_Z0 = COUNTER.z, DRIVE_GAP = 1.7, MAX_CARS = 3;
let cars = [], rush = { on: 0, next: 150 }, driveGroup = null;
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
  if (done && !s.cashier && c.state !== 'leave') { c.tag.innerHTML = '<span>Pay!</span>'; c.tag.classList.add('pay'); return; }
  c.tag.classList.remove('pay');
  let h = c.vip ? '<b class="crown">VIP</b>' : '';
  h += c.wants.map(w => `<img src="./icons/${wd.lines[w.p].icon}.png" alt=""><span>${w.got}/${w.qty}</span>`).join('');
  if (c.vip && c.patience < 30) h += `<span class="tm">${Math.ceil(c.patience)}s</span>`;
  c.tag.innerHTML = h;
}
function spawnCustomer() {
  const s = sw(), wd = W();
  if (!builtLines().length) return;
  const vip = s.sold >= 15 && !customers.some(c => c.vip && c.state !== 'leave') && Math.random() < 0.12;
  const name = pick(wd.customers);
  const o = inst(wd.customerKit, name, vip ? 0.9 : 0.8);
  add(o, QX + rnd(-0.2, 0.2), 0, 8, Math.PI);
  const c = { o, a: animated(o), wants: makeWants(vip ? 'vip' : 'walk'), vip, state: 'queue', tick: 0, stack: [], h: o.userData.h, patience: vip ? 120 : 1e9 };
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
    const w = c.wants.find(w => w.got < w.qty && s.stock[w.p] > 0);
    if (w) {
      s.stock[w.p]--; syncCounter(w.p);
      const c0 = counterSpot(w.p, s.stock[w.p]);
      fly(w.p, new THREE.Vector3(c0.x, c0.y, c0.z), () => c.car ? c.o.position.clone().setY(0.9) : stackTop(c), 0.25, 'buy', () => { if (!c.car) c.stack.push(w.p); c.landed = (c.landed || 0) + 1; });
      w.got++; c.tick = 0.2; drawTag(c);
    }
  }
  const done = c.wants.every(w => w.got >= w.qty) && (c.landed || 0) >= wantTotal(c);
  if (done && (s.cashier || player.atCash)) {
    const base = c.wants.reduce((t, w) => t + w.qty * W().lines[w.p].price, 0);
    const v = Math.round(base * D.PRICE_UP[s.price] * (c.vip ? D.VIP_MULT : 1) * (c.car ? D.CAR_MULT : 1) * (rush.on > 0 ? D.RUSH_MULT : 1));
    c.wants.forEach(w => { s.soldBy[w.p] += w.qty; });
    s.sold += wantTotal(c); if (c.vip) s.vip++; if (c.car) s.cars++;
    c.state = 'leave'; c.value = v;
    payToPile(v, c.car);
    if (c.a) setAct(c.a, 'emote-yes');
    play(c.vip || c.car ? 'gift' : 'coin', { gap: 40, rate: 1.2 });
    c.tag.className = 'tag happy'; c.tag.innerHTML = `<span>${c.vip ? 'VIP ' : ''}+${D.fmt(v)}</span>`; setTimeout(() => { c.tag.style.opacity = '0'; }, 1000);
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
  if (s.sold >= 30) {
    if (rush.on > 0) { rush.on -= dt; if (rush.on <= 0) { rush.next = rnd(150, 240); } }
    else { rush.next -= dt; if (rush.next <= 0) { rush.on = 40; play('world'); const c = centre(); floatText(c.x, c.y - 60, 'Rush hour!', true); } }
  }
  const rate = shop.rate * (rush.on > 0 ? 2 : 1);
  spawnT -= dt;
  const waiting = customers.filter(c => c.state !== 'leave').length;
  if (spawnT <= 0 && waiting < shop.q) { spawnCustomer(); spawnT = rnd(2.2, 4.2) * (s.cashier ? 0.8 : 1) / (1 + 0.2 * (s.mach.filter(Boolean).length - 1) + 0.15 * s.workers) / rate; }
  if (s.drive) {
    carT -= dt;
    if (carT <= 0 && cars.filter(c => c.state !== 'leave').length < MAX_CARS) { spawnCar(); carT = rnd(8, 14) / rate; }
  }
  // people leaving
  for (let k = customers.length - 1; k >= 0; k--) {
    const c = customers[k];
    if (c.a) c.a.mixer.update(dt);
    if (c.state === 'leave') {
      walkTo(c, 9.5, QZ0 - 1.4, 2.2, dt); placeStack(c); placeTag(c, (c.h || 0.8) + 0.35);
      if (c.o.position.x > 9.2) { root.remove(c.o); c.tag.remove(); for (const v of c.vis || []) freeItem(v.p, v.o); customers.splice(k, 1); }
    }
  }
  let qi = 0;
  for (const c of customers) {
    if (c.state === 'leave') continue;
    const slot = qi++, there = walkTo(c, QX, QZ0 + slot * QGAP, 2.2, dt);
    if (there) faceTo(c.o, 0, -1, dt, 6);
    if (c.vip) { c.patience -= dt; if (c.patience <= 0) { c.state = 'leave'; c.tag.className = 'tag sad'; c.tag.innerHTML = '<span>Too slow!</span>'; setTimeout(() => { c.tag.style.opacity = '0'; }, 1200); continue; } if (Math.floor(c.patience) !== c.lastP) { c.lastP = Math.floor(c.patience); drawTag(c); } }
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
  if (rush.on > 0) { rb.textContent = `Rush hour! Customers pay more · ${Math.ceil(rush.on)}s`; rb.classList.add('on'); } else rb.classList.remove('on');
}
let carT = 3;
function payToPile(v, big) {
  const s = sw(), from = new THREE.Vector3(COUNTER.x + 1.0, 1.0, COUNTER.z);
  for (let k = 0; k < (big ? 3 : 1); k++) {
    const m = new THREE.Mesh(coinGeo, coinMat); m.position.copy(from); root.add(m);
    flyers.push({ o: m, p: -1, from, toFn: () => new THREE.Vector3(PILE.x, 0.2, PILE.z), t: -k * 0.08, dur: 0.35, kind: 'coin', onLand: k ? null : () => { s.pile += v; syncPile(); } });
  }
}
function buildDrive() {
  if (driveGroup) { root.remove(driveGroup); driveGroup = null; }
  if (!sw().drive) return;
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
function beltPath(i) {
  const tr = TRAY(i);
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
}
function updateBelts(dt) {
  const s = sw();
  for (const t of beltMats) t.offset.y -= dt * 2;
  s.belt.forEach((b, i) => {
    if (!b || !s.mach[i]) return;
    beltTimers[i] -= dt;
    if (beltTimers[i] <= 0 && s.tray[i] > 0) {
      beltTimers[i] = 0.45; s.tray[i]--; syncTray(i);
      const pth = beltPath(i), o = getItem(i);
      let total = 0; for (let k = 1; k < pth.length; k++) total += pth[k].distanceTo(pth[k - 1]);
      beltItems.push({ o, p: i, pth, d: 0, total });
    }
  });
  for (let k = beltItems.length - 1; k >= 0; k--) {
    const it = beltItems[k]; it.d += BELT_SPEED * dt * (it.d < BELT_Y ? 1.6 : 1);
    if (it.d >= it.total) {
      beltItems.splice(k, 1);
      const p = it.p, from = it.o.position.clone(); freeItem(p, it.o);
      fly(p, from, () => { const c = counterSpot(p, Math.min(s.stock[p], 7)); return new THREE.Vector3(c.x, c.y, c.z); }, 0.25, 'stock', () => { s.stock[p]++; syncCounter(p); });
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
  const built = s.mach.filter(Boolean).length;
  for (let i = 1; i < 6; i++) if (!s.mach[i] && s.mach[i - 1]) {
    const [x, z] = SLOTS[i];
    out.push({ id: `m${i}`, x, z: z + 0.2, cost: wd.lines[i].build, label: wd.lines[i].name, icon: wd.lines[i].icon, big: true, done: () => { s.mach[i] = 1; refreshMachines(); play('unlock'); } });
  }
  if (s.sold >= 3) s.mach.forEach((lvl, i) => {
    if (lvl && lvl < D.MAX_MACHINE_LVL) { const u = UPPAD(i); out.push({ id: `u${i}-${lvl}`, x: u.x, z: u.z, cost: D.upgradeCost(w, i, lvl), label: `Faster ${lvl + 1}`, glyph: 'up', done: () => { s.mach[i]++; play('boost'); } }); }
  });
  if (s.sold >= 5 && s.bag < D.BAG.length - 1) out.push({ id: `bag-${s.bag}`, x: GPAD.bag[0], z: GPAD.bag[1], cost: D.bagCost(s.bag), label: `Carry ${D.BAG[s.bag + 1]}`, glyph: 'bag', done: () => { s.bag++; play('boost'); } });
  if (built >= 2 && s.speed < D.SPEED.length - 1) out.push({ id: `spd-${s.speed}`, x: GPAD.spd[0], z: GPAD.spd[1], cost: D.speedCost(s.speed), label: 'Run faster', glyph: 'shoe', done: () => { s.speed++; play('boost'); } });
  if (s.sold >= 5 && s.workers < D.MAX_WORKERS) out.push({ id: `wk-${s.workers}`, x: GPAD.wk[0], z: GPAD.wk[1], cost: D.workerCost(s.workers), label: s.workers ? `Worker ${s.workers + 1}` : 'Hire worker', glyph: 'person', done: () => { s.workers++; addWorker(true); play('hire'); } });
  if (s.sold >= 8 && !s.cashier) out.push({ id: 'cash', x: GPAD.cash[0], z: GPAD.cash[1], cost: D.CASHIER_COST, label: 'Hire cashier', glyph: 'coin', done: () => { s.cashier = true; addCashier(true); play('hire'); } });
  if (s.sold >= 15) s.mach.forEach((lvl, i) => { if (lvl && !s.belt[i]) { const b = BELTPAD(i); out.push({ id: `belt${i}`, x: b.x, z: b.z, cost: D.beltCost(w, i), label: 'Belt', glyph: 'belt', done: () => { s.belt[i] = true; buildBelts(); play('boost'); } }); } });
  if (built >= 3 && !s.drive) out.push({ id: 'drive', x: GPAD.drive[0], z: GPAD.drive[1], cost: D.DRIVE_COST, label: 'Drive-through', glyph: 'car', big: true, done: () => { s.drive = true; buildDrive(); play('unlock'); } });
  if (built >= 2 && s.price < D.PRICE_UP.length - 1) out.push({ id: `price-${s.price}`, x: GPAD.price[0], z: GPAD.price[1], cost: D.priceCost(s.price), label: { snack: 'Tastier food', space: 'Shinier rocks', camp: 'Better tools' }[wd.id], glyph: 'tag', done: () => { s.price++; play('boost'); } });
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
    const pad = { def: d, mesh, tex, ctx: ctx || null, dirty: true, born: 0 };
    pads[d.id] = pad;
  }
  for (const id in pads) if (pads[id].ctx) drawPad(pads[id]);
}
let payFx = 0;
function payPad(pad, dt) {
  const s = sw(), d = pad.def, paid = s.paid[d.id] || 0, left = d.cost - paid;
  if (left <= 0) { finishPad(pad); return; }
  if (s.coins <= 0) return;
  const rate = Math.max(d.cost / 1.4, 12);
  const take = Math.min(left, s.coins, Math.max(1, rate * dt));
  s.coins -= take; s.paid[d.id] = paid + take;
  pad.dirty = true;
  payFx -= dt;
  if (payFx <= 0) { payFx = 0.09; const at = toScreen(new THREE.Vector3(d.x, 0.1, d.z)); flyCoinsTo(at.x, at.y); play('coin', { gap: 80, rate: 1.5, vol: 0.5 }); }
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
    if (s.tray[i] < D.trayCap(lvl)) {
      m.t += dt;
      if (m.t >= D.makeTime(w, i, lvl)) {
        m.t = 0; m.bounce = 1;
        const tr = TRAY(i), from = new THREE.Vector3(SLOTS[i][0], 1.0, SLOTS[i][1]);
        fly(i, from, () => new THREE.Vector3(tr.x, 0.2, tr.z), 0.3, 'tray', () => { s.tray[i] = Math.min(D.trayCap(lvl) + 2, s.tray[i] + 1); syncTray(i); });
        const hit = W().id === 'camp' ? (i === 1 || i === 4 ? 'mine' : 'chop') : W().id === 'space' ? 'zap' : 'pop';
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
  const front = customers.find(c => c.state !== 'leave');
  const near = (x, z) => dist2(car.o.position, x, z) < 1.2;
  if (front && front.got >= front.qty && !s.cashier && !car.atCash) return { x: CASH.x, z: CASH.z, msg: 'Stand on the green Serve mat to take their money' };
  if (s.pile >= 6 && !car.stack.length) return { x: PILE.x, z: PILE.z, msg: 'Pick up your money' };
  const fw = front && front.wants.find(w => w.got < w.qty && s.stock[w.p] === 0);
  if (fw && !car.stack.includes(fw.p) && s.tray[fw.p] > 0 && !s.belt[fw.p]) { const tr = TRAY(fw.p); if (!near(tr.x, tr.z)) return { x: tr.x, z: tr.z, msg: `The customer wants ${W().lines[fw.p].name.toLowerCase()}` }; }
  if (car.stack.length && (car.full || !s.tray.some((n, i) => s.mach[i] && n > 0) || car.stack.length >= 3)) return near(DROP.x, DROP.z) ? null : { x: DROP.x, z: DROP.z, msg: 'Put it on the counter at the orange Drop mat' };
  const pd = Object.values(pads).map(p => p.def).filter(d => s.coins + (s.paid[d.id] || 0) >= d.cost).sort((a, b) => a.cost - b.cost)[0];
  if (pd && !car.stack.length) return { x: pd.x, z: pd.z, msg: `Stand on the square to buy ${pd.label}` };
  if (!car.full) {
    let best = -1, bc = 0; s.tray.forEach((n, i) => { if (s.mach[i] && n > bc) { bc = n; best = i; } });
    if (best >= 0) { const tr = TRAY(best); return near(tr.x, tr.z) ? null : { x: tr.x, z: tr.z, msg: s.sold < 3 ? `Walk to the ${W().lines[best].name.toLowerCase()} to pick them up` : '' }; }
  }
  return null;
}
function updateGuide(dt) {
  goalT -= dt; if (goalT <= 0) { goalT = 0.25; goal = pickGoal(); const helpful = sw().sold < 40 || S.world > 0 && sw().sold < 20; $('hint').textContent = goal && helpful ? goal.msg || '' : ''; }
  const show = goal && (sw().sold < 60);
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

// ---------- the loop ----------
let last = performance.now(), saveT = 0, uiT = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; gameT += dt;
  // other open worlds keep earning if they have a cashier and a worker
  S.worlds.forEach((o, k) => { if (k !== S.world) o.coins += D.awayRate(o, k) * dt; });
  updatePlayer(dt); placeStack(player);
  if (player.a) player.a.mixer.update(dt);
  if (cashierObj && cashierObj.a) cashierObj.a.mixer.update(dt);
  updateWorkers(dt); updateCustomers(dt); updateMachines(dt); updateBelts(dt); updateFlyers(dt); updateGuide(dt); updateDecor(dt); updateGoal(dt);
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
  S.world = k; buildWorld(); $('wname').textContent = W().name; save();
  ld.classList.add('off'); switching = false;
  if (isNew) { play('world'); const c = centre(); confetti(c.x, c.y, 40); showModal(`<h2>Welcome to the ${W().name}!</h2><p>Same job, new things to sell. Your other worlds keep earning if they have a cashier and a worker.</p><button class="go" data-close>Let's go!</button>`); }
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
function showHelp() {
  const wd = W(), first = wd.lines[0].name.toLowerCase();
  showModal(`<h2>How to play</h2><ol>
    <li><b>Move</b>: drag anywhere on the screen (or use the arrow keys).</li>
    <li><b>Walk to a machine</b> to pick up the ${first} it makes. They stack up in your arms.</li>
    <li><b>Walk to the orange Drop mat</b> to put them on the counter.</li>
    <li>Customers take what they want. <b>Stand on the green Serve mat</b> so they can pay.</li>
    <li><b>Pick up the coins</b> next to the counter.</li>
    <li><b>Stand on a square</b> to spend coins on it: new machines, faster machines, a bigger stack, running shoes and a cashier.</li>
    <li><b>Hire workers</b> on the person square (up to 8). They carry from the machines to the counter for you, and carry more when you buy a bigger stack.</li>
    <li><b>Belts</b> carry things from a machine to the counter by themselves. <b>Drive-through</b> cars buy lots at once.</li>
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
  if (T && T.ready) T.ready({ S: () => S, frame, goWorld, scene: () => scene, camera: () => camera, player: () => player, workers: () => workers, customers: () => customers, pads: () => pads, keys, joy, save, refreshPads });
}
if (window.claude?.hot?.ready) window.claude.hot.ready(d => start(d)); else start(window.claude?.hot?.data);
