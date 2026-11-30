// Voles (prey), scent plumes, and the golden eagle (threat).
import * as THREE from 'three';
import { mulberry32 } from './noise.js';

const lam = (hex) => new THREE.MeshLambertMaterial({ color: hex, flatShading: true });

// ---------------- Scent particles ----------------
function glowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.35, 'rgba(255,255,255,0.5)'); grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

export class ScentParticles {
  constructor(scene, max = 500) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    this.vel = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 1.1, map: glowTexture(), vertexColors: true, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, sizeAttenuation: true, fog: false,
    }));
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.next = 0;
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
  }
  emit(p, color, vel) {
    const i = this.next; this.next = (this.next + 1) % this.max;
    this.pos.set([p.x, p.y, p.z], i * 3);
    this.vel.set([vel.x, vel.y, vel.z], i * 3);
    this.base.set([color.r, color.g, color.b], i * 3);
    this.life[i] = 1;
  }
  update(dt, t) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt * 0.45;
      const k = i * 3;
      this.pos[k] += (this.vel[k] + Math.sin(t * 2 + i) * 0.15) * dt;
      this.pos[k + 1] += this.vel[k + 1] * dt;
      this.pos[k + 2] += (this.vel[k + 2] + Math.cos(t * 1.7 + i) * 0.15) * dt;
      const a = Math.max(this.life[i], 0) * Math.min(1, (1 - this.life[i]) * 6);
      this.col[k] = this.base[k] * a; this.col[k + 1] = this.base[k + 1] * a; this.col[k + 2] = this.base[k + 2] * a;
      if (this.life[i] <= 0) this.pos[k + 1] = -999;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }
}

// ---------------- Voles ----------------
function voleMesh() {
  const g = new THREE.Group();
  const fur = lam(0x7a4a2e), belly = lam(0x9c8a72), dark = lam(0x1a1410);
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.05, 7, 5), fur); body.scale.set(1, 0.8, 1.6); body.position.y = 0.04; g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.033, 6, 5), belly); head.position.set(0, 0.045, 0.07); g.add(head);
  for (const sx of [1, -1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.008, 4, 3), dark); eye.position.set(sx * 0.02, 0.055, 0.09); g.add(eye);
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.012, 4, 3), fur); ear.position.set(sx * 0.022, 0.075, 0.06); g.add(ear);
  }
  const tail = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.004, 0.05, 4), fur); tail.rotation.x = 1.3; tail.position.set(0, 0.035, -0.09); g.add(tail);
  g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
  return g;
}

