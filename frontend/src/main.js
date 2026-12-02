import { World } from '../../simulation/src/World.js';
import { MATERIALS, createPixel } from '../../simulation/src/materials/index.js';
import { ERASE, brushOffsets, brushOutline, paintAt, paintLine } from './brush.js';
import { createRenderer } from './renderer.js';
import { setupGallery } from './gallery.js';
import { addHoverEffect } from './hover.js';
import { shortcutFor } from './shortcuts.js';

const WIDTH = 120;
const HEIGHT = 90;
const TICKS_PER_SECOND = 60; // engine ticks per second at 1x speed
const MAX_TICKS_PER_FRAME = 16; // a slow frame never runs more than this many ticks
const MAX_UNDO = 30;

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const world = new World(WIDTH, HEIGHT);
const ctx = canvas.getContext('2d');
const draw = createRenderer(ctx, WIDTH, HEIGHT);
const state = { material: 'sand', brush: 2, shape: 'circle', speed: 1, paused: false };
const undoStack = [];
let stroke = null; // { id, erase, cell } while a pointer is painting
let hover = null; // the cell under the pointer, where the brush outline is drawn

function selectMaterial(type) {
  state.material = type;
  for (const button of $('materials').children) button.setAttribute('aria-pressed', button.dataset.material === type);
  $('erase').setAttribute('aria-pressed', type === ERASE);
}

// One button per material in the engine's registry, so new materials appear automatically.
for (const [type, { color }] of Object.entries(MATERIALS)) {
  const button = document.createElement('button');
  const label = document.createElement('span'); // the name, so hover effects can play over it
  label.className = 'label';
  label.textContent = type[0].toUpperCase() + type.slice(1);
  button.append(label);
  button.style.setProperty('--c', color);
  button.dataset.material = type;
  button.title = `${label.textContent} (${$('materials').children.length + 1})`; // its number key
  button.setAttribute('aria-pressed', type === state.material);
  button.onclick = () => selectMaterial(type);
  addHoverEffect(button, type);
  $('materials').append(button);
}
$('erase').onclick = () => selectMaterial(ERASE);
setupGallery(world, WIDTH, HEIGHT, createPixel, pushUndo); // loading a build can be undone

// Undo: a snapshot is a plain array with one material type (or null) per cell.
function pushUndo() {
  undoStack.push(world.grid.cells.map((pixel) => pixel && pixel.type));
  if (undoStack.length > MAX_UNDO) undoStack.shift();
  $('undo').disabled = false;
}

$('undo').onclick = () => {
  const types = undoStack.pop();
  types?.forEach((type, i) => world.set(i % WIDTH, Math.floor(i / WIDTH), type && createPixel(type)));
  $('undo').disabled = undoStack.length === 0;
};
$('clear').onclick = () => { pushUndo(); world.grid.cells.fill(null); };
$('step').onclick = () => world.step();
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
  const action = e.target.closest?.('input:not([type=range]), textarea, select, dialog') ? null : shortcutFor(e);
  if (!action) return;
  e.preventDefault();
  if (e.target instanceof HTMLButtonElement) e.target.blur(); // so Space doesn't also press the focused button
  const brush = $('brush');
  if (action.startsWith('material-')) $('materials').children[action.slice(9) - 1]?.click();
  else if (action === 'smaller' || action === 'bigger') {
    brush.value = Number(brush.value) + (action === 'bigger' ? 1 : -1);
    brush.dispatchEvent(new Event('input'));
  } else $(action).click(); // 'pause', 'undo' and 'erase' are their buttons' ids
};

$('show-shortcuts').onclick = () => $('shortcuts-dialog').showModal();

// Save Picture: downloads the canvas at 4x size, with sharp pixels and no brush outline.
$('save-picture').onclick = () => {
  const picture = document.createElement('canvas');
  Object.assign(picture, { width: WIDTH * 4, height: HEIGHT * 4 });
  const pictureCtx = picture.getContext('2d');
  pictureCtx.imageSmoothingEnabled = false;
  draw(world);
  pictureCtx.drawImage(canvas, 0, 0, picture.width, picture.height);
  Object.assign(document.createElement('a'), { href: picture.toDataURL('image/png'), download: 'destruction-simulator.png' }).click();
};

// Painting: left button paints the selected material, right button erases.
const cellAt = (e) => {
  const rect = canvas.getBoundingClientRect();
  return [
    Math.floor(((e.clientX - rect.left) / rect.width) * WIDTH),
    Math.floor(((e.clientY - rect.top) / rect.height) * HEIGHT),
  ];
};
const stamp = () => paintAt(world, ...stroke.cell, stroke.erase ? ERASE : state.material, state.brush, state.shape);

canvas.oncontextmenu = (e) => e.preventDefault();
canvas.onpointerdown = (e) => {
  if (stroke) return;
  canvas.setPointerCapture(e.pointerId);
  pushUndo(); // one undo step per stroke, saved before it changes anything
  stroke = { id: e.pointerId, erase: e.button === 2, cell: cellAt(e) };
  stamp();
};
canvas.onpointermove = (e) => {
  hover = cellAt(e);
  if (stroke?.id !== e.pointerId) return;
  const cell = hover;
  paintLine(world, stroke.cell, cell, stroke.erase ? ERASE : state.material, state.brush, state.shape);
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
    pixels.push([y * WIDTH + x, previewCache.get(key)]);
  }
  return pixels;
}

// Main loop: fixed-timestep ticks (independent of the display's frame rate) plus one draw per frame.
let last = performance.now();
let owed = 0;
let frames = 0;
let windowStart = last;

function frame(now) {
  const dt = Math.min(now - last, 100);
  last = now;
  if (stroke) stamp(); // holding still keeps pouring

  if (!state.paused) {
    owed += (dt / 1000) * TICKS_PER_SECOND * state.speed;
    const whole = Math.floor(owed);
    const ticks = Math.min(whole, MAX_TICKS_PER_FRAME);
    owed = whole > MAX_TICKS_PER_FRAME ? 0 : owed - ticks;
    for (let i = 0; i < ticks; i++) world.step();
  }
  // Brush preview: the element is drawn into the empty cells it would fill, then taken out again.
  const erasing = stroke?.erase || state.material === ERASE;
  const preview = hover && !erasing ? previewPixels() : [];
  for (const [i, pixel] of preview) world.grid.cells[i] = pixel;
  draw(world);
  for (const [i] of preview) world.grid.cells[i] = null;
  if (hover) { // a light edge marks it as a preview; erasing shows the whole stamp in red
    ctx.fillStyle = erasing ? 'rgba(255, 92, 92, 0.4)' : 'rgba(255, 255, 255, 0.3)';
    if (erasing) for (const [dx, dy] of brushOffsets(state.brush, state.shape)) ctx.fillRect(hover[0] + dx, hover[1] + dy, 1, 1);
    for (const [dx, dy] of brushOutline(state.brush, state.shape)) ctx.fillRect(hover[0] + dx, hover[1] + dy, 1, 1);
  }

  frames++;
  if (now - windowStart >= 500) {
    const fps = Math.round((frames * 1000) / (now - windowStart));
    $('stats').textContent = `FPS ${fps} · Particles ${world.grid.cells.filter(Boolean).length.toLocaleString()}`;
    frames = 0;
    windowStart = now;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
