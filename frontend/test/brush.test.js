import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { createPixel } from '../../simulation/src/materials/index.js';
import {
  BLOW_HOLD, BLOW_PER_CELL, BLOW_REACH, BLOW_REACH_PER_SIZE, ERASE, blowDrag, blowHold, brushOffsets, brushOutline, lineCells, paintAt,
  paintLine,
} from '../src/brush.js';

const newWorld = () => new World(10, 10, { seed: 1 });
const count = (world) => world.grid.cells.filter(Boolean).length;

test('size 1 is a single cell and every size is bigger and symmetric', () => {
  assert.deepEqual(brushOffsets(1), [[0, 0]]);
  let previous = 0;
  for (const size of [1, 2, 3, 4, 5]) {
    const offsets = brushOffsets(size);
    assert.ok(offsets.length > previous);
    previous = offsets.length;
    const keys = new Set(offsets.map(([dx, dy]) => `${dx},${dy}`));
    assert.ok(offsets.every(([dx, dy]) => keys.has(`${-dx},${dy}`) && keys.has(`${dx},${-dy}`)));
  }
});

test('all brush shapes have distinct footprints and size 1 remains one cell', () => {
  const shapes = ['circle', 'star', 'square', 'rectangle', 'trapezoid'];
  for (const shape of shapes) assert.deepEqual(brushOffsets(1, shape), [[0, 0]]);
  const footprints = shapes.map((shape) => JSON.stringify(brushOffsets(4, shape)));
  assert.equal(new Set(footprints).size, shapes.length);
});

test('the hand-drawn star and trapezoid are mirror images, cover the cursor and grow with size', () => {
  for (const shape of ['star', 'trapezoid']) {
    let previous = 1;
    for (const size of [2, 3, 4, 5]) {
      const offsets = brushOffsets(size, shape);
      const keys = new Set(offsets.map(([dx, dy]) => `${dx},${dy}`));
      assert.ok(offsets.every(([dx, dy]) => keys.has(`${-dx},${dy}`)), `${shape} ${size} is lopsided`);
      assert.ok(keys.has('0,0'), `${shape} ${size} misses the cursor cell`);
      assert.ok(offsets.length > previous, `${shape} ${size} is not bigger than the size below`);
      previous = offsets.length;
    }
  }
  // The star points straight up: its top row is one cell in the middle column.
  const star = brushOffsets(5, 'star');
  const top = Math.min(...star.map(([, dy]) => dy));
  assert.deepEqual(star.filter(([, dy]) => dy === top), [[0, top]]);
});

test('selected shape is used for painting and erasing', () => {
  const world = newWorld();
  paintAt(world, 5, 5, 'stone', 3, 'square');
  assert.equal(world.get(3, 3).type, 'stone');
  paintAt(world, 5, 5, ERASE, 3, 'square');
  assert.equal(count(world), 0);
});

test('lineCells includes both ends and never leaves a gap', () => {
  assert.deepEqual(lineCells(3, 3, 3, 3), [[3, 3]]);
  assert.deepEqual(lineCells(0, 0, 3, 3), [[0, 0], [1, 1], [2, 2], [3, 3]]);
  const cells = lineCells(9, 5, 2, 1);
  assert.deepEqual(cells[0], [9, 5]);
  assert.deepEqual(cells.at(-1), [2, 1]);
  for (let i = 1; i < cells.length; i++) {
    assert.equal(Math.max(Math.abs(cells[i][0] - cells[i - 1][0]), Math.abs(cells[i][1] - cells[i - 1][1])), 1);
  }
});

test('paintAt fills empty cells but never overwrites a pixel', () => {
  const world = newWorld();
  world.set(5, 5, createPixel('stone'));
  paintAt(world, 5, 5, 'sand', 1);
  assert.equal(world.get(5, 5).type, 'stone');
  paintAt(world, 6, 5, 'sand', 1);
  assert.equal(world.get(6, 5).type, 'sand');
});

test('ERASE clears any pixel', () => {
  const world = newWorld();
  world.set(5, 5, createPixel('stone'));
  world.set(5, 6, createPixel('sand'));
  paintAt(world, 5, 5, ERASE, 2);
  assert.equal(count(world), 0);
});

test('painting at the edge skips cells off the grid', () => {
  const world = newWorld();
  paintAt(world, 0, 0, 'sand', 3);
  assert.ok(count(world) > 0);
});

test('paintLine fills the whole line, and painted sand falls without losing any', () => {
  const world = newWorld();
  paintLine(world, [0, 9], [9, 9], 'stone', 1);
  paintLine(world, [2, 0], [7, 0], 'sand', 1);
  assert.equal(count(world), 16);
  for (let i = 0; i < 30; i++) world.step();
  assert.equal(count(world), 16);
  assert.equal(world.get(4, 0), null);
});

