// Tinyworks Tycoon: the 3D scene, the game loop and the buttons.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone as skClone } from 'three/addons/utils/SkeletonUtils.js';
import * as D from './data.js';

const T = window.__TW_TEST__ || null; // node test hooks
const $ = id => document.getElementById(id);
const rnd = (a, b) => a + Math.random() * (b - a);
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const easeBack = t => { const c = 1.9; t -= 1; return 1 + (c + 1) * t * t * t + c * t * t; };

// ---------- layout of every world ----------
const LANES = 6, LANE_GAP = 1.55;
const laneZ = i => -((LANES - 1) * LANE_GAP) / 2 + i * LANE_GAP;
const SRC_X = -3.1, BELT_X0 = -2.1, BELT_X1 = 2.9, END_X = 3.25, TRAVEL = 2.6;
const BOUNDS = { x0: -4.3, x1: 6.2, z0: -5, z1: 5, y1: 1.6 };
// Turn models so they face the right way (radians about y), found by rendering them.
const ROT = { 'factory/conveyor-stripe': Math.PI / 2, 'factory/conveyor': Math.PI / 2, 'camp/floor-old': 0 };

// ---------- save ----------
let S;
function readStored() { try { return localStorage.getItem(D.SAVE_KEY); } catch (e) { return null; } }
function save() {
  if (!S) return;
  S.last = Date.now();
  const copy = JSON.parse(JSON.stringify(S));
  if (copy.worlds[S.world]) copy.worlds[S.world].coins += transitValue();
  try { localStorage.setItem(D.SAVE_KEY, JSON.stringify(copy)); } catch (e) { /* private mode */ }
}
const sw = () => S.worlds[S.world];
const W = () => D.WORLDS[S.world];

// ---------- sound ----------
const SFX = ['tap', 'pop', 'coin', 'ding', 'buy', 'boost', 'hire', 'unlock', 'world', 'welcome', 'launch', 'chop', 'mine', 'zap', 'gift', 'switch', 'clink'];
const VOL = { tap: .5, pop: .55, coin: .45, ding: .45, buy: .55, boost: .6, hire: .6, unlock: .6, world: .6, welcome: .6, launch: .4, chop: .5, mine: .35, zap: .3, gift: .6, switch: .5, clink: .35 };
let actx = null; const buf = {}; const lastPlay = {};
function audioInit() {
  if (actx) { if (actx.state === 'suspended') actx.resume().catch(() => {}); return; }
  const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
  actx = new AC();
  // iOS: play a silent buffer inside the touch to unlock audio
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

// ---------- three.js ----------
const view = $('view');
let renderer, scene, camera, root, clock = new THREE.Clock();
const loader = new GLTFLoader();
const cache = {};
// Models are packed per kit into assets/<kit>.json as base64 GLB (the page host can't serve .glb).
const kits = {};
function getKit(kit) {
  if (!kits[kit]) kits[kit] = fetch(`./assets/${kit}.json`).then(r => { if (!r.ok) throw new Error(r.status); return r.json(); });
  return kits[kit];
}
function b64buf(s) { const bin = atob(s), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); return u.buffer; }
function getModel(kit, name) {
  const k = kit + '/' + name;
  if (!cache[k]) cache[k] = getKit(kit).then(pack => new Promise((res, rej) => { if (!pack[name]) return rej(new Error('missing')); loader.parse(b64buf(pack[name]), `./assets/${kit}/`, g => {
    g.scene.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.material) o.material.side = THREE.FrontSide; } });
    const box = new THREE.Box3().setFromObject(g.scene);
    res({ scene: g.scene, anims: g.animations, box, skinned: !!g.scene.getObjectByProperty('isSkinnedMesh', true) });
  }, rej); })).catch(e => { console.warn('model failed', k, e); return null; });
  return cache[k];
}
const loaded = {}; // kit/name -> template (sync after preload)
// A copy of a model, standing on y=0, centred, with its biggest side = size.
function inst(kit, name, size = 1, rot = 0) {
  const t = loaded[kit + '/' + name];
  const g = new THREE.Group();
  if (!t) return g;
  const m = t.skinned ? skClone(t.scene) : t.scene.clone();
  const s = t.box.getSize(new THREE.Vector3()), c = t.box.getCenter(new THREE.Vector3());
  const k = size / Math.max(s.x, s.y, s.z, 1e-3);
  m.position.set(-c.x * k, -t.box.min.y * k, -c.z * k);
  m.scale.setScalar(k);
  const inner = new THREE.Group(); inner.add(m); inner.rotation.y = (ROT[kit + '/' + name] || 0) + rot;
  g.add(inner);
  g.userData = { kit, name, anims: t.anims, model: m, h: s.y * k };
  return g;
}
function ghostify(obj, op = .35) {
  obj.traverse(o => { if (o.isMesh) { o.material = o.material.clone(); o.material.transparent = true; o.material.opacity = op; o.material.depthWrite = false; o.castShadow = false; } });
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
  camera = new THREE.PerspectiveCamera(30, 1, 0.5, 200);
  const hemi = new THREE.HemisphereLight(0xffffff, 0xd8b48c, 1.6); hemi.name = 'hemi'; scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xffffff, 2.4); sun.name = 'sun';
  sun.position.set(-4, 12, 8); sun.castShadow = true;
  const sm = Math.min(2048, (window.devicePixelRatio || 1) > 1.5 ? 1024 : 2048);
  sun.shadow.mapSize.set(sm, sm); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 40 });
  scene.add(sun); scene.add(sun.target);
  root = new THREE.Group(); scene.add(root);
  const ro = new ResizeObserver(resize); ro.observe(view);
  resize();
}
function resize() {
  const w = view.clientWidth || 300, h = view.clientHeight || 300;
  if (renderer.setSize) renderer.setSize(w, h, false);
  camera.aspect = w / h; fitCamera();
}
function fitCamera() {
  const yaw = -0.28, pitch = 0.92;
  const dir = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  const target = new THREE.Vector3((BOUNDS.x0 + BOUNDS.x1) / 2, 0, (BOUNDS.z0 + BOUNDS.z1) / 2 + 0.3);
  const goalH = 52 / Math.max(view.clientHeight, 200); // keep the goal bar clear
  const pts = [];
  for (const x of [BOUNDS.x0, BOUNDS.x1]) for (const z of [BOUNDS.z0, BOUNDS.z1]) for (const y of [0, BOUNDS.y1]) pts.push(new THREE.Vector3(x, y, z));
  let lo = 4, hi = 120;
  for (let k = 0; k < 30; k++) {
    const d = (lo + hi) / 2;
    camera.position.copy(target).addScaledVector(dir, d); camera.lookAt(target); camera.updateMatrixWorld(); camera.updateProjectionMatrix();
    const ok = pts.every(p => { const q = p.clone().project(camera); return Math.abs(q.x) < 0.96 && q.y < 0.95 && q.y > -0.95 + goalH * 2; });
    if (ok) hi = d; else lo = d;
  }
  camera.position.copy(target).addScaledVector(dir, hi); camera.lookAt(target); camera.updateProjectionMatrix();
}

