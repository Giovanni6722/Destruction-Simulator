import assert from 'node:assert/strict';
import { test } from 'node:test';
import { materialHotkeys, shortcutFor } from '../src/shortcuts.js';

test('each shortcut key maps to its action', () => {
  assert.equal(shortcutFor({ key: ' ' }), 'pause');
  assert.equal(shortcutFor({ key: 'z', ctrlKey: true }), 'undo');
  assert.equal(shortcutFor({ key: 'E' }), 'erase');
  assert.equal(shortcutFor({ key: 'b' }), 'blow');
  assert.equal(shortcutFor({ key: 'B' }), 'blow');
  assert.equal(shortcutFor({ key: '3' }), 'material-3');
  assert.equal(shortcutFor({ key: '0' }), 'material-0');
  assert.equal(shortcutFor({ key: '[' }), 'smaller');
  assert.equal(shortcutFor({ key: ']' }), 'bigger');
});

test('other keys and browser shortcuts are left alone', () => {
  for (const key of ['a', 'Enter', 'ArrowUp']) assert.equal(shortcutFor({ key }), null);
  assert.equal(shortcutFor({ key: 'c', ctrlKey: true }), null); // copy still works
  assert.equal(shortcutFor({ key: 'e', altKey: true }), null);
});

test('adding C4 preserves the existing 1-9 material shortcuts and assigns C4 to 0', () => {
  const hotkeys = materialHotkeys([
    'stone', 'c4', 'wood', 'metal', 'sand', 'snow', 'glass', 'water', 'plant', 'oil', 'steam',
  ]);
  assert.equal(hotkeys.get('stone'), '1');
  assert.equal(hotkeys.get('c4'), '0');
  assert.equal(hotkeys.get('plant'), '8');
  assert.equal(hotkeys.get('oil'), '9');
  assert.equal(hotkeys.get('steam'), null);
});
