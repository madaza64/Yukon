// The valley: a fixed, hand-shaped boreal landscape built from deterministic noise.
import * as THREE from 'three';
import { mergeGeometries } from '../lib/BufferGeometryUtils.js';
import { fbm, valueNoise, mulberry32, smoothstep, lerp, clamp } from './noise.js';

export const SEED = 1898;
export const WATER_Y = 0;
export const WORLD_SIZE = 460;
export const PLAY_RADIUS = 150;

export const DEN = { x: 30, z: 12 };
export const MEADOW = { x: 54, z: -4, r: 34 };
export const BURN = { x: -58, z: 46, r: 26 };
export const TOWER = { x: -95, z: -85 };
export const LAKE = { x: 66, z: -74, r: 22 };

const gauss = (dx, dz, s) => Math.exp(-(dx * dx + dz * dz) / (2 * s * s));

export function riverX(z) {
  return -25 + 22 * Math.sin(z * 0.011 + 0.6) + 8 * Math.sin(z * 0.029 + 1.7);
}
export function riverDist(x, z) { return Math.abs(x - riverX(z)); }

function blobMask(x, z, c, seed) {
  const d = Math.hypot(x - c.x, z - c.z) * (0.8 + 0.4 * valueNoise(x * 0.06, z * 0.06, seed));
  return 1 - smoothstep(c.r * 0.55, c.r * 1.15, d);
}
export const meadowMask = (x, z) => blobMask(x, z, MEADOW, SEED + 31);
export const burnMask = (x, z) => blobMask(x, z, BURN, SEED + 37);

export function heightAt(x, z) {
  let h = 3 + (fbm(x * 0.011, z * 0.011, 4, SEED) - 0.5) * 16
            + (fbm(x * 0.06, z * 0.06, 2, SEED + 5) - 0.5) * 1.6;
  const d = Math.hypot(x, z);
  h += smoothstep(115, 210, d) * 62 * (0.55 + 0.9 * fbm(x * 0.018, z * 0.018, 4, SEED + 9));
  h += 15 * gauss(x - TOWER.x, z - TOWER.z, 26);
  h += 1.3 * gauss(x - DEN.x, z - DEN.z, 4.5);
  h += 3.5 * gauss(x - BURN.x, z - BURN.z, 24);
  const m = meadowMask(x, z);
  h = lerp(h, 3.0 + (h - 3.0) * 0.3, m * 0.85);
  h -= 8 * gauss(x - LAKE.x, z - LAKE.z, LAKE.r * 0.75);
  const rd = riverDist(x, z);
  h -= 4 * (1 - smoothstep(0, 70, rd));
  const rw = 4.5 + 1.5 * Math.sin(z * 0.045);
  const bank = smoothstep(rw * 0.6, rw + 7, rd);
  h = lerp(-1.4, h, bank);
  return h;
}

function forestDensity(x, z) {
  const n = smoothstep(0.38, 0.58, fbm(x * 0.025, z * 0.025, 3, SEED + 21));
  const denClear = smoothstep(9, 18, Math.hypot(x - DEN.x, z - DEN.z));
  const towerClear = smoothstep(6, 12, Math.hypot(x - TOWER.x, z - TOWER.z));
  return n * (1 - meadowMask(x, z)) * (1 - burnMask(x, z)) * denClear * towerClear;
}
const aspenMask = (x, z) => smoothstep(0.55, 0.7, fbm(x * 0.03, z * 0.03, 2, SEED + 51));

function slopeAt(x, z) {
  const e = 1.5;
  const dx = heightAt(x + e, z) - heightAt(x - e, z);
  const dz = heightAt(x, z + e) - heightAt(x, z - e);
  return Math.hypot(dx, dz) / (2 * e);
}

function setColor(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const arr = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
  geo.setAttribute('color', new THREE.BufferAttribute(arr, 3));
  return geo;
}
function prep(geo, hex) {
  const g = geo.index ? geo.toNonIndexed() : geo;
  g.deleteAttribute('uv');
  return setColor(g, hex);
}

