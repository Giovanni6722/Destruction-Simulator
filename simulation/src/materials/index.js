import { Solid, Powder, Liquid, Gas, Fire as FireCategory } from './categories.js';

const blastOffsetsByRadius = new Map();
function blastOffsets(radius) {
  let offsets = blastOffsetsByRadius.get(radius);
  if (offsets) return offsets;
  const reach = radius + C4.edgeRoughness;
  const span = Math.ceil(reach);
  const list = [];
  for (let dy = -span; dy <= span; dy++) {
    for (let dx = -span; dx <= span; dx++) {
      if (Math.hypot(dx, dy) <= reach) list.push([dx, dy]);
    }
  }
  offsets = {
    count: list.length,
    dx: Int8Array.from(list, ([dx]) => dx),
    dy: Int8Array.from(list, ([, dy]) => dy),
    distance: Float64Array.from(list, ([dx, dy]) => Math.hypot(dx, dy)),
    sin3: Float64Array.from(list, ([dx, dy]) => Math.sin(Math.atan2(dy, dx) * 3)),
    cos3: Float64Array.from(list, ([dx, dy]) => Math.cos(Math.atan2(dy, dx) * 3)),
    sin5: Float64Array.from(list, ([dx, dy]) => Math.sin(Math.atan2(dy, dx) * 5)),
    cos5: Float64Array.from(list, ([dx, dy]) => Math.cos(Math.atan2(dy, dx) * 5)),
  };
  blastOffsetsByRadius.set(radius, offsets);
  return offsets;
}

const BLAST_CENTER_DEPTH = 5;

function detonateC4(world, x, y) {
  const { width, height, cells } = world.grid;
  const size = width * height;
  const isCharge = (pixel) => pixel instanceof C4 || pixel?.explosive;
  const explosions = [];
  const queued = new Uint8Array(size);
  const owner = new Int32Array(size);
  const notCharge = new Uint8Array(size);
  const makeBlastFire = (driftDirection) => {
    const flame = new Fire(Fire.lifetime, 'c4');
    flame.lastUpdatedTick = world.tick;
    flame.blastWave = { dx: 0, dy: -1, steps: C4.flameRiseSteps };
    flame.blastDriftDirection = driftDirection;
    return flame;
  };
  const scheduleCharge = (chargeX, chargeY) => {
    const start = chargeY * width + chargeX;
    if (queued[start]) return;
    const charge = [];
    const pending = [start];
    while (pending.length > 0) {
      const i = pending.pop();
      if (queued[i] || !isCharge(cells[i])) continue;
      queued[i] = 1;
      owner[i] = explosions.length + 1;
      charge.push(i);
      const cellX = i % width;
      const cellY = (i - cellX) / width;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cellX + dx;
          const ny = cellY + dy;
          if ((dx !== 0 || dy !== 0) && nx >= 0 && ny >= 0 && nx < width && ny < height) pending.push(ny * width + nx);
        }
      }
    }
    if (charge.length === 0) return;
    const radius = Math.min(C4.maxBlastRadius, C4.blastRadius + Math.floor(Math.log2(charge.length)));
    let sumX = 0;
    let sumY = 0;
    for (const i of charge) {
      sumX += i % width;
      sumY += Math.floor(i / width);
    }
    explosions.push({ radius, charge, centerX: sumX / charge.length, centerY: sumY / charge.length });
  };

  const inBlast = new Uint8Array(size);
  const blastCells = [];
  const depths = new Float64Array(size);
  const signX = new Int8Array(size);
  const signY = new Int8Array(size);
  const drifts = new Int8Array(size);
  const hit = (i, depth, dx, dy, chargeCenterX, chargeCenterY) => {
    if (inBlast[i] && depth <= depths[i]) return;
    if (!inBlast[i]) {
      inBlast[i] = 1;
      blastCells.push(i);
    }
    const blastX = i % width;
    const blastY = (i - blastX) / width;
    depths[i] = depth;
    signX[i] = Math.sign(dx);
    signY[i] = Math.sign(dy);
    drifts[i] = Math.sign(blastX - chargeCenterX) || (blastY < chargeCenterY ? -1 : 1);
  };

  scheduleCharge(x, y);
  const layer = new Uint8Array(size);
  for (let nextExplosion = 0; nextExplosion < explosions.length; nextExplosion++) {
    const { radius, charge, centerX: chargeCenterX, centerY: chargeCenterY } = explosions[nextExplosion];
    const tag = nextExplosion + 1;
    let ring = [];
    for (const i of charge) {
      const cellX = i % width;
      const cellY = (i - cellX) / width;
      let edge = false;
      for (let dy = -1; dy <= 1 && !edge; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = cellX + dx;
          const ny = cellY + dy;
          if (nx >= 0 && ny >= 0 && nx < width && ny < height && owner[ny * width + nx] !== tag) {
            edge = true;
            break;
          }
        }
      }
      if (edge) {
        layer[i] = 1;
        ring.push(i);
      }
    }
    for (let depthStep = 2; depthStep <= BLAST_CENTER_DEPTH && ring.length > 0; depthStep++) {
      const next = [];
      for (const i of ring) {
        const cellX = i % width;
        const cellY = (i - cellX) / width;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cellX + dx;
            const ny = cellY + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
            const j = ny * width + nx;
            if (owner[j] === tag && layer[j] === 0) {
              layer[j] = depthStep;
              next.push(j);
            }
          }
        }
      }
      ring = next;
    }

    const offsets = blastOffsets(radius);
    for (const center of charge) {
      const centerX = center % width;
      const centerY = (center - centerX) / width;
      if (layer[center] === 0) {
        const variation = (Math.sin(centerX * 0.71 + centerY * 0.37) + 0.5 * Math.sin(centerX * 0.23 - centerY * 0.89)) / 1.5;
        hit(center, radius + variation * C4.edgeRoughness, 0, 0, chargeCenterX, chargeCenterY);
        continue;
      }
      const phase3 = centerX * 0.71 + centerY * 0.37;
      const phase5 = centerX * 0.23 - centerY * 0.89;
      const sinP3 = Math.sin(phase3);
      const cosP3 = Math.cos(phase3);
      const sinP5 = Math.sin(phase5);
      const cosP5 = Math.cos(phase5);
      const { count, distance, sin3, cos3, sin5, cos5 } = offsets;
      for (let k = 0; k < count; k++) {
        const dx = offsets.dx[k];
        const dy = offsets.dy[k];
        const blastX = centerX + dx;
        const blastY = centerY + dy;
        if (blastX < 0 || blastY < 0 || blastX >= width || blastY >= height) continue;
        const variation = (sin3[k] * cosP3 + cos3[k] * sinP3 + 0.5 * (sin5[k] * cosP5 + cos5[k] * sinP5)) / 1.5;
        const boundary = radius + variation * C4.edgeRoughness;
        if (distance[k] > boundary) continue;
        const i = blastY * width + blastX;
        const depth = boundary - distance[k];
        if (!inBlast[i] || depth > depths[i]) hit(i, depth, dx, dy, chargeCenterX, chargeCenterY);
        if (queued[i] || notCharge[i]) continue;
        if (isCharge(cells[i])) scheduleCharge(blastX, blastY);
        else notCharge[i] = 1;
      }
    }
  }

  const thrown = [];
  for (const i of blastCells) {
    const pixel = cells[i];
    if ((pixel instanceof Powder || pixel instanceof Liquid) && depths[i] <= C4.throwDepth) {
      thrown.push(i);
      continue;
    }
    world.set(i % width, Math.floor(i / width), makeBlastFire(drifts[i]));
  }

  for (const i of thrown) {
    const pixel = cells[i];
    pixel.blastMotion = { dx: signX[i], dy: signY[i], steps: C4.throwDistance };
    pixel.lastUpdatedTick = world.tick;
  }
}

