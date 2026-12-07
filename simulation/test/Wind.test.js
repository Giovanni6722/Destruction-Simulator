import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WindField, WIND_DECAY, MAX_WIND } from '../src/Wind.js';

const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-6, `${actual} ≈ ${expected}`);

test('a new field has no wind and is inactive', () => {
  const wind = new WindField(3, 3);
  assert.deepEqual(wind.get(1, 1), [0, 0]);
  assert.equal(wind.active, false);
});

test('add pushes a cell and makes the field active', () => {
  const wind = new WindField(3, 3);
  wind.add(1, 2, 0.5, -0.25);
  assert.deepEqual(wind.get(1, 2), [0.5, -0.25]);
  assert.deepEqual(wind.get(0, 0), [0, 0], 'other cells are untouched');
  assert.equal(wind.active, true);
});

test('pushes on the same cell add up', () => {
  const wind = new WindField(3, 3);
  wind.add(1, 1, 0.25, 0);
  wind.add(1, 1, 0.25, 0.25);
  assert.deepEqual(wind.get(1, 1), [0.5, 0.25]);
});

test('wind is capped at MAX_WIND without changing its direction', () => {
  const wind = new WindField(3, 3);
  wind.add(1, 1, 30, 40);
  const [vx, vy] = wind.get(1, 1);
  close(Math.hypot(vx, vy), MAX_WIND);
  close(vx / vy, 30 / 40);
});

test('pushes outside the world and zero pushes are ignored', () => {
  const wind = new WindField(3, 3);
  wind.add(-1, 0, 1, 0);
  wind.add(3, 0, 1, 0);
  wind.add(1, 1, 0, 0);
  assert.equal(wind.active, false);
  assert.deepEqual(wind.get(-1, 0), [0, 0]);
});

test('step fades wind by WIND_DECAY', () => {
  const wind = new WindField(3, 3);
  wind.add(1, 1, 0.5, -0.5);
  wind.step();
  const [vx, vy] = wind.get(1, 1);
  close(vx, 0.5 * WIND_DECAY);
  close(vy, -0.5 * WIND_DECAY);
});

test('a gust fades to exactly zero and the field turns inactive', () => {
  const wind = new WindField(3, 3);
  wind.add(1, 1, MAX_WIND, 0);
  for (let i = 0; i < 1000 && wind.active; i++) wind.step();
  assert.equal(wind.active, false);
  assert.deepEqual(wind.get(1, 1), [0, 0]);
});

test('clear removes all wind', () => {
  const wind = new WindField(3, 3);
  wind.add(0, 0, 1, 0);
  wind.add(2, 2, 0, 1);
  wind.clear();
  assert.equal(wind.active, false);
  assert.deepEqual(wind.get(0, 0), [0, 0]);
  assert.deepEqual(wind.get(2, 2), [0, 0]);
});
