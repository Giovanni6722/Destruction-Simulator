import { createPixel } from '../../simulation/src/materials/index.js';

/** Pseudo-material that clears cells instead of placing a pixel. */
export const ERASE = 'erase';
/** Pseudo-material that blows wind in the drag direction instead of placing a pixel. */
export const BLOW = 'blow';
/** Wind (cells per tick) added per cell the pointer moved since its last event: faster drags push harder. */
export const BLOW_PER_CELL = 1;
/** Wind added every frame while the button is held, in the last drag direction, even with the pointer still. */
export const BLOW_HOLD = 0.5;
/** How far ahead of the cursor the blower reaches: BLOW_REACH cells, plus BLOW_REACH_PER_SIZE per brush size. */
export const BLOW_REACH = 20;
export const BLOW_REACH_PER_SIZE = 5;
/** How fast the cone widens: cells of half-width gained per cell ahead of the cursor. */
export const BLOW_SPREAD = 0.6;
/** How much the wind fans out away from the cursor, on top of the drag direction (0 = straight ahead only). */
export const BLOW_FAN = 0.5;
/** Fraction of the push left at the far end of the cone; next to the cursor it gets all of it. */
export const BLOW_EDGE = 0.3;

// The star and trapezoid are drawn by hand for brush sizes 2 to 5 ('#' is a painted cell): this few
// cells is too coarse for a formula, which gives lopsided, ragged stamps. Each stamp is centered on the cursor.
const STAMPS = {
  star: [
    ['.#.',
     '###',
     '#.#'],
    ['..#..',
     '..#..',
     '#####',
     '.###.',
     '.#.#.'],
    ['...#...',
     '...#...',
     '..###..',
     '#######',
     '.#####.',
     '.##.##.',
     '.#...#.'],
    ['....#....',
     '....#....',
     '...###...',
     '#########',
     '.#######.',
     '..#####..',
     '..##.##..',
     '.##...##.',
     '.#.....#.'],
  ],
  trapezoid: [
    ['.#.',
     '###'],
    ['.###.',
     '.###.',
     '#####',
     '#####'],
    ['..###..',
     '..###..',
     '.#####.',
     '.#####.',
     '#######',
     '#######'],
    ['..#####..',
     '..#####..',
     '.#######.',
     '.#######.',
     '#########',
     '#########'],
  ],
};

function stampOffsets(rows) {
  const offsets = [];
  rows.forEach((row, y) => [...row].forEach((cell, x) => {
    if (cell === '#') offsets.push([x - Math.floor(row.length / 2), y - Math.floor(rows.length / 2)]);
  }));
  return offsets;
}

/** Cell offsets covered by a brush stamp. Size 1 is one cell; each size adds a ring. */
export function brushOffsets(size, shape = 'circle') {
  if (STAMPS[shape] && size > 1) return stampOffsets(STAMPS[shape][Math.min(size, 5) - 2]);
  const radius = size - 1;
  const offsets = [];
  for (let dy = 0 - radius; dy <= radius; dy++) {
    for (let dx = 0 - radius; dx <= radius; dx++) {
      const inside = shape === 'square' ? true
        : shape === 'rectangle' ? Math.abs(dy) <= Math.max(1, Math.ceil(radius / 2))
          : dx * dx + dy * dy <= radius * radius + 0.5;
      if (inside) offsets.push([dx, dy]);
    }
  }
  return offsets;
}

/** Every cell on the straight line between two cells, ends included (Bresenham). */
export function lineCells(x0, y0, x1, y1) {
  const cells = [];
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (let x = x0, y = y0; ; ) {
    cells.push([x, y]);
    if (x === x1 && y === y1) return cells;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x += sx; }
    if (e2 <= dx) { err += dx; y += sy; }
  }
}

/** Paints one stamp at (cx, cy). Materials only fill empty cells; ERASE clears any cell. */
export function paintAt(world, cx, cy, material, size, shape = 'circle') {
  for (const [dx, dy] of brushOffsets(size, shape)) {
    const x = cx + dx;
    const y = cy + dy;
    if (!world.grid.inBounds(x, y)) continue;
    if (material === ERASE) world.set(x, y, null);
    else if (world.isEmpty(x, y)) world.set(x, y, createPixel(material));
  }
}