function igniteFuel(world, x, y, fuel) {
  if (fuel.explosive && typeof fuel.detonate === 'function') {
    fuel.detonate(world, x, y);
    return;
  }
  world.set(x, y, new Fire(fuel.burnRate ?? Fire.lifetime));
}

const FUEL_NEIGHBORS = [[0, -1], [1, 0], [0, 1], [-1, 0]];

function igniteNearbyFuel(source, x, y, world) {
  const neighbors = FUEL_NEIGHBORS;
  let fuels = null;
  for (const [dx, dy] of neighbors) {
    const fuelX = x + dx;
    const fuelY = y + dy;
    const fuel = world.get(fuelX, fuelY);
    if (!fuel?.flammable || (source === 'c4' && fuel.blastMotion)) continue;
    (fuels ??= []).push({ fuel, x: fuelX, y: fuelY });
  }

  if (fuels === null) return true;

  for (const target of fuels) {
    const { fuel } = target;
    if (fuel.type !== 'wood') continue;
    const flameLifetime = fuel.constructor.flameLifetime;
    const flameChance = fuel.constructor.flameChance;
    if (fuel.flameBurstCooldown > 0) {
      fuel.flameBurstCooldown--;
      continue;
    }
    if (world.random() >= flameChance) continue;

    const emptyNeighbors = neighbors
      .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
      .filter(({ x: flameX, y: flameY }) => world.isEmpty(flameX, flameY));
    if (emptyNeighbors.length === 0) continue;

    const flameCell = emptyNeighbors[Math.floor(world.random() * emptyNeighbors.length)];
    world.set(flameCell.x, flameCell.y, new Fire(flameLifetime, 'wood'));
    fuel.flameBurstCooldown = fuel.constructor.flameBurstInterval;
  }

  for (const target of fuels.filter(({ fuel }) => fuel.ignitionMode !== 'focused')) {
    const { fuel } = target;
    if (fuel.lastIgnitionTick !== world.tick) {
      fuel.ignitionTicks++;
      fuel.lastIgnitionTick = world.tick;
    }
    if (fuel.ignitionTicks >= fuel.ignitionDelay) {
      igniteFuel(world, target.x, target.y, fuel);
    }
  }

  const focusedFuels = fuels.filter(({ fuel }) => fuel.ignitionMode === 'focused');
  if (focusedFuels.length === 0) return true;

  let candidates = focusedFuels;
  const directionalFuels = focusedFuels.filter(({ fuel }) => fuel.ignitionDirection === 'down');
  if (directionalFuels.length > 0) {
    const below = directionalFuels.filter(({ y: fuelY }) => fuelY === y + 1);
    const sideways = directionalFuels.filter(({ y: fuelY }) => fuelY === y);
    candidates = below.length > 0 ? below : (sideways.length > 0 ? sideways : directionalFuels);
  }
  const target = candidates[Math.floor(world.random() * candidates.length)];
  const { fuel } = target;
  if (fuel.lastIgnitionTick !== world.tick) {
    fuel.ignitionTicks++;
    fuel.lastIgnitionTick = world.tick;
  }
  if (fuel.ignitionTicks >= fuel.ignitionDelay) {
    igniteFuel(world, target.x, target.y, fuel);
    if (source !== 'c4') return false;
  }

  return source === 'wood' || source === 'c4';
}

