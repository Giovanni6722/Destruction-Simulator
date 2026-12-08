// Black holes: click to drop one, and it swallows the whole canvas. Every cell, solids included, spirals in
// toward it, slowly at first and then faster, and whatever reaches its middle is deleted. Once the canvas is
// empty it collapses and vanishes, so it's a showier way to clear the screen.
// It lives on the page, not in the grid, so it isn't saved with a build.

/** Everything inside the core is deleted. The core grows as it eats, up to CORE + CORE_GROWTH cells. */
export const CORE = 2.5;
const CORE_GROWTH = 6;
const EATEN_PER_GROWTH = 120; // cells eaten for each cell of growth
/** Ticks to grow in at the start, to reach full pull, and to collapse once it has eaten everything. */
const GROW = 30;
const SPEED_UP = 150;
const COLLAPSE = 45;
/** After this many ticks (6 seconds at 1x) its middle sweeps outward, a cell a tick, over whatever is left. */
export const SWEEP_AFTER = 360;
/** The most cells a cell can fall in per tick, once the pull is at full strength. */
const MAX_STEPS = 3;
/** How far off straight-in each step turns, in radians, so things spiral in. */
const SWIRL = 0.55;

const coreOf = (hole) => (CORE + Math.min(CORE_GROWTH, hole.eaten / EATEN_PER_GROWTH)
  + Math.max(0, hole.age - SWEEP_AFTER)) * hole.size;

/** The black holes on the canvas. Call step(world) after every tick and draw(ctx, tick) after every frame. */
export function createBlackHoles() {
  let holes = [];
  return {
    get holes() { return holes; },
    add(x, y) { holes.push({ x, y, age: 0, eaten: 0, size: 0, collapsing: 0, order: null }); },
    clear() { holes = []; },

    step(world) {
      for (const hole of holes) {
        hole.age++;
        // Every cell, nearest first, so the cells in front move out of the way of the ones behind them.
        hole.order ??= world.grid.cells.map((_, i) => i)
          .sort((a, b) => distanceTo(hole, world, a) - distanceTo(hole, world, b));
        if (hole.collapsing) {
          hole.collapsing++;
          hole.size = Math.max(0, 1 - hole.collapsing / COLLAPSE);
          continue;
        }
        hole.size = Math.min(1, hole.age / GROW);
        const pull = Math.min(1, hole.age / SPEED_UP); // 0 to 1: how fast things fall in
        const core = coreOf(hole);
        const farthest = Math.hypot(world.width, world.height);
        let left = 0;
        for (const i of hole.order) {
          const pixel = world.grid.cells[i];
          if (!pixel) continue;
          const x = i % world.width;
          const y = (i - x) / world.width;
          const distance = Math.hypot(hole.x - x, hole.y - y);
          if (distance <= core) {
            world.set(x, y, null);
            hole.eaten++;
            continue;
          }
          left++;
          // Nearer cells fall faster. Each takes up to MAX_STEPS steps a tick toward the middle, turned a little,
          // into empty cells only, so a solid block streams in from its near side.
          if (pixel.holeTick === world.tick || world.random() > pull * (0.25 + 0.75 * (1 - distance / farthest))) continue;
          pixel.holeTick = world.tick;
          let [cx, cy] = [x, y];
          for (let step = 0; step < 1 + Math.floor(pull * (MAX_STEPS - 1)); step++) {
            const angle = Math.atan2(hole.y - cy, hole.x - cx) + SWIRL;
            const tx = cx + Math.round(Math.cos(angle));
            const ty = cy + Math.round(Math.sin(angle));
            if (!world.grid.inBounds(tx, ty) || !world.isEmpty(tx, ty)) break;
            world.grid.swap(cx, cy, tx, ty);
            world.heat.swap(cx, cy, tx, ty);
            [cx, cy] = [tx, ty];
          }
        }
        if (left === 0 && hole.age > GROW) hole.collapsing = 1;
      }
      holes = holes.filter((hole) => !hole.collapsing || hole.collapsing < COLLAPSE);
    },

    // A black middle inside a glowing, spinning ring, drawn one canvas pixel per cell like the rest.
    draw(ctx, tick) {
      for (const hole of holes) {
        const core = coreOf(hole);
        const ring = core + 3 * hole.size;
        for (let y = Math.floor(hole.y - ring); y <= hole.y + ring; y++) {
          for (let x = Math.floor(hole.x - ring); x <= hole.x + ring; x++) {
            const distance = Math.hypot(x - hole.x, y - hole.y);
            if (distance > ring) continue;
            if (distance <= core) {
              ctx.fillStyle = '#000';
            } else {
              const angle = Math.atan2(y - hole.y, x - hole.x);
              const glow = 0.5 + 0.5 * Math.sin(3 * angle + tick * 0.2 - distance);
              const fade = 1 - (distance - core) / (ring - core);
              ctx.fillStyle = glow > 0.6
                ? `rgba(255, 170, 70, ${fade})` // the hot streaks of the spinning ring
                : `rgba(124, 58, 237, ${0.4 + 0.6 * fade})`;
            }
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }
    },
  };
}

function distanceTo(hole, world, i) {
  const x = i % world.width;
  return Math.hypot(hole.x - x, hole.y - (i - x) / world.width);
}