test('the brush outline is the edge of the stamp, without its middle', () => {
  assert.deepEqual(brushOutline(1), [[0, 0]]);
  const outline = brushOutline(2, 'square'); // a 3x3 square: its 8 edge cells
  assert.equal(outline.length, 8);
  assert.ok(!outline.some(([dx, dy]) => dx === 0 && dy === 0));
});

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≈ ${expected}`);
const windy = (world) => {
  const cells = [];
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      const [vx, vy] = world.wind.get(x, y);
      if (vx !== 0 || vy !== 0) cells.push([x, y, vx, vy]);
    }
  }
  return cells;
};

const bigWorld = () => new World(60, 40, { seed: 1 });

test('blowDrag pushes ahead of the cursor along the drag, not behind it', () => {
  const world = bigWorld();
  blowDrag(world, [19, 20], [20, 20], 2); // one cell right
  const [vx, vy] = world.wind.get(25, 20);
  assert.ok(vx > 0, 'ahead is pushed right');
  close(vy, 0); // straight ahead has no fan
  assert.deepEqual(world.wind.get(14, 20), [0, 0], 'behind the cursor is calm');
});

test('blowDrag reaches well past the brush', () => {
  const world = bigWorld();
  blowDrag(world, [9, 20], [10, 20], 1);
  const reach = BLOW_REACH + BLOW_REACH_PER_SIZE;
  assert.ok(world.wind.get(10 + reach, 20)[0] > 0, 'the far end of the cone has wind');
  assert.deepEqual(world.wind.get(10 + reach + 2, 20), [0, 0], 'past the reach is calm');
});

test('blowDrag fans out away from the cursor', () => {
  const world = bigWorld();
  blowDrag(world, [19, 20], [20, 20], 2);
  const [aboveX, aboveY] = world.wind.get(26, 17);
  const [belowX, belowY] = world.wind.get(26, 23);
  assert.ok(aboveX > 0 && aboveY < 0, 'above the path blows right and up');
  assert.ok(belowX > 0 && belowY > 0, 'below the path blows right and down');
});

test('blowDrag is strongest next to the cursor', () => {
  const world = bigWorld();
  blowDrag(world, [19, 20], [20, 20], 2);
  assert.ok(world.wind.get(21, 20)[0] > world.wind.get(30, 20)[0]);
});

test('blowDrag pushes harder the faster the pointer moved', () => {
  const slow = bigWorld();
  const fast = bigWorld();
  blowDrag(slow, [19, 20], [20, 20], 2);
  blowDrag(fast, [18, 20], [20, 20], 2);
  close(slow.wind.get(20, 20)[0], BLOW_PER_CELL);
  close(fast.wind.get(20, 20)[0], 2 * BLOW_PER_CELL);
});

test('blowDrag follows any drag direction', () => {
  const world = bigWorld();
  blowDrag(world, [30, 21], [30, 20], 2); // up
  const [vx, vy] = world.wind.get(30, 14);
  assert.ok(vy < 0);
  close(vx, 0);
  assert.deepEqual(world.wind.get(30, 26), [0, 0]);
});

test('blowDrag adds nothing when the pointer has not moved', () => {
  const world = bigWorld();
  blowDrag(world, [20, 20], [20, 20], 3);
  assert.deepEqual(windy(world), []);
  assert.equal(world.wind.active, false);
});

test('blowDrag never places or moves pixels and stays on the grid at the edge', () => {
  const world = newWorld();
  world.set(1, 1, createPixel('sand'));
  blowDrag(world, [1, 0], [0, 0], 3); // blowing left, off the grid
  blowDrag(world, [8, 9], [9, 9], 3); // blowing right, off the grid
  assert.equal(count(world), 1);
  assert.ok(windy(world).length > 0);
});

test('blowDrag counts moves smaller than a cell', () => {
  const world = bigWorld();
  blowDrag(world, [20.2, 20.5], [20.5, 20.5], 2); // 0.3 of a cell, inside one cell
  close(world.wind.get(20, 20)[0], 0.3 * BLOW_PER_CELL);
  assert.ok(world.wind.get(25, 20)[0] > 0);
});

test('blowDrag returns the direction it blew in, or null when the pointer has not moved', () => {
  const world = bigWorld();
  const [ux, uy] = blowDrag(world, [20, 20], [23, 24], 2);
  close(ux, 0.6);
  close(uy, 0.8);
  assert.equal(blowDrag(world, [20, 20], [20, 20], 2), null);
});

test('blowHold keeps blowing in the last direction with the pointer still', () => {
  const world = bigWorld();
  blowHold(world, [20, 20], [0, -1], 2); // up
  close(world.wind.get(20, 20)[1], -BLOW_HOLD);
  assert.ok(world.wind.get(20, 14)[1] < 0, 'the cone reaches ahead');
  blowHold(world, [20, 20], [0, -1], 2);
  close(world.wind.get(20, 20)[1], -2 * BLOW_HOLD); // every frame held adds more
});
