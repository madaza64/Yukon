// Yukon prototype: a red fox kit's first evenings outside the den.
import * as THREE from 'three';
import { buildWorld, WATER_Y, PLAY_RADIUS, LAKE, TOWER } from './world.js';
import { SkySystem } from './sky.js';
import { Fox } from './fox.js';
import { Voles, Eagle, ScentParticles } from './wildlife.js';
import { AudioSys } from './audio.js';
import * as UI from './ui.js';
import { JOURNAL } from './journal-data.js';
import { clamp, lerp, smoothstep } from './noise.js';

const $ = UI.$;
const SAVE_KEY = 'yukon-save-v1';

// ---------------- Renderer / scene ----------------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
scene.fog = new THREE.Fog(0xffffff, 45, 290);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.08, 2500);

const world = buildWorld(scene);
const sky = new SkySystem(scene);
const scent = new ScentParticles(scene);
const voles = new Voles(scene, world, 22);
const eagle = new Eagle(scene, world);
const audio = new AudioSys();
const den = world.den;

const fox = new Fox({ kit: true });
scene.add(fox.root);
const mother = new Fox({ kit: false, sex: 'female' });
scene.add(mother.root);
{
  const px = Math.cos(den.facing), pz = -Math.sin(den.facing);
  const mx = den.entrance.x + px * 1.1 + Math.sin(den.facing) * 0.4, mz = den.entrance.z + pz * 1.1 + Math.cos(den.facing) * 0.4;
  mother.root.position.set(mx, world.heightAt(mx, mz), mz);
  mother.root.rotation.y = den.facing - 0.5;
}

const aimRing = new THREE.Mesh(new THREE.RingGeometry(0.22, 0.3, 28), new THREE.MeshBasicMaterial({ color: 0xffd28a, transparent: true, opacity: 0.75, depthWrite: false }));
aimRing.rotation.x = -Math.PI / 2; aimRing.visible = false; scene.add(aimRing);

// ---------------- State ----------------
const P = {
  pos: new THREE.Vector3(), yaw: 0, vel: new THREE.Vector3(), vy: 0, airborne: false,
  charging: false, charge: 0, chargeTime: 0, pouncing: false, crouch: 0, landLag: 0,
  stamina: 1, exhausted: false, hunger: 0.7, health: 1, idle: 0,
};
const G = {
  mode: 'menu', difficulty: 'normal', sex: 'female', hours: 20.3, day: 1, t: 0,
  catches: 0, journal: new Set(), lastFed: -9999, sniffing: false, noiseSpike: 0, trigT: 0, startT: 0,
  ignoreUnlock: false, deathT: 0, misses: 0,
};
const cam = { yaw: 0, pitch: 0.38, dist: 3.8, target: new THREE.Vector3(), menuA: 0 };
const keys = new Set();
let mouseRight = false, dragging = false;