// Shared wind uniform injected into foliage shaders.
export const windTime = { value: 0 };
function addWind(material, strength) {
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       #ifdef USE_INSTANCING
       vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
       #else
       vec4 wp = vec4(0.0);
       #endif
       float sway = sin(uTime * 1.6 + wp.x * 0.13 + wp.z * 0.09) * 0.6
                  + sin(uTime * 3.3 + wp.x * 0.41 - wp.z * 0.2) * 0.25;
       float k = position.y * position.y * ${strength.toFixed(3)};
       transformed.x += sway * k;
       transformed.z += sway * k * 0.6;`
    );
  };
}

// --- terrain colours ---
const COL = {
  meadow: new THREE.Color('#9db24f'), meadowGold: new THREE.Color('#b9b356'),
  grass: new THREE.Color('#7f9a45'), forest: new THREE.Color('#4b6431'),
  dirt: new THREE.Color('#8a6a45'), sand: new THREE.Color('#a8976f'), bed: new THREE.Color('#6e6450'),
  rock: new THREE.Color('#7b756c'), rockDark: new THREE.Color('#5f5a53'),
  snow: new THREE.Color('#eef2f5'), tundra: new THREE.Color('#8d8556'), burn: new THREE.Color('#7d7a45'),
};

function buildTerrain() {
  const seg = 230;
  let geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, heightAt(pos.getX(i), pos.getZ(i)));
  geo = geo.toNonIndexed();
  geo.computeVertexNormals();
  const p = geo.attributes.position, nrm = geo.attributes.normal;
  const colors = new Float32Array(p.count * 3);
  const c = new THREE.Color(), tmp = new THREE.Color();
  for (let f = 0; f < p.count; f += 3) {
    const cx = (p.getX(f) + p.getX(f + 1) + p.getX(f + 2)) / 3;
    const cy = (p.getY(f) + p.getY(f + 1) + p.getY(f + 2)) / 3;
    const cz = (p.getZ(f) + p.getZ(f + 1) + p.getZ(f + 2)) / 3;
    const ny = nrm.getY(f);
    const v = valueNoise(cx * 0.15, cz * 0.15, SEED + 77);
    if (cy < -0.2) c.copy(COL.bed);
    else if (cy < 0.45) c.copy(COL.sand);
    else if (cy > 46 + v * 10) c.copy(COL.snow);
    else if (ny < 0.74) c.copy(v > 0.5 ? COL.rock : COL.rockDark);
    else {
      const fd = forestDensity(cx, cz);
      const m = meadowMask(cx, cz);
      c.copy(COL.grass).lerp(COL.forest, fd);
      if (m > 0) { tmp.copy(COL.meadow).lerp(COL.meadowGold, v * 0.7); c.lerp(tmp, m); }
      const b = burnMask(cx, cz);
      if (b > 0) c.lerp(COL.burn, b * 0.8);
      if (cy > 28) c.lerp(COL.tundra, smoothstep(28, 40, cy));
      const dd = Math.hypot(cx - DEN.x, cz - DEN.z);
      if (dd < 5) c.lerp(COL.dirt, smoothstep(5, 2.5, dd));
      c.offsetHSL(0, 0, (v - 0.5) * 0.05);
    }
    for (let k = 0; k < 3; k++) { colors[(f + k) * 3] = c.r; colors[(f + k) * 3 + 1] = c.g; colors[(f + k) * 3 + 2] = c.b; }
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.receiveShadow = true;
  return mesh;
}

function buildWater() {
  const geo = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, 120, 120);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.MeshPhongMaterial({
    color: 0x3d7290, specular: 0xb8d4e0, shininess: 80, flatShading: true,
    transparent: true, opacity: 0.86,
  });
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = windTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       transformed.y += sin(position.x * 0.55 + uTime * 1.4) * 0.05 + cos(position.z * 0.7 + uTime * 1.1) * 0.05;`
    );
  };
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.y = WATER_Y;
  return mesh;
}

