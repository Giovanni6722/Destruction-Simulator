import { World } from '../../simulation/src/World.js';
import { MATERIALS, createPixel } from '../../simulation/src/materials/index.js';
import { BLOW, ERASE, blowDrag, blowHold, brushOffsets, brushOutline, paintAt, paintLine } from './brush.js';
import { defineCustom } from './custom.js';
import { createRenderer } from './renderer.js';
import { setupGallery } from './gallery.js';
import { setupFriends } from './friends.js';
import { setupLocalCreations } from './localCreations.js';
import { addHoverEffect } from './hover.js';
import { shortcutFor } from './shortcuts.js';
import { setupTutorial } from './tutorial.js';
import { SCENES, loadScene } from './scenes.js';
import { createWatcher } from './effects.js';
import { createSound } from './sound.js';
import { createBlackHoles } from './blackhole.js';

const WIDTH = 120; // default (Medium) canvas size; the backend's creations/materials.py mirrors these two numbers
const HEIGHT = 90;
// Canvas sizes, in cells. The backend only accepts Medium for saved creations so far.
const SIZES = [
  { name: 'Small', width: 80, height: 60 },
  { name: 'Medium', width: WIDTH, height: HEIGHT },
  { name: 'Large', width: 160, height: 120 },
  { name: 'Huge', width: 240, height: 180 },
];
const TICKS_PER_SECOND = 60; // engine ticks per second at 1x speed
const MAX_TICKS_PER_FRAME = 6;
const SIM_BUDGET_MS = 10;
const MAX_UNDO = 30;

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const ctx = canvas.getContext('2d');
const state = {
  material: 'sand', brush: 2, shape: 'circle', speed: 1, paused: false,
  custom: {
    color: '#b84dff',
    behavior: 'powder',
    weight: 2,
    ignitionDelay: 1,
    flameLifetime: 50,
    gravity: 'normal',
    flammable: false,
    ignition: false,
    explosive: false,
    growth: false,
    extinguish: false,
    rustMetal: false,
    rustable: false,
    acidDissolvable: true,
    acidCorrosive: false,
    acidResistance: 120,
    dissipate: true,
    heatable: false,
  },
};
const undoStack = [];
let stroke = null; // { id, erase, cell, point, blowing } while a pointer is painting
let hover = null; // the cell under the pointer, where the brush outline is drawn
let size = SIZES[1]; // the current canvas size (an entry of SIZES)
let world;
let draw;

const HOLE = 'blackhole'; // the black hole tool (src/blackhole.js): a click drops one
const holes = createBlackHoles();

// Starts a fresh, empty canvas of the given size.
function applySize(next) {
  size = next;
  world = new World(size.width, size.height);
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.style.aspectRatio = `${size.width} / ${size.height}`;
  canvas.style.setProperty('--ratio', size.width / size.height); // for full screen's sizing
  draw = createRenderer(ctx, size.width, size.height);
  stroke = null;
  holes.clear();
  for (const button of $('sizes').children) button.setAttribute('aria-pressed', button.dataset.size === size.name);
}

function selectMaterial(type) {
  state.material = type;
  for (const button of $('materials').children) button.setAttribute('aria-pressed', button.dataset.material === type);
  $('erase').setAttribute('aria-pressed', type === ERASE);
  $('blow').setAttribute('aria-pressed', type === BLOW);
  $(HOLE).setAttribute('aria-pressed', type === HOLE);
}

// One button per material in the engine's registry, so new materials appear automatically.
// The custom element is registered first so it gets its button too (last in the list).
defineCustom(state.custom);
for (const [type, { color }] of Object.entries(MATERIALS)) {
  const button = document.createElement('button');
  const label = document.createElement('span'); // the name, so hover effects can play over it
  label.className = 'label';
  label.textContent = type[0].toUpperCase() + type.slice(1);
  button.append(label);
  button.style.setProperty('--c', color);
  button.dataset.material = type;
  button.setAttribute('aria-pressed', type === state.material);
  button.onclick = () => selectMaterial(type);
  addHoverEffect(button, type);
  if (type === 'custom') button.popoverTargetElement = $('custom-editor'); // this button also opens its editor
  $('materials').append(button);
}
$('erase').onclick = () => selectMaterial(ERASE);
$('blow').onclick = () => selectMaterial(BLOW);
$(HOLE).onclick = () => selectMaterial(HOLE);

