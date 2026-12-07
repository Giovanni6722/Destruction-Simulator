/**
 * A short-lived push for every cell of the world, made by the blower tool.
 *
 * Each cell holds a vector (vx, vy) in cells per tick; positive x is right and positive y is down,
 * like the grid. The wind belongs to the air, not to pixels, so it stays put when pixels move.
 * Every tick it fades, so a gust dies out a second or two after the blower stops.
 *
 * When no cell has any wind, `active` is false and step() does nothing, so the field costs nothing
 * while the blower isn't being used.
 */

/** Fraction of its strength a cell's wind keeps each tick: a gust lasts about 1.5 seconds. */
export const WIND_DECAY = 0.95;
/** Strongest wind a cell can hold, in cells per tick; pushes beyond this are scaled down to it. */
export const MAX_WIND = 4;
/** Wind weaker than this is set to zero, so a gust ends instead of fading forever. */
export const MIN_WIND = 0.01;

export class WindField {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.vx = new Float32Array(width * height);
    this.vy = new Float32Array(width * height);
    this.active = false;
  }

  index(x, y) { return y * this.width + x; }

  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.width && y < this.height; }

  /** Wind at (x, y) as [vx, vy], or [0, 0] out of bounds. */
  get(x, y) {
    if (!this.inBounds(x, y)) return [0, 0];
    const i = this.index(x, y);
    return [this.vx[i], this.vy[i]];
  }

  /** Adds a push to (x, y), capped at MAX_WIND. Pushes outside the world are ignored. */
  add(x, y, dx, dy) {
    if (!this.inBounds(x, y) || (dx === 0 && dy === 0)) return;
    const i = this.index(x, y);
    let vx = this.vx[i] + dx;
    let vy = this.vy[i] + dy;
    const strength = Math.hypot(vx, vy);
    if (strength > MAX_WIND) {
      vx *= MAX_WIND / strength;
      vy *= MAX_WIND / strength;
    }
    this.vx[i] = vx;
    this.vy[i] = vy;
    this.active = true;
  }

  /** Removes all wind. */
  clear() {
    this.vx.fill(0);
    this.vy.fill(0);
    this.active = false;
  }

  /** Fades every cell's wind by WIND_DECAY, zeroing what drops below MIN_WIND. */
  step() {
    if (!this.active) return;
    const { vx, vy } = this;
    let any = false;
    for (let i = 0; i < vx.length; i++) {
      if (vx[i] === 0 && vy[i] === 0) continue;
      vx[i] *= WIND_DECAY;
      vy[i] *= WIND_DECAY;
      if (Math.hypot(vx[i], vy[i]) < MIN_WIND) {
        vx[i] = 0;
        vy[i] = 0;
      } else {
        any = true;
      }
    }
    this.active = any;
  }
}
