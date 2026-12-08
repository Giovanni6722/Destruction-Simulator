import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { createPixel } from '../../simulation/src/materials/index.js';
import { SCENES, loadScene } from '../src/scenes.js';

const count = (world, type) => world.grid.cells.filter((pixel) => pixel?.type === type).length;
const fixed = (value) => () => value; // a "random" number that is always the same

test('every scene builds on every canvas size, with something that starts a reaction', () => {
  for (const [width, height] of [[80, 60], [120, 90], [160, 120], [240, 180]]) {
    for (const id of Object.keys(SCENES)) {
      const world = new World(width, height, { seed: 1 });
      assert.equal(loadScene(world, id, Math.random), id);
      assert.ok(world.grid.cells.filter(Boolean).length > width * 2, `${id} at ${width}x${height} is nearly empty`);
      assert.ok(count(world, 'fire') + count(world, 'lava') + count(world, 'acid') > 0, `${id} has nothing to set it off`);
    }
  }
});

test('loading a scene clears what was on the canvas, and no id picks one at random', () => {
  const world = new World(120, 90, { seed: 1 });
  world.set(0, 0, createPixel('snow'));
  const ids = Object.keys(SCENES);
  assert.equal(loadScene(world, undefined, fixed(0)), ids[0]);
  assert.equal(loadScene(world, undefined, fixed(0.999)), ids[ids.length - 1]);
  assert.equal(count(world, 'snow'), 0);
});

test('each load nudges the layout, so two loads of a scene differ', () => {
  const layout = (random) => {
    const world = new World(120, 90, { seed: 1 });
    loadScene(world, 'forest', random);
    return world.grid.cells.map((pixel) => pixel?.type ?? '.').join();
  };
  assert.notEqual(layout(fixed(0.1)), layout(fixed(0.9)));
});

test('the castle blows up by itself within five seconds', () => {
  const world = new World(120, 90, { seed: 1 });
  loadScene(world, 'castle', fixed(0.5));
  assert.ok(count(world, 'c4') > 0);
  for (let tick = 0; tick < 300; tick++) world.step();
  assert.equal(count(world, 'c4'), 0);
});
