// Red fox built from simple flat-shaded shapes, animated procedurally.
import * as THREE from 'three';

const mat = (hex) => new THREE.MeshLambertMaterial({ color: hex, flatShading: true });

export class Fox {
  constructor({ kit = true, sex = 'female' } = {}) {
    this.kit = kit;
    const coat = kit ? 0xbf6a36 : 0xcf6528;
    const M = { coat: mat(coat), cream: mat(0xf0e4cf), dark: mat(0x2b211c), nose: mat(0x111111) };
    this.legLen = kit ? 0.26 : 0.32;
    const L = this.legLen;

    this.root = new THREE.Group();
    this.root.rotation.order = 'YXZ';
    this.body = new THREE.Group();
    this.body.position.y = L;
    this.root.add(this.body);

    const add = (parent, geo, m, p, s, r) => {
      const mesh = new THREE.Mesh(geo, m);
      if (p) mesh.position.set(...p);
      if (s) mesh.scale.set(...s);
      if (r) mesh.rotation.set(...r);
      mesh.castShadow = true;
      parent.add(mesh);
      return mesh;
    };
    const sph = (r) => new THREE.SphereGeometry(r, 9, 7);

    add(this.body, sph(0.17), M.coat, [0, 0.05, 0], [1, 0.95, 2.1]);
    add(this.body, sph(0.12), M.cream, [0, -0.03, 0.2], [0.9, 1, 1.45]);

    this.head = new THREE.Group();
    this.head.position.set(0, 0.17, 0.36);
    this.body.add(this.head);
    const hs = kit ? 1.4 : 1.0;
    this.head.scale.setScalar(hs);
    add(this.head, sph(0.12), M.coat, [0, 0, 0], [1, 0.9, 1.05]);
    add(this.head, new THREE.ConeGeometry(0.06, kit ? 0.15 : 0.21, 7), M.coat, [0, -0.03, kit ? 0.15 : 0.17], null, [Math.PI / 2, 0, 0]);
    add(this.head, new THREE.ConeGeometry(0.045, kit ? 0.12 : 0.17, 6), M.cream, [0, -0.06, 0.13], null, [Math.PI / 2, 0, 0]);
    add(this.head, sph(0.024), M.nose, [0, -0.03, kit ? 0.23 : 0.275]);
    add(this.head, sph(0.075), M.cream, [0.06, -0.05, 0.04]);
    add(this.head, sph(0.075), M.cream, [-0.06, -0.05, 0.04]);
    add(this.head, sph(kit ? 0.024 : 0.018), M.nose, [0.06, 0.03, 0.095]);
    add(this.head, sph(kit ? 0.024 : 0.018), M.nose, [-0.06, 0.03, 0.095]);
    this.ears = [];
    for (const sx of [1, -1]) {
      const ear = new THREE.Group();
      ear.position.set(sx * 0.07, 0.09, -0.01);
      ear.rotation.z = -sx * 0.25;
      add(ear, new THREE.ConeGeometry(0.055, kit ? 0.16 : 0.14, 4), M.coat, [0, 0.07, 0]);
      add(ear, new THREE.ConeGeometry(0.03, 0.06, 4), M.dark, [0, 0.135, 0]);
      this.head.add(ear);
      this.ears.push(ear);
    }

    this.tail = new THREE.Group();
    this.tail.position.set(0, 0.06, -0.33);
    this.body.add(this.tail);
    const tw = kit ? 0.75 : 1;
    add(this.tail, sph(0.065 * tw), M.coat, [0, 0, -0.12], [1, 1, 2.3]);
    add(this.tail, sph(0.085 * tw), M.coat, [0, -0.01, -0.3], [1, 1, 2.0]);
    add(this.tail, sph(0.07 * tw), M.cream, [0, -0.01, -0.46], [1, 1, 1.5]);

    this.legs = [];
    const legGeo = new THREE.CylinderGeometry(0.034, 0.03, L, 6).translate(0, -L / 2, 0);
    const sockGeo = new THREE.CylinderGeometry(0.032, 0.036, L * 0.42, 6).translate(0, -L * 0.79, 0);
    for (const [x, z, phase] of [[0.075, 0.22, 0], [-0.075, 0.22, Math.PI], [0.085, -0.22, Math.PI], [-0.085, -0.22, 0]]) {
      const leg = new THREE.Group();
      leg.position.set(x, -0.0, z);
      add(leg, legGeo, M.coat);
      add(leg, sockGeo, M.dark);
      this.body.add(leg);
      this.legs.push({ g: leg, phase });
    }

    const scale = kit ? 0.62 : (sex === 'male' ? 1.08 : 1.0);
    this.root.scale.setScalar(scale);
    this.scale = scale;
    this.phase = 0;
    this.t = Math.random() * 10;
    this.earTwitch = 0;
    this.pitch = 0;
  }