export class Stone extends Solid {
  static type = 'stone';
  static symbol = '#';
  static color = '#7a7a7a';
  static density = 100;
  static acidResistance = 240;
  static conductivity = 0.03;
  static heatCapacity = 5;
}

export class C4 extends Solid {
  static type = 'c4';
  static symbol = 'C';
  static color = '#b91c1c';
  static density = 100;
  static acidResistance = 90;
  static conductivity = 0.03;
  static heatCapacity = 4;
  static explosive = true;
  static flammable = true;
  static ignitionDelay = 1;
  static blastRadius = 5;
  static maxBlastRadius = 16;
  static throwDepth = 6;
  static throwDistance = 12;
  static flameRiseSteps = 5;
  static flameSpreadDistance = 4;
  static edgeRoughness = 1.25;

  detonate(world, x, y) {
    detonateC4(world, x, y);
  }
}

export class Wood extends Solid {
  static type = 'wood';
  static symbol = 'd';
  static color = '#8b5a2b';
  static density = 100;
  static acidResistance = 120;
  static conductivity = 0.03;
  static heatCapacity = 4;
  static flammable = true;
  static ignitionDelay = 8;
  static ignitionMode = 'focused';
  static ignitionDirection = 'down';
  static burnRate = 80;
  static flameLifetime = 12;
  static flameChance = 0.55;
  static flameBursts = 2;
  static flameBurstInterval = 4;

  constructor() {
    super();
    this.flameBurstCooldown = 0;
  }
}

export function initializeMetalState(pixel) {
  pixel.heatLevel = 0;
  pixel.rustTicks = 0;
  pixel.heatTicks = 0;
  pixel.coolTicks = 0;
  pixel.heatSourceDistance = 0;
  pixel.heatSourceTick = -1;
  pixel.boilTicks = 0;
}

export function updateRustProgress(pixel, x, y, world) {
  if (!pixel.rustable) return;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    if (!world.get(x + dx, y + dy)?.rusting) continue;
    pixel.rustTicks++;
    return;
  }
}

export class Metal extends Solid {
  static type = 'metal';
  static symbol = 'm';
  static color = '#a3a3a3';
  static density = 100;
  static heatable = true;
  static rustable = true;
  static conductivity = 0.2;
  static heatCapacity = 2;
  static maxHeatLevel = 3;
  static rustThreshold = 60;
  static acidResistanceByRustStage = [Number.POSITIVE_INFINITY, 240, 120, 60];
  static directHeatTicks = 4;
  static spreadHeatTicks = 8;
  static naturalCoolTicks = 60;
  static waterCoolTicks = 24;
  static boilTicks = 8;

  constructor() {
    super();
    initializeMetalState(this);
  }

  get color() {
    if (this.heatLevel >= 3) return '#ff1a1a';
    if (this.heatLevel === 2) return '#ef5a32';
    if (this.heatLevel === 1) return '#c97a45';
    if (this.rustTicks >= Metal.rustThreshold * 3) return '#7a3f20';
    if (this.rustTicks >= Metal.rustThreshold * 2) return '#955a32';
    if (this.rustTicks >= Metal.rustThreshold) return '#ad7a52';
    return this._color;
  }

  get acidResistance() {
    const rustStage = Math.min(3, Math.floor(this.rustTicks / Metal.rustThreshold));
    return Metal.acidResistanceByRustStage[rustStage];
  }

