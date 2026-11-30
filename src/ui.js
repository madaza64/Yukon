// DOM overlays: prompts, HUD, journal, screens.
import { JOURNAL } from './journal-data.js';

const $ = (id) => document.getElementById(id);
export { $ };

// ---- Instinct prompts (queued, one at a time) ----
const queue = [];
const seen = new Set();
let showing = null, showT = 0;
export function prompt(text, { key, dur = 5.5, priority = false } = {}) {
  if (key) { if (seen.has(key)) return; seen.add(key); }
  const item = { text, dur };
  if (priority) { queue.unshift(item); if (showing) showT = Math.min(showT, 0.4); }
  else queue.push(item);
}
export function resetPrompts() { queue.length = 0; seen.clear(); showing = null; $('prompt').classList.remove('show'); }
export function updatePrompts(dt) {
  const el = $('prompt');
  if (showing) {
    showT -= dt;
    if (showT <= 0) { el.classList.remove('show'); showing = null; showT = -0.6; }
  } else {
    showT += dt;
    if (showT >= 0 && queue.length) {
      showing = queue.shift(); showT = showing.dur;
      el.textContent = showing.text; el.classList.add('show');
    }
  }
}

// ---- Toast (small top-right notices, e.g. journal unlocks) ----
export function toast(html) {
  const t = document.createElement('div');
  t.className = 'toast'; t.innerHTML = html;
  $('toasts').appendChild(t);
  requestAnimationFrame(() => t.classList.add('show'));
  setTimeout(() => { t.classList.remove('show'); setTimeout(() => t.remove(), 600); }, 4200);
}

// ---- HUD ----
export function setHud({ name, time, hunger, stamina, health, cover, water }) {
  $('hud-name').textContent = name;
  $('hud-time').textContent = time;
  $('bar-hunger').style.width = (hunger * 100).toFixed(1) + '%';
  $('bar-stamina').style.width = (stamina * 100).toFixed(1) + '%';
  $('bar-health').style.width = (health * 100).toFixed(1) + '%';
  $('row-health').style.display = health < 0.999 ? '' : 'none';
  $('bar-hunger').classList.toggle('low', hunger < 0.25);
  $('hud-state').textContent = water ? 'Swimming' : cover ? 'Under cover' : 'In the open';
  $('hud-state').className = water ? 'water' : cover ? 'cover' : 'open';
}

export function setInteract(text) {
  const el = $('interact');
  if (text) { el.innerHTML = text; el.classList.add('show'); } else el.classList.remove('show');
}

// ---- Journal ----
export function renderJournal(unlocked) {
  const list = $('journal-list');
  list.innerHTML = '';
  const keys = Object.keys(JOURNAL);
  $('journal-count').textContent = `${unlocked.size} / ${keys.length} discovered`;
  for (const k of keys) {
    const e = JOURNAL[k];
    const div = document.createElement('div');
    if (unlocked.has(k)) {
      div.className = 'entry';
      div.innerHTML = `<div class="entry-head"><span class="icon">${e.icon}</span><div><h3>${e.title}</h3>${e.latin ? `<em>${e.latin}</em>` : ''}</div></div><p>${e.text}</p>`;
    } else {
      div.className = 'entry locked';
      div.innerHTML = `<div class="entry-head"><span class="icon">?</span><div><h3>Undiscovered</h3><em>Keep exploring…</em></div></div>`;
    }
    list.appendChild(div);
  }
}

export function show(id, on = true) { $(id).classList.toggle('hidden', !on); }

export function fade(on, ms = 900) {
  const f = $('fade');
  f.style.transitionDuration = ms + 'ms';
  f.classList.toggle('on', on);
  return new Promise((r) => setTimeout(r, ms));
}
export function resetKey(k) { seen.delete(k); }
export function markSeen(...ks) { ks.forEach((k) => seen.add(k)); }