// ---------- the world scene ----------
let lanes = [], items = [], helpers = [], workers = [], gift = null, rocket = null, decor = [], mixers = [], fire = null;
let giftTimer = 40;

function worldModels(w) {
  const wd = D.WORLDS[w], list = [];
  wd.lines.forEach(l => { list.push(l.item, l.src); });
  list.push([wd.laneKit, wd.lane], wd.gift);
  wd.helpers.forEach(h => list.push([wd.helperKit, h]));
  const extra = {
    snack: [['factory', 'robot-arm-a'], ['factory', 'robot-arm-b'], ['factory', 'box-small'], ['factory', 'box-large'], ['factory', 'cone'], ['factory', 'warning-orange'], ['shop', 'cash-register'], ['shop', 'display-bread'], ['shop', 'display-fruit'], ['shop', 'shelf-boxes'], ['shop', 'freezers-standing'], ['shop', 'character-employee'], ['shop', 'wall'], ['shop', 'wall-window'], ['shop', 'floor-wood'], ['shop', 'gacha-machine'], ['chars', 'character-worker']],
    space: [['space', 'rocket_baseA'], ['space', 'rocket_fuelA'], ['space', 'rocket_sidesA'], ['space', 'rocket_topA'], ['space', 'platform_large'], ['space', 'crater'], ['space', 'craterLarge'], ['space', 'rock_largeB'], ['space', 'machine_generator'], ['space', 'structure_detailed'], ['space', 'astronautA']],
    camp: [['camp', 'structure-canvas'], ['camp', 'chest'], ['camp', 'signpost'], ['camp', 'barrel'], ['camp', 'tree'], ['camp', 'tree-autumn'], ['camp', 'grass-large'], ['camp', 'fence'], ['camp', 'campfire-pit'], ['camp', 'rock-flat-grass'], ['camp', 'box-large'], ['chars', 'character-worker']],
  }[wd.id];
  return list.concat(extra);
}
async function loadWorld(w, onProg) {
  const list = worldModels(w); let n = 0;
  await Promise.all(list.map(([k, m]) => getModel(k, m).then(t => { if (t) loaded[k + '/' + m] = t; onProg && onProg(++n, list.length); })));
}

function clearWorld() {
  // coins still riding the belts go straight into the wallet
  for (const it of items) sw().coins += it.value;
  items = []; helpers = []; workers = []; mixers = []; gift = null; rocket = null; fire = null; lanes = []; decor = [];
  root.clear();
}
function add(obj, x, y, z, ry = 0) { obj.position.set(x, y, z); obj.rotation.y = ry; root.add(obj); return obj; }

