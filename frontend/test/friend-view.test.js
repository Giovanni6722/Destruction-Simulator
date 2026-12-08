import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createPixel } from '../../simulation/src/materials/index.js';
import { setupFriendView } from '../src/friend-view.js';

// A fake page and a fake server, like gallery.test.js (the frontend has no npm packages).
function fakeElement() {
  return {
    hidden: false, disabled: false, textContent: '', className: '', value: '', children: [], open: true,
    append(...children) { this.children.push(...children); },
    replaceChildren(...children) { this.children = children; },
    close() { this.open = false; },
    getContext() {
      return { createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} };
    },
  };
}

const json = (status, body) => ({ ok: status < 400, status, json: async () => body });
const build = (id, moderation_status = 'approved') => ({
  id, title: `Build ${id}`, created_at: '2026-12-01T00:00:00Z', moderation_status,
  simulation_data: { version: 1, width: 2, height: 2, cells: ['sand', null, null, 'water'] },
});
const text = (id, sender_id, content) => ({ id, sender_id, message_type: 'text', content, created_at: '2026-12-02T00:00:00Z' });
const shared = (id, sender_id, creation_id) => ({ id, sender_id, message_type: 'creation', creation_id, created_at: '2026-12-02T00:00:00Z' });
const MICHAEL = { id: 'michael-id', username: 'Michael' };
const GIO = { id: 'gio-id', username: 'Gio' };

const realTimers = { setTimeout, clearTimeout };

function setup({ messages = [], sendError } = {}) {
  const page = {};
  const sent = [];
  const loaded = [];
  const timers = []; // checks that are booked and have not run yet
  globalThis.document = { getElementById: (id) => (page[id] ??= fakeElement()), createElement: fakeElement };
  globalThis.setTimeout = (run) => { timers.push(run); return run; };
  globalThis.clearTimeout = (run) => { if (timers.includes(run)) timers.splice(timers.indexOf(run), 1); };
  globalThis.fetch = async (path, options = {}) => {
    if (path === '/api/accounts/csrf/') return json(200, { csrfToken: 'token' });
    if (options.method !== 'POST' && path.startsWith('/api/friends/messages/')) return json(200, { messages });
    if (path === '/api/creations/mine/') return json(200, { creations: [build('lake'), build('waiting', 'pending')] });
    const saved = path.match(/^\/api\/creations\/(castle|lake)\/$/)?.[1];
    if (saved) return json(200, build(saved));
    if (path.startsWith('/api/creations/')) return json(404, { error: 'Creation not found.' });
    const body = JSON.parse(options.body);
    sent.push([path, body]);
    if (sendError) return json(400, { error: sendError });
    messages.push(body.creation_id ? shared('new', 'me', body.creation_id) : text('new', 'me', body.content));
    return json(201, {});
  };
  const view = setupFriendView((data) => loaded.push(data), createPixel);
  return {
    page,
    sent,
    loaded,
    timers,
    tick: () => timers.shift()(), // the 10 seconds are up
    messages,
    view,
    list: (id) => page[id].children,
    words: (id) => page[id].children.map((item) => item.textContent),
    submit: (content) => {
      page['friend-chat-input'].value = content;
      return page['friend-chat-form'].onsubmit({ preventDefault() {} });
    },
  };
}

afterEach(() => {
  delete globalThis.document;
  delete globalThis.fetch;
  Object.assign(globalThis, realTimers);
});

test('the chat shows text messages and marks which ones are yours', async () => {
  const page = setup({ messages: [text('1', 'michael-id', 'hi'), text('2', 'me', 'hey'), shared('3', 'me', 'castle')] });
  await page.view.show(MICHAEL);
  assert.deepEqual(page.words('friend-chat'), ['hi', 'hey']);
  assert.deepEqual(page.list('friend-chat').map((item) => item.className), ['', 'mine']);
  assert.equal(page.page['friend-view'].hidden, false);
});

test('a shared build shows who sent it, and Load puts it on the canvas', async () => {
  const page = setup({ messages: [shared('1', 'michael-id', 'castle'), shared('2', 'michael-id', 'deleted')] });
  await page.view.show(MICHAEL);
  assert.equal(page.list('friend-builds').length, 1, 'a build that can no longer be opened is left out');
  const [thumb, title, note, load] = page.list('friend-builds')[0].children;
  assert.equal(thumb.className, 'thumb');
  assert.equal(thumb.onclick, load.onclick, 'the picture loads it too');
  assert.equal(title.textContent, 'Build castle');
  assert.match(note.textContent, /^from Michael · /);
  load.onclick();
  assert.deepEqual(page.loaded, [build('castle').simulation_data]);
  assert.equal(page.page['friends-dialog'].open, false);
});