  get isHot() { return this.heatLevel >= Metal.maxHeatLevel; }

  heat(amount = 1) {
    this.heatLevel = Math.min(Metal.maxHeatLevel, this.heatLevel + amount);
  }

  cool(amount = 1) {
    this.heatLevel = Math.max(0, this.heatLevel - amount);
    this.heatTicks = 0;
    if (this.heatLevel === 0) {
      this.heatSourceDistance = 0;
      this.heatSourceTick = -1;
    }
  }

  receiveHeat(world, amount = 1, heatSourceDistance = 1) {
    if (this.heatLevel >= Metal.maxHeatLevel) {
      this.heatSourceDistance = heatSourceDistance;
      this.heatSourceTick = world.tick;
      return;
    }
    this.heatTicks += amount;
    if (this.heatTicks < Metal.directHeatTicks) return;
    this.heat();
    this.heatSourceDistance = heatSourceDistance;
    this.heatSourceTick = world.tick;
    this.heatTicks = 0;
  }

  update(x, y, world) {
    const neighbors = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    let inWater = false;
    let hasHeatSource = false;

    for (const [dx, dy] of neighbors) {
      if (world.get(x + dx, y + dy)?.extinguishing) {
        inWater = true;
        break;
      }
    }

    if (inWater) {
      for (const [dx, dy] of neighbors) {
        const neighbor = world.get(x + dx, y + dy);
        if (neighbor?.type === 'fire' || neighbor?.type === 'lava') {
          hasHeatSource = true;
          this.receiveHeat(world);
          break;
        }
      }

      if (!hasHeatSource) {
        this.coolTicks++;
        if (this.coolTicks >= Metal.waterCoolTicks) {
          this.cool(1);
          this.coolTicks = 0;
          this.heatTicks = 0;
        }
      } else {
        this.coolTicks = 0;
      }
      if (this.heatLevel >= 2) {
        this.boilTicks++;
        if (this.boilTicks >= Metal.boilTicks) {
          const waterNeighbors = neighbors
            .map(([dx, dy]) => ({ x: x + dx, y: y + dy }))
            .filter(({ x: waterX, y: waterY }) => world.get(waterX, waterY)?.type === 'water');
          if (waterNeighbors.length > 0) {
            const target = waterNeighbors[Math.floor(world.random() * waterNeighbors.length)];
            world.set(target.x, target.y, new Steam());
          }
          this.boilTicks = 0;
        }
      } else {
        this.boilTicks = 0;
      }
    } else {
      for (const [dx, dy] of neighbors) {
        const neighbor = world.get(x + dx, y + dy);
        if (neighbor?.type === 'fire' || neighbor?.type === 'lava') {
          hasHeatSource = true;
          this.receiveHeat(world);
          break;
        }
      }
    }

    updateRustProgress(this, x, y, world);

    const activeDistance = world.metalHeatSnapshot?.get(`${x},${y}`)?.activeHeatDistance ?? 0;
    if (!inWater && activeDistance > 0) hasHeatSource = true;

    if (this.heatLevel < Metal.maxHeatLevel) {
      for (const [dx, dy] of neighbors) {
        const neighbor = world.get(x + dx, y + dy);
        if (neighbor?.type !== 'metal' && !neighbor?.heatable) continue;
        const neighborSnapshot = world.metalHeatSnapshot?.get(`${x + dx},${y + dy}`);
        const snapshotLevel = neighborSnapshot?.heatLevel ?? neighbor.heatLevel;
        const neighborDistance = neighborSnapshot?.activeHeatDistance
          ?? (neighbor.heatable ? neighbor.heatSourceDistance : 0);
        const selfDistance = activeDistance
          || (this.heatable ? this.heatSourceDistance || Number.POSITIVE_INFINITY : activeDistance);
        if (snapshotLevel <= this.heatLevel) continue;
        if (neighborDistance === 0) continue;
        if (neighborDistance >= selfDistance) continue;
        this.heatTicks++;
        if (this.heatTicks >= Metal.spreadHeatTicks) {
          this.heat();
          this.heatSourceDistance = neighborDistance === 0 ? 0 : neighborDistance + 1;
          this.heatSourceTick = world.tick;
          hasHeatSource = true;
          this.heatTicks = 0;
        }
        break;
      }
    }

    if (!inWater && this.heatLevel > 0 && hasHeatSource) {
      this.coolTicks = 0;
    } else if (!inWater && this.heatLevel > 0) {
      this.coolTicks++;
      const coolingDepth = world.metalHeatSnapshot?.get(`${x},${y}`)?.coolingDepth ?? 1;
      const coolingDelay = Metal.naturalCoolTicks * coolingDepth;
      if (this.coolTicks >= coolingDelay) {
        this.cool();
        this.coolTicks = 0;
      }
    }

    if (!this.isHot) return;

    for (const [dx, dy] of neighbors) {
      const target = world.get(x + dx, y + dy);
      if (!target?.flammable || target.type === 'metal') continue;
      if (target.lastIgnitionTick !== world.tick) {
        target.ignitionTicks++;
        target.lastIgnitionTick = world.tick;
      }
      if (target.ignitionTicks >= target.ignitionDelay) {
        igniteFuel(world, x + dx, y + dy, target);
      }
    }
  }
}

