import { createPixel } from '../../simulation/src/materials/index.js';

// Ready-made demo scenes. Each one is laid out in fractions of the canvas (0..1 across and down),
// so it fits every canvas size, and starts a reaction by itself a moment after it loads.
// Every load nudges the layout a little (r() is a random number in [0, 1)), so no two look the same.

/** Draws in fractions of the canvas; later shapes paint over earlier ones, and null carves out a gap. */
function painter(world, shift) {
  const { width, height } = world;
  const put = (material, x, y) => {
    const cx = Math.round((x + shift) * width);
    const cy = Math.round(y * height);
    if (world.grid.inBounds(cx, cy)) world.set(cx, cy, material && createPixel(material));
  };
  return {
    /** A box from (x, y), w wide and h tall. */
    box(material, x, y, w, h) {
      for (let cy = Math.round(y * height); cy < Math.round((y + h) * height); cy++) {
        for (let cx = Math.round(x * width); cx < Math.round((x + w) * width); cx++) put(material, cx / width, cy / height);
      }
    },
    /** A triangle with its peak at (x, top), widening to w across at the bottom. */
    hill(material, x, top, w, bottom) {
      for (let cy = Math.round(top * height); cy < Math.round(bottom * height); cy++) {
        const half = (w / 2) * ((cy / height - top) / (bottom - top));
        this.box(material, x - half, cy / height, 2 * half, 1 / height);
      }
    },
    /** A round blob centred on (x, y), r across in canvas widths. */
    blob(material, x, y, r) {
      const radius = r * width;
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          if (dx * dx + dy * dy <= radius * radius) put(material, x + dx / width, y + dy / height);
        }
      }
    },
  };
}

export const SCENES = {
  castle: {
    name: 'Castle demolition',
    // A stone castle with C4 in its base and sand on the towers; a lit fuse of grass runs along the ground to it.
    build(p, r) {
      p.box('stone', 0, 0.93, 1, 0.07);
      p.box('stone', 0.32, 0.55, 0.36, 0.38);
      for (const x of [0.28, 0.62]) {
        const top = 0.38 + r() * 0.06;
        p.box('stone', x, top - 0.06, 0.1, 0.61); // the tower, with a rim around the sand on top
        p.box('sand', x + 0.015, top - 0.06, 0.07, 0.06);
      }
      for (let x = 0.33; x < 0.66; x += 0.06) p.box('stone', x, 0.5, 0.03, 0.05); // battlements
      p.box(null, 0.46, 0.62, 0.08, 0.1); // a window
      p.box('c4', 0.4, 0.83, 0.2, 0.1);
      p.box('plant', 0.04, 0.91, 0.37, 0.02); // the fuse: grass burns fast, oil barely spreads a flame sideways
      p.box('fire', 0.03, 0.89, 0.02, 0.04); // the spark, touching the fuse
    },
  },
  forest: {
    name: 'Forest fire',
    // Trees of wood and leaves on a grassy floor, with a puddle of oil that a spark lands in.
    build(p, r) {
      p.box('sand', 0, 0.9, 1, 0.1);
      p.box(null, 0.06, 0.86, 0.16, 0.06); // the puddle's dip
      p.box('oil', 0.06, 0.86, 0.16, 0.06);
      for (let x = 0.28; x < 0.95; x += 0.13 + r() * 0.04) {
        const top = 0.5 + r() * 0.15;
        p.box('wood', x, top, 0.03, 0.9 - top);
        p.blob('plant', x + 0.015, top, 0.06 + r() * 0.02);
      }
      p.box('plant', 0.06, 0.88, 0.94, 0.02); // grass, which carries the fire from tree to tree
      p.box('fire', 0.12, 0.84, 0.02, 0.04);
    },
  },
  volcano: {
    name: 'Volcano',
    // Lava pours out of a stone volcano onto the lakes at its feet, turning to stone and steam.
    build(p, r) {
      p.box('stone', 0, 0.94, 1, 0.06);
      p.box('water', 0, 0.78, 1, 0.16);
      p.hill('stone', 0.5, 0.35, 0.5 + r() * 0.1, 0.94);
      p.box(null, 0.46, 0.35, 0.08, 0.1); // the crater
      p.box('lava', 0.46, 0.25, 0.08, 0.2);
      p.blob('lava', 0.5, 0.14, 0.1);
    },
  },
  acid: {
    name: 'Acid rain',
    // Acid falls on a building: wood, sand and stone dissolve, but the metal frame and the glass stay.
    build(p, r) {
      p.box('metal', 0, 0.95, 1, 0.05);
      p.box('metal', 0.3, 0.45, 0.02, 0.5);
      p.box('metal', 0.68, 0.45, 0.02, 0.5);
      for (const y of [0.45, 0.6, 0.75]) p.box('wood', 0.32, y, 0.36, 0.02);
      p.box('glass', 0.36, 0.49, 0.1, 0.08);
      p.box('glass', 0.54, 0.64, 0.1, 0.08);
      p.box('sand', 0.36, 0.78, 0.28, 0.17);
      p.box('stone', 0.14, 0.75, 0.1, 0.2);
      for (let i = 0; i < 6; i++) p.blob('acid', 0.15 + i * 0.13 + r() * 0.04, 0.06 + r() * 0.15, 0.035);
    },
  },
  chain: {
    name: 'Chain reaction',
    // A row of C4 charges under stacks of wooden crates, joined by a line of grass, so each blast lights the next.
    build(p, r) {
      p.box('stone', 0, 0.93, 1, 0.07);
      p.box('plant', 0.02, 0.91, 0.96, 0.02);
      for (let x = 0.12; x < 0.92; x += 0.17) {
        p.box('c4', x, 0.85, 0.06, 0.06);
        for (let y = 0.85 - 0.07; y > 0.85 - 0.07 * (2 + Math.floor(r() * 3)); y -= 0.07) {
          p.box('wood', x - 0.01, y, 0.08, 0.06); // a crate, with a gap above it
        }
      }
      p.box('fire', 0.01, 0.87, 0.02, 0.04);
    },
  },
};

/**
 * Clears the world and builds a scene in it. With no id it picks one at random ("Surprise me").
 * @returns {string} the id of the scene built
 */
export function loadScene(world, id, random = Math.random) {
  const ids = Object.keys(SCENES);
  const scene = id ?? ids[Math.floor(random() * ids.length)];
  world.grid.cells.fill(null);
  world.heat.values.fill(0);
  world.wind.clear();
  SCENES[scene].build(painter(world, (random() - 0.5) * 0.04), random);
  return scene;
}
