export function materialHotkeys(types) {
  let nextHotkey = 0;
  return new Map(types.map((type) => {
    if (type === 'c4') return [type, '0'];
    if (nextHotkey >= 9) return [type, null];
    nextHotkey++;
    return [type, String(nextHotkey)];
  }));
}

/**
 * The action for a key press, or null. Space pauses, Ctrl+Z undoes, E erases, B picks the blower,
 * 1-9 pick a material, 0 picks C4, and [ and ] make the brush smaller and bigger.
 */
export function shortcutFor({ key, ctrlKey = false, altKey = false, metaKey = false }) {
  if (altKey || metaKey) return null;
  if (ctrlKey) return key.toLowerCase() === 'z' ? 'undo' : null;
  if (key === ' ') return 'pause';
  if (key.toLowerCase() === 'e') return 'erase';
  if (key.toLowerCase() === 'b') return 'blow';
  if (/^[0-9]$/.test(key)) return `material-${key}`;
  if (key === '[') return 'smaller';
  if (key === ']') return 'bigger';
  return null;
}