function spruceGeometry() {
  const parts = [prep(new THREE.CylinderGeometry(0.14, 0.2, 1.4, 6).translate(0, 0.7, 0), '#5a4030')];
  const tiers = [[1.7, 3.0, 2.3, '#2c472b'], [1.35, 2.7, 3.8, '#31502f'], [1.0, 2.4, 5.1, '#365834'], [0.62, 2.0, 6.3, '#3b5f37'], [0.3, 1.3, 7.3, '#41663b']];
  for (const [r, h, y, col] of tiers) parts.push(prep(new THREE.ConeGeometry(r, h, 7).translate(0, y, 0), col));
  return mergeGeometries(parts);
}
function aspenGeometry() {
  return mergeGeometries([
    prep(new THREE.CylinderGeometry(0.11, 0.16, 5.4, 6).translate(0, 2.7, 0), '#ddd8c8'),
    prep(new THREE.IcosahedronGeometry(1.5, 0).scale(1, 1.35, 1).translate(0, 5.9, 0), '#8fbd4f'),
    prep(new THREE.IcosahedronGeometry(1.05, 0).translate(0.6, 4.7, 0.3), '#9ac85a'),
    prep(new THREE.IcosahedronGeometry(0.95, 0).translate(-0.5, 5.0, -0.4), '#86b54a'),
  ]);
}
function snagGeometry() {
  return mergeGeometries([
    prep(new THREE.CylinderGeometry(0.06, 0.17, 6.5, 5).translate(0, 3.25, 0), '#4d4844'),
    prep(new THREE.CylinderGeometry(0.03, 0.05, 1.4, 4).rotateZ(1.1).translate(0.45, 3.8, 0), '#4d4844'),
  ]);
}
function grassGeometry() {
  const parts = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-0.06, 0, 0, 0.06, 0, 0, 0.015, 0.55, 0.05], 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute([0.24, 0.33, 0.13, 0.24, 0.33, 0.13, 0.72, 0.78, 0.4], 3));
    g.rotateY((i / 3) * Math.PI + 0.3);
    g.translate(Math.cos(i * 2.1) * 0.05, 0, Math.sin(i * 2.1) * 0.05);
    parts.push(g);
  }
  const m = mergeGeometries(parts);
  m.computeVertexNormals();
  return m;
}
function fireweedGeometry() {
  return mergeGeometries([
    prep(new THREE.CylinderGeometry(0.012, 0.018, 0.95, 4).translate(0, 0.475, 0), '#5d7a34'),
    prep(new THREE.IcosahedronGeometry(0.08, 0).scale(1, 1.6, 1).translate(0, 0.78, 0), '#c43a82'),
    prep(new THREE.IcosahedronGeometry(0.075, 0).scale(1, 1.8, 1).translate(0, 0.98, 0), '#d8509a'),
    prep(new THREE.ConeGeometry(0.05, 0.22, 5).translate(0, 1.2, 0), '#e98bbd'),
    prep(new THREE.ConeGeometry(0.11, 0.08, 5).rotateX(Math.PI).translate(0, 0.62, 0), '#5d7a34'),
  ]);
}

function buildDen() {
  const g = new THREE.Group();
  const y = heightAt(DEN.x, DEN.z);
  const dirt = new THREE.MeshLambertMaterial({ color: 0x8a6a45, flatShading: true });
  const mound = new THREE.Mesh(new THREE.SphereGeometry(2.3, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), dirt);
  mound.scale.set(1, 0.42, 1); mound.position.set(DEN.x, y - 0.25, DEN.z);
  mound.receiveShadow = true; mound.castShadow = true;
  g.add(mound);
  const dir = new THREE.Vector2(MEADOW.x - DEN.x, MEADOW.z - DEN.z).normalize();
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.42, 14), new THREE.MeshBasicMaterial({ color: 0x1b120c }));
  hole.scale.set(1, 0.75, 1);
  const hx = DEN.x + dir.x * 1.95, hz = DEN.z + dir.y * 1.95;
  hole.position.set(hx, y + 0.22, hz);
  hole.rotation.y = Math.atan2(dir.x, dir.y);
  hole.rotation.x = -0.35;
  g.add(hole);
  // Scattered digging spoil
  const rng = mulberry32(SEED + 3);
  for (let i = 0; i < 7; i++) {
    const a = rng() * Math.PI * 2, r = 2.2 + rng() * 1.6;
    const s = new THREE.Mesh(new THREE.DodecahedronGeometry(0.25 + rng() * 0.25, 0), dirt);
    const sx = DEN.x + Math.cos(a) * r, sz = DEN.z + Math.sin(a) * r;
    s.position.set(sx, heightAt(sx, sz) - 0.05, sz); s.scale.y = 0.45;
    g.add(s);
  }
  return { group: g, entrance: new THREE.Vector3(hx, y, hz), facing: Math.atan2(dir.x, dir.y) };
}

