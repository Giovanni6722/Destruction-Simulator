import { Pixel } from '../Pixel.js';

/** Never moves and never gets displaced (walls, stone). */
export class Solid extends Pixel {
  static isStatic = true;
}

function updateBlastMotion(pixel, x, y, world) {
  const motion = pixel.blastMotion;
  if (!motion) return false;
  if (!world.tryMove(x, y, x + motion.dx, y + motion.dy)) {
    pixel.blastMotion = null;
    return false;
  }
  motion.steps--;
  if (motion.steps === 0) pixel.blastMotion = null;
  return true;
}

/** Falls straight down; if blocked, slides diagonally down so it piles up. */
export class Powder extends Pixel {
  update(x, y, world) {
    if (updateBlastMotion(this, x, y, world)) return;
    const gravity = this.constructor.gravityDirection ?? 1;
    if (gravity === 0) return;
    if (world.tryMove(x, y, x, y + gravity)) return;
    // Pick a random diagonal first so piles grow symmetrically.
    const dir = world.random() < 0.5 ? -1 : 1;
    if (world.tryMove(x, y, x + dir, y + gravity)) return;
    world.tryMove(x, y, x - dir, y + gravity);
  }
}

/** Falls straight down; once it hits the bottom, it will level out */
export class Liquid extends Pixel {
  update(x, y, world) {
    if (updateBlastMotion(this, x, y, world)) return;
    const gravity = this.constructor.gravityDirection ?? 1;
    if (gravity !== 0 && world.tryMove(x, y, x, y + gravity)) return;
    const dir = world.random() < 0.5 ? -1 : 1;
    if (gravity !== 0 && world.tryMove(x, y, x + dir, y + gravity)) return;
    if (gravity !== 0 && world.tryMove(x, y, x - dir, y + gravity)) return;
    if (world.tryMove(x, y, x + dir, y)) return;
    world.tryMove(x, y, x - dir, y);
  }
}

/** Rises, spreads sideways when blocked, and dissipates after a finite lifetime. */
export class Gas extends Pixel {
  static lifetime = 100;
  static dissipates = true;

  constructor(lifetime) {
    super();
    this.lifetime = lifetime === undefined ? this.constructor.lifetime : lifetime;
    if (!Number.isInteger(this.lifetime) || this.lifetime < 0) {
      throw new RangeError('Gas lifetime must be a non-negative integer');
    }
    this.age = 0;
  }

  update(x, y, world) {
    this.age++;
    if (this.constructor.dissipates !== false && this.age >= this.lifetime) {
      world.set(x, y, null);
      return;
    }

    const gravity = this.constructor.gravityDirection ?? -1;
    if (gravity !== 0 && world.tryMove(x, y, x, y + gravity)) return;
    const dir = world.random() < 0.5 ? -1 : 1;
    if (gravity !== 0 && world.tryMove(x, y, x + dir, y + gravity)) return;
    if (gravity !== 0 && world.tryMove(x, y, x - dir, y + gravity)) return;
    if (world.tryMove(x, y, x + dir, y)) return;
    world.tryMove(x, y, x - dir, y);
  }
}

/** Rises and dissipates like a gas, with fire-specific material interactions. */
export class Fire extends Gas {}