/** Stamps along the line between two cells so fast drags leave no gaps. */
export function paintLine(world, [x0, y0], [x1, y1], material, size, shape = 'circle') {
  for (const [x, y] of lineCells(x0, y0, x1, y1)) paintAt(world, x, y, material, size, shape);
}

/**
 * Blows wind away from the cell (x, y), like a leaf blower pointed along the unit direction (ux, uy).
 *
 * The wind fills a cone that starts at the cursor (as wide as the brush) and opens out ahead of it,
 * BLOW_REACH + BLOW_REACH_PER_SIZE * size cells long. Each cell is pushed along the direction, fanned
 * outward away from the cursor by BLOW_FAN, so things scatter off to the sides of the cone's path too.
 * The push is `push` next to the cursor and fades to BLOW_EDGE of it at the far end. The world's wind
 * field caps the total.
 */
export function blowCone(world, [x1, y1], [ux, uy], push, size) {
  if (push <= 0) return;
  const radius = size - 1; // the brush's own radius (see brushOffsets)
  const reach = BLOW_REACH + BLOW_REACH_PER_SIZE * size;
  const box = Math.ceil(reach + radius + reach * BLOW_SPREAD) + 1;
  for (let y = Math.max(0, y1 - box); y <= Math.min(world.height - 1, y1 + box); y++) {
    for (let x = Math.max(0, x1 - box); x <= Math.min(world.width - 1, x1 + box); x++) {
      const rx = x - x1;
      const ry = y - y1;
      const along = rx * ux + ry * uy; // distance ahead of the cursor
      const side = Math.abs(rx * uy - ry * ux); // distance off the cone's middle line
      if (along < -radius || along > reach) continue;
      if (side > radius + Math.max(0, along) * BLOW_SPREAD + 0.5) continue;
      // The direction, fanned out away from the cursor.
      const r = Math.hypot(rx, ry);
      let wx = ux + (r === 0 ? 0 : (BLOW_FAN * rx) / r);
      let wy = uy + (r === 0 ? 0 : (BLOW_FAN * ry) / r);
      const length = Math.hypot(wx, wy);
      if (length === 0) continue;
      const share = 1 - (1 - BLOW_EDGE) * (Math.max(0, along) / reach);
      wx *= (push * share) / length;
      wy *= (push * share) / length;
      world.wind.add(x, y, wx, wy);
    }
  }
}

/**
 * Blows for one pointer move, from one point to another. Points are in cells but fractional, so moves
 * smaller than a cell still count. The cone is aimed the way the pointer moved, at the cell it moved
 * to, with a push of the distance times BLOW_PER_CELL: faster drags push harder.
 * @returns {[number, number] | null} the unit direction it blew in (for blowHold), or null if the
 *   pointer didn't move
 */
export function blowDrag(world, [x0, y0], [x1, y1], size) {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return null;
  const direction = [dx / distance, dy / distance];
  blowCone(world, [Math.floor(x1), Math.floor(y1)], direction, distance * BLOW_PER_CELL, size);
  return direction;
}

/** Keeps blowing from a cell in a direction (from blowDrag) while the button is held: BLOW_HOLD per call. */
export function blowHold(world, cell, direction, size) {
  blowCone(world, cell, direction, BLOW_HOLD, size);
}

/** The edge cells of a stamp (an uncovered side), drawn as the brush outline under the cursor. */
export function brushOutline(size, shape = 'circle') {
  const offsets = brushOffsets(size, shape);
  const covered = new Set(offsets.map(([dx, dy]) => `${dx},${dy}`));
  const open = (dx, dy) => !covered.has(`${dx},${dy}`);
  return offsets.filter(([dx, dy]) => open(dx + 1, dy) || open(dx - 1, dy) || open(dx, dy + 1) || open(dx, dy - 1));
}
