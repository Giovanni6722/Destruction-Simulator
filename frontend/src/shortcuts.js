/**
 * The action for a key press, or null. Space pauses, Ctrl+Z undoes, E erases, B picks the blower, H the black hole, the up and
 * down arrows pick the previous and next material, [ and ] make the brush smaller and bigger, F goes full screen,
 * S loads a surprise scene (handy while the controls are hidden) and M mutes the sound. Number keys
 * are left alone: there are more materials than digits, so the arrows reach every one instead.
 */
export function shortcutFor({ key, ctrlKey = false, altKey = false, metaKey = false }) {
  if (altKey || metaKey) return null;
  if (ctrlKey) return key.toLowerCase() === 'z' ? 'undo' : null;
  if (key === ' ') return 'pause';
  if (key.toLowerCase() === 'e') return 'erase';
  if (key.toLowerCase() === 'b') return 'blow';
  if (key.toLowerCase() === 'h') return 'blackhole';
  if (key.toLowerCase() === 'f') return 'present';
  if (key.toLowerCase() === 's') return 'surprise';
  if (key.toLowerCase() === 'm') return 'mute';
  if (key === 'ArrowUp') return 'previous-material';
  if (key === 'ArrowDown') return 'next-material';
  if (key === '[') return 'smaller';
  if (key === ']') return 'bigger';
  return null;
}
