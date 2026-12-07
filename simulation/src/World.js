import { Grid } from './Grid.js';
import { createRandom } from './random.js';
import { HeatField } from './Heat.js';
import { WindField } from './Wind.js';

export class World {
  constructor(width, height, { seed = Date.now() } = {}) {
    this.grid = new Grid(width, height);
    this.tick = 0;
    this.random = createRandom(seed);
    this.plantComponents = new Map();
    this.heat = new HeatField(width, height);
    this.wind = new WindField(width, height);
    // Set by tryMove when it displaces a pixel that hasn't updated this tick.
    this.displacedPending = false;
  }

  get width() { return this.grid.width; }
  get height() { return this.grid.height; }

  get(x, y) { return this.grid.get(x, y); }
  set(x, y, pixel) { this.grid.set(x, y, pixel); }
  isEmpty(x, y) { return this.grid.get(x, y) === null; }

  /** Advances the whole world by one tick. */
  step() {
    this.tick++;
    this.plantComponents.clear();
    this.metalHeatSnapshot = new Map();
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const pixel = this.get(x, y);
        if (pixel?.heatable) {
          this.metalHeatSnapshot.set(`${x},${y}`, {
            heatLevel: pixel.heatLevel,
            heatSourceDistance: pixel.heatSourceDistance,
            heatSourceTick: pixel.heatSourceTick,
            activeHeatDistance: 0,
            coolingDepth: 0,
          });
        }
      }
    }
    const coolingQueue = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        const snapshot = this.metalHeatSnapshot.get(`${x},${y}`);
        if (!snapshot) continue;
        const exposed = [[0, -1], [1, 0], [0, 1], [-1, 0]]
          .some(([dx, dy]) => !this.get(x + dx, y + dy)?.heatable);
        if (exposed) {
          snapshot.coolingDepth = 1;
          coolingQueue.push([x, y, 1]);
        }
      }
    }
    for (let queueIndex = 0; queueIndex < coolingQueue.length; queueIndex++) {
      const [x, y, distance] = coolingQueue[queueIndex];
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const neighborX = x + dx;
        const neighborY = y + dy;
        const snapshot = this.metalHeatSnapshot.get(`${neighborX},${neighborY}`);
        if (!snapshot || snapshot.coolingDepth !== 0) continue;
        snapshot.coolingDepth = distance + 1;
        coolingQueue.push([neighborX, neighborY, distance + 1]);
      }
    }
    const metalQueue = [];
    for (let y = 0; y < this.height; y++) {
      for (let x = 0; x < this.width; x++) {
        if (this.get(x, y)?.type !== 'fire' && this.get(x, y)?.type !== 'lava') continue;
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const metalX = x + dx;
          const metalY = y + dy;
          const snapshot = this.metalHeatSnapshot.get(`${metalX},${metalY}`);
          if (!snapshot) continue;
          snapshot.activeHeatDistance = 1;
          metalQueue.push([metalX, metalY, 1]);
        }
      }
    }
    for (let queueIndex = 0; queueIndex < metalQueue.length; queueIndex++) {
      const [x, y, distance] = metalQueue[queueIndex];
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const neighborX = x + dx;
        const neighborY = y + dy;
        const snapshot = this.metalHeatSnapshot.get(`${neighborX},${neighborY}`);
        if (!snapshot || snapshot.activeHeatDistance !== 0) continue;
        snapshot.activeHeatDistance = distance + 1;
        metalQueue.push([neighborX, neighborY, distance + 1]);
      }
    }
    this.heat.step(this.grid);
    do {
      this.displacedPending = false;
      this.scan();
    } while (this.displacedPending);
    // Faded after the scan, so a push added between ticks acts at full strength first.
    this.wind.step();
  }

  /** Updates, bottom row first, every pixel that hasn't updated this tick. */
  scan() {
    const { width, height } = this.grid;
    // Alternate horizontal scan direction each tick so nothing drifts to one side.
    const leftToRight = this.tick % 2 === 0;

    for (let y = height - 1; y >= 0; y--) {
      for (let i = 0; i < width; i++) {
        const x = leftToRight ? i : width - 1 - i;
        const pixel = this.grid.get(x, y);
        if (pixel === null || pixel.lastUpdatedTick === this.tick) continue;
        pixel.lastUpdatedTick = this.tick;
        pixel.update(x, y, this);
      }
    }
  }

  /**
   * Moves the pixel at (x, y) to (tx, ty), swapping with whatever is there.
   * This is the only way pixels move, so pixels are never created or destroyed
   * by movement and static pixels can never be moved. Upward moves only swap a
   * lighter pixel past a heavier one (see Pixel.canDisplace).
   * @returns {boolean} whether the move happened
   */
  tryMove(x, y, tx, ty) {
    if (!this.grid.inBounds(tx, ty)) return false;
    const pixel = this.grid.get(x, y);
    if (!pixel || pixel.isStatic) return false;
    const other = this.grid.get(tx, ty);
    if (!pixel.canDisplace(other, ty < y)) return false;
    if (other && other.lastUpdatedTick !== this.tick) this.displacedPending = true;
    this.grid.swap(x, y, tx, ty);
    this.heat.swap(x, y, tx, ty); // a pixel carries its temperature with it
    return true;
  }

  /**
   * Lets the wind at (x, y) push the pixel there. Called by the movable categories just before their
   * usual movement, which then carries on from wherever the pixel was blown to: blown sand still falls,
   * so it flies in an arc, and a blown pixel still burns, melts or ages as normal that tick.
   *
   * The pixel takes strength * windSusceptibility steps, rounded up or down at random (so 2.4 is 2
   * steps, or 3 steps 40% of the time). Each step is one cell the way the wind points: a wind of (1, 0)
   * always steps right, and (0.7, -0.7) mostly steps up-right. A step with a sideways part that's
   * blocked hops up and over instead (one cell up, one cell downwind), so a pile erodes from the top
   * rather than its windward face staying stuck. It stops early when that's blocked too. With no
   * wind here it uses no random numbers, so calm worlds behave exactly as before.
   * @returns {[number, number] | null} where the pixel ended up, or null if it didn't move
   */
  blow(x, y) {
    if (!this.wind.active) return null;
    const [vx, vy] = this.wind.get(x, y);
    if (vx === 0 && vy === 0) return null;
    const pixel = this.grid.get(x, y);
    if (!pixel || pixel.isStatic || !pixel.windSusceptibility) return null;
    const strength = Math.hypot(vx, vy);
    const push = strength * pixel.windSusceptibility;
    let steps = Math.floor(push);
    if (this.random() < push - steps) steps++;
    let moved = false;
    for (let i = 0; i < steps; i++) {
      let dx = this.random() < Math.abs(vx) / strength ? Math.sign(vx) : 0;
      let dy = this.random() < Math.abs(vy) / strength ? Math.sign(vy) : 0;
      if (dx === 0 && dy === 0) {
        // Neither axis came up: step along the stronger one.
        if (Math.abs(vx) >= Math.abs(vy)) dx = Math.sign(vx);
        else dy = Math.sign(vy);
      }
      if (!this.tryMove(x, y, x + dx, y + dy)) {
        if (dx === 0 || dy === -1) break; // no sideways part, or already the hop
        dy = -1;
        if (!this.tryMove(x, y, x + dx, y + dy)) break;
      }
      x += dx;
      y += dy;
      moved = true;
    }
    return moved ? [x, y] : null;
  }
}