// Custom element editor: any change redefines the element and selects it, so the next stroke paints the new version.
function editCustom(changes) {
  const { custom } = state;
  Object.assign(custom, changes);
  defineCustom(custom);
  $('materials').querySelector('[data-material="custom"]').style.setProperty('--c', custom.color);
  $('custom-color').value = custom.color;
  for (const button of $('behaviors').children) button.setAttribute('aria-pressed', button.dataset.behavior === custom.behavior);
  for (const input of $('gravity-options').querySelectorAll('input')) {
    input.checked = input.dataset.gravity === custom.gravity;
  }
  for (const input of $('custom-options').querySelectorAll('input')) {
    input.checked = custom[input.dataset.option];
  }
  $('weight').value = custom.weight;
  $('weight').disabled = custom.behavior === 'solid' || custom.behavior === 'gas'; // neither uses weight (see custom.js)
  $('weight-value').textContent = custom.weight;
  $('ignition-delay').value = custom.ignitionDelay;
  $('ignition-delay-value').textContent = custom.ignitionDelay;
  $('ignition-delay').disabled = !custom.flammable && !custom.explosive;
  $('flame-lifetime').value = custom.flameLifetime;
  $('flame-lifetime-value').textContent = custom.flameLifetime;
  $('flame-lifetime').disabled = !custom.flammable || custom.explosive;
  $('acid-resistance').value = custom.acidResistance;
  $('acid-resistance-value').textContent = custom.acidResistance;
  $('acid-resistance').disabled = !custom.acidDissolvable;
  selectMaterial('custom');
}
$('custom-color').oninput = (e) => editCustom({ color: e.target.value });
$('weight').oninput = (e) => editCustom({ weight: Number(e.target.value) });
$('ignition-delay').oninput = (e) => editCustom({ ignitionDelay: Number(e.target.value) });
$('flame-lifetime').oninput = (e) => editCustom({ flameLifetime: Number(e.target.value) });
$('acid-resistance').oninput = (e) => editCustom({ acidResistance: Number(e.target.value) });
for (const button of $('behaviors').children) button.onclick = () => editCustom({ behavior: button.dataset.behavior });
for (const input of $('gravity-options').querySelectorAll('input')) {
  input.onchange = () => {
    if (input.checked) editCustom({ gravity: input.dataset.gravity });
  };
}
for (const input of $('custom-options').querySelectorAll('input')) {
  input.onchange = () => editCustom({ [input.dataset.option]: input.checked });
}

// The editor pops up beside the sidebar, or under the Custom button when there is no room beside it (a phone).
const EDITOR_WIDTH = 280;
$('custom-editor').addEventListener('beforetoggle', (e) => {
  if (e.newState !== 'open') return;
  const button = $('materials').querySelector('[data-material="custom"]').getBoundingClientRect();
  const sidebar = $('materials').closest('.panel').getBoundingClientRect();
  const beside = sidebar.right + 8 + EDITOR_WIDTH <= innerWidth - 8;
  const top = beside ? button.top : button.bottom + 6;
  Object.assign(e.target.style, {
    width: `${EDITOR_WIDTH}px`,
    left: `${beside ? sidebar.right + 8 : Math.min(button.left, innerWidth - EDITOR_WIDTH - 8)}px`,
    top: `${top}px`,
    maxHeight: `${innerHeight - top - 8}px`, // scrolls instead of running off a short screen
  });
});

// One button per canvas size. Switching starts a fresh canvas; Undo brings the old one back.
for (const next of SIZES) {
  const button = document.createElement('button');
  const dims = document.createElement('small');
  dims.textContent = `${next.width}×${next.height}`;
  button.append(next.name, dims);
  button.dataset.size = next.name;
  button.onclick = () => {
    if (next === size) return;
    pushUndo();
    applySize(next);
  };
  $('sizes').append(button);
}
applySize(size);

