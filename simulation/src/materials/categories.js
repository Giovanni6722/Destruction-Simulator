import { Pixel } from '../Pixel.js';

/** Never moves and never gets displaced (walls, stone). Wind can't push it. */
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

function isResting(pixel, x, ty, rising, world) {
  const { width, height, cells } = world.grid;
  if (ty < 0 || ty >= height) return true;
  const row = ty * width;
  return (x === 0 || blocks(pixel, cells[row + x - 1], rising))
    && (x + 1 >= width || blocks(pixel, cells[row + x + 1], rising));
}

function isBlocked(pixel, x, ty, rising, world) {
  const { width, height, cells } = world.grid;
  return ty < 0 || ty >= height || blocks(pixel, cells[ty * width + x], rising);
}

function blocks(pixel, other, rising) {
  if (other === null) return false;
  if (!pixel.blastMotion && (rising ? other.density <= pixel.density : other.density >= pixel.density)) return true;
  return !pixel.canDisplace(other, rising);
}

/** Falls straight down; if blocked, slides diagonally down so it piles up. */
export class Powder extends Pixel {
  static windSusceptibility = 0.6;

  update(x, y, world) {
    if (updateBlastMotion(this, x, y, world)) return; // a blast's launch outranks the wind
    const blown = world.blow(x, y); // null almost always, so no array is built for unblown pixels
    if (blown) [x, y] = blown; // then falls (or rises) on from where the wind left it
    const gravity = this.constructor.gravityDirection ?? 1;
    if (gravity === 0) return;
    if (!isBlocked(this, x, y + gravity, gravity < 0, world) && world.tryMove(x, y, x, y + gravity)) return;
    if (!blown && isResting(this, x, y + gravity, gravity < 0, world)) return;
    // Pick a random diagonal first so piles grow symmetrically.
    const dir = world.random() < 0.5 ? -1 : 1;
    if (world.tryMove(x, y, x + dir, y + gravity)) return;
    world.tryMove(x, y, x - dir, y + gravity);
  }
}

/** Falls straight down; once it hits the bottom, it will level out */
export class Liquid extends Pixel {
  static windSusceptibility = 0.3;

  update(x, y, world) {
    if (updateBlastMotion(this, x, y, world)) return; // a blast's launch outranks the wind
    const blown = world.blow(x, y); // null almost always, so no array is built for unblown pixels
    if (blown) [x, y] = blown; // then falls (or rises) on from where the wind left it
    const gravity = this.constructor.gravityDirection ?? 1;
    if (gravity !== 0 && !isBlocked(this, x, y + gravity, gravity < 0, world) && world.tryMove(x, y, x, y + gravity)) return;
    if (!blown && (gravity === 0 || isResting(this, x, y + gravity, gravity < 0, world)) && isResting(this, x, y, false, world)) return;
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
  static windSusceptibility = 1;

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
    const blown = world.blow(x, y); // null almost always, so no array is built for unblown pixels
    if (blown) [x, y] = blown; // then falls (or rises) on from where the wind left it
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
