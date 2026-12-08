// The Friends dialog: your friend code, friend requests and your friends. Picking a friend opens their
// side (friend-view.js). Log in with the bar at the top of the page (auth.js). API: friends/views.py.
import { api } from './gallery.js';
import { el, say, setupFriendView } from './friend-view.js';

const $ = (id) => document.getElementById(id);

// Requests only carry account ids (there is no username lookup), so show the end of the id.
const code = (id) => el('code', { title: id, textContent: `…${id.slice(-6)}` });

export function setupFriends(load, createPixel) {
  const dialog = $('friends-dialog');
  const view = setupFriendView(load, createPixel);
  let me = null;
  let selected = null; // id of the friend whose side is open

  // Runs a click's request, then redraws the lists. A failure shows the server's reason.
  async function act(request, done = '') {
    try {
      await request();
      say(done, done && 'ok');
      await refresh();
    } catch (error) {
      say(error.message, 'bad');
    }
  }

  const button = (textContent, onclick, className = '') => el('button', { type: 'button', textContent, onclick, className });
  const answer = (path, request) => () => act(() => api(`/api/friends/requests/${path}/`, { request_id: request.id }));

  function pick(friend) {
    selected = friend.id;
    for (const item of $('friend-list').children) item.children[0]?.setAttribute('aria-pressed', String(item.friendId === selected));
    say('');
    return view.show(friend);
  }

  async function refresh() {
    const [{ friends }, incoming, outgoing] = await Promise.all([
      api('/api/friends/'),
      api('/api/friends/requests/incoming/'),
      api('/api/friends/requests/outgoing/'),
    ]);
    const requests = [
      ...incoming.requests.map((request) => el('li', {}, code(request.requester_id), ' wants to be friends',
        el('span', { className: 'row' }, button('Accept', answer('accept', request), 'gold'), button('Decline', answer('reject', request))))),
      ...outgoing.requests.map((request) => el('li', { className: 'note' }, 'Waiting for ', code(request.recipient_id), ' to answer')),
    ];
    $('friend-requests').replaceChildren(...(requests.length ? requests : [el('li', { className: 'note', textContent: 'No requests.' })]));

    const rows = friends.map((friend) => {
      const open = button(friend.username, () => pick(friend));
      open.setAttribute('aria-pressed', String(friend.id === selected));
      return el('li', { friendId: friend.id }, open);
    });
    $('friend-list').replaceChildren(...(rows.length ? rows : [el('li', { className: 'note', textContent: 'Add a friend with their code.' })]));
    if (!friends.some((friend) => friend.id === selected)) {
      selected = null;
      view.hide();
    }
  }

  dialog.onclose = () => view.hide(); // stops checking for new messages

  $('show-friends').onclick = async () => {
    selected = null;
    view.hide();
    say('');
    $('friends-who').textContent = '';
    $('friends-main').hidden = true;
    dialog.showModal();
    try {
      me = await api('/api/accounts/profile/');
      $('friends-who').textContent = `signed in as ${me.username}`;
      $('friend-code').value = me.id;
      await refresh();
      $('friends-main').hidden = false;
    } catch (error) {
      if (error.message === 'Authentication required.') say('Close this and log in at the top of the page to see your friends.', 'wait');
      else say(error.message, 'bad');
    }
  };

  $('friend-copy').onclick = async () => {
    try {
      await navigator.clipboard.writeText(me.id);
      say('Friend code copied.', 'ok');
    } catch {
      $('friend-code').select(); // the clipboard is blocked, so they can copy it by hand
      say('Press Ctrl+C to copy your code.', 'wait');
    }
  };

  $('friend-add').onsubmit = (e) => {
    e.preventDefault();
    const recipient_id = $('friend-add-code').value.trim();
    if (!recipient_id) return;
    return act(async () => {
      await api('/api/friends/requests/send/', { recipient_id });
      $('friend-add-code').value = '';
    }, 'Friend request sent.');
  };

  $('friend-remove').onclick = () => {
    const name = $('friend-name').textContent;
    if (!confirm(`Remove ${name} from your friends?`)) return;
    return act(() => api('/api/friends/remove/', { friend_id: selected }), `Removed ${name}.`);
  };
}
