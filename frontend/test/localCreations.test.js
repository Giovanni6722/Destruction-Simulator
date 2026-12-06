import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  saveCreation,
  getSavedCreations,
  deleteSavedCreation,
} from '../src/localCreations.js';

const STORAGE_KEY = 'destruction-simulator-creations';

function createStorage(initial = null) {
  const data = new Map();
  if (initial !== null) data.set(STORAGE_KEY, initial);

  return {
    getItem(key) {
      return data.get(key) ?? null;
    },
    setItem(key, value) {
      data.set(key, value);
    },
  };
}

function createWorld() {
  return {
    width: 2,
    height: 2,
    grid: {
      cells: [
        { type: 'sand' },
        null,
        { type: 'stone' },
        { type: 'water' },
      ],
    },
  };
}

test('saving a creation stores its title, dimensions and material layout', () => {
  const storage = createStorage();
  const creation = saveCreation(createWorld(), 'My Build', storage);

  assert.equal(creation.title, 'My Build');
  assert.equal(creation.simulation_data.width, 2);
  assert.equal(creation.simulation_data.height, 2);
  assert.deepEqual(creation.simulation_data.cells, ['sand', null, 'stone', 'water']);
  assert.ok(creation.id);
  assert.ok(creation.createdAt);

  assert.equal(getSavedCreations(storage).length, 1);
});

test('saved creations remain available when retrieved again', () => {
  const storage = createStorage();

  saveCreation(createWorld(), 'First Build', storage);
  saveCreation(createWorld(), 'Second Build', storage);

  const creations = getSavedCreations(storage);

  assert.equal(creations.length, 2);
  assert.equal(creations[0].title, 'First Build');
  assert.equal(creations[1].title, 'Second Build');
});

test('each saved creation receives a unique ID', () => {
  const storage = createStorage();

  const first = saveCreation(createWorld(), 'First', storage);
  const second = saveCreation(createWorld(), 'Second', storage);

  assert.notEqual(first.id, second.id);
});

test('deleting a creation removes only the selected creation', () => {
  const storage = createStorage();

  const first = saveCreation(createWorld(), 'First', storage);
  const second = saveCreation(createWorld(), 'Second', storage);

  const remaining = deleteSavedCreation(first.id, storage);

  assert.equal(remaining.length, 1);
  assert.equal(remaining[0].id, second.id);
});

test('retrieving creations returns an empty array when storage is empty', () => {
  const storage = createStorage();

  assert.deepEqual(getSavedCreations(storage), []);
});

test('corrupted storage data does not crash retrieval', () => {
  const storage = createStorage('not valid JSON');

  assert.deepEqual(getSavedCreations(storage), []);
});