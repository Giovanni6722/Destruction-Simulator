import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS } from '../src/materials/index.js';
import { createRandom } from '../src/random.js';
import { worldFromRows, rowsFromWorld } from './helpers.js';

/** Fills every cell with the same push. */
function gust(world, vx, vy) {
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) world.wind.add(x, y, vx, vy);
  }
}

/** Steps n ticks with the same gust blowing before each one. */
function blowN(world, n, vx, vy) {
  for (let i = 0; i < n; i++) {
    gust(world, vx, vy);
    world.step();
  }
}

function find(world, pixel) {
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) if (world.get(x, y) === pixel) return [x, y];
  }
  return null;
}

test('a rightward gust pushes sand along the floor', () => {
  const world = worldFromRows([
    '.s..........',
    '############',
  ]);
  const sand = world.get(1, 0);
  blowN(world, 10, 1, 0);
  const [x, y] = find(world, sand);
  assert.ok(x > 3, `sand moved right to x=${x}`);
  assert.equal(y, 0);
});

test('a leftward gust pushes steam left', () => {
  const world = worldFromRows([
    '..........',
    '..........',
    '..........',
    '........v.',
  ]);
  const steam = world.get(8, 3);
  blowN(world, 6, -1, 0);
  const [x] = find(world, steam);
  assert.ok(x < 6, `steam moved left to x=${x}`);
});

test('an upward gust can lift sand against gravity', () => {
  const rows = Array.from({ length: 20 }, () => '.');
  rows[18] = 's';
  rows[19] = '#';
  const world = worldFromRows(rows);
  const sand = world.get(0, 18);
  blowN(world, 40, 0, -1);
  const [, y] = find(world, sand);
  assert.ok(y < 18, `sand rose to y=${y}`);
});

test('a pixel is pushed at most one cell per tick, whichever way the scan runs', () => {
  for (const dir of [1, -1]) {
    const world = worldFromRows(['......s......', '#############']);
    const sand = world.get(6, 0);
    for (let tick = 0; tick < 2; tick++) {
      const [before] = find(world, sand);
      gust(world, dir, 0);
      world.step();
      const [after] = find(world, sand);
      assert.ok(Math.abs(after - before) <= 1, `moved ${after - before} cells in one tick`);
    }
  }
});

test('wind never moves solids', () => {
  const rows = ['#.#.#', '.#.#.', '#.#.#'];
  const world = worldFromRows(rows);
  blowN(world, 20, 1, -1);
  assert.deepEqual(rowsFromWorld(world), rows);
});

test('wind never creates or destroys pixels', () => {
  const world = worldFromRows([
    '..s.w....',
    '.sss.ww..',
    '#########',
  ]);
  const before = world.grid.countByType();
  blowN(world, 30, 0.7, -0.7);
  assert.deepEqual(world.grid.countByType(), before);
});

test('a blown gas still ages', () => {
  const world = worldFromRows(['..........', '.....v....']);
  const steam = world.get(5, 1);
  blowN(world, 5, 1, 0);
  assert.equal(steam.age, 5);
});

test('blow uses no random numbers where there is no wind', () => {
  const world = worldFromRows(['s', '#'], 7);
  world.wind.add(0, 0, 0, 0); // a zero push, so the field stays calm
  assert.equal(world.blow(0, 0), false);
  world.wind.add(0, 1, 1, 0); // wind elsewhere only
  assert.equal(world.blow(0, 0), false);
  assert.equal(world.random(), createRandom(7)(), 'the sequence is untouched');
});

test('wind fades away after the blower stops', () => {
  const world = worldFromRows(['....', '....']);
  gust(world, 1, 0);
  for (let i = 0; i < 100 && world.wind.active; i++) world.step();
  assert.equal(world.wind.active, false);
});

test('solids ignore wind and movable categories react to it', () => {
  for (const Material of Object.values(MATERIALS)) {
    if (new Material().isStatic) assert.equal(Material.windSusceptibility, 0, `${Material.type} is static`);
    else assert.ok(Material.windSusceptibility > 0, `${Material.type} can be blown`);
  }
});
