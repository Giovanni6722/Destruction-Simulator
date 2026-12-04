import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { createPixel } from '../../simulation/src/materials/index.js';
import {
  BLOW_EDGE, BLOW_PER_CELL, ERASE, blowLine, brushOffsets, brushOutline, lineCells, paintAt, paintLine,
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

test('blowLine pushes the way the pointer moved, harder the farther it moved', () => {
  const world = newWorld();
  blowLine(world, [2, 5], [3, 5], 1); // one cell right
  close(world.wind.get(3, 5)[0], BLOW_PER_CELL);
  assert.equal(world.wind.get(3, 5)[1], 0);

  const fast = newWorld();
  blowLine(fast, [2, 5], [4, 5], 1); // two cells right in one event
  close(fast.wind.get(4, 5)[0], 2 * BLOW_PER_CELL);
});

test('blowLine follows any drag direction, diagonals included', () => {
  const world = newWorld();
  blowLine(world, [5, 5], [4, 4], 1); // up-left
  const [vx, vy] = world.wind.get(4, 4);
  assert.ok(vx < 0 && vy < 0);
  close(vx, vy);
  close(Math.hypot(vx, vy), Math.SQRT2 * BLOW_PER_CELL);
});

test('blowLine adds nothing when the pointer has not moved', () => {
  const world = newWorld();
  blowLine(world, [5, 5], [5, 5], 3);
  assert.deepEqual(windy(world), []);
  assert.equal(world.wind.active, false);
});

test('blowLine covers the stamp along the whole line, strongest in the middle', () => {
  const world = newWorld();
  blowLine(world, [3, 5], [5, 5], 2, 'square');
  const covered = new Set(windy(world).map(([x, y]) => `${x},${y}`));
  for (let x = 2; x <= 6; x++) for (let y = 4; y <= 6; y++) assert.ok(covered.has(`${x},${y}`), `${x},${y} has wind`);
  assert.equal(covered.size, 15, 'nothing outside the swept stamps');
  const push = 2 * BLOW_PER_CELL;
  close(world.wind.get(4, 5)[0], push); // on the line
  close(world.wind.get(6, 6)[0], push * BLOW_EDGE); // a corner of the last stamp
});

test('blowLine pushes overlapping stamp cells only once per call', () => {
  const world = newWorld();
  blowLine(world, [2, 5], [6, 5], 3);
  close(world.wind.get(4, 5)[0], 4 * BLOW_PER_CELL); // would be far stronger if the 5 stamps stacked
});

test('blowLine never places or moves pixels and skips cells off the grid', () => {
  const world = newWorld();
  world.set(1, 1, createPixel('sand'));
  blowLine(world, [0, 0], [1, 0], 3);
  assert.equal(count(world), 1);
  assert.ok(windy(world).every(([x, y]) => x >= 0 && y >= 0));
});
