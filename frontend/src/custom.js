import { Solid, Powder, Liquid, Gas } from '../../simulation/src/materials/categories.js';
import {
  C4,
  Fire,
  initializeMetalState,
  MATERIALS,
  Metal,
  Plant,
  updateAcidContact,
  updateRustProgress,
} from '../../simulation/src/materials/index.js';

/** The movement styles the custom element can take: the engine's own categories. */
export const BEHAVIORS = { solid: Solid, powder: Powder, liquid: Liquid, gas: Gas };
const metalColor = Object.getOwnPropertyDescriptor(Metal.prototype, 'color').get;
const metalIsHot = Object.getOwnPropertyDescriptor(Metal.prototype, 'isHot').get;

/**
 * Builds the custom element from the editor's settings and registers it as MATERIALS.custom,
 * so the brush, the Undo button and the material list treat it like any built-in material.
 * Cells already painted keep the look and movement they were made with.
 */
export function defineCustom({
  color,
  behavior,
  weight,
  ignitionDelay = 1,
  flameLifetime = Fire.lifetime,
  gravity = 'normal',
  flammable = false,
  ignition = false,
  explosive = false,
  growth = false,
  extinguish = false,
  rustMetal = false,
  rustable = false,
  acidDissolvable = true,
  acidCorrosive = false,
  acidResistance = 120,
  dissipate = true,
  heatable = false,
}) {
  const gravityDirection = gravity === 'off' ? 0
    : gravity === 'reverse' ? (behavior === 'gas' ? 1 : -1)
      : undefined;

  MATERIALS.custom = class Custom extends BEHAVIORS[behavior] {
    static type = 'custom';
    static symbol = 'c';
    static color = color;
    static ignitionDelay = ignitionDelay;
    static burnRate = flameLifetime;
    static gravityDirection = gravityDirection;
    static flammable = flammable || explosive;
    static explosive = explosive;
    static extinguishing = extinguish;
    static rusting = rustMetal;
    static rustable = rustable;
    static acidResistance = acidDissolvable ? acidResistance : Number.POSITIVE_INFINITY;
    static acidCorrosive = acidCorrosive;
    static dissipates = dissipate;
    static heatable = heatable;
    static ignition = ignition;
    static growth = growth;
    static conductivity = heatable ? Metal.conductivity : 0.08;
    static heatCapacity = heatable ? Metal.heatCapacity : 3;
    static growthDirection = Plant.growthDirection;
    static waterRequired = Plant.waterRequired;
    static density = behavior === 'solid' ? 100 : behavior === 'gas' ? 0 : weight;

    constructor() {
      super();
      initializeMetalState(this);
      this.growthWater = 0;
    }

    get heatable() { return this.constructor.heatable; }
    get isHot() { return this.heatable && metalIsHot.call(this); }
    get growthDirection() { return this.constructor.growthDirection; }
    get waterRequired() { return this.constructor.waterRequired; }

    get color() {
      if (!this.heatable && !this.rustable) return this._color;
      return metalColor.call(this);
    }

    heat(amount = 1) {
      return Metal.prototype.heat.call(this, amount);
    }

    cool(amount = 1) {
      return Metal.prototype.cool.call(this, amount);
    }

    receiveHeat(world, amount = 1, heatSourceDistance = 1) {
      return Metal.prototype.receiveHeat.call(this, world, amount, heatSourceDistance);
    }

    findComponent(x, y, world) {
      return Plant.prototype.findComponent.call(this, x, y, world);
    }

    detonate(world, x, y) {
      if (this.explosive) C4.prototype.detonate.call(this, world, x, y);
    }

    igniteNeighbors(x, y, world) {
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const fuelX = x + dx;
        const fuelY = y + dy;
        const fuel = world.get(fuelX, fuelY);
        if (!fuel?.flammable) continue;

        if (fuel.lastIgnitionTick !== world.tick) {
          fuel.ignitionTicks++;
          fuel.lastIgnitionTick = world.tick;
        }
        if (fuel.ignitionTicks < fuel.ignitionDelay) continue;
        if (fuel.explosive && typeof fuel.detonate === 'function') {
          fuel.detonate(world, fuelX, fuelY);
        } else {
          world.set(fuelX, fuelY, new Fire(fuel.burnRate ?? Fire.lifetime));
        }
      }
    }

    update(x, y, world) {
      if (this.constructor.acidCorrosive) updateAcidContact(x, y, world);
      if (this.heatable) Metal.prototype.update.call(this, x, y, world);
      else updateRustProgress(this, x, y, world);
      if (this.constructor.growth) Plant.prototype.update.call(this, x, y, world);
      if (this.constructor.ignition) this.igniteNeighbors(x, y, world);
      if (world.get(x, y) !== this) return;
      BEHAVIORS[behavior].prototype.update.call(this, x, y, world);
    }
  };
}