function buildWorld() {
  clearWorld();
  const wd = W(), id = wd.id;
  document.documentElement.style.setProperty('--sky1', '#' + new THREE.Color(wd.sky[0]).getHexString());
  document.documentElement.style.setProperty('--sky2', '#' + new THREE.Color(wd.sky[1]).getHexString());
  scene.getObjectByName('hemi').color.set(id === 'space' ? 0xc9b8ff : 0xffffff);
  scene.getObjectByName('hemi').groundColor.set(wd.ground);
  scene.getObjectByName('sun').intensity = id === 'space' ? 2.0 : 2.4;
  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 48), new THREE.MeshLambertMaterial({ color: wd.ground }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; root.add(ground);
  if (id === 'snack') {
    const fl = new THREE.Mesh(new THREE.PlaneGeometry(8.2, 10.4), new THREE.MeshLambertMaterial({ color: 0xffe9c9 })); fl.rotation.x = -Math.PI / 2; fl.position.set(-0.6, 0.003, 0); fl.receiveShadow = true; root.add(fl);
    for (let x = 3.5; x <= 6.5; x += 1) for (let z = -4.5; z <= 4.5; z += 1) add(inst('shop', 'floor-wood', 1), x, 0.004, z);
    for (let z = -4.5; z <= 4.5; z += 1) add(inst('shop', z % 2 ? 'wall-window' : 'wall', 1), 6.4, 0, z, -Math.PI / 2);
    add(inst('shop', 'character-employee', 0.9), 5.3, 0, 0.2, -Math.PI / 2);
    add(inst('shop', 'cash-register', 0.9), 4.6, 0, 0.2, -Math.PI / 2);
    add(inst('shop', 'freezers-standing', 1.1), 5.9, 0, -3.2, -Math.PI / 2);
    add(inst('shop', 'shelf-boxes', 1), 5.9, 0, 3.0, -Math.PI / 2);
    add(inst('shop', 'gacha-machine', 0.9), 5.9, 0, -1.6, -Math.PI / 2);
    add(inst('factory', 'robot-arm-a', 2.4), 2.2, 0, -5.4);
    add(inst('factory', 'robot-arm-b', 2.4), -4.4, 0, 5.3);
    add(inst('factory', 'box-large', 0.8), 2.0, 0, -5.1, 0.3);
    add(inst('factory', 'box-small', 0.55), 2.8, 0, -5.0, -0.2);
    add(inst('factory', 'cone', 0.45), 3.1, 0, 5.0);
  } else if (id === 'space') {
    add(inst('space', 'platform_large', 2.6), 5.0, 0, 0);
    rocket = new THREE.Group(); let y = 0;
    for (const p of ['rocket_baseA', 'rocket_fuelA', 'rocket_sidesA', 'rocket_topA']) { const o = inst('space', p, 1.3); o.position.y = y; y += o.userData.h * 0.98; rocket.add(o); }
    const flame = new THREE.Mesh(new THREE.ConeGeometry(0.35, 1.2, 14), new THREE.MeshBasicMaterial({ color: 0xffa630, transparent: true, opacity: 0.9 }));
    flame.rotation.x = Math.PI; flame.position.y = -0.5; flame.visible = false; rocket.add(flame);
    rocket.userData = { flame, t: 0, phase: 'wait', wait: 10, baseY: 0.1 };
    add(rocket, 5.0, 0.1, 0);
    add(inst('space', 'structure_detailed', 1.5), 5.4, 0, -3.4, -Math.PI / 2);
    add(inst('space', 'machine_generator', 0.9), 5.4, 0, 3.4, -Math.PI / 2);
    add(inst('space', 'craterLarge', 1.6), -4.9, 0.01, 5.5);
    add(inst('space', 'crater', 1.4), 2.0, 0.01, -5.4);
    add(inst('space', 'rock_largeB', 1.2), -4.8, 0, -4.9);
    add(inst('space', 'astronautA', 0.7), 4.0, 0, 2.2, -2.2);
    // stars
    const g = new THREE.BufferGeometry(), p = [];
    for (let i = 0; i < 300; i++) { const a = rnd(0, Math.PI * 2), r = rnd(14, 40); p.push(Math.cos(a) * r, rnd(-0.2, 0.05), Math.sin(a) * r - 6); }
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    root.add(new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 0.12 })));
  } else {
    add(inst('camp', 'structure-canvas', 1.5), 5.5, 0, -0.7, -Math.PI / 2);
    add(inst('camp', 'structure-canvas', 1.5), 5.5, 0, 0.9, -Math.PI / 2);
    add(inst('camp', 'chest', 0.6), 4.5, 0, 0.1, -Math.PI / 2);
    add(inst('camp', 'signpost', 0.9), 4.3, 0, 2.0, -Math.PI / 2);
    add(inst('camp', 'barrel', 0.55), 5.0, 0, 2.6);
    add(inst('camp', 'box-large', 0.6), 5.3, 0, -2.4);
    const fp = add(inst('camp', 'campfire-pit', 0.7), 4.2, 0, -3.4);
    fire = new THREE.PointLight(0xff9a3a, 4, 4); fire.position.set(4.2, 0.6, -3.4); root.add(fire);
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.45, 8), new THREE.MeshBasicMaterial({ color: 0xffb03a })); fl.position.set(4.2, 0.3, -3.4); root.add(fl); fire.userData.flame = fl; fp.userData.x = 1;
    const trees = [[-4.8, -5.0], [-4.9, 4.7], [6.6, -5.2], [6.7, 5.0], [1.8, -5.6], [-1.5, -5.7], [3.2, 5.4], [-3.0, 5.6], [6.9, 0]];
    trees.forEach(([x, z], k) => add(inst('camp', k % 2 ? 'tree-autumn' : 'tree', rnd(1.3, 1.9)), x, 0, z, rnd(0, 6)));
    for (let k = 0; k < 14; k++) add(inst('camp', 'grass-large', 0.5), rnd(-4.8, 7), 0, k % 2 ? rnd(-5.6, -4.6) : rnd(4.6, 5.8), rnd(0, 6));
    for (let x = -3.5; x <= 2.5; x += 1) add(inst('camp', 'fence', 1), x, 0, 5.3);
    add(inst('camp', 'rock-flat-grass', 0.9), -4.6, 0, 0.2);
  }
  // lanes
  wd.lines.forEach((l, i) => {
    const z = laneZ(i), g = new THREE.Group(); g.position.z = z; root.add(g);
    const belt = new THREE.Group(); g.add(belt);
    const tiles = Math.round(BELT_X1 - BELT_X0);
    for (let k = 0; k < tiles; k++) { const t = inst(wd.laneKit, wd.lane, id === 'camp' ? 1.0 : 1.0); t.position.x = BELT_X0 + 0.5 + k; belt.add(t); }
    const src = inst(l.src[0], l.src[1], l.srcSize || 1.35, id === 'snack' ? Math.PI / 2 : 0); src.position.x = SRC_X; g.add(src);
    const sign = inst(l.item[0], l.item[1], 0.75); sign.position.set(SRC_X, (src.userData.h || 1.2) + 0.45, 0); g.add(sign);
    const ghost = inst(l.item[0], l.item[1], 0.7); ghost.position.set(SRC_X, 0.4, 0); ghostify(ghost); g.add(ghost);
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.04, 28), new THREE.MeshLambertMaterial({ color: 0xffffff, transparent: true, opacity: 0.45 }));
    pad.position.set(SRC_X, 0.02, 0); g.add(pad);
    const hit = new THREE.Mesh(new THREE.BoxGeometry(BELT_X1 - SRC_X + 1.4, 2.2, 1.45), new THREE.MeshBasicMaterial({ visible: false }));
    hit.position.set((SRC_X - 0.7 + BELT_X1) / 2, 1.1, 0); hit.userData.lane = i; g.add(hit);
    if (id === 'snack') { const d = inst('shop', ['display-bread', 'display-fruit'][i % 2], 0.75); d.position.set(END_X + 0.35, 0, 0); d.rotation.y = -Math.PI / 2; g.add(d); }
    lanes.push({ g, belt, src, sign, ghost, pad, hit, last: -9, pending: 0, bounce: 0, wasOpen: null });
  });
  // workers who stand at a line once its helper is hired
  workerPool();
  refreshLanes(true);
  giftTimer = rnd(25, 45);
}
function workerPool() {
  const wd = W();
  wd.lines.forEach((l, i) => {
    const kit = wd.id === 'space' ? 'space' : 'chars', nm = wd.id === 'space' ? 'astronautA' : 'character-worker';
    const o = inst(kit, nm, 0.75);
    o.position.set(SRC_X - 0.95, 0, laneZ(i) + 0.1); o.rotation.y = Math.PI / 2; o.visible = false; root.add(o);
    let mixer = null;
    if (o.userData.anims && o.userData.anims.length) {
      mixer = new THREE.AnimationMixer(o.userData.model);
      const clip = THREE.AnimationClip.findByName(o.userData.anims, 'interact-right') || o.userData.anims[0];
      const a = mixer.clipAction(clip); a.play(); a.time = Math.random(); mixers.push(mixer);
    }
    workers[i] = { o, mixer };
  });
}
function refreshLanes(first) {
  const s = sw();
  lanes.forEach((L, i) => {
    const open = s.lines[i].lvl > 0;
    L.src.visible = open; L.sign.visible = open; L.belt.visible = open; L.ghost.visible = !open; L.pad.visible = !open;
    if (workers[i]) workers[i].o.visible = open && s.lines[i].mgr;
    if (!first && open && L.wasOpen === false) { L.reveal = 0; }
    L.wasOpen = open;
  });
}

