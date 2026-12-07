import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { MATERIALS, createPixel } from '../../simulation/src/materials/index.js';
import { BEHAVIORS, defineCustom } from '../src/custom.js';

const custom = (behavior, weight = 2, color = '#b84dff', options = {}) => (
  defineCustom({ color, behavior, weight, ...options })
);

test('defineCustom registers the element so createPixel can place it', () => {
  custom('powder', 2, '#123456');
  assert.equal(MATERIALS.custom.color, '#123456');
  assert.equal(createPixel('custom').type, 'custom');
});

test('every behavior moves like its engine category', () => {
  for (const behavior of Object.keys(BEHAVIORS)) {
    custom(behavior);
    assert.ok(createPixel('custom') instanceof BEHAVIORS[behavior], behavior);
  }
  const at = (behavior, y) => {
    custom(behavior);
    const world = new World(3, 5, { seed: 1 });
    world.set(1, y, createPixel('custom'));
    world.step();
    return world.get(1, y - 1) ? y - 1 : world.get(1, y + 1) ? y + 1 : y;
  };
  assert.equal(at('solid', 2), 2); // stays put
  assert.equal(at('powder', 2), 3); // falls
  assert.equal(at('liquid', 2), 3); // falls
  assert.equal(at('gas', 2), 1); // rises
});

test('weight decides what a custom liquid sinks through; solids and gases ignore it', () => {
  const settle = (weight) => {
    custom('liquid', weight);
    const world = new World(1, 2, { seed: 1 });
    world.set(0, 0, createPixel('custom'));
    world.set(0, 1, createPixel('water'));
    for (let i = 0; i < 5; i++) world.step();
    return world.get(0, 1).type;
  };
  assert.equal(settle(2), 'custom'); // heavier than water: sinks below it
  assert.equal(settle(0.5), 'water'); // lighter than water: floats on it
  custom('gas', 9);
  assert.equal(MATERIALS.custom.density, 0);
  custom('solid', 1);
  assert.equal(MATERIALS.custom.density, 100);
});

test('custom acid resistance can be disabled or adjusted', () => {
  custom('solid', 2, '#b84dff', { acidDissolvable: false, acidResistance: 2 });
  assert.equal(createPixel('custom').acidResistance, Number.POSITIVE_INFINITY);

  custom('solid', 2, '#b84dff', { acidDissolvable: true, acidResistance: 3 });
  const world = new World(2, 1, { seed: 1 });
  const target = createPixel('custom');
  world.set(0, 0, createPixel('acid'));
  world.set(1, 0, target);
  for (let tick = 0; tick < 2; tick++) world.step();
  assert.equal(world.grid.cells.includes(target), true);
  world.step();
  assert.equal(world.grid.cells.includes(target), false);
});

test('custom corrosive material dissolves adjacent cells without rusting metal', () => {
  const world = new World(3, 1, { seed: 1 });
  custom('solid', 2, '#b84dff', { acidCorrosive: true });
  const corrosive = createPixel('custom');
  custom('solid', 2, '#b84dff', { acidResistance: 3 });
  const target = createPixel('custom');
  const metal = createPixel('metal');
  world.set(0, 0, metal);
  world.set(1, 0, corrosive);
  world.set(2, 0, target);

  for (let tick = 0; tick < 3; tick++) world.step();
  assert.equal(world.grid.cells.includes(target), false);
  for (let tick = 0; tick < 5; tick++) world.step();
  assert.equal(metal.rustTicks, 0);
});

test('custom gravity can be disabled or reversed for falling and rising behaviors', () => {
  const at = (behavior, gravity, y) => {
    custom(behavior, 2, '#b84dff', { gravity });
    const world = new World(1, 5, { seed: 1 });
    world.set(0, y, createPixel('custom'));
    world.step();
    return Math.floor(world.grid.cells.findIndex((pixel) => pixel?.type === 'custom') / world.width);
  };
  assert.equal(at('powder', 'off', 2), 2);
  assert.equal(at('liquid', 'off', 2), 2);
  assert.equal(at('gas', 'off', 2), 2);
  assert.equal(at('powder', 'reverse', 2), 1);
  assert.equal(at('liquid', 'reverse', 2), 1);
  assert.equal(at('gas', 'reverse', 1), 2);
});

test('custom flammable material ignites and custom ignition spreads to flammable materials', () => {
  const flammableWorld = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { flammable: true });
  flammableWorld.set(1, 1, createPixel('custom'));
  flammableWorld.set(0, 1, createPixel('fire'));
  flammableWorld.step();
  assert.equal(flammableWorld.get(1, 1)?.type, 'fire');

  const ignitionWorld = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { ignition: true });
  ignitionWorld.set(1, 1, createPixel('custom'));
  ignitionWorld.set(2, 1, createPixel('wood'));
  for (let tick = 0; tick < 8; tick++) ignitionWorld.step();
  assert.ok(ignitionWorld.grid.cells.some((pixel) => pixel?.type === 'fire'));
});

test('custom ignition delay and flame lifetime are independent settings', () => {
  const world = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { flammable: true, ignitionDelay: 3, flameLifetime: 23 });
  world.set(1, 1, createPixel('custom'));
  world.set(0, 1, createPixel('fire'));
  world.set(0, 0, createPixel('stone'));
  world.set(1, 0, createPixel('stone'));
  world.set(0, 2, createPixel('stone'));
  world.set(1, 2, createPixel('stone'));

  world.step();
  world.step();
  assert.equal(world.get(1, 1)?.type, 'custom');
  world.step();

  assert.equal(world.get(1, 1)?.type, 'fire');
  assert.equal(world.get(1, 1).lifetime, 23);
});