/** Fire and fully heated metal touching a cell; each one adds to sand's melting. */
function heatSourcesAround(x, y, world) {
  const { width, height, cells } = world.grid;
  const i = y * width + x;
  let sources = 0;
  if (y > 0 && isHeatSource(cells[i - width])) sources++;
  if (x + 1 < width && isHeatSource(cells[i + 1])) sources++;
  if (y + 1 < height && isHeatSource(cells[i + width])) sources++;
  if (x > 0 && isHeatSource(cells[i - 1])) sources++;
  return sources;
}

function isHeatSource(pixel) {
  return pixel !== null && (pixel.type === 'fire' || pixel.type === 'lava' || (pixel.type === 'metal' && pixel.isHot));
}

export class Sand extends Powder {
  static type = 'sand';
  static symbol = 's';
  static color = '#e2c275';
  static density = 3;
  static acidResistance = 45;
  static conductivity = 0.08;
  static heatCapacity = 3;
  /** Ticks of heat (each touching fire or hot metal, plus each tick hotter than meltTemperature) to melt. */
  static meltTicks = 20;
  /** Sand this hot (in an oven, or soaked in heat) melts even without touching fire. */
  static meltTemperature = 200;

  constructor() {
    super();
    // Like oil's ignition progress, gaps in heat contact don't erase it.
    this.meltProgress = 0;
  }

  update(x, y, world) {
    this.meltProgress += heatSourcesAround(x, y, world);
    if (world.heat.get(x, y) >= Sand.meltTemperature) this.meltProgress++;
    if (this.meltProgress >= Sand.meltTicks) {
      world.set(x, y, new Glass(Glass.maxTemperature));
      return;
    }
    super.update(x, y, world);
  }
}

/** A powder that melts into water the moment it touches anything hot, or sits in warm air. */
export class Snow extends Powder {
  static type = 'snow';
  static symbol = 'n';
  static color = '#f1f5f9';
  static density = 0.9;
  static acidResistance = 20;
  static conductivity = 0.08;
  static heatCapacity = 3;
  /** Snow in air (or on a surface) this warm melts. */
  static meltTemperature = 40;
  /** Heat used up melting one snow cell, so snow cools what it lands on. */
  static meltHeat = 30;
  /** Ticks of heat (each hot neighbor, plus each tick in warm air) before it melts. */
  static meltTicks = 12;

  constructor() {
    super();
    // Like sand, gaps in heat contact don't erase it.
    this.meltProgress = 0;
  }

  update(x, y, world) {
    for (const [dx, dy] of FUEL_NEIGHBORS) {
      const neighbor = world.get(x + dx, y + dy);
      if (!neighbor || neighbor.type === 'snow') continue;
      if (neighbor.type === 'fire' || neighbor.type === 'lava'
        || neighbor.heatLevel > 0 || neighbor.isMolten === true) this.meltProgress++;
    }
    if (world.heat.get(x, y) >= Snow.meltTemperature) this.meltProgress++;
    if (this.meltProgress >= Snow.meltTicks) {
      world.heat.add(x, y, -Snow.meltHeat);
      world.set(x, y, new Water(Water.meltChillTicks));
      return;
    }
    super.update(x, y, world);
  }
}

/**
 * Clear solid when cold. While its temperature is at or above meltPoint it is molten: with nothing under
 * it, it falls like anything else, but it spreads like a thick, slow liquid (only on some ticks), so it
 * gradually levels out or fills whatever shape holds it, then sets as a solid in that shape once it cools.
 *
 * Its temperature comes from the world's heat field (Heat.js): fire, hot metal and hot air warm it, heat
 * spreads through connected glass, and it cools by losing heat to whatever surrounds it.
 */
export class Glass extends Solid {
  static type = 'glass';
  static symbol = 'g';
  static color = '#cfeaf2';
  static density = 4;
  static colorVariationChance = 0;
  static acidResistance = Number.POSITIVE_INFINITY;
  static conductivity = 1.5;
  static heatCapacity = 16;
  /** Temperature of glass fresh from melted sand, and the hottest glass gets. */
  static maxTemperature = 350;
  /** Molten at or above this temperature, solid below it. */
  static meltPoint = 100;
  /** Chance per tick that molten glass spreads, from just molten to fully hot. Water spreads every tick. */
  static minFlowChance = 0.03;
  static maxFlowChance = 0.1;
  /** Chance a molten glass cell that can't fall diagonally spreads sideways that tick; lower = thicker. */
  static spreadChance = 0.5;