// ---------- items on the belts ----------
function spawnItem(i, value) {
  const L = lanes[i]; if (!L) { sw().coins += value; return; }
  const l = W().lines[i];
  const o = inst(l.item[0], l.item[1], l.itemSize || 0.5);
  o.position.set(SRC_X + 0.4, 0.5, laneZ(i)); o.scale.setScalar(0.01); o.rotation.y = rnd(-0.5, 0.5);
  root.add(o);
  items.push({ o, i, value, t: 0, spin: rnd(-1, 1) });
  L.bounce = 1;
  const hit = l.hit || W().sound;
  play(hit, { gap: 90, rate: rnd(0.9, 1.15) });
}
function transitValue() { return items.reduce((t, it) => t + it.value, 0) + lanes.reduce((t, L) => t + (L.pending || 0), 0); }
const tmpV = new THREE.Vector3();
function toScreen(v) {
  tmpV.copy(v).project(camera);
  const r = view.getBoundingClientRect();
  return { x: r.left + (tmpV.x + 1) / 2 * r.width, y: r.top + (1 - tmpV.y) / 2 * r.height };
}
function updateItems(dt) {
  for (let k = items.length - 1; k >= 0; k--) {
    const it = items[k]; it.t += dt;
    const o = it.o, t = it.t;
    if (t < 0.35) { const p = t / 0.35; o.scale.setScalar(Math.max(0.01, easeBack(p))); o.position.x = SRC_X + 0.4 + p * (BELT_X0 - SRC_X - 0.2); o.position.y = 0.45 + Math.sin(p * Math.PI) * 0.9; }
    else {
      const p = clamp((t - 0.35) / TRAVEL, 0, 1);
      o.scale.setScalar(1); o.position.x = BELT_X0 + 0.2 + p * (END_X - BELT_X0 - 0.2); o.position.y = 0.42 + Math.abs(Math.sin(t * 9)) * 0.03; o.rotation.y += it.spin * dt;
      if (p >= 1) {
        items.splice(k, 1); root.remove(o);
        sell(it);
      }
    }
  }
}
function sell(it) {
  const s = sw(); s.coins += it.value; s.earned += it.value;
  const at = toScreen(new THREE.Vector3(END_X + 0.2, 0.9, laneZ(it.i)));
  floatText(at.x, at.y - 10, '+' + D.fmt(it.value));
  const n = Math.min(3, 1 + Math.floor(Math.log10(Math.max(it.value, 1)) / 3));
  flyCoins(at.x, at.y, n);
  play('coin', { gap: 70, rate: rnd(0.95, 1.2) });
  wantHelper(it.i);
}

// ---------- customers (cosmetic) ----------
let helperClock = 0;
function wantHelper(i) {
  const wd = W();
  if (helpers.length >= 5 || helperClock > 0) return;
  helperClock = rnd(1.2, 2.4);
  const name = wd.helpers[Math.floor(Math.random() * wd.helpers.length)];
  const o = inst(wd.helperKit, name, wd.id === 'space' ? 0.7 : 0.75);
  const x = 4.85 + (wd.id === 'space' ? 1.6 : 0) + rnd(0, 0.3);
  const zIn = 6.5, zStop = laneZ(i) + rnd(-0.3, 0.3), zOut = -6.5;
  o.position.set(x, 0, zIn); root.add(o);
  let mixer = null, acts = {};
  if (o.userData.anims && o.userData.anims.length) {
    mixer = new THREE.AnimationMixer(o.userData.model);
    for (const n of ['walk', 'idle', 'emote-yes']) { const c = THREE.AnimationClip.findByName(o.userData.anims, n); if (c) acts[n] = mixer.clipAction(c); }
    if (acts['emote-yes']) { acts['emote-yes'].setLoop(THREE.LoopOnce); acts['emote-yes'].clampWhenFinished = true; }
    acts.walk && acts.walk.play();
  }
  helpers.push({ o, mixer, acts, x, zStop, zOut, state: 'in', wait: 0 });
}
function setAct(h, n) {
  if (!h.mixer || h.cur === n) return;
  const a = h.acts[n]; if (!a) return;
  if (h.cur && h.acts[h.cur]) h.acts[h.cur].fadeOut(0.2);
  a.reset().fadeIn(0.2).play(); h.cur = n;
}
function updateHelpers(dt) {
  helperClock -= dt;
  const sp = 1.6;
  for (let k = helpers.length - 1; k >= 0; k--) {
    const h = helpers[k], o = h.o;
    if (h.mixer) h.mixer.update(dt);
    if (h.state === 'in') {
      setAct(h, 'walk');
      o.position.z -= sp * dt; o.rotation.y = Math.PI;
      if (o.position.z <= h.zStop) { h.state = 'buy'; h.wait = rnd(1.2, 2.2); o.rotation.y = -Math.PI / 2; setAct(h, 'emote-yes'); }
    } else if (h.state === 'buy') {
      h.wait -= dt; if (h.wait <= 0) h.state = 'out';
    } else {
      setAct(h, 'walk');
      o.position.z -= sp * dt; o.rotation.y = Math.PI;
      if (o.position.z < h.zOut) { root.remove(o); helpers.splice(k, 1); continue; }
    }
    if (!h.mixer) o.position.y = h.state === 'buy' ? 0 : Math.abs(Math.sin(performance.now() / 120)) * 0.08;
  }
}

