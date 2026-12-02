import { World } from '../../simulation/src/World.js';
import { MATERIALS, createPixel } from '../../simulation/src/materials/index.js';
import { ERASE, paintAt, paintLine } from './brush.js';
import { defineCustom } from './custom.js';
import { createRenderer } from './renderer.js';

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
const MAX_TICKS_PER_FRAME = 16; // a slow frame never runs more than this many ticks
const MAX_UNDO = 30;

const $ = (id) => document.getElementById(id);
const canvas = $('canvas');
const state = {
  material: 'sand', brush: 2, shape: 'circle', speed: 1, paused: false,
  custom: { color: '#b84dff', behavior: 'powder', weight: 2 }, // the editor's starting values match index.html
};
const undoStack = [];
let stroke = null; // { id, erase, cell } while a pointer is painting
let size = SIZES[1]; // the current canvas size (an entry of SIZES)
let world;
let draw;

// Starts a fresh, empty canvas of the given size.
function applySize(next) {
  size = next;
  world = new World(size.width, size.height);
  canvas.width = size.width;
  canvas.height = size.height;
  canvas.style.aspectRatio = `${size.width} / ${size.height}`;
  draw = createRenderer(canvas.getContext('2d'), size.width, size.height);
  stroke = null;
  for (const button of $('sizes').children) button.setAttribute('aria-pressed', button.dataset.size === size.name);
}

function selectMaterial(type) {
  state.material = type;
  for (const button of $('materials').children) button.setAttribute('aria-pressed', button.dataset.material === type);
  $('erase').setAttribute('aria-pressed', type === ERASE);
}

// One button per material in the engine's registry, so new materials appear automatically.
// The custom element is registered first so it gets its button too (last in the list).
defineCustom(state.custom);
for (const [type, { color }] of Object.entries(MATERIALS)) {
  const button = document.createElement('button');
  button.textContent = type[0].toUpperCase() + type.slice(1);
  button.style.setProperty('--c', color);
  button.dataset.material = type;
  button.setAttribute('aria-pressed', type === state.material);
  button.onclick = () => selectMaterial(type);
  if (type === 'custom') button.popoverTargetElement = $('custom-editor'); // this button also opens its editor
  $('materials').append(button);
}
$('erase').onclick = () => selectMaterial(ERASE);

// Custom element editor: any change redefines the element and selects it, so the next stroke paints the new version.
function editCustom(changes) {
  const { custom } = state;
  Object.assign(custom, changes);
  defineCustom(custom);
  $('materials').querySelector('[data-material="custom"]').style.setProperty('--c', custom.color);
  for (const button of $('behaviors').children) button.setAttribute('aria-pressed', button.dataset.behavior === custom.behavior);
  $('weight').disabled = custom.behavior === 'solid' || custom.behavior === 'gas'; // neither uses weight (see custom.js)
  $('weight-value').textContent = custom.weight;
  selectMaterial('custom');
}
$('custom-color').oninput = (e) => editCustom({ color: e.target.value });
$('weight').oninput = (e) => editCustom({ weight: Number(e.target.value) });
for (const button of $('behaviors').children) button.onclick = () => editCustom({ behavior: button.dataset.behavior });

// The editor pops up beside the sidebar, or under the Custom button when there is no room beside it (a phone).
const EDITOR_WIDTH = 220;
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
  }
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

// Painting: left button paints the selected material, right button erases.
const cellAt = (e) => {
  const rect = canvas.getBoundingClientRect();
  return [
    Math.floor(((e.clientX - rect.left) / rect.width) * size.width),
    Math.floor(((e.clientY - rect.top) / rect.height) * size.height),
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
  if (stroke?.id !== e.pointerId) return;
  const cell = cellAt(e);
  paintLine(world, stroke.cell, cell, stroke.erase ? ERASE : state.material, state.brush, state.shape);
  stroke.cell = cell;
};
canvas.onpointerup = canvas.onpointercancel = (e) => { if (stroke?.id === e.pointerId) stroke = null; };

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
  draw(world);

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