test('only your approved builds can be sent, and sending one shares it', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  assert.equal(page.list('friend-send').length, 1);
  await page.list('friend-send')[0].children.at(-1).onclick();
  assert.deepEqual(page.sent, [['/api/friends/messages/share/', { recipient_id: 'michael-id', creation_id: 'lake' }]]);
  assert.equal(page.page['friends-message'].textContent, 'Sent "Build lake" to Michael.');
});

test('sending a message posts it, clears the box and shows it', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  await page.submit('  hello  ');
  assert.deepEqual(page.sent, [['/api/friends/messages/send/', { recipient_id: 'michael-id', content: 'hello' }]]);
  assert.equal(page.page['friend-chat-input'].value, '');
  assert.deepEqual(page.words('friend-chat'), ['hello']);
  await page.submit('   ');
  assert.equal(page.sent.length, 1, 'a blank message is not sent');
});

test('a message the server refuses stays in the box, with the reason', async () => {
  const page = setup({ sendError: 'You can only message accepted friends.' });
  await page.view.show(MICHAEL);
  await page.submit('hello');
  assert.equal(page.page['friend-chat-input'].value, 'hello');
  assert.equal(page.page['friends-message'].textContent, 'You can only message accepted friends.');
  assert.equal(page.page['friend-chat-send'].disabled, false);
});

test('new messages show up on the next check, and hiding stops the checks', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  page.messages.push(text('1', 'michael-id', 'you there?'));
  await page.tick();
  assert.deepEqual(page.words('friend-chat'), ['you there?']);
  page.view.hide();
  assert.equal(page.timers.length, 0);
  assert.equal(page.page['friend-view'].hidden, true);
});

// Holds back the server's answers to one path, so a test can deliver them in any order.
function holdBack(path) {
  const answers = [];
  const fetchNow = globalThis.fetch;
  globalThis.fetch = (asked, options) => (asked === path
    ? new Promise((answer) => answers.push((reply) => answer(reply ?? fetchNow(asked, options))))
    : fetchNow(asked, options));
  return answers;
}
const settle = () => new Promise((done) => realTimers.setTimeout(done, 5));
const MESSAGES = '/api/friends/messages/michael-id/';

test('an older check that answers last does not remove your new message', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const answers = holdBack(MESSAGES);
  const check = page.tick(); // the 10-second check starts
  const sending = page.submit('hello'); // then you send, which checks again
  await settle();
  answers[1](); // the newer check answers first
  await sending;
  answers[0](json(200, { messages: [] })); // then the older one, from before your message
  await check;
  assert.deepEqual(page.words('friend-chat'), ['hello']);
});

test('a slow answer still shows when another check has started since', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const answers = holdBack(MESSAGES);
  const check = page.tick();
  const sending = page.submit('hello'); // sending checks again, and that answer is still on its way
  await settle();
  answers[0](json(200, { messages: [text('1', 'michael-id', 'you there?')] }));
  await check;
  assert.deepEqual(page.words('friend-chat'), ['you there?']);
  answers[1]();
  await sending;
});

test('a late list of your builds is ignored after picking another friend', async () => {
  const page = setup();
  const answers = holdBack('/api/creations/mine/');
  page.view.show(MICHAEL);
  page.view.show(GIO);
  await settle();
  answers[1](); // the second friend's answer arrives first
  await settle();
  answers[0](json(200, { creations: [] })); // then the first friend's, late
  await settle();
  assert.equal(page.list('friend-send')[0].children[1]?.textContent, 'Build lake');
});

test('the next check is only booked once the last one has answered', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const answers = holdBack(MESSAGES);
  const check = page.tick();
  await settle();
  assert.equal(page.timers.length, 0);
  answers[0]();
  await check;
  assert.equal(page.timers.length, 1);
});

test('a check still waiting when you switch friends shows no error and starts no second loop', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const answers = holdBack(MESSAGES);
  const check = page.tick();
  await page.view.show(GIO);
  answers[0](json(500, { error: 'Server error' }));
  await check;
  assert.notEqual(page.page['friends-message']?.textContent, 'Server error');
  assert.equal(page.timers.length, 1);
});

test('a first load that fails after you switch friends is not shown to the next one', async () => {
  const page = setup();
  const answers = holdBack('/api/creations/mine/');
  const left = page.view.show(MICHAEL);
  page.view.show(GIO);
  await settle();
  answers[0](json(500, { error: 'Server error' }));
  await left;
  assert.notEqual(page.page['friends-message']?.textContent, 'Server error');
});

