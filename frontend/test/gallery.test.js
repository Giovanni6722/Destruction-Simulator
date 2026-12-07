import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createPixel } from '../../simulation/src/materials/index.js';
import { postProblem, setupGallery, shareLink } from '../src/gallery.js';

// A fake page with only the elements gallery.js touches, and a fake fetch that records
// every build sent to the server. The frontend has no npm packages, so there is no jsdom.
const IDS = ['post-dialog', 'gallery-dialog', 'post-build', 'browse-builds', 'post-form',
  'post-submit', 'post-share', 'register', 'login-fields', 'post-message', 'gallery-list', 'link-message'];
const CREATE = '/api/creations/create/';

function fakeElement() {
  return {
    hidden: false, disabled: false, textContent: '', className: '', open: false, children: [],
    showModal() { this.open = true; },
    close() { this.open = false; },
    reset() {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    // A canvas context that keeps the last image put on it.
    getContext() {
      this.ctx ??= { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData(image) { this.image = image; } };
      return this.ctx;
    },
  };
}

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const build = (id, cells, moderation_status = 'approved') => ({
  id, title: `Build ${id}`, description: '', created_at: '2026-12-01T00:00:00Z', moderation_status,
  simulation_data: { version: 1, width: 2, height: 2, cells },
});
const SAVED = { lake: build('lake', ['water', null, null, 'sand']) };

function setup({ verdict = 'approved', createResponses, search, postSize } = {}) {
  const page = Object.fromEntries(IDS.map((id) => [id, fakeElement()]));
  page['post-form'].values = { title: 'Sand castle', description: 'yurrr' };
  const posted = [];
  const responses = createResponses ?? [];
  if (search) globalThis.location = { search, href: `https://ds.test/frontend/${search}` };

  globalThis.document = { getElementById: (id) => page[id], querySelectorAll: () => [], createElement: fakeElement };
  globalThis.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key] ?? null; } };
  globalThis.fetch = async (path, options = {}) => {
    if (path === '/api/accounts/profile/') return json(200, { username: 'gio' });
    if (path === '/api/accounts/csrf/') return json(200, { csrfToken: 'token' });
    if (path === CREATE) {
      posted.push(JSON.parse(options.body));
      const next = responses.shift();
      return next ? next() : json(201, { moderation_status: verdict });
    }
    if (path === '/api/creations/') return json(200, { creations: [SAVED.lake] });
    if (path === '/api/creations/mine/') return json(200, { creations: [build('mine', [null, null, 'stone', 'stone'], 'pending')] });
    const id = path.match(/^\/api\/creations\/(\w+)\/$/)?.[1];
    if (id) return SAVED[id] ? json(200, SAVED[id]) : json(404, { error: 'Creation not found.' });
    throw new Error(`Unexpected request to ${path}`);
  };

  const fakeWorld = () => ({
    width: 2,
    height: 2,
    grid: { cells: [null, { type: 'sand' }, { type: 'stone' }, null] },
    set(x, y, pixel) { this.grid.cells[y * 2 + x] = pixel; },
  });
  let world = fakeWorld();
  let undoSteps = 0;
  const loads = [];
  const { shared } = setupGallery(() => world, createPixel, (width, height) => { undoSteps++; loads.push([width, height]); }, postSize);

  return {
    page,
    posted,
    loads,
    shared,
    // Like main.js when the canvas size changes: the world on screen is replaced by a blank one.
    replaceWorld: () => { world = fakeWorld(); world.grid.cells.fill(null); },
    get undoSteps() { return undoSteps; },
    types: () => world.grid.cells.map((pixel) => pixel?.type ?? null),
    openPostDialog: () => page['post-build'].onclick(),
    // Like a real browser: a disabled submit button can't submit the form.
    clickPost: () => {
      const button = page['post-submit'];
      if (button.disabled) return Promise.resolve();
      return page['post-form'].onsubmit({ preventDefault() {}, target: page['post-form'], submitter: button });
    },
  };
}

afterEach(() => {
  delete globalThis.document;
  delete globalThis.FormData;
  delete globalThis.fetch;
  delete globalThis.location;
});

test('a share link is this page with ?build=<id>, without any old build or #anchor', () => {
  assert.equal(shareLink('lake', 'https://ds.test/frontend/?build=old#top'), 'https://ds.test/frontend/?build=lake');
});

test('opening a share link loads that build, saving an undo step first', async () => {
  const gallery = setup({ search: '?build=lake' });
  await gallery.shared;
  assert.deepEqual(gallery.types(), ['water', null, null, 'sand']);
  assert.equal(gallery.undoSteps, 1);
  assert.equal(gallery.page['link-message'].className, 'message ok');
});

test('a share link to a missing build says so and leaves the canvas alone', async () => {
  const gallery = setup({ search: '?build=gone' });
  await gallery.shared;
  assert.deepEqual(gallery.types(), [null, 'sand', 'stone', null]);
  assert.equal(gallery.page['link-message'].className, 'message bad');
});