// ---------- the game loop ----------
function stepLines(dt) {
  S.worlds.forEach((s, w) => {
    if (!s.open) return;
    if (w !== S.world) { s.coins += D.idleRate(s, w) * dt; return; }
    s.lines.forEach((ln, i) => {
      if (!ln.lvl || !(ln.mgr || ln.run)) return;
      const tm = D.lineTime(w, i, ln.lvl);
      ln.prog += dt / tm;
      if (ln.prog >= 1) {
        const n = Math.floor(ln.prog); ln.prog -= n;
        const v = D.lineValue(s, w, i) * n;
        if (!ln.mgr) { ln.run = false; ln.prog = 0; }
        const L = lanes[i];
        L.pending += v;
      }
    });
  });
  // send pending value down the belts, at most one item every 0.3 s per line
  const now = gameT;
  lanes.forEach((L, i) => { if (L.pending > 0 && now - L.last > 0.3) { spawnItem(i, L.pending); L.pending = 0; L.last = now; } });
}
function animateScene(dt, t) {
  lanes.forEach((L, i) => {
    L.sign.rotation.y += dt * 1.2; L.sign.position.y = (L.src.userData.h || 1.2) + 0.45 + Math.sin(t * 2 + i) * 0.06;
    L.ghost.rotation.y += dt * 0.8;
    const ln = sw().lines[i];
    let sy = 1, sxz = 1;
    if (L.bounce > 0) { L.bounce = Math.max(0, L.bounce - dt * 4); const b = Math.sin(L.bounce * Math.PI) * 0.12; sy = 1 - b; sxz = 1 + b * 0.6; }
    if (L.reveal !== undefined) { L.reveal += dt * 1.6; const r = Math.min(1, L.reveal); const e = easeBack(r); sy *= e; sxz *= e; if (r >= 1) L.reveal = undefined; }
    L.src.scale.set(sxz, Math.max(0.01, sy), sxz);
    const running = ln.lvl && (ln.mgr || ln.run);
    L.src.rotation.z = running ? Math.sin(t * 18 + i) * 0.015 : 0;
  });
  for (const m of mixers) m.update(dt);
  if (rocket) {
    const r = rocket.userData; r.t += dt;
    if (r.phase === 'wait') { r.flame.visible = false; rocket.position.y = r.baseY; if (r.t > r.wait) { r.phase = 'up'; r.t = 0; play('launch', { gap: 2000 }); } }
    else if (r.phase === 'up') { r.flame.visible = true; r.flame.scale.set(1, 0.8 + Math.random() * 0.5, 1); rocket.position.y = r.baseY + r.t * r.t * 3; if (r.t > 2.6) { r.phase = 'down'; r.t = 0; } }
    else { r.flame.visible = r.t < 2.2; const p = Math.min(1, r.t / 2.4); rocket.position.y = r.baseY + (1 - easeOutCubic(p)) * 16; if (p >= 1) { r.phase = 'wait'; r.t = 0; r.wait = rnd(12, 18); } }
  }
  if (fire) { fire.intensity = 3.5 + Math.sin(t * 13) * 0.6 + Math.random() * 0.5; fire.userData.flame.scale.set(1, 0.85 + Math.random() * 0.35, 1); }
  if (gift) {
    gift.o.rotation.y += dt * 1.5; gift.o.position.y = 0.9 + Math.sin(t * 3) * 0.15;
    gift.life -= dt; if (gift.life < 2) gift.o.visible = Math.floor(gift.life * 6) % 2 === 0;
    if (gift.life <= 0) { root.remove(gift.o); gift = null; }
  }
}
const easeOutCubic = p => 1 - Math.pow(1 - p, 3);
function updateGift(dt) {
  if (gift) return;
  giftTimer -= dt;
  if (giftTimer > 0) return;
  giftTimer = rnd(50, 90);
  const wd = W(); const o = inst(wd.gift[0], wd.gift[1], 0.7);
  const glow = new THREE.Mesh(new THREE.SphereGeometry(0.55, 20, 14), new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.35, depthWrite: false }));
  glow.position.y = 0.25; o.add(glow);
  o.position.set(rnd(-1.5, 2), 1, laneZ(Math.floor(rnd(0, 6))) + 0.75); root.add(o);
  gift = { o, life: 14 };
}
function catchGift() {
  const s = sw(), w = S.world;
  const rate = s.lines.reduce((t, ln, i) => t + D.lineRate(s, w, i), 0);
  const v = Math.max(25, rate * 45);
  const at = toScreen(gift.o.position);
  root.remove(gift.o); gift = null;
  s.coins += v; s.earned += v; S.giftsCaught++;
  floatText(at.x, at.y - 20, 'Bonus +' + D.fmt(v), true);
  flyCoins(at.x, at.y, 10); confetti(at.x, at.y, 16); play('gift');
}

let last = performance.now(), uiT = 0, saveT = 0, gameT = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now; gameT += dt;
  const t = now / 1000;
  stepLines(dt); updateItems(dt); updateHelpers(dt); updateGift(dt); animateScene(dt, t);
  renderer.render(scene, camera);
  uiT -= dt; if (uiT <= 0) { uiT = 0.12; updateUI(); }
  updateBars();
  saveT -= dt; if (saveT <= 0) { saveT = 5; save(); }
  if (!T) requestAnimationFrame(frame);
}

// ---------- taps on the scene ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
let down = null;
function onDown(e) { audioInit(); down = { x: e.clientX, y: e.clientY, t: performance.now() }; }
function onUp(e) {
  if (!down) return; const d = down; down = null;
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 14 || performance.now() - d.t > 700) return;
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set((e.clientX - r.left) / r.width * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
  ray.setFromCamera(ptr, camera);
  if (gift) { const h = ray.intersectObject(gift.o, true); if (h.length) { catchGift(); return; } }
  const hits = ray.intersectObjects(lanes.map(L => L.hit), false);
  if (hits.length) tapLine(hits[0].object.userData.lane, e.clientX, e.clientY);
}
function tapLine(i, x, y) {
  const s = sw(), ln = s.lines[i];
  if (!ln.lvl) { switchTab('lines'); const c = document.querySelector(`.card[data-i="${i}"]`); c && c.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); play('tap'); return; }
  if (!ln.run && !ln.mgr) { ln.run = true; ln.prog = 0; play('tap'); }
  else { ln.prog = Math.min(0.999, ln.prog + 0.12); play('tap', { rate: 1.3 }); if (x !== undefined) floatText(x, y - 20, 'Hurry!'); }
  lanes[i] && (lanes[i].bounce = Math.max(lanes[i].bounce, 0.5));
}