  constructor(temperature = 0) {
    super();
    if (!Number.isFinite(temperature) || temperature < 0) {
      throw new RangeError('Glass temperature must be a non-negative number');
    }
    this.temperature = this.clampTemperature(temperature);
  }

  clampTemperature(temperature) { return Math.min(temperature, Glass.maxTemperature); }

  get isMolten() { return this.temperature >= Glass.meltPoint; }
  // Cold glass is a solid that nothing can move; molten glass can flow and be pushed.
  get isStatic() { return !this.isMolten; }

  get color() {
    if (!this.isMolten) return this._color;
    const heat = (this.temperature - Glass.meltPoint) / (Glass.maxTemperature - Glass.meltPoint);
    if (heat > 0.66) return '#ffd27a';
    if (heat > 0.33) return '#ffa04d';
    return '#e2703a';
  }

  update(x, y, world) {
    if (!this.isMolten) return;
    // Unsupported molten glass falls at full speed instead of hanging in the air.
    if (world.tryMove(x, y, x, y + 1)) return;

    const heat = (this.temperature - Glass.meltPoint) / (Glass.maxTemperature - Glass.meltPoint);
    const flowChance = Glass.minFlowChance + (Glass.maxFlowChance - Glass.minFlowChance) * heat;
    if (world.random() >= flowChance) return;
    const dir = world.random() < 0.5 ? -1 : 1;
    if (world.tryMove(x, y, x + dir, y + 1)) return;
    if (world.tryMove(x, y, x - dir, y + 1)) return;
    if (world.random() >= Glass.spreadChance) return;
    if (world.tryMove(x, y, x + dir, y)) return;
    world.tryMove(x, y, x - dir, y);
  }
}

export class Water extends Liquid {
  static type = 'water';
  static symbol = 'w';
  static color = '#3b82f6';
  static density = 1;
  static acidResistance = 60;
  static extinguishing = true;
  static conductivity = 0.12;
  static heatCapacity = 2;
  static rusting = true;
  /** Water this hot can boil into steam (in an oven, or against molten glass). */
  static boilTemperature = 100;
  static boilChance = 0.05;
  /** Heat used up turning one water cell into steam. */
  static boilHeat = 120;
  /** Ticks that fresh meltwater from snow stays ice-cold: fire touching it goes out instead of boiling it. */
  static meltChillTicks = 30;

  constructor(chill = 0) {
    super();
    this.chill = chill;
  }

  // Packed snow is close to waterproof: meltwater runs over it and off its slopes instead of sinking in.
  canDisplace(other, rising = false) {
    if (other?.type === 'snow') return false;
    return super.canDisplace(other, rising);
  }

  update(x, y, world) {
    if (this.chill > 0) this.chill--;
    else if (world.heat.get(x, y) >= Water.boilTemperature && world.random() < Water.boilChance) {
      world.heat.add(x, y, -Water.boilHeat);
      world.set(x, y, new Steam());
      return;
    }
    super.update(x, y, world);
  }
}

export class Plant extends Solid {
  static type = 'plant';
  static symbol = 'p';
  static color = '#22c55e';
  static density = 2;
  static acidResistance = 30;
  static conductivity = 0.05;
  static heatCapacity = 3;
  static flammable = true;
  static ignitionDelay = 2;
  static ignitionMode = 'focused';
  // Lower values make each burning plant cell disappear sooner.
  static burnRate = 18;
  static growthDirection = [0, 1];
  static waterRequired = 1;

  constructor(options = {}) {
    super();
    const {
      burnRate = this.constructor.burnRate,
      growthDirection = this.constructor.growthDirection,
      waterRequired = this.constructor.waterRequired,
    } = options;
    if (!Number.isInteger(burnRate) || burnRate <= 0) {
      throw new RangeError('Plant burnRate must be a positive integer');
    }
    if (!Array.isArray(growthDirection) || growthDirection.length !== 2
      || !growthDirection.every(Number.isInteger)
      || growthDirection.every((value) => value === 0)) {
      throw new RangeError('Plant growthDirection must be a non-zero integer pair');
    }
    if (!Number.isInteger(waterRequired) || waterRequired <= 0) {
      throw new RangeError('Plant waterRequired must be a positive integer');
    }
    this._burnRate = burnRate;
    this._growthDirection = [...growthDirection];
    this._waterRequired = waterRequired;
    this.growthWater = 0;
  }

  get burnRate() { return this._burnRate; }
  get growthDirection() { return this._growthDirection; }
  get waterRequired() { return this._waterRequired; }

