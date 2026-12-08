// Spots the moments worth a shake or a sound, by counting cells after each frame's ticks. The engine has no
// events, so this watches what it leaves behind: a C4 blast fills cells with fire marked source 'c4', which
// nothing else makes (Undo, Clear and loading never bring it back), so new C4 fire always means a blast.

/** C4 fire cells that must appear in one frame to count as a blast (a lone straggler isn't one). */
export const BLAST_MIN = 6;
/** New C4 fire cells for the strongest shake and loudest boom. */
export const BLAST_FULL = 400;
/** New steam cells in one frame before it hisses. */
export const STEAM_MIN = 3;

/**
 * Returns watch(world), to call once after each frame's ticks. It reports what changed since the last call:
 * blast, 0 (none) to 1 (huge); steam, the number of new steam cells (0 below STEAM_MIN); and fire, the fire
 * cells burning now.
 */
export function createWatcher() {
  let lastBlast = 0;
  let lastSteam = 0;
  return (world) => {
    let blastFire = 0;
    let fire = 0;
    let steam = 0;
    for (const pixel of world.grid.cells) {
      if (pixel?.type === 'fire') {
        fire++;
        if (pixel.source === 'c4') blastFire++;
      } else if (pixel?.type === 'steam') steam++;
    }
    const newBlast = blastFire - lastBlast;
    const newSteam = steam - lastSteam;
    lastBlast = blastFire;
    lastSteam = steam;
    return {
      blast: newBlast >= BLAST_MIN ? Math.min(1, newBlast / BLAST_FULL) : 0,
      steam: newSteam >= STEAM_MIN ? newSteam : 0,
      fire,
    };
  };
}