// The gallery posts and fills whichever canvas is showing. Loading a build can be undone, and it opens on a
// canvas of the build's own size.
const { load } = setupGallery(() => world, createPixel, (width, height) => {
  pushUndo();
  const fit = SIZES.find((next) => next.width === width && next.height === height);
  if (fit && fit !== size) applySize(fit);
}, SIZES[1]); // The server only saves Medium builds so far.
setupFriends(load, createPixel); // loading a friend's build works like loading from the gallery

// The local creations feature saves and loads builds in the browser's localStorage.
setupLocalCreations(
  () => world,
  createPixel,
  (width, height) => {
    pushUndo();
    const fit = SIZES.find((next) => next.width === width && next.height === height);
    if (fit && fit !== size) applySize(fit);
  },
  () => ({ ...state.custom }),
  (custom) => editCustom(custom)
);

// Undo: a snapshot is the canvas size plus a plain array with one material type (or null) per cell.
function pushUndo() {
  undoStack.push({ size, types: world.grid.cells.map((pixel) => pixel && pixel.type) });
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  $('undo').disabled = false;
}

$('undo').onclick = () => {
  const snapshot = undoStack.pop();
  if (snapshot) {
    if (snapshot.size !== size) applySize(snapshot.size);
    snapshot.types.forEach((type, i) => world.set(i % size.width, Math.floor(i / size.width), type && createPixel(type)));
    world.wind.clear(); // a gust still blowing would push the restored pixels around
    holes.clear(); // and a black hole would eat them again
  }
  $('undo').disabled = undoStack.length === 0;
};
$('clear').onclick = () => { pushUndo(); world.grid.cells.fill(null); holes.clear(); };
$('step').onclick = () => world.step();

// Demo scenes (src/scenes.js): pick one, or Surprise me for a random one. Either can be undone.
for (const [id, { name }] of Object.entries(SCENES)) $('scene').append(new Option(name, id));
const showScene = (id) => {
  pushUndo();
  holes.clear();
  $('scene').value = loadScene(world, id);
};
$('scene').onchange = (e) => { if (e.target.value) showScene(e.target.value); };
$('surprise').onclick = () => showScene();

// Full screen: the screen alone fills the display, and Esc leaves it. Where fullscreen is refused (some
// embedded or locked-down browsers), it fills the window instead.
$('present').onclick = () => {
  const screen = document.querySelector('.screen');
  if (document.fullscreenElement) document.exitFullscreen();
  else if (screen.classList.contains('presenting')) screen.classList.remove('presenting');
  else screen.requestFullscreen().catch(() => screen.classList.add('presenting'));
};
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') document.querySelector('.screen').classList.remove('presenting');
});

// Sound (src/sound.js), and the blasts, steam and fire that set it off (src/effects.js).
const sound = createSound();
const watch = createWatcher();
const showMute = () => {
  $('mute').textContent = sound.muted ? 'Sound: off' : 'Sound: on';
  $('mute').setAttribute('aria-pressed', sound.muted);
};
$('mute').onclick = () => { sound.toggleMute(); showMute(); };
showMute();

// A blast shakes and flashes the screen; restarting the animation lets a chain of blasts each get one.
function boom(strength) {
  const screen = document.querySelector('.screen');
  screen.style.setProperty('--blast', 0.3 + 0.7 * strength);
  screen.classList.remove('boom');
  void screen.offsetWidth; // the browser must see the class gone before it is added again
  screen.classList.add('boom');
  sound.boom(strength);
}
document.querySelector('.screen').onanimationend = (e) => { if (e.animationName === 'shake') e.currentTarget.classList.remove('boom'); };
$('speed').onchange = (e) => { state.speed = Number(e.target.value); };
$('brush').oninput = (e) => { state.brush = Number(e.target.value); };
for (const button of $('shapes').children) {
  button.onclick = () => {
    state.shape = button.dataset.shape;
    for (const other of $('shapes').children) other.setAttribute('aria-pressed', other === button);
  };
}
$('pause').onclick = (e) => {
  state.paused = !state.paused;
  e.target.textContent = state.paused ? 'Resume' : 'Pause';
  $('step').disabled = !state.paused;
};