  update(x, y, world) {
    const { width, height, cells } = world.grid;
    const component = this.findComponent(x, y, world);
    if (component.leader !== y * width + x) return;

    let storedWater = 0;
    for (const pixel of component.pixels) storedWater = Math.max(storedWater, pixel.growthWater);
    const waterCells = new Set();
    for (const i of component) {
      const cellX = i % width;
      if (i >= width && cells[i - width]?.type === 'water') waterCells.add(i - width);
      if (cellX + 1 < width && cells[i + 1]?.type === 'water') waterCells.add(i + 1);
      if (i + width < cells.length && cells[i + width]?.type === 'water') waterCells.add(i + width);
      if (cellX > 0 && cells[i - 1]?.type === 'water') waterCells.add(i - 1);
    }

    const growthWater = storedWater + waterCells.size;
    for (const pixel of component.pixels) pixel.growthWater = growthWater;
    if (growthWater < this.waterRequired) return;

    const [gx, gy] = this.growthDirection;
    const targets = [];
    for (const i of component) {
      const targetX = (i % width) + gx;
      const targetY = Math.floor(i / width) + gy;
      if (targetX < 0 || targetY < 0 || targetX >= width || targetY >= height) continue;
      const target = targetY * width + targetX;
      if (cells[target] === null) targets.push(target);
    }
    if (targets.length === 0) return;

    const target = targets[Math.floor(world.random() * targets.length)];
    const newPlant = new this.constructor({
      burnRate: this.burnRate,
      growthDirection: this.growthDirection,
      waterRequired: this.waterRequired,
    });
    let used = 0;
    for (const i of waterCells) {
      if (used++ >= this.waterRequired) break;
      cells[i] = null;
    }
    newPlant.growthWater = 0;
    cells[target] = newPlant;
    for (const pixel of component.pixels) pixel.growthWater = 0;
    world.plantStamp[target] = world.tick;
    world.plantComponentId[target] = world.plantComponentId[component.leader];
  }

  findComponent(x, y, world) {
    const { width, cells } = world.grid;
    const { plantStamp: stamp, plantComponentId: ids, plantComponentList: list, tick } = world;
    const start = y * width + x;
    if (stamp[start] === tick) return list[ids[start]];

    const id = list.length;
    const component = [];
    const pixels = [];
    let leader = start;
    const pending = [start];
    while (pending.length > 0) {
      const i = pending.pop();
      if (stamp[i] === tick || cells[i]?.type !== this.type) continue;
      stamp[i] = tick;
      ids[i] = id;
      component.push(i);
      pixels.push(cells[i]);
      if (i < leader) leader = i;
      const cellX = i % width;
      if (cellX > 0) pending.push(i - 1);
      if (cellX + 1 < width) pending.push(i + 1);
      if (i >= width) pending.push(i - width);
      if (i + width < cells.length) pending.push(i + width);
    }
    component.leader = leader;
    component.pixels = pixels;
    list.push(component);
    return component;
  }
}

export class Oil extends Liquid {
  static type = 'oil';
  static symbol = 'o';
  static color = '#a16207';
  static density = 0.5;
  static acidResistance = 60;
  static flammable = true;
  static ignitionDelay = 2;

  canDisplace(other, rising = false) {
    if (other?.type === 'fire' && !this.blastMotion) return false;
    return super.canDisplace(other, rising);
  }
}

export class Lava extends Liquid {
  static type = 'lava';
  static symbol = 'l';
  static color = '#f97316';
  static density = 4;
  static acidResistance = 300;
  static conductivity = 0.2;
  static heatCapacity = 4;

  canDisplace(other, rising = false) {
    if (other?.type === 'fire' && !this.blastMotion) return false;
    return super.canDisplace(other, rising);
  }

  update(x, y, world) {
    const { width, height, cells } = world.grid;
    const i = y * width + x;
    const up = y > 0 ? cells[i - width] : null;
    const right = x + 1 < width ? cells[i + 1] : null;
    const down = y + 1 < height ? cells[i + width] : null;
    const left = x > 0 ? cells[i - 1] : null;
    if (up?.type === 'water' || right?.type === 'water' || down?.type === 'water' || left?.type === 'water') {
      world.set(x, y, new Stone());
      return;
    }

    if (up?.flammable || right?.flammable || down?.flammable || left?.flammable) igniteNearbyFuel(null, x, y, world);
    super.update(x, y, world);
  }
}

export class Steam extends Gas {
  static type = 'steam';
  static symbol = 'v';
  static color = '#cbd5e1';
  static density = 0;
  static acidResistance = 20;
  static conductivity = 0.2;
  static heatCapacity = 1;
  static lifetime = 100;
}

const isC4Flame = (pixel) => pixel?.type === 'fire' && pixel.source === 'c4';

const C4_DETOURS = { [-1]: [[-1, -1], [1, -1], [-1, 0], [1, 0]], 1: [[1, -1], [-1, -1], [1, 0], [-1, 0]] };

export class Fire extends FireCategory {
  static type = 'fire';
  static symbol = 'f';
  static color = '#f97316';
  static density = 0;
  static acidResistance = 10;
  static conductivity = 0.2;
  static heatCapacity = 1;
  static lifetime = 50;