// ---------------- Helpers ----------------
const angleLerp = (a, b, t) => { let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI; if (d < -Math.PI) d += Math.PI * 2; return a + d * t; };
const dist2 = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function groundY(x, z) { const h = world.heightAt(x, z); return h < WATER_Y - 0.25 ? WATER_Y - 0.2 : h; }
const inWater = () => world.isWater(P.pos.x, P.pos.z);
const isSafe = () => world.coverAt(P.pos.x, P.pos.z) || dist2(P.pos, den.entrance) < 2.6;
function fmtTime() {
  const h = Math.floor(G.hours) % 24, m = Math.floor((G.hours % 1) * 60);
  return `Day ${G.day} · ${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}
function unlock(key) {
  if (G.journal.has(key)) return;
  G.journal.add(key);
  const e = JOURNAL[key];
  UI.toast(`<b>${e.icon} ${e.title}</b><br>New field journal entry · press J`);
}

// ---------------- Saving ----------------
function readSave() { try { return JSON.parse(localStorage.getItem(SAVE_KEY) || 'null'); } catch { return null; } }
function clearSave() { try { localStorage.removeItem(SAVE_KEY); } catch {} }
function writeSave() {
  if (G.difficulty === 'hardcore') return false;
  const data = {
    v: 1, difficulty: G.difficulty, sex: G.sex, hours: G.hours, day: G.day,
    pos: [P.pos.x, P.pos.z], yaw: P.yaw, hunger: P.hunger, stamina: P.stamina, health: P.health,
    catches: G.catches, journal: [...G.journal],
  };
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(data)); return true; } catch { return false; }
}

// ---------------- Menu ----------------
const DIFF_DESC = {
  easy: 'Predators rarely succeed and hunger is gentle. Rest in the den to save. If you die, you wake at your last rest.',
  normal: 'A realistic wild life. Rest in the den to save. If you die, you wake at your last rest.',
  hardcore: 'Realistic and permanent. No saving. If you die, that life is over.',
};
function bindSeg(id, onPick) {
  $(id).querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
    $(id).querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
    onPick(b.dataset.v);
  }));
}
let menuSex = 'female', menuDiff = 'normal';
bindSeg('sex', (v) => (menuSex = v));
bindSeg('difficulty', (v) => { menuDiff = v; $('diff-desc').textContent = DIFF_DESC[v]; });
$('diff-desc').textContent = DIFF_DESC.normal;
function refreshMenu() {
  const s = readSave();
  $('btn-continue').classList.toggle('hidden', !s);
  if (s) $('btn-continue').textContent = `Continue (Day ${s.day}, ${s.difficulty})`;
}
refreshMenu();

function placeAtDen() {
  P.pos.set(den.entrance.x + Math.sin(den.facing) * 0.9, 0, den.entrance.z + Math.cos(den.facing) * 0.9);
  P.pos.y = groundY(P.pos.x, P.pos.z);
  P.yaw = den.facing; P.vel.set(0, 0, 0); P.vy = 0; P.airborne = false; P.charging = false; P.pouncing = false;
  cam.yaw = den.facing + Math.PI; cam.pitch = 0.38;
}

function resetLife() {
  Object.assign(P, { stamina: 1, exhausted: false, hunger: 0.7, health: 1, idle: 0, crouch: 0, landLag: 0 });
  Object.assign(G, { hours: 20.3, day: 1, catches: 0, journal: new Set(), lastFed: -9999, misses: 0, deathT: 0 });
  fox.root.visible = true;
  UI.resetPrompts();
}

function newLife() {
  G.difficulty = menuDiff; G.sex = menuSex;
  resetLife();
  placeAtDen();
  eagle.reset(G.difficulty);
  G.journal.add('fox'); G.journal.add('den');
  if (G.difficulty === 'hardcore') clearSave(); else writeSave();
  startPlaying(true);
}

function loadLife() {
  const s = readSave();
  if (!s) return newLife();
  resetLife();
  G.difficulty = s.difficulty; G.sex = s.sex; G.hours = s.hours; G.day = s.day;
  P.hunger = s.hunger; P.stamina = s.stamina; P.health = s.health; G.catches = s.catches;
  G.journal = new Set(s.journal);
  placeAtDen();
  P.pos.set(s.pos[0], 0, s.pos[1]); P.pos.y = groundY(P.pos.x, P.pos.z); P.yaw = s.yaw; cam.yaw = s.yaw + Math.PI;
  eagle.reset(G.difficulty);
  UI.markSeen('intro1', 'intro2', 'sniffHint');
  startPlaying(false);
}

async function startPlaying(fresh) {
  audio.start();
  UI.show('menu', false); UI.show('death', false); UI.show('pause', false);
  await UI.fade(true, 500);
  UI.show('hud', true); UI.show('hint', true);
  G.mode = 'playing'; G.startT = G.t;
  requestLock();
  await UI.fade(false, 1400);
  const sexWord = G.sex === 'female' ? 'vixen' : 'dog';
  if (fresh) {
    UI.prompt(`Late spring in the Yukon. You are a red fox kit, a young ${sexWord}, six weeks old. The world beyond the den is enormous.`, { key: 'intro1', dur: 7 });
    UI.prompt('Your mother watches from the den mouth. Stay close to the trees. The open sky has eyes.', { key: 'intro2', dur: 6 });
    UI.prompt('Your belly rumbles. Hold Q (or right mouse) to sniff the air.', { key: 'sniffHint', dur: 6 });
  } else UI.prompt('You stretch, shake out your fur and step back into the valley.', { dur: 4 });
}

$('btn-begin').addEventListener('click', newLife);
$('btn-continue').addEventListener('click', loadLife);

// ---------------- Pause / journal / help ----------------
function requestLock() { if (canvas.requestPointerLock && G.mode === 'playing') { try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch {} } }
function releaseLock(intentional) { if (document.pointerLockElement) { G.ignoreUnlock = intentional; document.exitPointerLock(); } }

function pause() {
  if (G.mode !== 'playing') return;
  G.mode = 'paused'; keys.clear(); mouseRight = false; P.charging = false;
  $('pause-info').textContent = `${fmtTime()} · ${G.catches} vole${G.catches === 1 ? '' : 's'} caught · ${G.difficulty}`;
  UI.show('pause', true);
  releaseLock(true);
}
function resume() {
  UI.show('pause', false); UI.show('help', false); UI.show('journal', false);
  G.mode = 'playing'; requestLock();
}
function openPanel(id) {
  if (G.mode === 'playing') { G.mode = 'panel'; keys.clear(); mouseRight = false; P.charging = false; releaseLock(true); }
  if (id === 'journal') UI.renderJournal(G.journal);
  UI.show(id, true);
}
function closePanel(id) {
  UI.show(id, false);
  if (G.mode === 'panel') { G.mode = 'playing'; requestLock(); }
}
$('btn-resume').addEventListener('click', resume);
$('btn-pause-help').addEventListener('click', () => UI.show('help', true));
$('btn-pause-journal').addEventListener('click', () => { UI.renderJournal(G.journal); UI.show('journal', true); });
$('btn-quit').addEventListener('click', () => toMenu());
document.querySelectorAll('[data-close]').forEach((b) => b.addEventListener('click', () => closePanel(b.dataset.close)));

function toMenu() {
  G.mode = 'menu';
  ['pause', 'death', 'hud', 'hint', 'help', 'journal'].forEach((id) => UI.show(id, false));
  UI.show('menu', true); UI.setInteract(null); UI.resetPrompts();
  fox.root.visible = true; eagle.reset('easy'); eagle.timer = 1e9;
  G.hours = 20.6;
  refreshMenu();
}

document.addEventListener('pointerlockchange', () => {
  if (!document.pointerLockElement) {
    if (G.ignoreUnlock) { G.ignoreUnlock = false; return; }
    if (G.mode === 'playing') pause();
  }
  $('crosshair').classList.toggle('hidden', !document.pointerLockElement);
});

// ---------------- Death ----------------
const DEATH_FACTS = {
  eagle: 'Only a fraction of fox kits survive their first year. Predators, hunger and accidents are part of wild life. Kits that stay close to cover and the den live longer.',
  starve: 'Voles are the backbone of a young fox\'s diet, and vole numbers rise and crash every few years. In lean years many young foxes don\'t make it.',
  cold: 'Spring meltwater is barely above freezing. A soaked kit loses heat fast, so wild foxes avoid long swims when they\'re young.',
};
async function die(cause) {
  if (G.mode !== 'playing') return;
  G.mode = 'dying'; P.charging = false; aimRing.visible = false;
  UI.setInteract(null);
  releaseLock(true);
  await new Promise((r) => setTimeout(r, cause === 'eagle' ? 2200 : 600));
  await UI.fade(true, 1400);
  const hard = G.difficulty === 'hardcore';
  $('death-title').textContent = hard ? 'Your story ends here' : 'The valley goes quiet';
  $('death-cause').textContent = { eagle: 'Taken by a golden eagle.', starve: 'You grew too weak from hunger.', cold: 'The cold water took your strength.' }[cause];
  $('death-fact').textContent = DEATH_FACTS[cause];
  $('btn-reload').classList.toggle('hidden', hard || !readSave());
  if (hard) clearSave();
  UI.show('hud', false); UI.show('hint', false);
  UI.show('death', true);
  G.mode = 'dead';
  UI.fade(false, 800);
}
$('btn-reload').addEventListener('click', loadLife);
$('btn-death-menu').addEventListener('click', () => { UI.show('death', false); toMenu(); });

// ---------------- Rest in the den ----------------
async function rest() {
  G.mode = 'cutscene'; UI.setInteract(null); P.charging = false; keys.clear();
  if (eagle.state === 'circling' || eagle.state === 'diving') eagle.leave();
  await UI.fade(true, 1100);
  G.hours += 3; while (G.hours >= 24) { G.hours -= 24; G.day++; }
  P.stamina = 1; P.health = Math.min(1, P.health + 0.35);
  let fed = false;
  if (G.t - G.lastFed > 180) { P.hunger = Math.min(1, P.hunger + 0.35); G.lastFed = G.t; fed = true; }
  placeAtDen();
  const saved = writeSave();
  audio.chime();
  await new Promise((r) => setTimeout(r, 700));
  await UI.fade(false, 1300);
  G.mode = 'playing';
  if (fed) UI.prompt('You doze in the warm dark of the den. Your mother returns with an arctic ground squirrel to share.', { dur: 6, priority: true });
  else UI.prompt('You doze in the warm dark of the den, curled tight against the cool air.', { dur: 5, priority: true });
  UI.toast(saved ? '<b>Progress saved</b><br>Rested in the den' : '<b>Rested</b><br>Hardcore: no saves');
}

// ---------------- Input ----------------
addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'Tab'].includes(e.code)) e.preventDefault();
  if (e.code === 'KeyJ') { if (G.mode === 'panel' && !$('journal').classList.contains('hidden')) closePanel('journal'); else if (G.mode === 'playing') openPanel('journal'); return; }
  if (e.code === 'KeyH') { if (G.mode === 'panel' && !$('help').classList.contains('hidden')) closePanel('help'); else if (G.mode === 'playing') openPanel('help'); return; }
  if (e.code === 'Escape') {
    if (G.mode === 'panel') { ['help', 'journal'].forEach((id) => UI.show(id, false)); G.mode = 'playing'; requestLock(); }
    else if (G.mode === 'playing') pause();
    else if (G.mode === 'paused') resume();
    return;
  }
  if (e.code === 'KeyM') { audio.setMuted(!audio.muted); UI.toast(audio.muted ? 'Sound off' : 'Sound on'); }
  if (G.mode !== 'playing') return;
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === 'Space' && !P.airborne && !inWater() && P.landLag <= 0) { P.charging = true; P.chargeTime = 0; P.charge = 0; }
  if (e.code === 'KeyE' && dist2(P.pos, den.entrance) < 2.8 && !P.airborne) rest();
  if (e.code === 'BracketRight') G.hours = (G.hours + 1) % 24;
  if (e.code === 'BracketLeft') G.hours = (G.hours + 23) % 24;
});
addEventListener('keyup', (e) => {
  keys.delete(e.code);
  if (e.code === 'Space') releasePounce();
});
addEventListener('blur', () => { keys.clear(); mouseRight = false; });

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (G.mode !== 'playing') return;
  if (e.button === 2) mouseRight = true;
  if (e.button === 0) { if (!document.pointerLockElement) { requestLock(); dragging = true; } }
});
addEventListener('mouseup', (e) => { if (e.button === 2) mouseRight = false; if (e.button === 0) dragging = false; });
addEventListener('mousemove', (e) => {
  if (G.mode !== 'playing') return;
  if (document.pointerLockElement || dragging) {
    cam.yaw -= e.movementX * 0.0026;
    cam.pitch = clamp(cam.pitch + e.movementY * 0.0022, -0.12, 1.25);
  }
});
addEventListener('wheel', (e) => { if (G.mode === 'playing') cam.dist = clamp(cam.dist + e.deltaY * 0.003, 1.6, 9); }, { passive: true });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

function pounceParams(c) { return { vy: 3.6 + c * 2.6, fwd: 1.6 + c * 3.6 }; }
function releasePounce() {
  if (!P.charging) return;
  P.charging = false; aimRing.visible = false;
  if (P.chargeTime < 0.2) { P.vy = 3.2; P.airborne = true; return; }
  const { vy, fwd } = pounceParams(P.charge);
  P.vy = vy; P.vel.set(Math.sin(P.yaw) * fwd, 0, Math.cos(P.yaw) * fwd);
  P.airborne = true; P.pouncing = true;
  audio.whoosh();
}

function land() {
  P.airborne = false; P.vy = 0;
  if (!P.pouncing) { audio.step(false); return; }
  P.pouncing = false; P.landLag = 0.3;
  P.vel.multiplyScalar(0.15);
  const v = voles.tryCatch(P.pos, G.difficulty === 'easy' ? 1.15 : 0.85);
  audio.rustle(0.07);
  if (v) {
    G.catches++;
    P.hunger = Math.min(1, P.hunger + 0.32);
    audio.squeak(); setTimeout(() => audio.crunch(), 350);
    unlock('vole');
    if (G.catches === 1) UI.prompt('Got it! Your first vole, caught all by yourself. Warmth spreads through your belly.', { dur: 6, priority: true });
    else UI.prompt(['A clean pounce. Another vole.', 'Snap! Dinner.', 'Nose-first into the grass, and a vole in your jaws.'][G.catches % 3], { dur: 3.5, priority: true });
  } else {
    G.noiseSpike = 0.5;
    G.misses++;
    if (G.misses === 1) UI.prompt('Missed! Even grown foxes miss most of their pounces. Listen, creep closer, try again.', { key: 'miss1', dur: 6 });
  }
}

// ---------------- Player update ----------------
let lastStep = 0, prevYaw = 0;
function updatePlayer(dt) {
  const f = (keys.has('KeyW') || keys.has('ArrowUp') ? 1 : 0) - (keys.has('KeyS') || keys.has('ArrowDown') ? 1 : 0);
  const r = (keys.has('KeyD') || keys.has('ArrowRight') ? 1 : 0) - (keys.has('KeyA') || keys.has('ArrowLeft') ? 1 : 0);
  G.sniffing = keys.has('KeyQ') || mouseRight;
  const sneaking = keys.has('KeyC');
  const water = !P.airborne && inWater();
  const fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw);
  let mx = fx * f + Math.cos(cam.yaw) * r, mz = fz * f - Math.sin(cam.yaw) * r;
  const ml = Math.hypot(mx, mz); if (ml > 0) { mx /= ml; mz /= ml; }
  const wantRun = (keys.has('ShiftLeft') || keys.has('ShiftRight')) && !P.exhausted && !G.sniffing && !sneaking && ml > 0;
  P.landLag = Math.max(0, P.landLag - dt);

  if (P.charging) {
    P.chargeTime += dt;
    P.charge = clamp((P.chargeTime - 0.2) / 0.9, 0, 1);
    P.yaw = angleLerp(P.yaw, Math.atan2(fx, fz), 1 - Math.exp(-12 * dt));
  }
  if (!P.airborne) {
    let speed = 2.3;
    if (wantRun) speed = 5.6;
    if (sneaking) speed = 0.9;
    if (G.sniffing) speed = Math.min(speed, 1.1);
    if (water) speed *= 0.45;
    if (P.charging || P.landLag > 0) speed = 0;
    const k = 1 - Math.exp(-(ml > 0 ? 9 : 7) * dt);
    P.vel.x = lerp(P.vel.x, mx * speed * (ml > 0 ? 1 : 0), k);
    P.vel.z = lerp(P.vel.z, mz * speed * (ml > 0 ? 1 : 0), k);
    if (ml > 0 && !P.charging) P.yaw = angleLerp(P.yaw, Math.atan2(mx, mz), 1 - Math.exp(-9 * dt));
  }
  P.crouch = lerp(P.crouch, P.charging ? 1 : sneaking ? 0.55 : 0, 1 - Math.exp(-10 * dt));

  const hs = Math.hypot(P.vel.x, P.vel.z);
  const running = wantRun && hs > 3;
  if (running) { P.stamina -= dt / 8; if (P.stamina <= 0) { P.stamina = 0; P.exhausted = true; UI.prompt('Out of breath, your little legs need a rest.', { key: 'tired', dur: 4 }); } }
  else if (water) P.stamina = Math.max(0, P.stamina - dt / 16);
  else P.stamina = Math.min(1, P.stamina + dt / (P.hunger < 0.15 ? 14 : 6));
  if (P.exhausted && P.stamina > 0.3) P.exhausted = false;

  // Movement + collisions
  P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt;
  world.collide(P.pos, 0.16);
  const rr = Math.hypot(P.pos.x, P.pos.z);
  if (rr > PLAY_RADIUS) {
    P.pos.x *= PLAY_RADIUS / rr; P.pos.z *= PLAY_RADIUS / rr;
    UI.prompt('The valley walls rise steep and bare. No place for a kit.', { key: 'edge', dur: 4 });
  }
  const gy = groundY(P.pos.x, P.pos.z);
  if (P.airborne) {
    P.vy -= 14 * dt; P.pos.y += P.vy * dt;
    if (P.pos.y <= gy && P.vy < 0) { P.pos.y = gy; land(); }
  } else P.pos.y = lerp(P.pos.y, gy, 1 - Math.exp(-25 * dt));

  // Pounce aim ring
  if (P.charging && P.chargeTime > 0.2) {
    const { vy, fwd } = pounceParams(P.charge);
    const d = fwd * (2 * vy / 14);
    const ax = P.pos.x + Math.sin(P.yaw) * d, az = P.pos.z + Math.cos(P.yaw) * d;
    aimRing.position.set(ax, groundY(ax, az) + 0.06, az);
    aimRing.visible = true;
    const near = voles.nearest(aimRing.position, 0.9);
    aimRing.material.color.setHex(near ? 0xfff2c0 : 0xffb070);
    aimRing.scale.setScalar(near ? 1.35 + Math.sin(G.t * 12) * 0.1 : 1);
  } else aimRing.visible = false;

  // Needs
  const drain = (G.difficulty === 'easy' ? 0.6 : 1) * (running ? 1.8 : 1) / 600;
  P.hunger = Math.max(0, P.hunger - drain * dt);
  if (P.hunger <= 0) P.health -= dt / 80;
  else if (water && P.stamina <= 0) P.health -= dt / 14;
  else if (P.hunger > 0.4) P.health = Math.min(1, P.health + dt / 60);
  if (P.health <= 0) { P.health = 0; die(P.hunger <= 0 ? 'starve' : 'cold'); }

  // Animate fox
  const turn = (P.yaw - prevYaw) / Math.max(dt, 1e-3); prevYaw = P.yaw;
  P.idle = hs < 0.1 && !P.airborne && !G.sniffing && !P.charging ? P.idle + dt : 0;
  fox.root.position.copy(P.pos);
  fox.root.rotation.y = P.yaw;
  if (!P.airborne) {
    const sx = Math.sin(P.yaw) * 0.22, sz = Math.cos(P.yaw) * 0.22;
    const slope = Math.atan2(groundY(P.pos.x + sx, P.pos.z + sz) - groundY(P.pos.x - sx, P.pos.z - sz), 0.44);
    fox.root.rotation.x = lerp(fox.root.rotation.x, -slope * 0.8, 1 - Math.exp(-8 * dt));
  }
  fox.update(dt, { speed: hs, crouch: P.crouch, sniff: G.sniffing, airborne: P.airborne, vy: P.vy, turn: clamp(turn, -3, 3), sitting: P.idle > 4 });
  const stepIdx = Math.floor(fox.phase / Math.PI);
  if (stepIdx !== lastStep && !P.airborne && hs > 0.3) audio.step(sneaking || hs < 1.5);
  lastStep = stepIdx;

  // How far voles can hear you
  let noise = 0.6;
  if (hs > 3.5) noise = 11; else if (hs > 1.3) noise = 4.2; else if (hs > 0.1) noise = 1.6;
  if (sneaking || P.charging) noise *= 0.5;
  if (water) noise = Math.max(noise, 6);
  G.noiseSpike = Math.max(0, G.noiseSpike - dt);
  if (G.noiseSpike > 0) noise = Math.max(noise, 5);
  return { noise, running, water, hs };
}

// ---------------- Scent ----------------
const SCENT_VOLE = new THREE.Color(1.0, 0.72, 0.32), SCENT_HOME = new THREE.Color(0.55, 0.8, 1.0);
const tmpV = new THREE.Vector3(), tmpVel = new THREE.Vector3();
function emitScent(dt) {
  $('sniff-overlay').classList.toggle('on', G.sniffing && G.mode === 'playing');
  if (!G.sniffing) return;
  let seen = 0;
  for (const v of voles.list) {
    if (v.state === 'gone' || v.state === 'hidden') continue;
    if (dist2(v.pos, P.pos) > 38) continue;
    seen++;
    if (Math.random() < dt * 10) {
      tmpV.set(v.pos.x + (Math.random() - 0.5) * 0.3, v.pos.y + 0.1, v.pos.z + (Math.random() - 0.5) * 0.3);
      scent.emit(tmpV, SCENT_VOLE, tmpVel.set(0, 0.7 + Math.random() * 0.5, 0));
    }
  }
  if (Math.random() < dt * 14) {
    tmpV.set(den.entrance.x + (Math.random() - 0.5) * 0.8, den.entrance.y + 0.2, den.entrance.z + (Math.random() - 0.5) * 0.8);
    scent.emit(tmpV, SCENT_HOME, tmpVel.set(0, 1.8 + Math.random(), 0));
  }
  if (seen > 0) { unlock('vole'); UI.prompt('Scents bloom in your mind: warm, musky threads of voles hidden in the grass. The cool blue plume is home.', { key: 'firstSniff', dur: 6.5 }); }
  else UI.prompt('Spruce resin, damp earth, the cool blue trace of home… but nothing to eat nearby. Try the open meadow.', { key: 'sniffEmpty', dur: 6 });
}

// ---------------- Contextual instinct prompts ----------------
function checkTriggers() {
  const p = P.pos;
  const since = G.t - G.startT;
  if (since < 20 && G.journal.size <= 2) return; // let the intro breathe
  if (since > 25 && world.coverAt(p.x, p.z) && !G.journal.has('spruce')) {
    unlock('spruce'); UI.prompt('Under the spruce boughs the air smells of resin, and the sky can\'t see you.', { key: 'cover' });
  }
  if (world.nearType(p.x, p.z, 'aspen', 4)) { unlock('aspen'); UI.prompt('Aspen leaves shiver above you, though the breeze is barely there.', { key: 'aspen' }); }
  if (world.nearType(p.x, p.z, 'fireweed', 3)) { unlock('fireweed'); UI.prompt('Tall magenta flowers rise from darkened ground. A fire passed through here, years ago.', { key: 'fireweed' }); }
  if (world.riverDist(p.x, p.z) < 10) { unlock('river'); UI.prompt('Meltwater rushes past, fast and cold. A kit should think twice before wading in.', { key: 'river' }); }
  if (inWater()) UI.prompt('Ice-cold! Your fur soaks through. Paddle for the bank.', { key: 'swim', priority: true });
  if (Math.hypot(p.x - TOWER.x, p.z - TOWER.z) < 50) { unlock('tower'); UI.prompt('A strange tall structure stands on the hill. It smells of humans, coffee and woodsmoke.', { key: 'tower' }); }
  if (sky.elevation < -1) { unlock('twilight'); UI.prompt('The sun has set, yet the sky stays blue. In a Yukon spring, true night never quite comes.', { key: 'twilight', dur: 6.5 }); }
  if (dist2(p, den.entrance) > 85) UI.prompt('The den is far behind you now. Kits this young rarely wander so far.', { key: 'far' });
  if (P.hunger < 0.28) UI.prompt('Your belly aches. Hunt voles in the meadow, or head home where your mother may bring food.', { key: 'hungry', dur: 6 });
  if (P.hunger > 0.6) UI.resetKey('hungry');
  if (since > 40 && G.catches === 0) UI.prompt('Tip: creep close with C, hold Space to crouch and aim with the mouse, then release to pounce.', { key: 'pounceTip', dur: 7 });
}

audio.cb.thrush = () => { if (G.mode === 'playing') { unlock('thrush'); UI.prompt('From the forest edge, a flute-like song spirals upward, and upward again.', { key: 'thrush' }); } };
audio.cb.loon = () => { if (G.mode === 'playing') { unlock('loon'); UI.prompt('Across the lake, a long, wavering wail. A loon is calling.', { key: 'loon' }); } };

const voleEvents = {
  rustle: (v, d) => {
    if (G.mode !== 'playing') return;
    audio.rustle(0.05 * (1 - d / 14));
    if (d < 9) UI.prompt('A rustle in the grass… Freeze. Listen. Something small is moving.', { key: 'rustle1' });
  },
  fled: (v, d) => {
    if (G.mode !== 'playing') return;
    if (d < 8) { audio.squeak(); UI.prompt('It heard you and darted away! Voles feel the thump of paws. Move slowly (C) when you\'re close.', { key: 'fled1', dur: 6 }); }
  },
};
const eagleEvents = {
  arrive: () => { unlock('eagle'); UI.prompt('High above, a broad dark shape circles on the evening air.', { key: 'eagleArrive', dur: 5 }); },
  dive: (dur) => { audio.dive(dur); UI.prompt('A shadow sweeps across the grass. Get under the trees!', { dur: Math.min(dur, 3), priority: true }); },
  miss: (why) => UI.prompt(why === 'cover' ? 'Talons rake spruce needles. The eagle labours back into the sky, empty.' : 'You twist away at the last instant! The eagle pulls up, empty-taloned.', { dur: 5, priority: true }),
  caught: () => { audio.squeak(); die('eagle'); },
};

// ---------------- Camera ----------------
const camPos = new THREE.Vector3(), desired = new THREE.Vector3();
function updateCamera(dt) {
  if (G.mode === 'menu') {
    cam.menuA += dt * 0.05;
    const c = den.entrance;
    desired.set(c.x + Math.sin(cam.menuA + den.facing + 2.2) * 9, 0, c.z + Math.cos(cam.menuA + den.facing + 2.2) * 9);
    desired.y = world.heightAt(desired.x, desired.z) + 2.6;
    camera.position.lerp(desired, 1 - Math.exp(-3 * dt));
    camera.lookAt(c.x, c.y + 1.4, c.z);
    return;
  }
  const tgt = tmpV.set(P.pos.x, P.pos.y + 0.42, P.pos.z);
  if (eagle.carrying) tgt.copy(eagle.g.position);
  cam.target.lerp(tgt, 1 - Math.exp(-12 * dt));
  const d = cam.dist;
  desired.set(
    cam.target.x + Math.sin(cam.yaw) * Math.cos(cam.pitch) * d,
    cam.target.y + Math.sin(cam.pitch) * d,
    cam.target.z + Math.cos(cam.yaw) * Math.cos(cam.pitch) * d
  );
  const floor = world.heightAt(desired.x, desired.z) + 0.3;
  if (desired.y < floor) desired.y = floor;
  if (desired.y < WATER_Y + 0.25) desired.y = WATER_Y + 0.25;
  camPos.lerp(desired, 1 - Math.exp(-14 * dt));
  camera.position.copy(camPos);
  camera.lookAt(cam.target);
}

// ---------------- Main loop ----------------
const clock = new THREE.Clock();
let fpsAcc = 0, fpsN = 0;
function frame() {
  const rawDt = clock.getDelta();
  const dt = Math.min(rawDt, 0.05);
  G.t += dt;
  world.update(G.t);

  const playing = G.mode === 'playing';
  let pinfo = { noise: 0.6, running: false, water: false };
  if (playing) {
    G.hours += dt * 0.02;
    if (G.hours >= 24) { G.hours -= 24; G.day++; }
    pinfo = updatePlayer(dt);
  } else if (G.mode === 'dying' && eagle.carrying) {
    fox.root.position.copy(eagle.g.position).add(tmpV.set(0, -0.45, 0));
  }
  if (G.mode === 'menu') {
    fox.root.position.set(den.entrance.x + Math.sin(den.facing) * 0.9, 0, den.entrance.z + Math.cos(den.facing) * 0.9);
    fox.root.position.y = groundY(fox.root.position.x, fox.root.position.z);
    fox.root.rotation.set(0, den.facing + 0.6, 0);
    fox.update(dt, { speed: 0, sitting: true });
  }
  if (playing || G.mode === 'menu' || G.mode === 'dying') {
    voles.update(dt, P.pos, pinfo.noise, playing ? voleEvents : {});
    eagle.update(dt, { fox: P.pos, safe: isSafe(), daylight: sky.elevation > 3, sprinting: pinfo.running }, playing || G.mode === 'dying' ? eagleEvents : {});
  }
  mother.update(dt, { speed: 0, sitting: true });

  if (playing) {
    emitScent(dt);
    G.trigT -= dt;
    if (G.trigT <= 0) { G.trigT = 0.5; checkTriggers(); }
    UI.setInteract(dist2(P.pos, den.entrance) < 2.8 && !P.airborne
      ? `<kbd>E</kbd> Curl up in the den ${G.difficulty === 'hardcore' ? '(rest)' : '(rest &amp; save)'}` : null);
    UI.setHud({
      name: `Red fox kit ${G.sex === 'female' ? '♀' : '♂'}`, time: fmtTime(),
      hunger: P.hunger, stamina: P.stamina, health: P.health, cover: isSafe(), water: pinfo.water,
    });
  } else if (G.mode === 'menu') { $('sniff-overlay').classList.remove('on'); }
  scent.update(dt, G.t);
  UI.updatePrompts(dt);

  sky.update(G.hours, camera, playing ? P.pos : den.entrance);
  world.tower.glowMat.emissiveIntensity = smoothstep(5, -2, sky.elevation) * 1.8;
  audio.update(dt, {
    elevation: sky.elevation, active: playing,
    riverDist: world.riverDist(camera.position.x, camera.position.z),
    lakeDist: Math.hypot(camera.position.x - LAKE.x, camera.position.z - LAKE.z),
  });
  updateCamera(dt);
  renderer.render(scene, camera);

  fpsAcc += rawDt; fpsN++;
  if (fpsAcc > 1) { window.__fps = fpsN / fpsAcc; fpsAcc = 0; fpsN = 0; }
  requestAnimationFrame(frame);
}

// First frame, then reveal.
G.hours = 20.6;
camera.position.set(den.entrance.x + 8, den.entrance.y + 3, den.entrance.z + 4);
requestAnimationFrame(() => { frame(); setTimeout(() => $('loading').classList.add('done'), 150); });

// Handy for testing in the console.
window.__yukon = { G, P, cam, renderer, world, sky, eagle, voles, newLife, toMenu, die, setHours: (h) => (G.hours = h) };
