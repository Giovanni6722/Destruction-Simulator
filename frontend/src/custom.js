import { Solid, Powder, Liquid, Gas } from '../../simulation/src/materials/categories.js';
import { MATERIALS } from '../../simulation/src/materials/index.js';

/** The movement styles the custom element can take: the engine's own categories. */
export const BEHAVIORS = { solid: Solid, powder: Powder, liquid: Liquid, gas: Gas };

/**
 * Builds the custom element from the editor's settings and registers it as MATERIALS.custom,
 * so the brush, the Undo button and the material list treat it like any built-in material.
 * Cells already painted keep the look and movement they were made with.
 */
export function defineCustom({ color, behavior, weight }) {
  MATERIALS.custom = class Custom extends BEHAVIORS[behavior] {
    static type = 'custom';
    static symbol = 'c';
    static color = color;
    // Walls ignore weight, and a gas has to stay lighter than everything so it can rise through it.
    static density = behavior === 'solid' ? 100 : behavior === 'gas' ? 0 : weight;
  };
}
