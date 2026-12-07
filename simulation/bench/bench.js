import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { World } from '../src/World.js';
import { MATERIALS, createPixel } from '../src/materials/index.js';
import { createRenderer } from '../../frontend/src/renderer.js';

const WIDTH = 240; // the Huge canvas
const HEIGHT = 180;
const WARMUP = 10;
const RUNS = 60;

/** Each scene fills the canvas from a function of (x, y) to a material type, or null for empty. */
const SCENES = {
  empty: () => null,
  'sand-falling': (x, y) => (y < HEIGHT / 2 ? 'sand' : null),
  sand: () => 'sand',
  snow: () => 'snow',
  plant: () => 'plant',
  'plant+water': (x, y) => (y < HEIGHT / 2 || x % 3 !== 0 ? 'plant' : 'water'),
  water: () => 'water',
  lava: () => 'lava',
  acid: () => 'acid',
};

// The renderer only needs these two canvas calls; nothing is drawn on screen.
const fakeContext = {
  createImageData: (width, height) => ({ data: new Uint8ClampedArray(width * height * 4) }),
  putImageData() {},
};

function makeWorld(fill) {
  const world = new World(WIDTH, HEIGHT, { seed: 1 });
  for (let y = 0; y < HEIGHT; y++) {
    for (let x = 0; x < WIDTH; x++) {
      const type = fill(x, y);
      if (type) world.set(x, y, createPixel(type));
    }
  }
  return world;
}

function useEveryMaterial() {
  const types = Object.keys(MATERIALS);
  const world = new World(40, 30, { seed: 2 });
  for (let i = 0; i < 40 * 30; i++) world.set(i % 40, Math.floor(i / 40), createPixel(types[i % types.length]));
  const draw = createRenderer(fakeContext, 40, 30);
  for (let tick = 0; tick < 400; tick++) {
    world.step();
    draw(world);
  }
}

function median(run) {
  const times = [];
  for (let i = 0; i < WARMUP + RUNS; i++) {
    const start = performance.now();
    run();
    if (i >= WARMUP) times.push(performance.now() - start);
  }
  times.sort((a, b) => a - b);
  return times[times.length >> 1];
}

const only = process.argv[2];
if (!only) {
  // Each scene runs in its own process, so one scene's warmed-up code doesn't skew the next one's numbers.
  console.log(`Canvas ${WIDTH}x${HEIGHT}, median of ${RUNS} runs. Budget per frame: 16.7 ms.`);
  for (const name of Object.keys(SCENES)) {
    process.stdout.write(execFileSync(process.execPath, [fileURLToPath(import.meta.url), name]));
  }
}
for (const [name, fill] of Object.entries(SCENES)) {
  if (name !== only) continue;
  useEveryMaterial();
  const draw = createRenderer(fakeContext, WIDTH, HEIGHT);
  const renderWorld = makeWorld(fill);
  const render = median(() => draw(renderWorld));
  const stepWorld = makeWorld(fill);
  const step = median(() => stepWorld.step());
  const total = step + render;
  console.log(`${name.padEnd(13)} tick ${step.toFixed(2).padStart(6)} ms   draw ${render.toFixed(2).padStart(6)} ms   `
    + `frame ${total.toFixed(2).padStart(6)} ms ${total > 16.7 ? '  OVER BUDGET' : ''}`);
}
