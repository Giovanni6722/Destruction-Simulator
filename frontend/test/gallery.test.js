import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { setupGallery } from '../src/gallery.js';

// A fake page with only the elements gallery.js touches, and a fake fetch that records
// every build sent to the server. The frontend has no npm packages, so there is no jsdom.
const IDS = ['post-dialog', 'gallery-dialog', 'post-build', 'browse-builds', 'post-form',
  'post-submit', 'register', 'login-fields', 'post-message', 'gallery-list'];
const CREATE = '/api/creations/create/';

function fakeElement() {
  return {
    hidden: false, disabled: false, textContent: '', className: '', open: false,
    showModal() { this.open = true; },
    close() { this.open = false; },
    reset() {},
    replaceChildren() {},
  };
}

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });

function setup({ verdict = 'approved', createResponses } = {}) {
  const page = Object.fromEntries(IDS.map((id) => [id, fakeElement()]));
  page['post-form'].values = { title: 'Sand castle', description: 'yurrr' };
  const posted = [];
  const responses = createResponses ?? [];

  globalThis.document = { getElementById: (id) => page[id], querySelectorAll: () => [] };
  globalThis.FormData = class { constructor(form) { this.values = form.values; } get(key) { return this.values[key] ?? null; } };
  globalThis.fetch = async (path, options = {}) => {
    if (path === '/api/accounts/profile/') return json(200, { username: 'gio' });
    if (path === '/api/accounts/csrf/') return json(200, { csrfToken: 'token' });
    if (path === CREATE) {
      posted.push(JSON.parse(options.body));
      const next = responses.shift();
      return next ? next() : json(201, { moderation_status: verdict });
    }
    throw new Error(`Unexpected request to ${path}`);
  };

  const world = { grid: { cells: [null, { type: 'sand' }, { type: 'stone' }, null] } };
  setupGallery(world, 2, 2, () => null);

  return {
    page,
    posted,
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
