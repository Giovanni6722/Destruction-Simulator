/**
 * A temperature for every cell of the world, including empty air.
 *
 * Each tick:
 *  1. Sources pin their cell's temperature: fire, hot metal, and any pixel that keeps its own
 *     temperature (glass writes its temperature in, and reads the result back at the end).
 *  2. Heat flows between neighboring cells. How fast depends on both materials' conductivity, and how
 *     much a cell's temperature changes depends on its heat capacity.
 *  3. Cells open to the sky (connected to the top row through anything that isn't a solid) lose heat
 *     fast, like air carrying it away. Sealed cells barely lose any, so an enclosed container holds its
 *     heat like an oven.
 *
 * Temperatures travel with pixels when they move (World.tryMove swaps them).
 */

/** Empty air: spreads heat fast and holds very little of it. */
export const AIR = { conductivity: 0.2, heatCapacity: 1 };
/** Temperature fire and lava cells are held at. */
export const FIRE_TEMPERATURE = 400;
/** Temperature a metal cell is held at, by heat level (0 = cold, so it isn't held at all). */
export const METAL_TEMPERATURES = [0, 110, 220, 350];
/** Heat crosses between air (or a gas) and anything else at this fraction of the usual rate. */
export const AIR_CONTACT_FACTOR = 0.35;
/** Heat crosses between two different solids or liquids at this fraction of the usual rate. */
export const CONTACT_FACTOR = 0.8;
/** Fraction of its temperature an open-air cell loses per tick. */
export const OPEN_LOSS = 0.05;
/** Fraction of its temperature a sealed or solid cell loses per tick. */
export const SEALED_LOSS = 0.0015;

/** Empty cells and gases (fire, steam) count as air when heat crosses into another material. */
const isAir = (pixel) => pixel === null || pixel.type === 'fire' || pixel.type === 'steam';

const NEIGHBORS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

export class HeatField {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.values = new Float32Array(width * height);
    this.next = new Float32Array(width * height);
    this.open = new Uint8Array(width * height);
    this.queue = new Int32Array(width * height);
  }

  index(x, y) { return y * this.width + x; }

  /** Temperature at (x, y), or 0 out of bounds. */
  get(x, y) {
    if (x < 0 || y < 0 || x >= this.width || y >= this.height) return 0;
    return this.values[this.index(x, y)];
  }

  set(x, y, temperature) { this.values[this.index(x, y)] = Math.max(0, temperature); }
  add(x, y, amount) { this.set(x, y, this.get(x, y) + amount); }

  swap(x1, y1, x2, y2) {
    const a = this.index(x1, y1);
    const b = this.index(x2, y2);
    [this.values[a], this.values[b]] = [this.values[b], this.values[a]];
  }

  /** Whether (x, y) is connected to the open sky (as of the last step). */
  isOpen(x, y) { return this.open[this.index(x, y)] === 1; }

  step(grid) {
    const { width, height, values, next } = this;
    const cells = grid.cells;

    // 1. Sources.
    let anyHeat = false;
    for (let i = 0; i < cells.length; i++) {
      const pixel = cells[i];
      if (pixel !== null) {
        if (pixel.type === 'fire' || pixel.type === 'lava') values[i] = FIRE_TEMPERATURE;
        else if (pixel.type === 'metal') values[i] = Math.max(values[i], METAL_TEMPERATURES[pixel.heatLevel] ?? 0);
        else if (typeof pixel.temperature === 'number') values[i] = pixel.temperature;
      }
      if (values[i] !== 0) anyHeat = true;
    }
    if (!anyHeat) return;

    this.findOpenCells(cells);

    // 2. Conduction across each edge, once, so heat is conserved between the two cells.
    next.set(values);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = y * width + x;
        if (x + 1 < width) this.conduct(cells, i, i + 1);
        if (y + 1 < height) this.conduct(cells, i, i + width);
      }
    }

    // 3. Losses.
    for (let i = 0; i < cells.length; i++) {
      const loss = this.open[i] ? OPEN_LOSS : SEALED_LOSS;
      values[i] = next[i] * (1 - loss);
      if (values[i] < 0.01) values[i] = 0;
    }

    // Pixels that keep their own temperature read the result back.
    for (let i = 0; i < cells.length; i++) {
      const pixel = cells[i];
      if (pixel !== null && typeof pixel.temperature === 'number') pixel.temperature = pixel.clampTemperature?.(values[i]) ?? values[i];
    }
  }

  conduct(cells, a, b) {
    const difference = this.values[b] - this.values[a];
    if (difference === 0) return;
    const pixelA = cells[a];
    const pixelB = cells[b];
    const thermalA = pixelA ?? AIR;
    const thermalB = pixelB ?? AIR;
    let rate = Math.min(thermalA.conductivity, thermalB.conductivity);
    const typeA = pixelA?.type ?? null;
    const typeB = pixelB?.type ?? null;
    if (typeA !== typeB) rate *= isAir(pixelA) || isAir(pixelB) ? AIR_CONTACT_FACTOR : CONTACT_FACTOR;
    const flow = rate * difference;
    if (flow === 0) return;
    this.next[a] += flow / thermalA.heatCapacity;
    this.next[b] -= flow / thermalB.heatCapacity;
  }

  /** Marks every cell reachable from the top row without passing through a solid. */
  findOpenCells(cells) {
    const { width, open, queue } = this;
    const blocked = (i) => cells[i] !== null && cells[i].constructor.isStatic;
    open.fill(0);
    let tail = 0;
    for (let x = 0; x < width; x++) {
      if (blocked(x)) continue;
      open[x] = 1;
      queue[tail++] = x;
    }
    for (let head = 0; head < tail; head++) {
      const i = queue[head];
      const x = i % width;
      const y = (i - x) / width;
      for (const [dx, dy] of NEIGHBORS) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= width || ny >= this.height) continue;
        const j = ny * width + nx;
        if (open[j] || blocked(j)) continue;
        open[j] = 1;
        queue[tail++] = j;
      }
    }
  }
}