function beam(a, b, r, mat) {
  const d = new THREE.Vector3().subVectors(b, a);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, d.length(), 5), mat);
  m.position.copy(a).addScaledVector(d, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  m.castShadow = true;
  return m;
}

function buildTower() {
  const g = new THREE.Group();
  const base = heightAt(TOWER.x, TOWER.z) - 0.3;
  const wood = new THREE.MeshLambertMaterial({ color: 0x8b6a48, flatShading: true });
  const H = 14;
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  const bottom = corners.map(([sx, sz]) => new THREE.Vector3(TOWER.x + sx * 2.4, base, TOWER.z + sz * 2.4));
  const top = corners.map(([sx, sz]) => new THREE.Vector3(TOWER.x + sx * 1.5, base + H, TOWER.z + sz * 1.5));
  for (let i = 0; i < 4; i++) {
    g.add(beam(bottom[i], top[i], 0.12, wood));
    const j = (i + 1) % 4;
    for (const t of [0.3, 0.65]) {
      const a = bottom[i].clone().lerp(top[i], t), b = bottom[j].clone().lerp(top[j], t);
      g.add(beam(a, b, 0.05, wood));
      g.add(beam(bottom[i].clone().lerp(top[i], t - 0.3), b, 0.04, wood));
    }
  }
  const deck = new THREE.Mesh(new THREE.BoxGeometry(4.8, 0.2, 4.8), wood);
  deck.position.set(TOWER.x, base + H, TOWER.z); g.add(deck);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(3.4, 1.0, 3.4), new THREE.MeshLambertMaterial({ color: 0xb88a5a, flatShading: true }));
  cabin.position.set(TOWER.x, base + H + 0.6, TOWER.z); g.add(cabin);
  const glowMat = new THREE.MeshLambertMaterial({ color: 0x2a2a30, emissive: 0xffb347, emissiveIntensity: 0 });
  const win = new THREE.Mesh(new THREE.BoxGeometry(3.45, 1.1, 3.45), glowMat);
  win.position.set(TOWER.x, base + H + 1.65, TOWER.z); g.add(win);
  const roof = new THREE.Mesh(new THREE.ConeGeometry(3.2, 1.5, 4), new THREE.MeshLambertMaterial({ color: 0x6e3b2b, flatShading: true }));
  roof.rotation.y = Math.PI / 4; roof.position.set(TOWER.x, base + H + 2.95, TOWER.z); g.add(roof);
  for (const m of g.children) { m.castShadow = true; m.receiveShadow = true; }
  return { group: g, glowMat, top: new THREE.Vector3(TOWER.x, base + H, TOWER.z) };
}

// Simple spatial hash for collisions / cover / nearby-feature queries.
const CELL = 10;
class Grid {
  constructor() { this.map = new Map(); }
  add(o) {
    const k = Math.floor(o.x / CELL) + ',' + Math.floor(o.z / CELL);
    let a = this.map.get(k); if (!a) this.map.set(k, (a = [])); a.push(o);
  }
  near(x, z, fn) {
    const cx = Math.floor(x / CELL), cz = Math.floor(z / CELL);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const a = this.map.get((cx + i) + ',' + (cz + j)); if (a) for (const o of a) fn(o);
    }
  }
}

