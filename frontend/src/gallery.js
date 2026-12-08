// Post a build to the gallery (with the LLM moderation verdict), browse other people's builds as
// previews, and share a build as a link (?build=<id>) that loads it when the page opens.
// Talks to the Django API under /api/ (serve.js forwards it to the backend in local development).
import { World } from '../../simulation/src/World.js';
import { createRenderer } from './renderer.js';

const $ = (id) => document.getElementById(id);

export async function api(path, body) {
  const options = { credentials: 'same-origin', headers: {} };
  if (body) {
    // Django wants a CSRF token on every POST; login rotates it, so fetch a fresh one each time.
    const { csrfToken } = await (await fetch('/api/accounts/csrf/', { credentials: 'same-origin' })).json();
    Object.assign(options, { method: 'POST', body: JSON.stringify(body) });
    options.headers = { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken };
  }
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error([data.error ?? `Server error (${response.status})`].flat().join(' '));
  return data;
}

// Disabled fields skip the form's required checks, so a hidden login box never blocks a post.
const showLogin = (show) => Object.assign($('login-fields'), { hidden: !show, disabled: !show });
const loggedIn = () => api('/api/accounts/profile/').then(() => true, () => false);

function message(text, kind = '', id = 'post-message') {
  $(id).textContent = text;
  $(id).className = `message ${kind}`;
}

const VERDICTS = {
  approved: ['Approved by moderator', 'ok'],
  rejected: ['Denied by moderator', 'bad'],
  pending: ['Saved, but moderation could not decide yet. It stays pending.', 'wait'],
};

/** This page's address with ?build=<id>, so opening it loads that build. */
export function shareLink(id, href = location.href) {
  const url = new URL(href);
  url.search = new URLSearchParams({ build: id });
  url.hash = '';
  return url.href;
}

async function copyLink(button, id) {
  const link = shareLink(id);
  try {
    await navigator.clipboard.writeText(link);
    button.textContent = 'Copied!';
    setTimeout(() => { button.textContent = 'Copy link'; }, 1500);
  } catch {
    window.prompt('Copy this link:', link); // the clipboard is blocked, so they can copy it by hand
  }
}

/**
 * Why the server would refuse to save this canvas, or null if it can be posted. The backend
 * (creations/mongo.py) only takes one canvas size (postSize, from main.js) and the built-in elements.
 */
export function postProblem(world, postSize) {
  if (postSize && (world.width !== postSize.width || world.height !== postSize.height)) {
    return `Only ${postSize.name} (${postSize.width}×${postSize.height}) builds can be posted so far, and this one is `
      + `${world.width}×${world.height}. Build it on ${postSize.name} under Canvas size to post it.`;
  }
  const custom = world.grid.cells.filter((pixel) => pixel?.type === 'custom').length;
  if (custom) return `Custom elements can't be posted yet. Erase the ${custom} Custom cell${custom === 1 ? '' : 's'} to post this build.`;
  return null;
}

/** A small canvas of a saved scene, drawn by the same renderer as the main screen. */
export function preview({ width, height, cells }, createPixel) {
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height, className: 'thumb' });
  const scene = new World(width, height, { seed: 1 });
  cells.forEach((type, i) => type && scene.set(i % width, Math.floor(i / width), createPixel(type)));
  createRenderer(canvas.getContext('2d'), width, height)(scene);
  return canvas;
}

/**
 * current() returns the world on screen (it is replaced when the canvas size changes).
 * beforeLoad(width, height) runs before a build replaces the canvas: main.js saves an undo step
 * there and switches to the build's canvas size. postSize is the one canvas size the server accepts.
 */