// ---------- effects (coins, numbers, confetti) ----------
const fx = $('fx');
const COIN_SVG = '<svg viewBox="0 0 40 40" width="26" height="26"><circle cx="20" cy="21" r="17" fill="#e0a21b"/><circle cx="20" cy="19" r="17" fill="#ffd23f"/><circle cx="20" cy="19" r="11" fill="none" stroke="#e8a91f" stroke-width="3"/></svg>';
let flying = 0;
function flyCoins(x, y, n) {
  const tgt = $('coinicon').getBoundingClientRect(), tx = tgt.left + tgt.width / 2, ty = tgt.top + tgt.height / 2;
  for (let k = 0; k < n; k++) {
    if (flying > 40) break;
    const c = document.createElement('div'); c.className = 'fc'; c.innerHTML = COIN_SVG; fx.appendChild(c); flying++;
    const sx = x + rnd(-14, 14), sy = y + rnd(-10, 10), mx = sx + rnd(-60, 60), my = sy - rnd(40, 90);
    const a = c.animate([
      { transform: `translate(${sx}px,${sy}px) scale(.4)` },
      { transform: `translate(${mx}px,${my}px) scale(1.15)`, offset: 0.35 },
      { transform: `translate(${tx}px,${ty}px) scale(.7)` }], { duration: 650 + k * 70, easing: 'cubic-bezier(.4,0,.7,1)' });
    a.onfinish = () => { c.remove(); flying--; bumpWallet(); };
  }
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

// ---------- the panel ----------
let tab = 'lines';
const list = $('list');
function switchTab(t) {
  if (tab !== t) play('switch');
  tab = t;
  document.querySelectorAll('.tab').forEach(b => b.classList.toggle('on', b.dataset.t === t));
  $('buymode').style.visibility = t === 'lines' ? 'visible' : 'hidden';
  renderList();
}
function buyCount(i) {
  const s = sw(), ln = s.lines[i];
  if (!ln.lvl) return 1;
  if (S.buyMode === 0) return Math.max(1, D.maxBuy(S.world, i, ln.lvl, s.coins));
  return S.buyMode;
}
function renderList() {
  const wd = W(), s = sw();
  if (tab === 'lines') {
    list.innerHTML = wd.lines.map((l, i) => `
      <div class="card" data-i="${i}">
        <button class="make" data-act="make" data-i="${i}" aria-label="Make ${l.name}"><img src="./icons/${l.icon}.png" alt=""><span class="lv"></span></button>
        <div class="mid"><div class="nm">${l.name}<small></small></div><div class="bar"><i></i><span></span></div><div class="sub"></div></div>
        <div class="btns"><button class="btn buy" data-act="buy" data-i="${i}"></button><button class="btn mgr" data-act="mgr" data-i="${i}"></button></div>
      </div>`).join('');
  } else if (tab === 'boosts') {
    const left = D.BOOSTS[S.world].filter(b => !s.boosts.includes(b.id));
    list.innerHTML = (left.length ? left.slice(0, 10).map(b => {
      const l = b.line >= 0 ? wd.lines[b.line] : null;
      const what = l ? `${l.name} earn x${b.mult}` : `Everything earns x${b.mult}`;
      const icon = l ? l.icon : wd.lines[0].icon;
      return `<div class="card boost"><div class="make"><img src="./icons/${icon}.png" alt=""></div><div class="mid"><div class="nm">${b.name}</div><div class="sub">${what}</div></div><div class="btns"><button class="btn" data-act="boost" data-b="${b.id}">Buy<b>${D.fmt(b.cost)}</b></button></div></div>`;
    }).join('') : '') + `<div class="note">${s.boosts.length} of ${D.BOOSTS[S.world].length} boosts bought${left.length > 10 ? '. More appear as you buy these.' : ''}</div>`;
  } else {
    list.innerHTML = D.WORLDS.map((w2, k) => {
      const o = S.worlds[k], here = k === S.world;
      let right;
      if (here) right = `<button class="btn done">You are here</button>`;
      else if (o.open) right = `<button class="btn ok" data-act="go" data-w="${k}">Go<b>${D.fmt(o.coins)}</b></button>`;
      else if (k > 0 && S.worlds[k - 1].open) right = `<button class="btn" data-act="unlock" data-w="${k}">Unlock<b>${D.fmt(w2.unlock)}</b></button>`;
      else right = `<button class="btn" disabled>Locked</button>`;
      const sub = o.open ? `${D.fmt(D.idleRate(o, k))} ${w2.coin} a second from helpers` : k > 0 ? `Costs ${D.fmt(w2.unlock)} ${D.WORLDS[k - 1].coin} from the ${D.WORLDS[k - 1].name}` : '';
      return `<div class="card world"><div class="make"><img src="./icons/${w2.lines[1].icon}.png" alt=""></div><div class="mid"><div class="nm">${w2.name}</div><div class="sub">${sub}</div></div><div class="btns">${right}</div></div>`;
    }).join('') + `<div class="note">Helpers keep working in every world while you play somewhere else, and while the game is closed (up to 8 hours).</div>`;
  }
  updateUI(true);
}
const okState = new Map(); let lastDing = 0;
function setOk(btn, ok, key) {
  const was = okState.get(key);
  btn.classList.toggle('ok', ok);
  if (ok && was === false) {
    btn.classList.remove('new'); void btn.offsetWidth; btn.classList.add('new');
    const now = performance.now(); if (now - lastDing > 1500) { lastDing = now; play('ding'); }
  }
  okState.set(key, ok);
}
let lastCoins = -1;
function updateUI(force) {
  const s = sw(), w = S.world, wd = W();
  $('coins').textContent = D.fmt(s.coins);
  const rate = s.lines.reduce((t, ln, i) => t + (ln.mgr || ln.run ? D.lineRate(s, w, i) : 0), 0);
  $('rate').textContent = `${D.fmt(rate)} ${wd.coin} a second`;
  // goal bar to the next world
  const nx = D.WORLDS[w + 1];
  if (nx && !S.worlds[w + 1].open) {
    $('goal').style.display = '';
    $('gtxt').textContent = `${nx.name}`;
    $('gbar').style.width = Math.min(100, Math.log10(1 + s.coins) / Math.log10(1 + nx.unlock) * 100) + '%';
    $('gbtn').hidden = s.coins < nx.unlock;
  } else $('goal').style.display = 'none';
  // dots on tabs
  const nb = D.BOOSTS[w].filter(b => !s.boosts.includes(b.id) && s.coins >= b.cost).length;
  setDot('boosts', nb);
  const nw = D.WORLDS.filter((_, k) => k > 0 && !S.worlds[k].open && S.worlds[k - 1].open && S.worlds[k - 1].coins >= D.WORLDS[k].unlock).length;
  setDot('worlds', nw);
  setDot('lines', tab === 'lines' ? 0 : s.lines.filter((ln, i) => (ln.lvl && !ln.mgr && s.coins >= wd.lines[i].mgr) || s.coins >= D.lineCost(w, i, ln.lvl)).length);
  if (tab === 'lines') {
    list.querySelectorAll('.card').forEach(c => {
      const i = +c.dataset.i, l = wd.lines[i], ln = s.lines[i];
      const open = ln.lvl > 0;
      c.classList.toggle('locked', !open);
      const mk = c.querySelector('.make');
      mk.querySelector('.lv').textContent = open ? 'Lv ' + ln.lvl : 'New';
      mk.classList.toggle('idle', open && !ln.mgr && !ln.run);
      c.querySelector('small').textContent = open ? (ln.mgr ? `${l.mgrName} is working` : ln.run ? 'making…' : 'tap to make') : '';
      const sp = c.querySelector('.bar span');
      sp.textContent = open ? `+${D.fmt(D.lineValue(s, w, i))}` : `Earns ${D.fmt(l.rev0)} each`;
      const nm = D.nextMilestone(ln.lvl);
      c.querySelector('.sub').textContent = !open ? 'Build it to start a new line' : nm ? `Level ${nm} makes it twice as fast` : 'Top speed!';
      const n = open ? buyCount(i) : 1, cost = D.lineCost(w, i, ln.lvl, n);
      const bb = c.querySelector('.buy');
      bb.innerHTML = open ? `Level up x${n}<b>${D.fmt(cost)}</b>` : `Build<b>${D.fmt(cost)}</b>`;
      setOk(bb, s.coins >= cost, 'b' + w + i);
      const mb = c.querySelector('.mgr');
      if (!open) mb.style.display = 'none';
      else if (ln.mgr) { mb.style.display = ''; mb.classList.add('done'); mb.classList.remove('ok', 'new'); mb.textContent = 'Helper hired'; okState.set('m' + w + i, true); }
      else { mb.style.display = ''; mb.classList.remove('done'); mb.innerHTML = `Hire helper<b>${D.fmt(l.mgr)}</b>`; setOk(mb, s.coins >= l.mgr, 'm' + w + i); }
    });
  } else if (tab === 'boosts') {
    list.querySelectorAll('[data-act=boost]').forEach(b => { const bo = D.BOOSTS[w].find(x => x.id === b.dataset.b); setOk(b, s.coins >= bo.cost, 'x' + w + bo.id); });
  } else if (tab === 'worlds') {
    list.querySelectorAll('[data-act=unlock]').forEach(b => { const k = +b.dataset.w; setOk(b, S.worlds[k - 1].coins >= D.WORLDS[k].unlock, 'w' + k); });
  }
}
function setDot(t, n) { const d = document.querySelector(`.tab[data-t=${t}] .dot`); d.classList.toggle('on', n > 0); d.textContent = n > 9 ? '9+' : n; }
function updateBars() {
  if (tab !== 'lines') return;
  const s = sw(), w = S.world;
  list.querySelectorAll('.card').forEach(c => {
    const i = +c.dataset.i, ln = s.lines[i];
    const bar = c.querySelector('.bar'), fast = ln.lvl && ln.mgr && D.lineTime(w, i, ln.lvl) < 0.35;
    bar.classList.toggle('fast', !!fast);
    if (!fast) bar.firstElementChild.style.transform = `scaleX(${ln.lvl ? ln.prog : 0})`;
  });
}

list.addEventListener('click', e => {
  const b = e.target.closest('button[data-act]'); if (!b) return;
  audioInit();
  const s = sw(), w = S.world, act = b.dataset.act;
  const r = b.getBoundingClientRect(), bx = r.left + r.width / 2, by = r.top;
  if (act === 'make') { tapLine(+b.dataset.i, bx, by); return; }
  if (act === 'buy') {
    const i = +b.dataset.i, ln = s.lines[i], n = buyCount(i), cost = D.lineCost(w, i, ln.lvl, n);
    if (s.coins < cost) { play('clink', { rate: 0.8 }); return; }
    const before = ln.lvl; s.coins -= cost; ln.lvl += n;
    if (before === 0) { play('unlock'); confetti(bx, by, 30); floatText(bx, by - 20, W().lines[i].name + '!', true); refreshLanes(); if (lanes[i]) lanes[i].reveal = 0; ln.run = true; }
    else {
      const passed = D.MILESTONES.filter(m => before < m && ln.lvl >= m).length;
      if (passed) { play('boost'); confetti(bx, by, 18); floatText(bx, by - 20, 'Twice as fast!', true); }
      else play('buy', { rate: 1 + Math.min(ln.lvl % 10, 9) * 0.04 });
      floatText(bx, by, 'Lv ' + ln.lvl);
    }
    updateUI(); return;
  }
  if (act === 'mgr') {
    const i = +b.dataset.i, l = W().lines[i], ln = s.lines[i];
    if (ln.mgr || s.coins < l.mgr) { play('clink', { rate: 0.8 }); return; }
    s.coins -= l.mgr; ln.mgr = true; refreshLanes();
    play('hire'); confetti(bx, by, 22); floatText(bx, by - 20, `${l.mgrName} joins!`, true);
    updateUI(); return;
  }
  if (act === 'boost') {
    const bo = D.BOOSTS[w].find(x => x.id === b.dataset.b);
    if (!bo || s.boosts.includes(bo.id) || s.coins < bo.cost) { play('clink', { rate: 0.8 }); return; }
    s.coins -= bo.cost; s.boosts.push(bo.id);
    play('boost'); confetti(bx, by, 22); floatText(bx, by - 20, 'x' + bo.mult + '!', true);
    renderList(); return;
  }
  if (act === 'go') { goWorld(+b.dataset.w); return; }
  if (act === 'unlock') { unlockWorld(+b.dataset.w); return; }
});
function unlockWorld(k) {
  const prev = S.worlds[k - 1];
  if (S.worlds[k].open || !prev.open || prev.coins < D.WORLDS[k].unlock) { play('clink', { rate: 0.8 }); return; }
  prev.coins -= D.WORLDS[k].unlock; S.worlds[k].open = true; save();
  goWorld(k, true);
}
let switching = false;
async function goWorld(k, isNew) {
  if (switching || k === S.world && !isNew) return;
  switching = true; play('switch');
  const ld = $('loading'); $('lmsg').textContent = `Flying to the ${D.WORLDS[k].name}…`; $('lbar').style.width = '0'; ld.classList.remove('off');
  await loadWorld(k, (n, tot) => { $('lbar').style.width = (n / tot * 100) + '%'; });
  clearWorld();
  S.world = k; save();
  buildWorld(); applyWorldText(); switchTab('lines');
  ld.classList.add('off'); switching = false;
  if (isNew) {
    play('world'); const c = centre(); confetti(c.x, c.y, 40);
    showModal(`<h2>Welcome to the ${D.WORLDS[k].name}!</h2><p>Your first line is ready. Tap it to start, then build more lines and hire helpers.</p><p>Your other worlds keep earning while you are here.</p><button class="go" data-close>Let's go!</button>`);
  }
}
function applyWorldText() {
  const wd = W();
  $('wname').textContent = wd.name;
  document.querySelector('.tab[data-t=lines]').firstChild.textContent = { snack: 'Factory', space: 'Mine', camp: 'Camp' }[wd.id];
}

// ---------- modal ----------
function showModal(html) { $('mbox').innerHTML = html; $('modal').classList.add('on'); }
function hideModal() { $('modal').classList.remove('on'); }
$('modal').addEventListener('click', e => {
  if (e.target.closest('[data-collect]') || (pendingOffline && e.target.id === 'modal')) { collectOffline(); hideModal(); return; }
  if (e.target.closest('[data-close]') || e.target.id === 'modal') { audioInit(); play('tap'); hideModal(); }
});
let pendingOffline = null;
function offerOffline() {
  const off = D.offlineEarnings(S);
  S.last = Date.now();
  const tot = off.perWorld.reduce((a, b) => a + b, 0);
  if (off.secs < 20 || tot <= 0) return false;
  pendingOffline = off.perWorld;
  const mins = Math.round(off.secs / 60);
  const away = mins >= 60 ? `${Math.floor(mins / 60)} hour${mins >= 120 ? 's' : ''}${mins % 60 ? ` and ${mins % 60} minutes` : ''}` : `${Math.max(1, mins)} minute${mins === 1 ? '' : 's'}`;
  const rows = off.perWorld.map((v, k) => v > 0 ? `<div><b>${D.fmt(v)}</b> ${D.WORLDS[k].coin} in the ${D.WORLDS[k].name}</div>` : '').join('');
  showModal(`<h2>Welcome back!</h2><p>You were away for ${away}. Your helpers kept working:</p><div class="rows">${rows}</div><button class="go" data-collect>Collect</button>`);
  return true;
}
function collectOffline() {
  if (!pendingOffline) return;
  audioInit();
  pendingOffline.forEach((v, k) => { S.worlds[k].coins += v; S.worlds[k].earned += v; });
  pendingOffline = null;
  const c = centre(); flyCoins(c.x, c.y, 14); confetti(c.x, c.y, 30); play('welcome');
  save();
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) save();
  else { last = performance.now(); if (!$('modal').classList.contains('on')) offerOffline(); }
});
window.addEventListener('pagehide', save);