// Keyboard shortcuts (src/shortcuts.js), except while typing in a form or a dialog is open.
document.onkeydown = (e) => {
  const typing = e.target.closest?.('input:not([type=range]), textarea, select, dialog');
  const sliding = e.target.type === 'range' && e.key.startsWith('Arrow'); // the brush slider keeps its arrows
  const action = typing || sliding ? null : shortcutFor(e);
  if (!action) return;
  e.preventDefault();
  if (e.target instanceof HTMLButtonElement) e.target.blur(); // so Space doesn't also press the focused button
  const brush = $('brush');
  if (action.endsWith('-material')) { // up and down move through the whole list, wrapping at the ends
    const types = [...$('materials').children].map((button) => button.dataset.material);
    const at = types.indexOf(state.material); // -1 while erasing or blowing: start from the top or bottom
    const step = action === 'next-material' ? 1 : -1;
    // selectMaterial, not a click, so passing over Custom doesn't pop its editor open
    selectMaterial(types[at < 0 ? (step > 0 ? 0 : types.length - 1) : (at + step + types.length) % types.length]);
  } else if (action === 'smaller' || action === 'bigger') {
    brush.value = Number(brush.value) + (action === 'bigger' ? 1 : -1);
    brush.dispatchEvent(new Event('input'));
  } else $(action).click(); // 'pause', 'undo', 'erase' and 'blow' are their buttons' ids
};

$('show-shortcuts').onclick = () => $('shortcuts-dialog').showModal();
$('show-tutorial').onclick = setupTutorial(() => ({ world, state })).start; // opens by itself on a first visit

// Save Picture: downloads the canvas at 4x size, with sharp pixels and no brush outline.
$('save-picture').onclick = () => {
  const picture = document.createElement('canvas');
  Object.assign(picture, { width: size.width * 4, height: size.height * 4 });
  const pictureCtx = picture.getContext('2d');
  pictureCtx.imageSmoothingEnabled = false;
  draw(world);
  pictureCtx.drawImage(canvas, 0, 0, picture.width, picture.height);
  Object.assign(document.createElement('a'), { href: picture.toDataURL('image/png'), download: 'destruction-simulator.png' }).click();
};

// Painting: left button paints the selected material (or blows, with the blower), right button erases.
// The pointer's position in cells, fractional, so the blower feels moves smaller than a cell.
const pointAt = (e) => {
  const rect = canvas.getBoundingClientRect();
  return [((e.clientX - rect.left) / rect.width) * size.width, ((e.clientY - rect.top) / rect.height) * size.height];
};
const cellAt = (e) => pointAt(e).map(Math.floor);
const tool = () => (stroke.erase ? ERASE : state.material);
// Held in place, the blower keeps blowing the way it was last dragged; before the first drag it has no direction.
const stamp = () => {
  if (tool() !== BLOW) paintAt(world, ...stroke.cell, tool(), state.brush, state.shape);
  else if (stroke.blowing) blowHold(world, stroke.cell, stroke.blowing, state.brush);
};

canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  if (stroke) return;
  if (state.material === HOLE && e.button !== 2) { // a click drops a black hole; Undo brings back what it eats
    pushUndo();
    holes.add(...cellAt(e));
    return;
  }
  canvas.setPointerCapture(e.pointerId);
  pushUndo(); // one undo step per stroke, saved before it changes anything
  // point and blowing (the last drag direction) are for the blower.
  stroke = { id: e.pointerId, erase: e.button === 2, cell: cellAt(e), point: pointAt(e), blowing: null };
  stamp();
};
canvas.onpointermove = (e) => {
  hover = cellAt(e);
  if (stroke?.id !== e.pointerId) return;
  const cell = hover;
  if (tool() === BLOW) {
    const point = pointAt(e);
    stroke.blowing = blowDrag(world, stroke.point, point, state.brush) ?? stroke.blowing;
    stroke.point = point;
  } else paintLine(world, stroke.cell, cell, tool(), state.brush, state.shape);
  stroke.cell = cell;
};
canvas.onpointerup = canvas.onpointercancel = (e) => { if (stroke?.id === e.pointerId) stroke = null; };
canvas.onpointerleave = () => { hover = null; };