export function setupGallery(current, createPixel, beforeLoad = () => {}, postSize = null) {
  const postDialog = $('post-dialog');
  const galleryDialog = $('gallery-dialog');
  for (const button of document.querySelectorAll('dialog [data-close]')) button.onclick = () => button.closest('dialog').close();
  const load = ({ width, height, cells }) => {
    beforeLoad(width, height);
    const world = current();
    cells.forEach((type, i) => world.set(i % width, Math.floor(i / width), type && createPixel(type)));
  };

  $('post-build').onclick = async () => {
    // A build the server would refuse says why up front, with Post off, instead of failing after the form is filled in.
    const problem = postProblem(current(), postSize);
    message(problem ?? '', problem ? 'bad' : '');
    $('post-form').reset();
    $('post-submit').disabled = Boolean(problem);
    $('post-share').hidden = true;
    showLogin(!problem && !(await loggedIn()));
    postDialog.showModal();
  };

  $('post-form').onsubmit = async (e) => {
    e.preventDefault();
    const form = new FormData(e.target);
    const submit = $('post-submit');
    submit.disabled = true;
    try {
      if (!$('login-fields').hidden) {
        const account = { username: form.get('username'), password: form.get('password') };
        if (e.submitter?.id === 'register') await api('/api/accounts/register/', { ...account, email: form.get('email') });
        await api('/api/accounts/login/', account);
        showLogin(false);
      }
      message('Posting… the moderator is looking at your build.', 'wait');
      const world = current();
      const cells = world.grid.cells.map((pixel) => pixel?.type ?? null);
      const creation = await api('/api/creations/create/', {
        title: form.get('title'),
        description: form.get('description'),
        simulation_data: { version: 1, width: world.width, height: world.height, cells },
      });
      const [text, kind] = VERDICTS[creation.moderation_status] ?? VERDICTS.pending;
      message(text, kind);
      if (creation.moderation_status === 'approved') {
        Object.assign($('post-share'), { hidden: false, onclick: () => copyLink($('post-share'), creation.id) });
      }
      // The build is saved whatever the verdict, so Post stays off until the dialog is reopened;
      // clicking it again would save a second copy.
    } catch (error) {
      message(error.message, 'bad');
      submit.disabled = false;
    }
  };

  $('browse-builds').onclick = async () => {
    const list = $('gallery-list');
    list.replaceChildren('Loading…');
    galleryDialog.showModal();
    try {
      const [{ creations }, mine] = await Promise.all([
        api('/api/creations/'),
        api('/api/creations/mine/').catch(() => ({ creations: [] })),
      ]);
      // Your own builds that are not approved (pending or rejected) show too, with their status.
      const builds = [...creations, ...mine.creations.filter((c) => c.moderation_status !== 'approved')];
      list.replaceChildren(...builds.map((creation) => buildCard(creation, load, createPixel, galleryDialog)));
      if (!builds.length) list.textContent = 'No builds yet. Be the first to post one!';
    } catch (error) {
      list.textContent = error.message;
    }
  };

  // A share link loads its build as soon as the page opens. Returned so tests can wait for it.
  const sharedId = new URLSearchParams(globalThis.location?.search).get('build');
  const shared = sharedId && api(`/api/creations/${encodeURIComponent(sharedId)}/`)
    .then((creation) => {
      load(creation.simulation_data);
      message(`Loaded "${creation.title}" from a shared link`, 'ok', 'link-message');
    })
    .catch(() => message('That shared build could not be found.', 'bad', 'link-message'));
  return { shared, load };
}

function buildCard(creation, load, createPixel, dialog) {
  const card = document.createElement('li');
  const thumb = preview(creation.simulation_data, createPixel);
  const title = document.createElement('strong');
  title.textContent = creation.title;
  const info = document.createElement('p');
  info.className = 'note';
  info.textContent = [creation.description, new Date(creation.created_at).toLocaleDateString()].filter(Boolean).join(' · ');
  card.append(thumb, title, info);
  if (creation.moderation_status !== 'approved') {
    const status = document.createElement('p');
    status.className = `message ${VERDICTS[creation.moderation_status]?.[1] ?? 'wait'}`;
    status.textContent = creation.moderation_status === 'rejected'
      ? VERDICTS.rejected[0]
      : `Your build: ${creation.moderation_status}`;
    card.append(status);
  }
  const actions = document.createElement('div');
  actions.className = 'actions';
  const loadButton = document.createElement('button');
  loadButton.textContent = 'Load';
  loadButton.onclick = thumb.onclick = () => {
    load(creation.simulation_data);
    dialog.close();
  };
  actions.append(loadButton);
  // Only approved builds can be opened by others, so only they get a share link.
  if (creation.moderation_status === 'approved') {
    const share = document.createElement('button');
    share.textContent = 'Copy link';
    share.onclick = () => copyLink(share, creation.id);
    actions.append(share);
  }
  card.append(actions);
  return card;
}
