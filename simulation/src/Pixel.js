/**
 * Base class for anything that can occupy a cell on the grid.
 *
 * Material-wide properties (type, color, density...) are static fields, so all
 * sand shares one definition. Per-particle state (e.g. a fire's remaining
 * lifetime) lives on the instance. Subclasses add behavior by overriding
 * update().
 *
 * Empty cells are represented by null, not by a Pixel.
 */
export class Pixel {
  /** Unique key used for serialization and the material registry. */
  static type = 'pixel';
  /** Single character used when printing grids (tests and debugging). */
  static symbol = '?';
  static color = '#ff00ff';
  /** Fraction of pixels that receive a small color variation. */
  static colorVariationChance = 0.3;
  /** Maximum proportional change applied to a varied pixel's color. */
  static colorVariation = 0.08;
  /** Heavier pixels sink through lighter, non-static ones. */
  static density = 0;
  /** Static pixels never move (stone, walls). */
  static isStatic = false;
  /** Whether this material can be ignited by fire. */
  static flammable = false;
  /** Whether this material can explode when ignited. */
  static explosive = false;
  /** Whether this material extinguishes fire and cools adjacent metal. */
  static extinguishing = false;
  /** Whether this material causes adjacent metal to rust. */
  static rusting = false;
  /** Whether contact with a rusting material makes this material rust. */
  static rustable = false;
  /** Ticks of acid contact needed to dissolve this material. */
  static acidResistance = 120;
  /** Whether this material uses the metal heating and cooling behavior. */
  static heatable = false;
  /** Number of ticks of fire contact needed for ignition. */
  static ignitionDelay = 1;
  /** Optional number of ticks a fire created from this pixel should last. */
  static burnRate = null;
  /** Whether fire should focus on this material instead of igniting all neighbors. */
  static ignitionMode = 'all';
  /** Preferred direction for a focused ignitable material: down, up, or random. */
  static ignitionDirection = 'random';
  /**
   * How readily heat flows into and out of this material. See Heat.js. Keep conductivity * 4 at or below
   * heatCapacity, or temperatures overshoot and oscillate.
   */
  static conductivity = 0.08;
  /** How much heat it takes to change this material's temperature; higher = slower to heat and cool. */
  static heatCapacity = 3;
  /** How easily the blower's wind pushes this material, from 0 (never) to 1 (every chance it gets). */
  static windSusceptibility = 0;

  constructor() {
    this._color = variedColor(
      this.constructor.color,
      this.constructor.colorVariationChance,
      this.constructor.colorVariation,
    );
    const material = this.constructor;
    this.type = material.type;
    this.density = material.density;
    this.flammable = material.flammable;
    this.conductivity = material.conductivity;
    this.heatCapacity = material.heatCapacity;
    this.heatable = material.heatable;
    this.blastMotion = null;
    this.renderSeed = undefined;
    this.sandLook = undefined;
    // Tick on which this pixel last ran update(); guarantees one update per tick.
    this.lastUpdatedTick = -1;
    this.ignitionTicks = 0;
    this.lastIgnitionTick = -1;
    this.acidProgress = 0;
    this.lastAcidTick = -1;
  }

  get symbol() { return this.constructor.symbol; }
  get color() { return this._color; }
  get isStatic() { return this.constructor.isStatic; }
  get explosive() { return this.constructor.explosive; }
  get extinguishing() { return this.constructor.extinguishing; }
  get rusting() { return this.constructor.rusting; }
  get rustable() { return this.constructor.rustable; }
  get acidResistance() { return this.constructor.acidResistance; }
  get ignitionDelay() { return this.constructor.ignitionDelay; }
  get burnRate() { return this.constructor.burnRate; }
  get ignitionMode() { return this.constructor.ignitionMode; }
  get ignitionDirection() { return this.constructor.ignitionDirection; }
  get windSusceptibility() { return this.constructor.windSusceptibility; }


  canDisplace(other, rising = false) 
  {
    if (other === null) return true;
    const lighter = rising ? other.density > this.density : other.density < this.density;
    if (!lighter && !(this.blastMotion && other.type === 'fire')) return false;
    return !other.isStatic;
  }

  /**
   * Called at most once per tick by World.step().
   * @param {number} x
   * @param {number} y
   * @param {import('./World.js').World} world
   */
  // eslint-disable-next-line no-unused-vars
  update(x, y, world) {}
}

let colorSeed = 0x6d2b79f5;

function nextColorRandom() {
  colorSeed = (Math.imul(colorSeed, 1664525) + 1013904223) >>> 0;
  return colorSeed / 0x100000000;
}

function variedColor(baseColor, chance, amount) {
  if (nextColorRandom() >= chance || amount <= 0) return baseColor;

  const factor = 1 + ((nextColorRandom() * 2 - 1) * amount);
  const channels = [1, 3, 5].map((index) => (
    Math.max(0, Math.min(255, Math.round(parseInt(baseColor.slice(index, index + 2), 16) * factor)))
  ));
  return `#${channels.map((channel) => channel.toString(16).padStart(2, '0')).join('')}`;
}
