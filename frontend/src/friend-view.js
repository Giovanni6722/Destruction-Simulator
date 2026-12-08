// One friend's side of the Friends dialog: the builds you've sent each other, your posted builds to
// send them, and your messages. A shared build is a message that points at a creation (friends/messages.py).
import { api, preview } from './gallery.js';

const $ = (id) => document.getElementById(id);
const REFRESH_MS = 10000; // there is no live connection, so new messages are checked for this often

export function el(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

export function say(text, kind = '') {
  $('friends-message').textContent = text;
  $('friends-message').className = `message ${kind}`;
}

/** load(simulationData) puts a build on the canvas. Returns show(friend) and hide(). */
export function setupFriendView(load, createPixel) {
  const found = new Map(); // creation id -> its download, so each build is only fetched once
  let friend = null;
  let shown = ''; // what is on screen, so nothing is redrawn until something changes
  let timer;
  let visit = 0; // goes up whenever a friend is opened or closed, to tell when something started on an old one
  let asks = 0; // checks for messages are numbered...
  let drawn = 0; // ...so an older answer can't draw over a newer one

  // The download is remembered as soon as it starts, so asking again before it finishes doesn't repeat it.
  const getCreation = (id) => {
    if (!found.has(id)) {
      found.set(id, api(`/api/creations/${encodeURIComponent(id)}/`).catch(() => {
        found.delete(id); // a failed one is tried again next time
        return null;
      }));
    }
    return found.get(id);
  };

  function card(creation, note, label, onclick) {
    const thumb = preview(creation.simulation_data, createPixel);
    thumb.onclick = onclick;
    return el('li', {}, thumb, el('strong', { textContent: creation.title }),
      el('p', { className: 'note', textContent: note }),
      el('button', { type: 'button', textContent: label, onclick }));
  }

  const fill = (id, items, empty) => $(id).replaceChildren(...(items.length ? items : [el('li', { className: 'note', textContent: empty })]));

  async function showMessages() {
    const asked = friend;
    if (!asked) return; // closed meanwhile, so there is nobody to check
    const number = ++asks;
    const { messages } = await api(`/api/friends/messages/${encodeURIComponent(asked.id)}/`);
    const builds = messages.filter((m) => m.message_type === 'creation').reverse(); // newest first
    const creations = await Promise.all(builds.map((m) => getCreation(m.creation_id)));
    // the messages, plus which builds downloaded, so one that only loads on a later try still gets drawn
    const ids = `${messages.map((m) => m.id).join()}|${creations.map(Boolean).join()}`;
    if (asked !== friend || number <= drawn) return; // another friend was picked, or a newer answer is here
    drawn = number;
    if (ids === shown) return; // nothing is new
    shown = ids;

    const from = (m) => (m.sender_id === asked.id ? asked.username : 'you');
    fill('friend-builds', builds.flatMap((m, i) => (creations[i]
      ? [card(creations[i], `from ${from(m)} · ${new Date(m.created_at).toLocaleDateString()}`, 'Load', () => {
        load(creations[i].simulation_data);
        $('friends-dialog').close();
      })]
      : [])), 'Nothing shared yet.');
    fill('friend-chat', messages.filter((m) => m.message_type === 'text').map((m) => el('li', {
      textContent: m.content,
      className: m.sender_id === asked.id ? '' : 'mine',
    })), `No messages yet. Say hi to ${asked.username}!`);
    $('friend-chat').scrollTop = $('friend-chat').scrollHeight;
  }

  // showMessages, but a failure is only shown if the same friend is still open.
  async function update() {
    const here = visit;
    try {
      await showMessages();
    } catch (error) {
      if (here === visit) say(error.message, 'bad');
    }
  }

  // Books the next check only once this one has answered, so a slow server never has checks piling up.
  function checkLater() {
    const here = visit;
    timer = setTimeout(async () => {
      await update();
      if (here === visit) checkLater(); // otherwise this friend was left, so the loop ends
    }, REFRESH_MS);
  }

  async function showMine() {
    const asked = friend;
    const { creations } = await api('/api/creations/mine/');
    if (asked !== friend) return; // another friend was picked meanwhile
    // The server only shares builds the moderator approved.
    const approved = creations.filter((creation) => creation.moderation_status === 'approved');
    fill('friend-send', approved.map((creation) => card(creation, '', 'Send', async () => {
      const to = friend;
      const here = visit;
      try {
        await api('/api/friends/messages/share/', { recipient_id: to.id, creation_id: creation.id });
        say(`Sent "${creation.title}" to ${to.username}.`, 'ok');
        await update();
      } catch (error) {
        say(here === visit ? error.message : `"${creation.title}" wasn't sent to ${to.username}: ${error.message}`, 'bad');
      }
    })), 'No approved builds yet. Use Post Build, then send it from here.');
  }

  $('friend-chat-form').onsubmit = async (e) => {
    e.preventDefault();
    const input = $('friend-chat-input');
    const send = $('friend-chat-send');
    const content = input.value.trim();
    if (!content || send.disabled) return;
    send.disabled = true;
    const to = friend;
    const here = visit;
    try {
      await api('/api/friends/messages/send/', { recipient_id: to.id, content });
      if (here === visit) { // otherwise the box belongs to the next friend by now
        input.value = '';
        say('');
      }
      await update();
    } catch (error) {
      // what they typed stays in the box to try again, unless they have moved on
      say(here === visit ? error.message : `Your message to ${to.username} wasn't sent: ${error.message}`, 'bad');
    } finally {
      send.disabled = false;
    }
  };

  function hide() {
    clearTimeout(timer);
    visit++;
    drawn = asks; // answers still on their way are out of date
    friend = null;
    $('friend-view').hidden = true;
  }

  async function show(next) {
    hide();
    friend = next;
    shown = null;
    $('friend-name').textContent = next.username;
    $('friend-chat-input').value = '';
    $('friend-chat-input').placeholder = `Message ${next.username}`;
    for (const id of ['friend-builds', 'friend-send', 'friend-chat']) fill(id, [], 'Loading…');
    $('friend-view').hidden = false;
    const here = visit;
    try {
      await Promise.all([showMessages(), showMine()]);
    } catch (error) {
      if (here === visit) say(error.message, 'bad');
    }
    if (here === visit) checkLater();
  }

  return { show, hide };
}