export function buildWorld(scene) {
  const rng = mulberry32(SEED);
  const grid = new Grid();
  scene.add(buildTerrain());
  scene.add(buildWater());

  // --- trees ---
  const spruce = [], aspen = [], snags = [], rocks = [];
  const step = 3.1;
  for (let x = -205; x < 205; x += step) for (let z = -205; z < 205; z += step) {
    const px = x + (rng() - 0.5) * step * 0.9, pz = z + (rng() - 0.5) * step * 0.9;
    const r = Math.hypot(px, pz); if (r > 210) continue;
    const h = heightAt(px, pz);
    if (h < 0.7 || h > 36) continue;
    const roll = rng();
    if (burnMask(px, pz) > 0.4) {
      if (roll < 0.06) snags.push([px, h, pz]);
      continue;
    }
    if (slopeAt(px, pz) > 0.75) { if (roll < 0.04) rocks.push([px, h, pz]); continue; }
    const fd = forestDensity(px, pz);
    const p = fd * 0.85 + (meadowMask(px, pz) > 0.3 ? 0.004 : 0.025);
    if (roll < p) {
      if (rng() < aspenMask(px, pz) * 0.9) aspen.push([px, h, pz]); else spruce.push([px, h, pz]);
    } else if (roll > 0.993) rocks.push([px, h, pz]);
  }

  const dummy = new THREE.Object3D();
  const tint = new THREE.Color();
  // Chunked instancing: each 50 m chunk is its own InstancedMesh, so off-screen
  // chunks are culled for both the camera and the shadow pass.
  function chunked(geo, mat, items, { cast = false, receive = true } = {}) {
    const buckets = new Map();
    for (const it of items) {
      const k = Math.floor(it.x / 50) + ',' + Math.floor(it.z / 50);
      let b = buckets.get(k); if (!b) buckets.set(k, (b = [])); b.push(it);
    }
    for (const b of buckets.values()) {
      const mesh = new THREE.InstancedMesh(geo, mat, b.length);
      b.forEach((it, i) => { mesh.setMatrixAt(i, it.m); if (it.c) mesh.setColorAt(i, it.c); });
      mesh.computeBoundingSphere();
      mesh.castShadow = cast; mesh.receiveShadow = receive;
      scene.add(mesh);
    }
  }
  function instanced(geo, list, mat, scaleFn, type, colR, coverR) {
    const items = list.map(([x, y, z]) => {
      const s = scaleFn();
      dummy.position.set(x, y - 0.15, z);
      dummy.rotation.set((rng() - 0.5) * 0.06, rng() * Math.PI * 2, (rng() - 0.5) * 0.06);
      dummy.scale.set(s[0], s[1], s[0]);
      dummy.updateMatrix();
      grid.add({ x, z, r: colR * s[0], c: coverR * s[0], type });
      return { x, z, m: dummy.matrix.clone(), c: new THREE.Color().setHSL(0, 0, 0.88 + rng() * 0.24) };
    });
    chunked(geo, mat, items, { cast: true });
  }
  const treeMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const leafMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  addWind(leafMat, 0.0025);
  instanced(spruceGeometry(), spruce, treeMat, () => { const s = 0.75 + rng() * 0.8; return [s * (0.75 + rng() * 0.25), s]; }, 'spruce', 0.22, 2.4);
  instanced(aspenGeometry(), aspen, leafMat, () => { const s = 0.8 + rng() * 0.6; return [s, s]; }, 'aspen', 0.18, 1.6);
  instanced(snagGeometry(), snags, treeMat, () => { const s = 0.7 + rng() * 0.6; return [s, s]; }, 'snag', 0.18, 0);
  instanced(new THREE.DodecahedronGeometry(1, 0).translate(0, 0.2, 0), rocks,
    new THREE.MeshLambertMaterial({ color: 0x8a847b, flatShading: true }),
    () => { const s = 0.4 + rng() * 1.4; return [s, s * 0.7]; }, 'rock', 0.85, 0);

  // --- grass & fireweed ---
  const grassList = [], weedList = [];
  for (let i = 0; i < 120000 && grassList.length < 26000; i++) {
    const a = rng() * Math.PI * 2, rr = Math.sqrt(rng()) * 165;
    const x = Math.cos(a) * rr, z = Math.sin(a) * rr;
    const h = heightAt(x, z);
    if (h < 0.5 || h > 30) continue;
    const m = meadowMask(x, z), b = burnMask(x, z), fd = forestDensity(x, z);
    const p = Math.max(m * 0.95, b * 0.6, (1 - fd) * 0.22, 0.03);
    if (rng() > p) continue;
    if (Math.hypot(x - DEN.x, z - DEN.z) < 3.5) continue;
    grassList.push([x, h, z, 0.45 + rng() * (0.45 + m * 0.55)]);
    if ((b > 0.3 && rng() < 0.55) || (m > 0.2 && m < 0.8 && rng() < 0.08)) weedList.push([x + 0.3, heightAt(x + 0.3, z), z]);
  }
  const grassMat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  addWind(grassMat, 0.55);
  const grassGeo = grassGeometry();
  chunked(grassGeo, grassMat, grassList.map(([x, y, z, sc]) => {
    dummy.position.set(x, y - 0.05, z); dummy.rotation.set(0, rng() * 6.28, 0); dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
    return { x, z, m: dummy.matrix.clone(), c: new THREE.Color().setHSL(0.18 + rng() * 0.05, 0.3, 0.75 + rng() * 0.3) };
  }));

  const weedMat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  addWind(weedMat, 0.12);
  chunked(fireweedGeometry(), weedMat, weedList.map(([x, y, z]) => {
    const sc = 0.7 + rng() * 0.6;
    dummy.position.set(x, y - 0.05, z); dummy.rotation.set(0, rng() * 6.28, 0); dummy.scale.set(sc, sc, sc); dummy.updateMatrix();
    grid.add({ x, z, r: 0, c: 0, type: 'fireweed' });
    return { x, z, m: dummy.matrix.clone(), c: new THREE.Color().setHSL(0, 0, 0.85 + rng() * 0.3) };
  }), { cast: true });

  const den = buildDen(); scene.add(den.group);
  const tower = buildTower(); scene.add(tower.group);
  [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(([sx, sz]) => grid.add({ x: TOWER.x + sx * 2.4, z: TOWER.z + sz * 2.4, r: 0.3, c: 0, type: 'tower' }));

  return {
    heightAt, riverDist, meadowMask, burnMask, den, tower,
    counts: { spruce: spruce.length, aspen: aspen.length, grass: grassList.length, fireweed: weedList.length },
    isWater: (x, z) => heightAt(x, z) < WATER_Y - 0.25,
    coverAt(x, z) {
      let hit = false;
      grid.near(x, z, (o) => { if (!hit && o.c > 0 && Math.hypot(o.x - x, o.z - z) < o.c) hit = true; });
      return hit;
    },
    nearType(x, z, type, dist) {
      let hit = false;
      grid.near(x, z, (o) => { if (!hit && o.type === type && Math.hypot(o.x - x, o.z - z) < dist) hit = true; });
      return hit;
    },
    collide(p, radius) {
      grid.near(p.x, p.z, (o) => {
        if (o.r <= 0) return;
        const dx = p.x - o.x, dz = p.z - o.z, d = Math.hypot(dx, dz), min = o.r + radius;
        if (d < min && d > 1e-4) { p.x = o.x + (dx / d) * min; p.z = o.z + (dz / d) * min; }
      });
    },
    randomVolePoint(rand, avoid, minDist = 0) {
      for (let i = 0; i < 400; i++) {
        const useMeadow = rand() < 0.7;
        const c = useMeadow ? MEADOW : BURN;
        const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * c.r;
        const x = c.x + Math.cos(a) * r, z = c.z + Math.sin(a) * r;
        if (heightAt(x, z) < 0.6) continue;
        if (avoid && Math.hypot(avoid.x - x, avoid.z - z) < minDist) continue;
        return new THREE.Vector3(x, heightAt(x, z), z);
      }
      return new THREE.Vector3(MEADOW.x, heightAt(MEADOW.x, MEADOW.z), MEADOW.z);
    },
    update(t) { windTime.value = t; },
  };
}

export { clamp };