  setCoat(hex) { this.body.children[0].material.color.setHex(hex); }

  // s: { speed, crouch (0..1), sniff (bool), airborne, vy, turn, sitting }
  update(dt, s) {
    this.t += dt;
    const speed = s.speed || 0;
    const runK = Math.min(Math.max((speed - 1.5) / 3.5, 0), 1);
    if (speed > 0.05) this.phase += dt * (5 + speed * 2.4) / Math.max(this.scale, 0.7);
    const amp = Math.min(speed / 2.2, 1) * (0.55 + runK * 0.45);

    for (const leg of this.legs) {
      leg.g.rotation.x = s.airborne ? (leg.g.position.z > 0 ? -0.9 : 0.8) * Math.min(1, Math.abs(s.vy) * 0.3 + 0.5)
                                    : Math.sin(this.phase + leg.phase) * amp;
      leg.g.scale.y = 1 - (s.crouch || 0) * 0.42 - (s.sitting && leg.g.position.z < 0 ? 0.55 : 0);
    }
    const bob = Math.abs(Math.sin(this.phase)) * 0.025 * amp;
    const breathe = Math.sin(this.t * 2.2) * 0.004;
    this.body.position.y = this.legLen * (1 - (s.crouch || 0) * 0.42) + bob + breathe;

    let targetPitch = 0;
    if (s.airborne) targetPitch = Math.max(-0.8, Math.min(0.9, -s.vy * 0.17));
    else if (s.sitting) targetPitch = -0.45;
    this.pitch += (targetPitch - this.pitch) * Math.min(1, dt * 10);
    this.body.rotation.x = this.pitch;

    // Head: sniffing dips the nose, idle looks around.
    let hx = 0, hy = 0;
    if (s.sniff) { hx = 0.45 + Math.sin(this.t * 19) * 0.05; hy = Math.sin(this.t * 1.3) * 0.35; }
    else if (s.crouch > 0.5) { hx = 0.25; }
    else if (speed < 0.1) { hy = Math.sin(this.t * 0.45) * 0.45; hx = Math.sin(this.t * 0.3) * 0.12 - (s.sitting ? 0.3 : 0); }
    else hx = -0.05 * runK;
    if (s.airborne) hx = 0.2;
    this.head.rotation.x += (hx - this.head.rotation.x) * Math.min(1, dt * 6);
    this.head.rotation.y += (hy - this.head.rotation.y) * Math.min(1, dt * 4);

    // Tail streams out when running, droops at rest, sways with turns.
    const tx = -0.55 + runK * 0.45 + (s.crouch || 0) * 0.2 + (s.airborne ? 0.4 : 0);
    this.tail.rotation.x += (tx - this.tail.rotation.x) * Math.min(1, dt * 5);
    this.tail.rotation.y = Math.sin(this.t * (speed > 0.1 ? 6 : 1.6)) * (speed > 0.1 ? 0.12 : 0.22) - (s.turn || 0) * 0.25;

    // Ear twitches
    this.earTwitch -= dt;
    if (this.earTwitch < 0) { this.earTwitch = 1.5 + Math.random() * 4; this.twitchEar = Math.random() < 0.5 ? 0 : 1; this.twitchT = 0.18; }
    this.twitchT = Math.max(0, (this.twitchT || 0) - dt);
    this.ears.forEach((e, i) => { e.rotation.x = (i === this.twitchEar && this.twitchT > 0) ? -0.5 : (s.crouch > 0.5 || s.sniff ? 0.15 : 0); });
  }
}
