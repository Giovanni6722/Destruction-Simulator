import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { createPixel } from '../../simulation/src/materials/index.js';
import { ERASE, brushOffsets, brushOutline, lineCells, paintAt, paintLine } from '../src/brush.js';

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