test('a message that finishes after you switch friends leaves the new box alone', async () => {
  for (const [reply, said] of [
    [undefined, undefined], // it went through: nothing to say
    [json(400, { error: 'Not friends.' }), "Your message to Michael wasn't sent: Not friends."],
  ]) {
    const page = setup();
    await page.view.show(MICHAEL);
    const answers = holdBack('/api/friends/messages/send/');
    const sending = page.submit('for Michael');
    await settle();
    await page.view.show(GIO);
    page.page['friend-chat-input'].value = 'half typed to Gio';
    answers[0](reply);
    await sending;
    assert.equal(page.page['friend-chat-input'].value, 'half typed to Gio');
    assert.equal(page.page['friends-message']?.textContent, said);
    assert.equal(page.page['friend-chat-send'].disabled, false);
  }
});

test('a build that fails to send after you switch friends says who it was for', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const answers = holdBack('/api/friends/messages/share/');
  const sending = page.list('friend-send')[0].children.at(-1).onclick();
  await settle();
  await page.view.show(GIO);
  answers[0](json(400, { error: 'Not friends.' }));
  await sending;
  assert.equal(page.page['friends-message'].textContent, '"Build lake" wasn\'t sent to Michael: Not friends.');
});

test('closing the friend while a message is still sending causes no error', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const answers = holdBack('/api/friends/messages/send/');
  const sending = page.submit('hello');
  await settle();
  page.view.hide();
  answers[0]();
  await sending;
  assert.equal(page.page['friends-message']?.textContent, undefined);
});

test('a build shared more than once is only downloaded once', async () => {
  const page = setup({ messages: [shared('1', 'michael-id', 'castle'), shared('2', 'me', 'castle')] });
  const downloads = holdBack('/api/creations/castle/');
  const showing = page.view.show(MICHAEL);
  await settle();
  assert.equal(downloads.length, 1);
  downloads[0]();
  await showing;
  assert.equal(page.list('friend-builds').length, 2);
});

test('a build that failed to download appears once a later check gets it', async () => {
  const page = setup({ messages: [shared('1', 'michael-id', 'castle')] });
  const downloads = holdBack('/api/creations/castle/');
  const showing = page.view.show(MICHAEL);
  await settle();
  downloads[0](json(500, { error: 'Server error' }));
  await showing;
  assert.deepEqual(page.words('friend-builds'), ['Nothing shared yet.']);
  const check = page.tick();
  await settle();
  downloads[1]();
  await check;
  assert.equal(page.list('friend-builds')[0].children[1]?.textContent, 'Build castle');
});

test('only the Send button sends a build, never its picture', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  assert.ok(!page.list('friend-send')[0].children[0].onclick);
});

test('clicking Send again while a build is on its way does not send it twice', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const send = page.list('friend-send')[0].children.at(-1);
  await Promise.all([send.onclick(), send.onclick()]);
  assert.equal(page.sent.length, 1);
  await send.onclick();
  assert.equal(page.sent.length, 2, 'it can be sent again once the first has gone');
});

test('the error from a failed check goes away once a check works again', async () => {
  const page = setup();
  await page.view.show(MICHAEL);
  const answers = holdBack(MESSAGES);
  const bad = page.tick();
  await settle();
  answers[0](json(502, {}));
  await bad;
  assert.equal(page.page['friends-message'].textContent, 'Server error (502)');
  const good = page.tick();
  await settle();
  answers[1]();
  await good;
  assert.equal(page.page['friends-message'].textContent, '');
});

test('your builds are asked for again if they did not load', async () => {
  const page = setup();
  const answers = holdBack('/api/creations/mine/');
  const showing = page.view.show(MICHAEL);
  await settle();
  answers[0](json(502, {}));
  await showing;
  assert.deepEqual(page.words('friend-send'), ["Couldn't load your builds. Trying again…"]);
  const check = page.tick();
  await settle();
  answers[1]();
  await check;
  assert.equal(page.list('friend-send')[0].children[1]?.textContent, 'Build lake');
  assert.equal(page.page['friends-message'].textContent, '');
});

test('a list of your builds from an earlier visit to the same friend is ignored', async () => {
  for (const late of [json(200, { creations: [] }), json(502, {})]) {
    const page = setup();
    const answers = holdBack('/api/creations/mine/');
    page.view.show(MICHAEL);
    page.view.show(GIO);
    page.view.show(MICHAEL); // back again while the first answer is still on its way
    await settle();
    answers[2]();
    await settle();
    answers[0](late);
    await settle();
    assert.equal(page.list('friend-send')[0].children[1]?.textContent, 'Build lake');
  }
});
