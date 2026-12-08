import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createPixel } from '../../simulation/src/materials/index.js';
import { setupFriends } from '../src/friends.js';

// A fake page and a fake server with the replies from friends/views.py.
function fakeElement() {
  return {
    hidden: false, disabled: false, textContent: '', className: '', value: '', children: [], attributes: {},
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    setAttribute(name, value) { this.attributes[name] = value; },
    showModal() { this.open = true; },
    close() { this.open = false; this.onclose?.(); },
    getContext() {
      return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} };
    },
  };
}

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const ME = { id: '6756a1c2e4b0f93d21a7c4e9', username: 'Patrick', email: 'p@example.com' };
const realTimers = { setTimeout, clearTimeout };

function setup({ loggedIn = true, friends = [], incoming = [], outgoing = [], error, confirmed = true } = {}) {
  const page = {};
  const sent = [];
  const $ = (id) => (page[id] ??= fakeElement());
  globalThis.document = { getElementById: $, createElement: fakeElement };
  globalThis.setTimeout = () => 1; // no real checks for messages while testing
  globalThis.clearTimeout = () => {};
  globalThis.confirm = () => confirmed;
  globalThis.fetch = async (path, options = {}) => {
    if (path === '/api/accounts/csrf/') return json(200, { csrfToken: 'token' });
    if (options.method === 'POST') {
      sent.push([path, JSON.parse(options.body)]);
      if (error) return json(400, { error });
      if (path === '/api/friends/remove/') friends.length = 0;
      if (path.startsWith('/api/friends/requests/') && !path.endsWith('send/')) incoming.length = 0;
      return json(201, {});
    }
    if (!loggedIn) return json(401, { error: 'Authentication required.' });
    if (path === '/api/accounts/profile/') return json(200, ME);
    if (path === '/api/friends/') return json(200, { friends });
    if (path === '/api/friends/requests/incoming/') return json(200, { requests: incoming });
    if (path === '/api/friends/requests/outgoing/') return json(200, { requests: outgoing });
    if (path.startsWith('/api/friends/messages/')) return json(200, { messages: [] });
    return json(200, { creations: [] });
  };
  setupFriends(() => {}, createPixel);
  return {
    page,
    sent,
    open: () => page['show-friends'].onclick(),
    message: () => page['friends-message'].textContent,
    add: (value) => {
      $('friend-add-code').value = value;
      return page['friend-add'].onsubmit({ preventDefault() {} });
    },
  };
}

const REQUEST = { id: 'request-1', requester_id: '6756b7d90a11c2f48e3a9b02', recipient_id: ME.id };
const michael = () => [{ id: 'michael-id', username: 'Michael' }];

afterEach(() => {
  delete globalThis.document;
  delete globalThis.fetch;
  delete globalThis.confirm;
  Object.assign(globalThis, realTimers);
});

test('logged out, the dialog says to log in and shows nothing else', async () => {
  const dialog = setup({ loggedIn: false });
  await dialog.open();
  assert.equal(dialog.page['friends-main'].hidden, true);
  assert.match(dialog.message(), /log in at the top of the page/);
});

test('logged in, it shows your friend code, requests and friends', async () => {
  const dialog = setup({ friends: michael(), incoming: [REQUEST], outgoing: [{ id: 'r2', recipient_id: 'abcdef77d1f0' }] });
  await dialog.open();
  assert.equal(dialog.page['friend-code'].value, ME.id);
  assert.equal(dialog.page['friends-who'].textContent, 'signed in as Patrick');
  const [asked, waiting] = dialog.page['friend-requests'].children;
  assert.equal(asked.children[0].textContent, '…3a9b02');
  assert.equal(waiting.children[1].textContent, '…77d1f0');
  assert.equal(dialog.page['friend-list'].children[0].children[0].textContent, 'Michael');
});

test('Accept and Decline answer that request and redraw the list', async () => {
  for (const [index, path] of [[0, 'accept'], [1, 'reject']]) {
    const dialog = setup({ incoming: [REQUEST] });
    await dialog.open();
    const buttons = dialog.page['friend-requests'].children[0].children[2].children;
    await buttons[index].onclick();
    assert.deepEqual(dialog.sent, [[`/api/friends/requests/${path}/`, { request_id: 'request-1' }]]);
    assert.equal(dialog.page['friend-requests'].children[0].textContent, 'No requests.');
  }
});

test('adding a friend code sends a request and clears the box', async () => {
  const dialog = setup();
  await dialog.open();
  await dialog.add('  abc123  ');
  assert.deepEqual(dialog.sent, [['/api/friends/requests/send/', { recipient_id: 'abc123' }]]);
  assert.equal(dialog.page['friend-add-code'].value, '');
  assert.equal(dialog.message(), 'Friend request sent.');
});

test('a code the server refuses stays in the box, with the reason', async () => {
  const dialog = setup({ error: 'User does not exist.' });
  await dialog.open();
  await dialog.add('abc123');
  assert.equal(dialog.page['friend-add-code'].value, 'abc123');
  assert.equal(dialog.message(), 'User does not exist.');
});

test('picking a friend opens their side; removing them closes it, after asking', async () => {
  for (const confirmed of [false, true]) {
    const dialog = setup({ friends: michael(), confirmed });
    await dialog.open();
    const pick = dialog.page['friend-list'].children[0].children[0];
    await pick.onclick();
    assert.equal(pick.attributes['aria-pressed'], 'true');
    assert.equal(dialog.page['friend-view'].hidden, false);
    await dialog.page['friend-remove'].onclick();
    assert.equal(dialog.sent.length, confirmed ? 1 : 0);
    assert.equal(dialog.page['friend-view'].hidden, confirmed);
  }
});
