import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { BLOW } from '../src/brush.js';
import { SEEN_KEY, STEPS, setupTutorial } from '../src/tutorial.js';

const world = (...types) => ({ grid: { cells: types.map((type) => type && { type }) } });

// A fake page with the tutorial's elements and the ones its steps highlight (no jsdom in this project).
function page() {
  const elements = {};
  globalThis.document = {
    getElementById: (id) => (elements[id] ??= {
      hidden: true, textContent: '', innerHTML: '', classes: new Set(), listeners: [],
      classList: { toggle(name, on) { if (on) elements[id].classes.add(name); else elements[id].classes.delete(name); } },
      addEventListener(type, listener) { this.listeners.push(listener); },
      click() { this.listeners.forEach((listener) => listener()); },
    }),
  };
  return (id) => document.getElementById(id);
}
const memoryStorage = () => { const data = {}; return { getItem: (k) => data[k] ?? null, setItem: (k, v) => { data[k] = v; } }; };

afterEach(() => { delete globalThis.document; });

test('each step is done once the player has done what it asks', () => {
  const [paint, burn, pause, sand, blow] = STEPS;
  assert.equal(paint.done({ world: world(null, 'sand') }), false);
  assert.equal(paint.done({ world: world(null, 'water') }), true);
  assert.equal(burn.done({ world: world('oil', 'fire') }), true);
  assert.equal(pause.done({ state: { paused: true } }), true);
  assert.equal(sand.done({ world: world('sand'), state: { paused: true } }), false, 'still paused');
  assert.equal(sand.done({ world: world('water'), state: { paused: false } }), false, 'no sand yet');
  assert.equal(sand.done({ world: world('water', 'sand'), state: { paused: false } }), false, 'not cleared first');
  assert.equal(sand.done({ world: world('sand'), state: { paused: false } }), true);
  const gust = (active) => ({ ...world('sand'), wind: { active } });
  assert.equal(blow.done({ world: gust(true), state: { material: 'sand' } }), false);
  assert.equal(blow.done({ world: gust(false), state: { material: BLOW } }), false, 'picked Blow but has not blown yet');
  assert.equal(blow.done({ world: gust(true), state: { material: BLOW } }), true);
});

test('Speed, Save Picture and Shortcuts are pointed out only, so nothing has to be clicked', () => {
  for (const target of ['speed', 'save-picture', 'show-shortcuts']) {
    const step = STEPS.find((s) => s.target === target);
    assert.ok(step, target);
    assert.ok(!step.done && !step.clicked, `${target} waits for Next`);
  }
});

test('the Undo step moves on only when Undo is clicked during that step', () => {
  const $ = page();
  const tutorial = setupTutorial(() => ({ world: world(), state: {} }), memoryStorage());
  const undoStep = STEPS.findIndex((step) => step.target === 'undo');
  $('undo').click();
  assert.equal($('tutorial-step').textContent, `1 / ${STEPS.length}`, 'an Undo on another step does nothing');
  for (let i = 0; i < undoStep; i++) $('tutorial-next').onclick();
  assert.equal($('tutorial-step').textContent, `${undoStep + 1} / ${STEPS.length}`);
  $('undo').click();
  assert.equal($('tutorial-step').textContent, `${undoStep + 2} / ${STEPS.length}`);
  tutorial.finish();
});

test('it opens on a first visit, Next walks through it, and the last step closes it for good', () => {
  const $ = page();
  const storage = memoryStorage();
  const tutorial = setupTutorial(() => ({ world: world(), state: {} }), storage);
  assert.equal($('tutorial').hidden, false);
  assert.equal($('tutorial-step').textContent, `1 / ${STEPS.length}`);
  assert.ok($('canvas').classes.has('tutorial-target'));
  $('tutorial-next').onclick();
  assert.ok(!$('canvas').classes.has('tutorial-target'), 'the old highlight goes away');
  for (let i = 1; i < STEPS.length; i++) $('tutorial-next').onclick();
  assert.equal($('tutorial').hidden, true);
  assert.equal(storage.getItem(SEEN_KEY), '1');
  tutorial.finish();

  const again = page();
  setupTutorial(() => ({ world: world(), state: {} }), storage);
  assert.equal(again('tutorial').hidden, true, 'a second visit does not show it');
});

test('Skip closes it and remembers, and Tutorial can play it again', () => {
  const $ = page();
  const storage = memoryStorage();
  const tutorial = setupTutorial(() => ({ world: world(), state: {} }), storage);
  $('tutorial-skip').onclick();
  assert.equal($('tutorial').hidden, true);
  assert.equal(storage.getItem(SEEN_KEY), '1');
  tutorial.start();
  assert.equal($('tutorial').hidden, false);
  assert.equal($('tutorial-step').textContent, `1 / ${STEPS.length}`);
  tutorial.finish();
});