test('custom explosive material detonates and chains to nearby explosives', () => {
  const world = new World(15, 15, { seed: 1 });
  custom('solid', 2, '#b84dff', { explosive: true });
  world.set(4, 7, createPixel('custom'));
  world.set(5, 7, createPixel('custom'));
  world.set(3, 7, createPixel('fire'));

  world.step();

  assert.equal(world.get(4, 7)?.source, 'c4');
  assert.equal(world.get(5, 7)?.source, 'c4');
});

test('custom growth consumes adjacent water and creates another custom cell', () => {
  const world = new World(5, 5, { seed: 1 });
  custom('solid', 2, '#b84dff', { growth: true });
  world.set(2, 2, createPixel('custom'));
  world.set(2, 1, createPixel('water'));

  world.step();

  assert.equal(world.get(2, 1), null);
  assert.equal(world.get(2, 3)?.type, 'custom');
});

test('custom can rust itself independently of its ability to rust metal', () => {
  const world = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { rustable: true });
  const rustableCustom = createPixel('custom');
  world.set(1, 1, rustableCustom);
  world.set(2, 1, createPixel('water'));
  world.set(1, 0, createPixel('stone'));
  world.set(1, 2, createPixel('stone'));
  world.set(2, 0, createPixel('stone'));
  world.set(2, 2, createPixel('stone'));

  for (let tick = 0; tick < 60; tick++) world.step();

  assert.equal(rustableCustom.rustTicks, 60);
  assert.equal(rustableCustom.color, '#ad7a52');
  assert.equal(rustableCustom.rusting, false);

  custom('solid', 2, '#b84dff');
  const notRustable = createPixel('custom');
  world.set(1, 1, notRustable);
  for (let tick = 0; tick < 60; tick++) world.step();
  assert.equal(notRustable.rustTicks, 0);
});

test('custom extinguishing material puts out fire, and heatable material gains heat', () => {
  const extinguishWorld = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { extinguish: true });
  extinguishWorld.set(1, 1, createPixel('custom'));
  extinguishWorld.set(2, 1, createPixel('fire'));
  extinguishWorld.step();
  assert.equal(extinguishWorld.get(1, 1)?.type, 'custom');
  assert.equal(extinguishWorld.get(2, 1), null);

  const rustWorld = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { rustMetal: true });
  rustWorld.set(1, 1, createPixel('custom'));
  const rustedMetal = createPixel('metal');
  rustWorld.set(2, 1, rustedMetal);
  rustWorld.step();
  assert.equal(MATERIALS.custom.extinguishing, false);
  assert.ok(rustedMetal.rustTicks > 0);

  const coolingWorld = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { extinguish: true });
  const cooledMetal = createPixel('metal');
  cooledMetal.heat(1);
  coolingWorld.set(1, 1, createPixel('custom'));
  coolingWorld.set(2, 1, cooledMetal);
  for (let tick = 0; tick < 24; tick++) coolingWorld.step();
  assert.equal(cooledMetal.heatLevel, 0);

  const heatWorld = new World(3, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { heatable: true });
  const metal = createPixel('metal');
  const heatedCustom = createPixel('custom');
  heatWorld.set(0, 1, metal);
  heatWorld.set(1, 1, createPixel('fire'));
  heatWorld.set(2, 1, heatedCustom);
  for (let x = 0; x < heatWorld.width; x++) {
    heatWorld.set(x, 0, createPixel('stone'));
    heatWorld.set(x, 2, createPixel('stone'));
  }
  for (let tick = 0; tick < 4; tick++) heatWorld.step();
  assert.equal(heatedCustom.heatLevel, metal.heatLevel);
  assert.equal(heatedCustom.color, metal.color);
  heatWorld.set(1, 1, null);
  for (let tick = 0; tick < 180; tick++) {
    heatWorld.step();
    assert.equal(heatedCustom.heatLevel, metal.heatLevel);
    assert.equal(heatedCustom.coolTicks, metal.coolTicks);
  }
  assert.equal(heatedCustom.heatLevel, 0);

  const heatSpreadWorld = new World(4, 3, { seed: 1 });
  custom('solid', 2, '#b84dff', { heatable: true });
  heatSpreadWorld.set(0, 1, createPixel('fire'));
  heatSpreadWorld.set(1, 1, createPixel('metal'));
  heatSpreadWorld.set(2, 1, createPixel('custom'));
  for (const [x, y] of [[0, 0], [1, 0], [2, 0], [0, 2], [1, 2], [2, 2]]) {
    heatSpreadWorld.set(x, y, createPixel('stone'));
  }
  for (let tick = 0; tick < 12; tick++) heatSpreadWorld.step();
  assert.equal(heatSpreadWorld.get(2, 1).heatLevel, 1);
});

test('custom gas can be configured to dissipate or live indefinitely', () => {
  const gasAfter = (dissipate) => {
    custom('gas', 2, '#b84dff', { gravity: 'off', dissipate });
    const world = new World(1, 1, { seed: 1 });
    world.set(0, 0, createPixel('custom'));
    for (let tick = 0; tick < 101; tick++) world.step();
    return world.get(0, 0);
  };
  assert.equal(gasAfter(true), null);
  assert.equal(gasAfter(false)?.type, 'custom');
});

test('cells painted before an edit keep their look', () => {
  custom('powder', 2, '#112233');
  const before = createPixel('custom');
  custom('gas', 2, '#445566');
  assert.equal(before.constructor.color, '#112233');
  assert.ok(!(before instanceof BEHAVIORS.gas));
});
