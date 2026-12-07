// First-visit tutorial (issue #13): a small box in the corner walks through the basics one step at a time.
// Each step moves on by itself once the player has done it (or with Next). It shows only on the first
// visit, remembered in localStorage, and the Tutorial button plays it again.
import { BLOW } from './brush.js';

export const SEEN_KEY = 'destruction-simulator-tutorial-seen';

const has = (world, type) => world.grid.cells.some((pixel) => pixel?.type === type);

/**
 * text is fixed HTML (never user input); target is the id of the element to highlight; the step is done when
 * done({ world, state }) is true, or, with clicked, when the target is clicked.
 */
export const STEPS = [
  // Water first: it keeps flowing, so the Pause step clearly freezes something.
  { text: 'Pick <b>Water</b> and drag on the canvas to pour it.', target: 'canvas', done: ({ world }) => has(world, 'water') },
  { text: 'Pour some <b>Oil</b>, then drop <b>Fire</b> on it and watch it burn.', target: 'materials', done: ({ world }) => has(world, 'fire') },
  { text: 'Press <kbd>Space</kbd> (or <b>Pause</b>) to freeze everything.', target: 'pause', done: ({ state }) => state.paused },
  // A clean canvas of sand before Blow: the blower barely moves water, and fire burns out too fast to push,
  // but sand flies. Sand with no water or oil left means they cleared it first.
  {
    text: 'Press <kbd>Space</kbd> again, click <b>Clear</b> to empty the canvas, then pour a pile of <b>Sand</b>.',
    target: 'clear',
    done: ({ world, state }) => !state.paused && has(world, 'sand') && !has(world, 'water') && !has(world, 'oil'),
  },
  {
    text: 'Pick <b>Blow</b> (<kbd>B</kbd>) and drag across the sand to blow it away. Drag faster for a stronger gust.',
    target: 'blow',
    // Picking the tool isn't enough: it waits for a real gust (wind fades about 1.5 s after the drag).
    done: ({ world, state }) => state.material === BLOW && world.wind.active,
  },
  // clicked: done when the target is clicked (Ctrl+Z clicks the Undo button too, see main.js).
  { text: 'Click <b>Undo</b> (<kbd>Ctrl</kbd> + <kbd>Z</kbd>) to bring your sand back.', target: 'undo', clicked: true },
  // Show-only steps (no done): they point something out, and Next moves on.
  { text: '<b>Speed</b> runs time slower or faster: up to 4× to watch a big build play out.', target: 'speed' },
  { text: '<b>Save Picture</b> downloads the canvas as a PNG whenever you want to keep a moment.', target: 'save-picture' },
  { text: '<b>Shortcuts</b> lists every keyboard shortcut, like <kbd>E</kbd> to erase and <kbd>↑</kbd> <kbd>↓</kbd> to switch elements.', target: 'show-shortcuts' },
  { text: 'Like what you made? <b>Post Build</b> shares it in the gallery, and <b>Browse Builds</b> shows everyone else\'s.', target: 'post-build' },
];

/** context() returns { world, state } as they are now. Returns start, for the Tutorial button. */
export function setupTutorial(context, storage = globalThis.localStorage) {
  const $ = (id) => document.getElementById(id);
  let at = -1;
  let timer;
  const highlight = (on) => STEPS[at]?.target && $(STEPS[at].target).classList.toggle('tutorial-target', on);

  const show = (index) => {
    highlight(false);
    at = index;
    if (at >= STEPS.length) return finish();
    highlight(true);
    $('tutorial-step').textContent = `${at + 1} / ${STEPS.length}`;
    $('tutorial-text').innerHTML = STEPS[at].text;
    $('tutorial-next').textContent = at === STEPS.length - 1 ? 'Done' : 'Next';
  };
  function finish() {
    highlight(false);
    at = -1;
    clearInterval(timer);
    $('tutorial').hidden = true;
    try { storage.setItem(SEEN_KEY, '1'); } catch { /* storage blocked: it just shows again next visit */ }
  }
  const start = () => {
    clearInterval(timer);
    $('tutorial').hidden = false;
    show(0);
    timer = setInterval(() => { if (STEPS[at]?.done?.(context())) show(at + 1); }, 250);
  };

  for (const step of STEPS.filter((s) => s.clicked)) {
    $(step.target).addEventListener('click', () => { if (STEPS[at] === step) show(at + 1); });
  }
  $('tutorial-next').onclick = () => show(at + 1);
  $('tutorial-skip').onclick = finish;
  let seen = false;
  try { seen = Boolean(storage.getItem(SEEN_KEY)); } catch { /* no storage: treat it as a first visit */ }
  if (!seen) start();
  return { start, finish };
}