export class Voles {
  constructor(scene, world, count = 22) {
    this.world = world; this.scene = scene;
    this.rng = mulberry32(4242);
    this.list = [];
    for (let i = 0; i < count; i++) {
      const home = world.randomVolePoint(this.rng);
      const mesh = voleMesh();
      scene.add(mesh);
      this.list.push({ mesh, home, pos: home.clone(), target: home.clone(), state: 'forage', timer: this.rng() * 3, heading: 0, rustle: 0, respawn: 0 });
    }
  }
  // noise: radius in metres at which voles hear the fox this frame.
  update(dt, fox, noise, events) {
    const w = this.world;
    for (const v of this.list) {
      if (v.state === 'gone') {
        v.respawn -= dt;
        if (v.respawn <= 0) {
          v.home = w.randomVolePoint(this.rng, fox, 30); v.pos.copy(v.home); v.target.copy(v.home);
          v.state = 'forage'; v.mesh.visible = true;
        }
        continue;
      }
      const d = Math.hypot(fox.x - v.pos.x, fox.z - v.pos.z);
      v.timer -= dt;
      if (v.state === 'forage' || v.state === 'frozen') {
        if (d < noise) {
          v.state = 'flee'; v.timer = 1.2 + this.rng();
          const a = Math.atan2(v.pos.x - fox.x, v.pos.z - fox.z) + (this.rng() - 0.5);
          v.target.set(v.pos.x + Math.sin(a) * 5, 0, v.pos.z + Math.cos(a) * 5);
          events.fled?.(v, d);
        } else if (d < noise * 1.7 && v.state === 'forage') {
          v.state = 'frozen'; v.timer = 1.5 + this.rng() * 2;
        }
      }
      let spd = 0;
      if (v.state === 'forage') {
        spd = 0.45;
        if (v.timer <= 0) {
          v.timer = 1.5 + this.rng() * 4;
          const a = this.rng() * Math.PI * 2, r = this.rng() * 6;
          v.target.set(v.home.x + Math.cos(a) * r, 0, v.home.z + Math.sin(a) * r);
          if (d < 14) events.rustle?.(v, d);
        }
      } else if (v.state === 'frozen') {
        if (v.timer <= 0) v.state = 'forage';
      } else if (v.state === 'flee') {
        spd = 3.2;
        if (v.timer <= 0) { v.state = 'hidden'; v.timer = 5 + this.rng() * 6; }
      } else if (v.state === 'hidden') {
        if (v.timer <= 0) { v.state = 'forage'; v.home.copy(v.pos); }
      }
      const dx = v.target.x - v.pos.x, dz = v.target.z - v.pos.z, dist = Math.hypot(dx, dz);
      if (spd > 0 && dist > 0.1) {
        const step = Math.min(dist, spd * dt);
        const nx = v.pos.x + (dx / dist) * step, nz = v.pos.z + (dz / dist) * step;
        if (!w.isWater(nx, nz)) { v.pos.x = nx; v.pos.z = nz; }
        else v.target.copy(v.pos);
        v.heading = Math.atan2(dx, dz);
      }
      v.pos.y = w.heightAt(v.pos.x, v.pos.z);
      v.mesh.position.set(v.pos.x, v.pos.y - (v.state === 'hidden' ? 0.2 : 0), v.pos.z);
      v.mesh.rotation.y = v.heading;
      v.mesh.visible = v.state !== 'hidden';
    }
  }
  tryCatch(p, radius) {
    let best = null, bd = radius;
    for (const v of this.list) {
      if (v.state === 'gone' || v.state === 'hidden') continue;
      const d = Math.hypot(p.x - v.pos.x, p.z - v.pos.z);
      if (d < bd) { bd = d; best = v; }
    }
    if (best) { best.state = 'gone'; best.mesh.visible = false; best.respawn = 45 + this.rng() * 30; }
    return best;
  }
  nearest(p, maxD) {
    let best = null, bd = maxD;
    for (const v of this.list) {
      if (v.state === 'gone' || v.state === 'hidden') continue;
      const d = Math.hypot(p.x - v.pos.x, p.z - v.pos.z);
      if (d < bd) { bd = d; best = v; }
    }
    return best ? { vole: best, dist: bd } : null;
  }
}

// ---------------- Golden eagle ----------------
const EAGLE_CFG = {
  easy:     { firstDelay: 150, gap: [200, 320], spot: 5.0, warn: 5.0, dodge: 0.6 },
  normal:   { firstDelay: 75,  gap: [90, 160],  spot: 3.0, warn: 3.4, dodge: 0.15 },
  hardcore: { firstDelay: 60,  gap: [80, 140],  spot: 2.6, warn: 3.0, dodge: 0.12 },
};