test('Browse builds shows a preview of each build; only approved ones get a Copy link', async () => {
  const gallery = setup();
  await gallery.page['browse-builds'].onclick();
  const [approved, pending] = gallery.page['gallery-list'].children;
  const thumb = approved.children[0];
  assert.equal(thumb.className, 'thumb');
  const pixel = (i) => [...thumb.ctx.image.data.slice(i * 4, i * 4 + 3)];
  assert.deepEqual(pixel(1), [11, 13, 18], 'an empty cell is the screen background');
  assert.notDeepEqual(pixel(0), pixel(1), 'the water cell is drawn');
  const buttons = (card) => card.children.at(-1).children;
  assert.deepEqual(buttons(approved).map((b) => b.textContent), ['Load', 'Copy link']);
  assert.deepEqual(buttons(pending).map((b) => b.textContent), ['Load']);

  buttons(approved)[0].onclick();
  assert.deepEqual(gallery.types(), ['water', null, null, 'sand']);
  assert.equal(gallery.undoSteps, 1, 'Load can be undone');
});

test('only an approved post offers a Copy link', async () => {
  for (const verdict of ['approved', 'rejected', 'pending']) {
    const gallery = setup({ verdict });
    await gallery.openPostDialog();
    await gallery.clickPost();
    assert.equal(gallery.page['post-share'].hidden, verdict !== 'approved', verdict);
  }
});

test('clicking Post again after a successful post does not save the build twice', async () => {
  const gallery = setup();
  await gallery.openPostDialog();
  await gallery.clickPost();
  await gallery.clickPost();
  await gallery.clickPost();
  assert.equal(gallery.posted.length, 1);
  assert.equal(gallery.page['post-message'].textContent, 'Approved by moderator');
});

test('Post stays disabled after every verdict, because the build is saved whatever the verdict', async () => {
  for (const verdict of ['approved', 'rejected', 'pending']) {
    const gallery = setup({ verdict });
    await gallery.openPostDialog();
    await gallery.clickPost();
    assert.equal(gallery.page['post-submit'].disabled, true, `${verdict}: Post should stay disabled`);
    await gallery.clickPost();
    assert.equal(gallery.posted.length, 1, `${verdict}: build was posted more than once`);
  }
});

test('clicking Post while the moderator is still deciding does not send a second copy', async () => {
  let finish;
  const slow = () => new Promise((resolve) => { finish = () => resolve(json(201, { moderation_status: 'approved' })); });
  const gallery = setup({ createResponses: [slow] });
  await gallery.openPostDialog();
  const first = gallery.clickPost();
  await new Promise((resolve) => setTimeout(resolve)); // let the request reach the server
  assert.equal(gallery.page['post-submit'].disabled, true);
  await gallery.clickPost();
  finish();
  await first;
  assert.equal(gallery.posted.length, 1);
});

test('a post that fails can be retried, and nothing was saved twice', async () => {
  const failed = () => json(400, { error: 'Title must be 1-100 characters.' });
  const gallery = setup({ createResponses: [failed] });
  await gallery.openPostDialog();
  await gallery.clickPost();
  assert.equal(gallery.page['post-submit'].disabled, false);
  assert.equal(gallery.page['post-message'].className, 'message bad');
  await gallery.clickPost();
  assert.equal(gallery.posted.length, 2); // one failed attempt and one saved build
  assert.equal(gallery.page['post-submit'].disabled, true);
});

test('reopening the dialog allows posting a new build, once', async () => {
  const gallery = setup();
  await gallery.openPostDialog();
  await gallery.clickPost();
  await gallery.openPostDialog();
  assert.equal(gallery.page['post-submit'].disabled, false);
  await gallery.clickPost();
  await gallery.clickPost();
  assert.equal(gallery.posted.length, 2);
});

test('the build sent to the server is the current canvas', async () => {
  const gallery = setup();
  await gallery.openPostDialog();
  await gallery.clickPost();
  assert.deepEqual(gallery.posted[0], {
    title: 'Sand castle',
    description: 'yurrr',
    simulation_data: { version: 1, width: 2, height: 2, cells: [null, 'sand', 'stone', null] },
  });
});

test('after the canvas is replaced (a size change), Post sends the new canvas, not the old one', async () => {
  const gallery = setup();
  gallery.replaceWorld();
  await gallery.openPostDialog();
  await gallery.clickPost();
  assert.deepEqual(gallery.posted[0].simulation_data.cells, [null, null, null, null]);
});

test('loading a build tells the page the build\'s canvas size before painting it', async () => {
  const gallery = setup({ search: '?build=lake' });
  await gallery.shared;
  assert.deepEqual(gallery.loads, [[2, 2]]);
});

test('only the server\'s canvas size and built-in elements can be posted', () => {
  const MEDIUM = { name: 'Medium', width: 120, height: 90 };
  const canvas = (width, height, ...types) => ({ width, height, grid: { cells: types.map((type) => type && { type }) } });
  assert.equal(postProblem(canvas(120, 90, 'sand', null), MEDIUM), null);
  assert.match(postProblem(canvas(160, 120, 'sand'), MEDIUM), /Only Medium \(120×90\).*this one is 160×120/);
  assert.match(postProblem(canvas(120, 90, 'custom', 'sand', 'custom'), MEDIUM), /Erase the 2 Custom cells/);
});

test('a build the server would refuse says why when the dialog opens, and Post stays off', async () => {
  const gallery = setup({ postSize: { name: 'Medium', width: 120, height: 90 } }); // the fake canvas is 2×2
  await gallery.openPostDialog();
  assert.equal(gallery.page['post-message'].className, 'message bad');
  assert.equal(gallery.page['post-submit'].disabled, true);
  assert.equal(gallery.page['login-fields'].hidden, true, 'no point logging in for a build that cannot be posted');
  await gallery.clickPost();
  assert.equal(gallery.posted.length, 0);
});
