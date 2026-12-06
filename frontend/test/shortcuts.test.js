import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shortcutFor } from '../src/shortcuts.js';

test('each shortcut key maps to its action', () => {
  assert.equal(shortcutFor({ key: ' ' }), 'pause');
  assert.equal(shortcutFor({ key: 'z', ctrlKey: true }), 'undo');
  assert.equal(shortcutFor({ key: 'E' }), 'erase');
  assert.equal(shortcutFor({ key: 'b' }), 'blow');
  assert.equal(shortcutFor({ key: 'B' }), 'blow');
  assert.equal(shortcutFor({ key: '3' }), 'material-3');
  assert.equal(shortcutFor({ key: '[' }), 'smaller');
  assert.equal(shortcutFor({ key: ']' }), 'bigger');
});

test('other keys and browser shortcuts are left alone', () => {
  for (const key of ['a', '0', 'Enter', 'ArrowUp']) assert.equal(shortcutFor({ key }), null);
  assert.equal(shortcutFor({ key: 'c', ctrlKey: true }), null); // copy still works
  assert.equal(shortcutFor({ key: 'e', altKey: true }), null);
});