// The preview's pixels, kept between frames so textures such as sand ripples hold still.
const previewCache = new Map();
function previewPixels() {
  if (previewCache.size > 5000) previewCache.clear();
  const pixels = [];
  for (const [dx, dy] of brushOffsets(state.brush, state.shape)) {
    const [x, y] = [hover[0] + dx, hover[1] + dy];
    if (!world.grid.inBounds(x, y) || !world.isEmpty(x, y)) continue; // painting never overwrites
    const key = `${x},${y},${state.material}`;
    if (!previewCache.has(key)) previewCache.set(key, createPixel(state.material));
    pixels.push([y * size.width + x, previewCache.get(key)]);
  }
  return pixels;
}

// Main loop: fixed-timestep ticks (independent of the display's frame rate) plus one draw per frame.
let last = performance.now();
let owed = 0;
let frames = 0;
let windowStart = last;
let tickCost = 0;
let tickMs = 0;
let drawMs = 0;

function frame(now) {
  const dt = Math.min(now - last, 100);
  last = now;
  if (stroke) stamp(); // holding still keeps pouring (or blowing)

  if (!state.paused) {
    owed += (dt / 1000) * TICKS_PER_SECOND * state.speed;
    const whole = Math.floor(owed);
    const maxTicks = Math.max(1, Math.min(MAX_TICKS_PER_FRAME, Math.floor(SIM_BUDGET_MS / tickCost)));
    const ticks = Math.min(whole, maxTicks);
    owed = whole > maxTicks ? 0 : owed - ticks;
    const tickStart = performance.now();
    for (let i = 0; i < ticks; i++) {
      world.step();
      holes.step(world); // timed with the tick, so the sim budget counts the black hole too
    }
    const spent = performance.now() - tickStart;
    tickMs += spent;
    if (ticks > 0) tickCost = spent / ticks;
    if (ticks > 0) {
      const { blast, steam, fire } = watch(world);
      if (blast) boom(blast);
      if (steam) sound.hiss(steam);
      sound.crackle(fire);
    }
  }
  // Brush preview: the element is drawn into the empty cells it would fill, then taken out again.
  const erasing = stroke?.erase || state.material === ERASE;
  const blowing = !erasing && state.material === BLOW;
  const holing = !erasing && state.material === HOLE;
  const preview = hover && !erasing && !blowing && !holing ? previewPixels() : [];
  for (const [i, pixel] of preview) world.grid.cells[i] = pixel;
  const drawStart = performance.now();
  draw(world);
  drawMs += performance.now() - drawStart;
  for (const [i] of preview) world.grid.cells[i] = null;
  holes.draw(ctx, world.tick);
  if (hover && holing) { // where the black hole would land
    ctx.fillStyle = 'rgba(168, 120, 255, 0.7)';
    for (const [dx, dy] of brushOutline(2)) ctx.fillRect(hover[0] + dx, hover[1] + dy, 1, 1);
  } else if (hover) { // a light edge marks it as a preview; erasing shows the whole stamp in red, blowing a blue edge
    ctx.fillStyle = erasing ? 'rgba(255, 92, 92, 0.4)' : blowing ? 'rgba(125, 200, 255, 0.6)' : 'rgba(255, 255, 255, 0.3)';
    if (erasing) for (const [dx, dy] of brushOffsets(state.brush, state.shape)) ctx.fillRect(hover[0] + dx, hover[1] + dy, 1, 1);
    for (const [dx, dy] of brushOutline(state.brush, state.shape)) ctx.fillRect(hover[0] + dx, hover[1] + dy, 1, 1);
  }

  frames++;
  if (now - windowStart >= 500) {
    const fps = Math.round((frames * 1000) / (now - windowStart));
    const perFrame = (ms) => (ms / frames).toFixed(1);
    $('stats').textContent = `FPS ${fps} · Sim ${perFrame(tickMs)} ms · Draw ${perFrame(drawMs)} ms · `
      + `Particles ${world.grid.cells.filter(Boolean).length.toLocaleString()}`;
    tickMs = 0;
    drawMs = 0;
    frames = 0;
    windowStart = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