// ---------- top buttons ----------
const SPK_ON = '<svg viewBox="0 0 24 24" fill="#3a2340"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 8.5c1.6 1.8 1.6 5.2 0 7M18.5 6c3 3.3 3 8.7 0 12" stroke="#3a2340" stroke-width="2" fill="none" stroke-linecap="round"/></svg>';
const SPK_OFF = '<svg viewBox="0 0 24 24" fill="#3a2340"><path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9l5 6M21 9l-5 6" stroke="#3a2340" stroke-width="2.2" stroke-linecap="round"/></svg>';
function drawMute() { $('bmute').innerHTML = S.muted ? SPK_OFF : SPK_ON; }
$('bmute').addEventListener('click', () => { audioInit(); S.muted = !S.muted; drawMute(); play('tap'); save(); });
function showHelp() {
  const wd = W(), first = wd.lines[0].name.toLowerCase(), place = { snack: 'shop', space: 'cargo rocket', camp: 'trading post' }[wd.id];
  showModal(`<h2>How to play</h2><ol>
    <li><b>Tap a machine</b> (or its picture in the list) to make ${first}. It rides the belt to the ${place} and turns into ${wd.coin}.</li>
    <li><b>Level up</b> a line to earn more each time. At level 10, 25, 50 and more it gets twice as fast.</li>
    <li><b>Build</b> new lines further down the list. Each one earns more than the last.</li>
    <li><b>Hire a helper</b> and that line runs by itself, even when the game is closed.</li>
    <li><b>Boosts</b> make lines earn 2 to 5 times more. A green dot shows when you can buy something.</li>
    <li><b>Tap the glowing gift</b> when it floats by for a bonus.</li>
    <li>Save up to unlock the <b>Space Mine</b>, then the <b>Survival Camp</b>, in Worlds.</li></ol>
    <p>The button at the bottom right switches between buying 1, 10 or as many levels as you can.</p><button class="go" data-close>Got it!</button>`);
}
$('bhelp').addEventListener('click', () => { audioInit(); play('tap'); showHelp(); });
$('bworld').addEventListener('click', () => { audioInit(); switchTab('worlds'); });
$('buymode').addEventListener('click', () => { audioInit(); S.buyMode = S.buyMode === 1 ? 10 : S.buyMode === 10 ? 0 : 1; $('buymode').textContent = S.buyMode ? 'x' + S.buyMode : 'Max'; play('tap'); updateUI(); });
$('gbtn').addEventListener('click', () => { audioInit(); unlockWorld(S.world + 1); });
document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => { audioInit(); switchTab(b.dataset.t); }));
// no pinch zoom or double-tap zoom on iPad
['gesturestart', 'gesturechange'].forEach(n => document.addEventListener(n, e => e.preventDefault(), { passive: false }));

