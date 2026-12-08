import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../../simulation/src/World.js';
import { Fire, createPixel } from '../../simulation/src/materials/index.js';
import { BLAST_MIN, createWatcher } from '../src/effects.js';
import { loadScene } from '../src/scenes.js';
import { createSound } from '../src/sound.js';

const fill = (world, count, make) => { for (let i = 0; i < count; i++) world.grid.cells[i] = make(); };

test('new C4 fire is a blast, but ordinary fire and a lone straggler are not', () => {
  const world = new World(40, 40, { seed: 1 });
  const watch = createWatcher();
  fill(world, 50, () => createPixel('fire'));
  assert.deepEqual(watch(world), { blast: 0, steam: 0, fire: 50 });
  fill(world, BLAST_MIN - 1, () => new Fire(50, 'c4'));
  assert.equal(watch(world).blast, 0);
  fill(world, 200, () => new Fire(50, 'c4'));
  const { blast } = watch(world);
  assert.ok(blast > 0 && blast <= 1);
  assert.equal(watch(world).blast, 0, 'the same fire is not a second blast');
});

test('steam hisses when it appears, not while it lingers or as it fades', () => {
  const world = new World(40, 40, { seed: 1 });
  const watch = createWatcher();
  fill(world, 10, () => createPixel('steam'));
  assert.equal(watch(world).steam, 10);
  assert.equal(watch(world).steam, 0);
  world.grid.cells.fill(null);
  assert.equal(watch(world).steam, 0);
});

test('the castle scene sets off a blast by itself', () => {
  const world = new World(120, 90, { seed: 1 });
  loadScene(world, 'castle', () => 0.5);
  const watch = createWatcher();
  let biggest = 0;
  for (let tick = 0; tick < 300; tick++) {
    world.step();
    biggest = Math.max(biggest, watch(world).blast);
  }
  assert.ok(biggest > 0);
});

// A stand-in for Web Audio that counts the sounds started.
function fakeAudio() {
  const param = { setValueAtTime() {}, exponentialRampToValueAtTime() {} };
  const node = () => ({ gain: param, frequency: param, connect: (next) => next, start() { started.count++; }, stop() {} });
  const started = { count: 0 };
  class AudioContext {
    currentTime = 0;
    sampleRate = 8000;
    createGain = node;
    createOscillator = node;
    createBiquadFilter = node;
    createBufferSource = node;
    createBuffer = () => ({ getChannelData: () => new Float32Array(8) });
  }
  return { AudioContext, started };
}

test('sounds play through Web Audio, booms are spaced out, and mute is remembered', () => {
  const { AudioContext, started } = fakeAudio();
  const saved = new Map();
  const storage = { getItem: (key) => saved.get(key) ?? null, setItem: (key, value) => saved.set(key, String(value)) };
  const sound = createSound({ AudioContext, storage });
  sound.boom(1);
  assert.equal(started.count, 2); // the rumble and the thump
  sound.boom(1);
  assert.equal(started.count, 2, 'a second boom at the same moment is skipped');
  sound.hiss(10);
  assert.equal(started.count, 3);
  assert.equal(sound.toggleMute(), true);
  sound.hiss(10);
  assert.equal(started.count, 3);
  assert.equal(createSound({ AudioContext, storage }).muted, true);
});

test('without Web Audio every sound quietly does nothing', () => {
  const sound = createSound({ AudioContext: undefined, storage: undefined });
  sound.boom(1);
  sound.crackle(500);
  sound.hiss(10);
  assert.equal(sound.muted, false);
});
