import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { createPixel } from '../../simulation/src/materials/index.js';
import { createBlackHoles } from '../src/blackhole.js';
import { loadScene } from '../src/scenes.js';

const count = (world) => world.grid.cells.filter(Boolean).length;
// Runs until every black hole is gone (or the limit), and returns the ticks it took.
const runOut = (world, holes, limit = 1200) => {
  let ticks = 0;
  while (holes.holes.length > 0 && ticks < limit) { world.step(); holes.step(world); ticks++; }
  return ticks;
};

test('a black hole swallows the whole canvas, solids included, then vanishes', () => {
  for (const id of ['castle', 'volcano']) {
    const world = new World(120, 90, { seed: 1 });
    loadScene(world, id, () => 0.5);
    const holes = createBlackHoles();
    holes.add(60, 40);
    const ticks = runOut(world, holes);
    assert.equal(count(world), 0, `${id}: the canvas is empty`);
    assert.equal(holes.holes.length, 0, `${id}: the hole is gone`);
    assert.ok(ticks < 600, `${id}: done in under 10 seconds (took ${ticks} ticks)`);
  }
});

test('things spiral in: stone far from the hole moves toward it before it is eaten', () => {
  const world = new World(60, 60, { seed: 1 });
  world.set(55, 30, createPixel('stone'));
  const holes = createBlackHoles();
  holes.add(10, 30);
  for (let tick = 0; tick < 200; tick++) { world.step(); holes.step(world); }
  const at = world.grid.cells.findIndex(Boolean);
  assert.ok(at === -1 || at % 60 < 55, 'the stone has moved left, toward the hole, or been eaten');
});

test('Clear takes every hole at once', () => {
  const holes = createBlackHoles();
  holes.add(5, 5);
  holes.add(20, 20);
  holes.clear();
  assert.equal(holes.holes.length, 0);
});

test('it draws a black middle with a glowing ring', () => {
  const drawn = [];
  const ctx = { fillStyle: '', fillRect(x, y) { drawn.push([x, y, this.fillStyle]); } };
  const world = new World(30, 30, { seed: 1 });
  world.set(0, 29, createPixel('stone')); // something left to eat, so it doesn't collapse yet
  const holes = createBlackHoles();
  holes.add(15, 15);
  for (let tick = 0; tick < 60; tick++) { world.step(); holes.step(world); }
  holes.draw(ctx, world.tick);
  assert.ok(drawn.some(([x, y, color]) => x === 15 && y === 15 && color === '#000'));
  assert.ok(drawn.some(([, , color]) => color.startsWith('rgba')));
});
