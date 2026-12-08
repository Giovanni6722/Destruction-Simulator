import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortcutFor } from '../src/shortcuts.js';

test('each shortcut key maps to its action', () => {
  assert.equal(shortcutFor({ key: ' ' }), 'pause');
  assert.equal(shortcutFor({ key: 'z', ctrlKey: true }), 'undo');
  assert.equal(shortcutFor({ key: 'E' }), 'erase');
  assert.equal(shortcutFor({ key: 'b' }), 'blow');
  assert.equal(shortcutFor({ key: 'B' }), 'blow');
  assert.equal(shortcutFor({ key: 'ArrowUp' }), 'previous-material');
  assert.equal(shortcutFor({ key: 'ArrowDown' }), 'next-material');
  assert.equal(shortcutFor({ key: '[' }), 'smaller');
  assert.equal(shortcutFor({ key: ']' }), 'bigger');
  assert.equal(shortcutFor({ key: 'f' }), 'present');
  assert.equal(shortcutFor({ key: 'H' }), 'blackhole');
  assert.equal(shortcutFor({ key: 'S' }), 'surprise');
  assert.equal(shortcutFor({ key: 'm' }), 'mute');
});

test('other keys and browser shortcuts are left alone, number keys included', () => {
  for (const key of ['a', 'Enter', 'ArrowLeft', 'ArrowRight', '0', '1', '9']) assert.equal(shortcutFor({ key }), null, key);
  assert.equal(shortcutFor({ key: 'c', ctrlKey: true }), null); // copy still works
  assert.equal(shortcutFor({ key: 's', ctrlKey: true }), null); // so does the browser's save
  assert.equal(shortcutFor({ key: 'e', altKey: true }), null);
});
