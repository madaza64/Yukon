// Sky dome, sun, lighting palette and layered ridge silhouettes.
// Sun position uses real solar geometry for ~61°N in late spring (declination ~21°):
// sunrise ~04:30, sunset ~22:30, and the sun never drops far below the horizon.
import * as THREE from 'three';
import { fbm } from './noise.js';

const LAT = (61 * Math.PI) / 180;
const DEC = (21 * Math.PI) / 180;
const SOLAR_NOON = 13.5; // Yukon clocks put solar noon around 1:30 pm

const KEYS = [
  { e: -12, top: '#0e1a3e', hor: '#2c3d70', sun: '#5a6fa8', sunI: 0.0, sky: '#5a72b8', gnd: '#1e2638', hemiI: 1.35, ridge: '#0f1528' },
  { e: -5,  top: '#20316a', hor: '#7c5c8c', sun: '#d77a6a', sunI: 0.0, sky: '#7484c4', gnd: '#33303c', hemiI: 1.45, ridge: '#1d1f38' },
  { e: 0,   top: '#33508c', hor: '#f08a5d', sun: '#ff7a45', sunI: 0.6, sky: '#9a9ccc', gnd: '#4c3c31', hemiI: 1.35, ridge: '#2e2b42' },
  { e: 6,   top: '#4a6fa8', hor: '#f7b56e', sun: '#ffac64', sunI: 2.3, sky: '#aab7d6', gnd: '#5c4b36', hemiI: 1.3, ridge: '#3b3f50' },
  { e: 18,  top: '#5a8cc6', hor: '#f2d6a8', sun: '#ffdaa6', sunI: 2.9, sky: '#bacde6', gnd: '#605b3f', hemiI: 1.3, ridge: '#4b5b63' },
  { e: 45,  top: '#4f8fd8', hor: '#c6dff0', sun: '#fff3e0', sunI: 3.2, sky: '#c7dcf2', gnd: '#5d6141', hemiI: 1.2, ridge: '#5c7481' },
].map((k) => ({ ...k, top: new THREE.Color(k.top), hor: new THREE.Color(k.hor), sun: new THREE.Color(k.sun), sky: new THREE.Color(k.sky), gnd: new THREE.Color(k.gnd), ridge: new THREE.Color(k.ridge) }));

export function sunDirection(hours, out = new THREE.Vector3()) {
  const H = ((hours - SOLAR_NOON) * 15 * Math.PI) / 180;
  const east = -Math.cos(DEC) * Math.sin(H);
  const north = Math.cos(LAT) * Math.sin(DEC) - Math.sin(LAT) * Math.cos(DEC) * Math.cos(H);
  const up = Math.sin(LAT) * Math.sin(DEC) + Math.cos(LAT) * Math.cos(DEC) * Math.cos(H);
  return out.set(east, up, -north).normalize();
}