// ---------- start ----------
async function start(hot) {
  S = D.loadSave(hot && hot.v ? hot : readStored());
  window.claude?.hot?.snapshot?.(() => { const c = JSON.parse(JSON.stringify(S)); c.worlds[S.world].coins += transitValue(); return c; });
  drawMute(); $('buymode').textContent = S.buyMode ? 'x' + S.buyMode : 'Max';
  setupRenderer();
  await loadWorld(S.world, (n, tot) => { $('lbar').style.width = (n / tot * 100) + '%'; });
  buildWorld(); applyWorldText(); renderList();
  renderer.domElement.addEventListener('pointerdown', onDown);
  renderer.domElement.addEventListener('pointerup', onUp);
  $('loading').classList.add('off');
  if (!offerOffline() && !S.seenHelp) {
    S.seenHelp = true;
    showModal(`<h2>Your snack factory!</h2><p>Tap a machine (or its picture below) to cook a snack. It rides the belt to the shop and turns into coins.</p><p>Level up to earn more. Hire a helper and the line runs by itself, even while you're away.</p><button class="go" data-close>Let's cook!</button>`);
  }
  last = performance.now();
  if (!T) requestAnimationFrame(frame);
  if (T && T.ready) T.ready({ S: () => S, frame, tapLine, switchTab, goWorld, unlockWorld, scene: () => scene, camera: () => camera, items: () => items, lanes: () => lanes, catchGift, gift: () => gift, setGiftTimer: v => { giftTimer = v; }, save, list });
}
if (window.claude?.hot?.ready) window.claude.hot.ready(d => start(d)); else start(window.claude?.hot?.data);