  constructor(lifetime, source = null) {
    super(lifetime);
    this.source = source;
    this.blastWave = null;
    this.blastDriftDirection = undefined;
  }

  canDisplace(other, rising = false) {
    if (other?.blastMotion) return false;
    if (this.source === 'c4' && other?.type === 'fire') return true;
    if (other?.flammable) return false;
    return super.canDisplace(other, rising);
  }

  tryC4Move(x, y, targetX, targetY, world) {
    if (isC4Flame(world.get(targetX, targetY))) return false;
    return world.tryMove(x, y, targetX, targetY);
  }

  updateAsGas(x, y, world) {
    if (this.source === 'c4') {
      const direction = this.blastDriftDirection || (world.random() < 0.5 ? -1 : 1);
      const { width, cells } = world.grid;
      const above = y - 1;
      for (let move = 0; move < 3 && above >= 0; move++) {
        const targetX = x + (move === 0 ? 0 : move === 1 ? direction : -direction);
        if (targetX < 0 || targetX >= width) continue;
        if (isC4Flame(cells[above * width + targetX])) continue;
        if (world.tryMove(x, y, targetX, above)) return;
      }

      for (let side = 0; side < 2; side++) {
        const driftX = side === 0 ? direction : -direction;
        for (let distance = 1; distance <= C4.flameSpreadDistance; distance++) {
          const targetX = x + driftX * distance;
          if (targetX < 0 || targetX >= width) break;
          const target = cells[y * width + targetX];
          if (target === null) {
            if (this.tryC4Move(x, y, targetX, y, world)) {
              this.blastDriftDirection = driftX;
              return;
            }
            break;
          }
          if (isC4Flame(target)) continue;
          if (target?.type === 'fire') {
            if (this.tryC4Move(x, y, targetX, y, world)) return;
            continue;
          }
          break;
        }
      }
      return;
    }

    super.update(x, y, world);
  }

  update(x, y, world) {
    if (this.source === 'c4') {
      this.age++;
      if (this.age >= this.lifetime) {
        world.set(x, y, null);
        return;
      }
    }

    if (this.blastWave) {
      const { dx, dy } = this.blastWave;
      if (this.tryC4Move(x, y, x + dx, y + dy, world)) {
        this.blastWave.steps--;
        if (this.blastWave.steps === 0) this.blastWave = null;
        return;
      }
      if (this.source === 'c4' && dy === -1) {
        const direction = this.blastDriftDirection ?? (world.random() < 0.5 ? -1 : 1);
        for (const [driftX, driftY] of C4_DETOURS[direction]) {
          if (!this.tryC4Move(x, y, x + driftX, y + driftY, world)) continue;
          this.blastDriftDirection = direction;
          this.blastWave.steps--;
          if (this.blastWave.steps === 0) this.blastWave = null;
          return;
        }
      }
      this.blastWave = null;
    }

    if (this.source !== 'c4') {
      for (const [dx, dy] of FUEL_NEIGHBORS) {
        const waterX = x + dx;
        const waterY = y + dy;
        const water = world.get(waterX, waterY);
        if (!water?.extinguishing) continue;

        if (water.chill === 0) world.set(waterX, waterY, new Steam());
        world.set(x, y, null);
        return;
      }
    }

    const shouldMove = igniteNearbyFuel(this.source, x, y, world);
    if (!shouldMove) return;

    this.updateAsGas(x, y, world);
  }
}

export function updateAcidContact(x, y, world) {
  for (const [dx, dy] of FUEL_NEIGHBORS) {
    const targetX = x + dx;
    const targetY = y + dy;
    const target = world.get(targetX, targetY);
    if (!target || target.type === 'acid' || !Number.isFinite(target.acidResistance)) continue;
    if (target.lastAcidTick === world.tick) continue;

    target.lastAcidTick = world.tick;
    target.acidProgress++;
    if (target.acidProgress >= target.acidResistance) world.set(targetX, targetY, null);
    return;
  }
}

export class Acid extends Liquid {
  static type = 'acid';
  static symbol = 'a';
  static color = '#84cc16';
  static density = 1.2;
  static acidResistance = Number.POSITIVE_INFINITY;

  update(x, y, world) {
    updateAcidContact(x, y, world);
    super.update(x, y, world);
  }
}

/** Every placeable material, keyed by type. New materials must be added here. */
export const MATERIALS = {
  stone: Stone,
  c4: C4,
  wood: Wood,
  metal: Metal,
  sand: Sand,
  snow: Snow,
  glass: Glass,
  water: Water,
  plant: Plant,
  oil: Oil,
  lava: Lava,
  steam: Steam,
  fire: Fire,
  acid: Acid,
};

export function createPixel(type, ...args) {
  const Material = MATERIALS[type];
  if (!Material) throw new Error(`Unknown material type: ${type}`);
  return new Material(...args);
}