const vert = `varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`;
const frag = `
uniform vec3 uTop; uniform vec3 uHor; uniform vec3 uSun; uniform vec3 uSunDir; uniform float uNight;
varying vec3 vDir;
float hash(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
void main(){
  vec3 d = normalize(vDir);
  float h = d.y;
  vec3 col = mix(uHor, uTop, pow(clamp(h, 0.0, 1.0), 0.5));
  if (h < 0.0) col = mix(uHor, uHor * 0.75, clamp(-h * 5.0, 0.0, 1.0));
  float sd = max(dot(d, uSunDir), 0.0);
  float band = 1.0 - clamp(abs(h) * 4.0, 0.0, 1.0);
  col += uSun * (pow(sd, 5.0) * 0.28 * (0.5 + band) + pow(sd, 80.0) * 0.5);
  col += uSun * smoothstep(0.9992, 0.9996, sd) * 2.0;
  vec3 p = floor(d * 260.0);
  float s = step(0.9982, hash(p));
  col += vec3(s * uNight * smoothstep(0.08, 0.4, h) * 0.8);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

function ridgeRing(radius, base, amp, seed, freq) {
  const N = 180, pos = [];
  const hAt = (i) => {
    const a = (i / N) * Math.PI * 2;
    const n = fbm(Math.cos(a) * freq + 50, Math.sin(a) * freq + 50, 5, seed);
    return base + amp * Math.pow(n, 1.6) * 2.2;
  };
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2, a1 = ((i + 1) / N) * Math.PI * 2;
    const x0 = Math.cos(a0) * radius, z0 = Math.sin(a0) * radius, x1 = Math.cos(a1) * radius, z1 = Math.sin(a1) * radius;
    const h0 = hAt(i), h1 = hAt(i + 1), b = -40;
    pos.push(x0, b, z0, x1, b, z1, x1, h1, z1, x0, b, z0, x1, h1, z1, x0, h0, z0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return g;
}

export class SkySystem {
  constructor(scene) {
    this.scene = scene;
    this.uniforms = {
      uTop: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uSun: { value: new THREE.Color() },
      uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uNight: { value: 0 },
    };
    this.dome = new THREE.Mesh(
      new THREE.SphereGeometry(1100, 32, 16),
      new THREE.ShaderMaterial({ uniforms: this.uniforms, vertexShader: vert, fragmentShader: frag, side: THREE.BackSide, depthWrite: false })
    );
    this.dome.renderOrder = -10;
    scene.add(this.dome);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x444444, 1);
    scene.add(this.hemi);
    this.sun = new THREE.DirectionalLight(0xffffff, 2);
    this.sun.castShadow = true;
    const sc = this.sun.shadow.camera;
    sc.left = -45; sc.right = 45; sc.top = 45; sc.bottom = -45; sc.near = 1; sc.far = 260;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.sun); scene.add(this.sun.target);

    this.ridges = [
      { r: 300, base: 30, amp: 45, mix: 0.22, freq: 2.2 },
      { r: 410, base: 55, amp: 70, mix: 0.45, freq: 1.6 },
      { r: 560, base: 90, amp: 110, mix: 0.68, freq: 1.2 },
    ].map((cfg, i) => {
      const m = new THREE.Mesh(ridgeRing(cfg.r, cfg.base, cfg.amp, 900 + i * 13, cfg.freq),
        new THREE.MeshBasicMaterial({ color: 0x334455, fog: false, side: THREE.DoubleSide }));
      scene.add(m);
      return { mesh: m, mix: cfg.mix };
    });

    this.sunDir = new THREE.Vector3();
    this.state = { top: new THREE.Color(), hor: new THREE.Color(), sun: new THREE.Color(), sky: new THREE.Color(), gnd: new THREE.Color(), ridge: new THREE.Color(), sunI: 0, hemiI: 0 };
    this.fogColor = new THREE.Color();
    this.elevation = 0;
    this.night = 0;
  }

  sample(e) {
    const s = this.state;
    let i = 0;
    while (i < KEYS.length - 2 && e > KEYS[i + 1].e) i++;
    const a = KEYS[i], b = KEYS[i + 1];
    const t = Math.min(Math.max((e - a.e) / (b.e - a.e), 0), 1);
    for (const k of ['top', 'hor', 'sun', 'sky', 'gnd', 'ridge']) s[k].copy(a[k]).lerp(b[k], t);
    s.sunI = a.sunI + (b.sunI - a.sunI) * t;
    s.hemiI = a.hemiI + (b.hemiI - a.hemiI) * t;
    return s;
  }

  update(hours, camera, focus) {
    sunDirection(hours, this.sunDir);
    this.elevation = (Math.asin(this.sunDir.y) * 180) / Math.PI;
    const s = this.sample(this.elevation);
    this.night = Math.min(Math.max((-this.elevation - 1) / 6, 0), 1);

    this.uniforms.uTop.value.copy(s.top);
    this.uniforms.uHor.value.copy(s.hor);
    this.uniforms.uSun.value.copy(s.sun);
    this.uniforms.uSunDir.value.copy(this.sunDir);
    this.uniforms.uNight.value = this.night;
    this.dome.position.copy(camera.position);

    this.hemi.color.copy(s.sky); this.hemi.groundColor.copy(s.gnd); this.hemi.intensity = s.hemiI;
    this.sun.color.copy(s.sun);
    this.sun.intensity = s.sunI * Math.min(Math.max((this.elevation + 1) / 3, 0), 1);
    this.sun.position.copy(focus).addScaledVector(this.sunDir, 120);
    this.sun.target.position.copy(focus);

    // Fog sits between horizon colour and sun glow, looking along the view.
    this.fogColor.copy(s.hor).lerp(s.top, 0.12);
    if (this.scene.fog) this.scene.fog.color.copy(this.fogColor);
    for (const r of this.ridges) r.mesh.material.color.copy(s.ridge).lerp(this.fogColor, r.mix);
    return this;
  }
}
