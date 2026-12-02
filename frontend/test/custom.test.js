import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { MATERIALS, createPixel } from '../../simulation/src/materials/index.js';
import { BEHAVIORS, defineCustom } from '../src/custom.js';

const custom = (behavior, weight = 2, color = '#b84dff') => defineCustom({ color, behavior, weight });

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

test('cells painted before an edit keep their look', () => {
  custom('powder', 2, '#112233');
  const before = createPixel('custom');
  custom('gas', 2, '#445566');
  assert.equal(before.constructor.color, '#112233');
  assert.ok(!(before instanceof BEHAVIORS.gas));
});