export class Eagle {
  constructor(scene, world) {
    this.world = world;
    this.g = new THREE.Group();
    const brown = lam(0x3e2b1d), gold = lam(0xb08440), beak = lam(0xd9b44a);
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), brown); body.scale.set(0.9, 0.8, 2.2); this.g.add(body);
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 7, 5), gold); head.position.set(0, 0.05, 0.52); this.g.add(head);
    const bk = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.12, 5), beak); bk.rotation.x = Math.PI / 2; bk.position.set(0, 0.02, 0.66); this.g.add(bk);
    const tail = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.03, 0.35), brown); tail.position.set(0, 0, -0.55); this.g.add(tail);
    this.wings = [];
    for (const sx of [1, -1]) {
      const pivot = new THREE.Group(); pivot.position.set(sx * 0.15, 0.05, 0.05);
      const shape = new THREE.Shape();
      shape.moveTo(0, 0.2); shape.lineTo(1.05, 0.12); shape.lineTo(1.0, -0.15); shape.lineTo(0, -0.25);
      const geo = new THREE.ShapeGeometry(shape); geo.rotateX(-Math.PI / 2);
      if (sx < 0) geo.scale(-1, 1, 1);
      const w = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: 0x35251a, side: THREE.DoubleSide, flatShading: true }));
      pivot.add(w); this.g.add(pivot); this.wings.push({ pivot, sx });
    }
    this.g.traverse((m) => { if (m.isMesh) m.castShadow = true; });
    this.g.scale.setScalar(1.15);
    this.g.visible = false;
    scene.add(this.g);

    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(1.1, 20), new THREE.MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false }));
    this.shadow.rotation.x = -Math.PI / 2; this.shadow.scale.set(1.8, 0.6, 1);
    scene.add(this.shadow);

    this.rng = mulberry32(777);
    this.reset('normal');
  }
  reset(difficulty) {
    this.cfg = EAGLE_CFG[difficulty] || EAGLE_CFG.normal;
    this.state = 'away';
    this.timer = this.cfg.firstDelay;
    this.g.visible = false;
    this.exposure = 0;
    this.t = 0;
    this.carrying = false;
  }
  // ctx: { fox (Vector3), safe (bool), daylight (bool), sprinting (bool) }
  update(dt, ctx, ev) {
    this.t += dt;
    const fox = ctx.fox;
    const p = this.g.position;
    if (this.state === 'away') {
      this.timer -= dt;
      if (this.timer <= 0 && ctx.daylight) {
        this.state = 'circling'; this.timer = 40 + this.rng() * 20;
        this.center = new THREE.Vector3(fox.x + (this.rng() - 0.5) * 30, 0, fox.z + (this.rng() - 0.5) * 30);
        this.angle = this.rng() * Math.PI * 2; this.alt = 48; this.exposure = 0;
        this.g.visible = true;
        ev.arrive?.();
      }
    } else if (this.state === 'circling') {
      this.timer -= dt;
      this.center.lerp(new THREE.Vector3(fox.x, 0, fox.z), dt * 0.08);
      this.angle += dt * 0.32;
      const R = 30;
      p.set(this.center.x + Math.cos(this.angle) * R, this.world.heightAt(this.center.x, this.center.z) + this.alt + Math.sin(this.t * 0.5) * 3, this.center.z + Math.sin(this.angle) * R);
      this.g.rotation.set(0, -this.angle, 0);
      this.g.rotation.z = 0.35;
      this.exposure = ctx.safe ? Math.max(0, this.exposure - dt * 2) : this.exposure + dt;
      if (this.exposure > this.cfg.spot) {
        this.state = 'diving'; this.diveT = 0; this.start = p.clone();
        ev.dive?.(this.cfg.warn);
      } else if (this.timer <= 0 || !ctx.daylight) this.leave();
    } else if (this.state === 'diving') {
      this.diveT += dt;
      const k = Math.min(this.diveT / this.cfg.warn, 1);
      const e = k * k * (3 - 2 * k) * 0.6 + k * k * k * 0.4;
      const target = new THREE.Vector3(fox.x, fox.y + 0.4, fox.z);
      p.copy(this.start).lerp(target, e);
      p.y += Math.sin(k * Math.PI) * 6;
      this.g.lookAt(target);
      if (k >= 1) {
        const dodged = !ctx.safe && this.rng() < this.cfg.dodge + (ctx.sprinting ? 0.2 : 0);
        if (ctx.safe || dodged) { ev.miss?.(ctx.safe ? 'cover' : 'dodge'); this.leave(); }
        else { this.leave(); this.carrying = true; ev.caught?.(); }
      }
    } else if (this.state === 'leaving') {
      this.timer -= dt;
      p.addScaledVector(this.dir, dt * 16); p.y += dt * 9;
      if (this.timer <= 0) { this.state = 'away'; this.g.visible = false; const [a, b] = this.cfg.gap; this.timer = a + this.rng() * (b - a); }
    }
    // Wing flap: glide while circling, tuck in a dive, beat while climbing away.
    const flap = this.state === 'diving' ? -0.9 : this.state === 'leaving' ? Math.sin(this.t * 9) * 0.6 : Math.sin(this.t * 1.2) * 0.08;
    for (const w of this.wings) w.pivot.rotation.z = w.sx * flap;

    // Ground shadow
    const show = this.g.visible && (this.state === 'diving' || this.state === 'circling');
    if (show) {
      const gy = this.world.heightAt(p.x, p.z);
      this.shadow.position.set(p.x, gy + 0.08, p.z);
      this.shadow.rotation.z = -this.g.rotation.y;
      const hgt = p.y - gy;
      this.shadow.material.opacity = Math.max(0, 0.32 - hgt * 0.004);
      this.shadow.scale.set(1.8 + hgt * 0.02, 0.6 + hgt * 0.01, 1);
    } else this.shadow.material.opacity = 0;
  }
  leave() {
    this.state = 'leaving'; this.timer = 8;
    this.dir = new THREE.Vector3(this.rng() - 0.5, 0, this.rng() - 0.5).normalize();
    this.g.rotation.set(0, Math.atan2(this.dir.x, this.dir.z), 0);
  }
  get threatening() { return this.state === 'diving'; }
}
