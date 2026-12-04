import { createPixel } from '../../simulation/src/materials/index.js';

/** Pseudo-material that clears cells instead of placing a pixel. */
export const ERASE = 'erase';
/** Pseudo-material that blows wind in the drag direction instead of placing a pixel. */
export const BLOW = 'blow';
/** Wind added per cell the pointer moved since its last event: faster drags push harder. */
export const BLOW_PER_CELL = 0.25;
/** Fraction of the push left at the edge of the stamp; the middle gets all of it. */
export const BLOW_EDGE = 0.5;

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
 * Blows wind along a drag from one cell to another, across the brush stamp at every cell of the line.
 * The push points the way the pointer moved, and its strength grows with how far it moved since the
 * last event (BLOW_PER_CELL per cell), so faster drags push harder. A pointer that hasn't moved adds
 * nothing. Each cell is pushed once per call, by the stamp cell nearest its middle: full strength
 * in the middle, fading to BLOW_EDGE at the edge. The world's wind field caps the total.
 */
export function blowLine(world, [x0, y0], [x1, y1], size, shape = 'circle') {
  const dx = x1 - x0;
  const dy = y1 - y0;
  const distance = Math.hypot(dx, dy);
  if (distance === 0) return;
  const push = distance * BLOW_PER_CELL;
  const offsets = brushOffsets(size, shape);
  const radius = Math.max(...offsets.map(([ox, oy]) => Math.hypot(ox, oy)));
  // Strongest share of the push reaching each cell, so overlapping stamps don't stack up.
  const shares = new Map();
  for (const [cx, cy] of lineCells(x0, y0, x1, y1)) {
    for (const [ox, oy] of offsets) {
      const x = cx + ox;
      const y = cy + oy;
      if (!world.grid.inBounds(x, y)) continue;
      const share = radius === 0 ? 1 : 1 - (1 - BLOW_EDGE) * (Math.hypot(ox, oy) / radius);
      const key = y * world.width + x;
      if (share > (shares.get(key) ?? 0)) shares.set(key, share);
    }
  }
  for (const [key, share] of shares) {
    const x = key % world.width;
    const y = (key - x) / world.width;
    world.wind.add(x, y, (dx / distance) * push * share, (dy / distance) * push * share);
  }
}

/** The edge cells of a stamp (an uncovered side), drawn as the brush outline under the cursor. */
export function brushOutline(size, shape = 'circle') {
  const offsets = brushOffsets(size, shape);
  const covered = new Set(offsets.map(([dx, dy]) => `${dx},${dy}`));
  const open = (dx, dy) => !covered.has(`${dx},${dy}`);
  return offsets.filter(([dx, dy]) => open(dx + 1, dy) || open(dx - 1, dy) || open(dx, dy + 1) || open(dx, dy - 1));
}
