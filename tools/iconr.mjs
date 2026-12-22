import { boot } from './harness.mjs';
import fs from 'fs';
const api = await boot({ save: { v:2, world:0, worlds:[...Array(13).keys()].map(k=>({open:true})), muted:true, last:Date.now(), seenHelp:true } });
const THREE = await import('three');
const out = [];
for (const w of (process.env.WORLDS || "0,1,2,3,4,5,6,7").split(",").map(Number)) {
  if (w) { await api.goWorld(w, false); await new Promise(r => setTimeout(r, 300)); }
  const wd = api.D.WORLDS[w];
  for (const l of [...wd.lines, ...wd.recipes]) {
    if (l.item[0] === 'proc' && l.item[1] !== 'battery') continue;
    const o = api.itemModel(l, 1); o.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(o), c = box.getCenter(new THREE.Vector3()), r = box.getSize(new THREE.Vector3()).length() / 2;
    const cam = new THREE.PerspectiveCamera(28, 1, 0.1, 100);
    const dir = new THREE.Vector3(0.75, 0.95, 1.25).normalize();
    cam.position.copy(c).addScaledVector(dir, r / Math.sin(THREE.MathUtils.degToRad(14)) * 1.05); cam.lookAt(c); cam.updateMatrixWorld(true);
    const v = new THREE.Vector3(), meshes = [];
    o.traverseVisible(m => {
      if (!m.isMesh) return; const g = m.geometry, pos = g.attributes.position;
      const P = []; for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); P.push(+v.x.toFixed(5), +v.y.toFixed(5), +v.z.toFixed(5)); }
      const mat = Array.isArray(m.material) ? m.material[0] : m.material;
      meshes.push({ P, uv: g.attributes.uv ? Array.from(g.attributes.uv.array) : null, idx: g.index ? Array.from(g.index.array) : null, tex: mat.map && mat.map.image && mat.map.image.__src || null, color: mat.color ? mat.color.getHex() : 0xffffff, op: 1, basic: false });
    });
    out.push({ icon: l.icon, w: 384, h: 384, vp: new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse).elements, meshes });
  }
}
fs.writeFileSync('/tmp/icons.json', JSON.stringify(out));
console.log('icons', out.map(x => x.icon + ':' + x.meshes.length).join(' '), 'errors', api.errors);
process.exit(0);
