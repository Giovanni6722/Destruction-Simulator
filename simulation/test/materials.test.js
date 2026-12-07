import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MATERIALS, createPixel, Acid, C4, Fire, Glass, Lava, Metal, Oil, Plant, Sand, Snow, Stone, Steam, Water, Wood } from '../src/materials/index.js';
import { createRandom } from '../src/random.js';
import { worldFromRows, rowsFromWorld, stepN } from './helpers.js';

// --- Registry ---

test('every material has a unique type and symbol', () => {
  const list = Object.values(MATERIALS);
  assert.equal(new Set(list.map((M) => M.type)).size, list.length);
  assert.equal(new Set(list.map((M) => M.symbol)).size, list.length);
  for (const [key, M] of Object.entries(MATERIALS)) assert.equal(key, M.type);
});

test('createPixel builds materials by type and rejects unknown ones', () => {
  assert.ok(createPixel('sand') instanceof Sand);
  assert.ok(createPixel('stone') instanceof Stone);
  assert.ok(createPixel('c4') instanceof C4);
  assert.ok(createPixel('wood') instanceof Wood);
  assert.ok(createPixel('metal') instanceof Metal);
  assert.ok(createPixel('acid') instanceof Acid);
  assert.ok(createPixel('water') instanceof Water);
  assert.ok(createPixel('oil') instanceof Oil);
  assert.ok(createPixel('lava') instanceof Lava);
  assert.ok(createPixel('steam') instanceof Steam);
  assert.ok(createPixel('fire') instanceof Fire);
  assert.throws(() => createPixel('unobtainium'));
});

test('material pixels mostly use their base color with occasional variation', () => {
  const pixels = Array.from({ length: 100 }, () => createPixel('water'));
  const varied = pixels.filter((pixel) => pixel.color !== Water.color);

  assert.ok(varied.length > 0);
  assert.ok(varied.length < pixels.length / 2);
  for (const pixel of varied) assert.match(pixel.color, /^#[0-9a-f]{6}$/);
});

// --- Hand-computed grids ---

test('sand falls one cell per tick', () => {
  const world = worldFromRows(['.s.', '...', '...']);
  world.step();
  assert.deepEqual(rowsFromWorld(world), ['...', '.s.', '...']);
});

test('sand comes to rest on a stone floor', () => {
  const world = worldFromRows(['.s.', '...', '...', '###']);
  stepN(world, 10);
  assert.deepEqual(rowsFromWorld(world), ['...', '...', '.s.', '###']);
});

test('sand slides diagonally off a ledge', () => {
  const world = worldFromRows(['s..', '#..', '##.', '###']);
  stepN(world, 10);
  assert.deepEqual(rowsFromWorld(world), ['...', '#..', '##s', '###']);
});

test('a column of sand spreads into a row', () => {
  const world = worldFromRows(['..s..', '..s..', '..s..', '.....', '#####']);
  stepN(world, 20);
  assert.deepEqual(rowsFromWorld(world), ['.....', '.....', '.....', '.sss.', '#####']);
});

test('sand cannot fall through stone', () => {
  const world = worldFromRows(['s', '#', '.']);
  stepN(world, 5);
  assert.deepEqual(rowsFromWorld(world), ['s', '#', '.']);
});

test('water falls and spreads across a floor', () => {
  const world = worldFromRows(['..w..', '..w..', '..w..', '.....', '#####']);
  stepN(world, 30);
  assert.deepEqual(rowsFromWorld(world), ['.....', '.....', '.....', '.www.', '#####']);
});

test('acid dissolves wood faster than stone', () => {
  const woodWorld = worldFromRows(['ad']);
  const wood = woodWorld.get(1, 0);
  stepN(woodWorld, Wood.acidResistance - 1);
  assert.equal(woodWorld.grid.cells.includes(wood), true);
  woodWorld.step();
  assert.equal(woodWorld.grid.cells.includes(wood), false);

  const stoneWorld = worldFromRows(['a#']);
  const stone = stoneWorld.get(1, 0);
  stepN(stoneWorld, Wood.acidResistance);
  assert.equal(stoneWorld.grid.cells.includes(stone), true);
  stepN(stoneWorld, Stone.acidResistance - Wood.acidResistance);
  assert.equal(stoneWorld.grid.cells.includes(stone), false);
});

test('acid cannot dissolve glass', () => {
  const world = worldFromRows(['ag']);
  const glass = world.get(1, 0);
  assert.equal(glass.acidResistance, Number.POSITIVE_INFINITY);
  stepN(world, 400);
  assert.equal(world.get(1, 0), glass);
});

test('acid does not rust metal, and rusty metal has lower acid resistance', () => {
  const world = worldFromRows(['am']);
  const metal = world.get(1, 0);
  stepN(world, Metal.rustThreshold * 3);
  assert.equal(metal.rustTicks, 0);
  assert.equal(metal.acidProgress, 0);
  assert.equal(world.grid.cells.includes(metal), true);

  metal.rustTicks = Metal.rustThreshold;
  const firstRustStageResistance = metal.acidResistance;
  metal.rustTicks = Metal.rustThreshold * 2;
  const secondRustStageResistance = metal.acidResistance;
  metal.rustTicks = Metal.rustThreshold * 3;
  metal.acidProgress = 0;
  const fullyRustyResistance = metal.acidResistance;
  assert.ok(firstRustStageResistance > secondRustStageResistance);
  assert.ok(secondRustStageResistance > fullyRustyResistance);
  stepN(world, fullyRustyResistance - 1);
  assert.equal(world.grid.cells.includes(metal), true);
  world.step();
  assert.equal(world.grid.cells.includes(metal), false);
});

test('lava flows like a liquid', () => {
  const world = worldFromRows(['l', '.', '#']);
  world.step();
  assert.equal(world.get(0, 0), null);
  assert.ok(world.get(0, 1) instanceof Lava);
});

test('water turns touching lava into stone', () => {
  const world = worldFromRows(['l', 'w', '#']);
  world.step();
  assert.ok(world.get(0, 0) instanceof Stone);
  assert.equal(world.get(0, 1)?.type, 'water');
});

test('oil floats on water', () => {
  const world = worldFromRows(['w', 'o', '#']);
  world.step();
  assert.equal(world.get(0, 0)?.type, 'oil');
  assert.equal(world.get(0, 1)?.type, 'water');
  assert.ok(Oil.density < Water.density);
});

test('sand displaces water', () => {
  const world = worldFromRows(['s', 'w']);
  world.step();
  assert.deepEqual(rowsFromWorld(world), ['w', 's']);
});

test('plant consumes the water that causes it to grow', () => {
  const world = worldFromRows(['#####', '#.#.#', '#.#.#', '#pw##', '#####']);
  world.set(1, 3, createPixel('plant', { growthDirection: [0, -1] }));
  world.random = () => 0;
  world.step();
  assert.equal(world.get(1, 2)?.type, 'plant');
  assert.equal(world.get(2, 3), null);
  assert.equal(new Plant().flammable, true);
});

test('plant is solid, so sand rests on it instead of sinking through', () => {
  const world = worldFromRows(['.s.', 'ppp', '###']);
  world.set(1, 1, createPixel('plant', { growthDirection: [0, -1] }));
  stepN(world, 5);
  assert.equal(new Plant().isStatic, true);
  assert.equal(world.get(1, 1)?.type, 'plant');
  assert.equal(world.get(1, 0)?.type, 'sand');
});

test('steam rises', () => {
  const world = worldFromRows(['...', '.v.', '...']);
  world.step();
  assert.deepEqual(rowsFromWorld(world), ['.v.', '...', '...']);
});

test('steam bubbles up through water', () => {
  const world = worldFromRows(['w', 'v']);
  world.step();
  assert.deepEqual(rowsFromWorld(world), ['v', 'w']);
});

test('steam escapes from under a column of water', () => {
  const world = worldFromRows(['.', 'w', 'w', 'v']);
  stepN(world, 10);
  assert.deepEqual(rowsFromWorld(world), ['v', '.', 'w', 'w']);
});

test('steam cannot rise through stone', () => {
  const world = worldFromRows(['.', '#', 'v']);
  stepN(world, 5);
  assert.deepEqual(rowsFromWorld(world), ['.', '#', 'v']);
});

test('water displaced by rising steam still updates that tick', () => {
  const world = worldFromRows(['w', 'v']);
  const water = world.get(0, 0);
  world.step();
  assert.equal(water.lastUpdatedTick, world.tick);
});

test('fire rises', () => {
  const world = worldFromRows(['...', '.f.', '...']);
  world.step();
  assert.deepEqual(rowsFromWorld(world), ['.f.', '...', '...']);
});

test('fire turns water into steam and is extinguished', () => {
  const world = worldFromRows(['f', 'w', '#']);
  world.step();
  assert.deepEqual(rowsFromWorld(world), ['.', 'v', '#']);
  assert.ok(world.get(0, 1) instanceof Steam);
});

test('fire stays beside a plant until it ignites it downward', () => {
  const world = worldFromRows(['###', '#f#', '#p#', '###']);
  stepN(world, Plant.ignitionDelay);
  assert.ok(world.get(1, 2) instanceof Fire);
});

test('lava ignites adjacent flammable materials', () => {
  const world = worldFromRows(['###', '#l#', '#p#', '###']);
  stepN(world, Plant.ignitionDelay);
  assert.ok(world.get(1, 2) instanceof Fire);
});

test('a fire heats only one adjacent plant at a time', () => {
  const world = worldFromRows(['#####', '#p#p#', '#pfp#', '#####']);
  world.random = () => 0;
  world.step();
  assert.equal(world.get(3, 2).ignitionTicks, 1);
  assert.equal(world.get(1, 2).ignitionTicks, 0);
});

test('oil burns after accumulating its configured fire-contact time', () => {
  const world = worldFromRows(['####', '#of#', '####']);
  world.random = () => 0.99;
  stepN(world, Oil.ignitionDelay - 1);
  assert.ok(world.get(1, 1) instanceof Oil);
  stepN(world, 1);
  assert.ok(world.get(1, 1) instanceof Fire);
  assert.equal(new Oil().flammable, true);
});

test('gaps in fire contact do not erase oil ignition progress', () => {
  const world = worldFromRows(['####', '#of#', '####']);
  world.step();
  assert.ok(world.get(1, 1) instanceof Oil);

  world.set(2, 1, new Stone());
  world.step();
  assert.ok(world.get(1, 1) instanceof Oil);

  world.set(2, 1, new Fire());
  world.step();
  assert.ok(world.get(1, 1) instanceof Fire);
});

test('fire detonates C4, destroys nearby cells, and chains to nearby C4', () => {
  const world = worldFromRows(Array(5).fill('...................'));
  world.set(2, 3, new Fire());
  world.set(3, 3, new C4());
  world.set(6, 3, new C4());
  world.set(17, 3, new Stone());

  world.step();

  assert.equal(world.get(3, 3)?.type, 'fire');
  assert.equal(world.get(6, 3)?.type, 'fire');
  assert.equal(world.get(9, 3)?.type, 'fire');
  assert.ok(world.get(17, 3) instanceof Stone);
  assert.equal(C4.ignitionDelay, 1);
  assert.equal(new C4().isStatic, true);
});

test('all touching C4 detonates even when the connected charge exceeds the blast radius', () => {
  const world = worldFromRows(Array(41).fill('.'.repeat(41)));
  for (let x = 1; x < 40; x++) world.set(x, 20, new C4());
  world.set(0, 20, new Fire());

  world.step();

  assert.equal(world.get(1, 20)?.source, 'c4');
  assert.equal(world.get(39, 20)?.source, 'c4');
});

test('fully heated metal can detonate C4', () => {
  const world = worldFromRows(['mC']);
  world.get(0, 0).heat(Metal.maxHeatLevel);

  world.step();

  assert.equal(world.get(1, 0)?.type, 'fire');
  assert.equal(world.get(1, 0)?.source, 'c4');
});

test('C4 blast flames rise above the initial blast', () => {
  const world = worldFromRows(Array(31).fill('.'.repeat(31)));
  const flame = new Fire(Fire.lifetime, 'c4');
  flame.blastWave = { dx: 0, dy: -1, steps: C4.flameRiseSteps };
  world.set(15, 20, flame);

  world.step();

  assert.equal(world.get(15, 19), flame);
});

test('C4 flames move around obstructions without shortening their normal lifetime', () => {
  const escapingWorld = worldFromRows(Array(9).fill('.........'));
  escapingWorld.random = () => 0.99;
  const escapingFlame = new Fire(Fire.lifetime, 'c4');
  escapingFlame.blastWave = { dx: 0, dy: -1, steps: C4.flameRiseSteps };
  escapingWorld.set(5, 5, escapingFlame);
  escapingWorld.set(5, 4, new Stone());
  escapingWorld.set(6, 4, new Stone());

  escapingWorld.step();

  assert.equal(escapingWorld.get(4, 4), escapingFlame);
  assert.equal(escapingFlame.blastWave.steps, C4.flameRiseSteps - 1);

  escapingWorld.step();

  assert.equal(escapingWorld.get(4, 3), escapingFlame);
  escapingFlame.blastWave = null;
  escapingWorld.set(4, 2, new Stone());
  escapingWorld.set(5, 2, new Stone());

  escapingWorld.step();

  assert.equal(escapingWorld.get(3, 2), escapingFlame);

  const trappedWorld = worldFromRows(Array(9).fill('.........'));
  const trappedFlame = new Fire(Fire.lifetime, 'c4');
  trappedFlame.blastWave = { dx: 0, dy: -1, steps: C4.flameRiseSteps };
  trappedWorld.set(4, 4, trappedFlame);
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      if (dx !== 0 || dy !== 0) trappedWorld.set(4 + dx, 4 + dy, new Stone());
    }
  }

  trappedWorld.step();

  assert.equal(trappedWorld.get(4, 4), trappedFlame);
  assert.equal(trappedFlame.age, 1);
});

test('C4 plume spreads past a ceiling edge without shortening its lifetime', () => {
  const world = worldFromRows(Array(35).fill('.'.repeat(35)));
  world.random = () => 0.99;
  for (let x = 5; x < 30; x++) world.set(x, 10, new Stone());
  world.set(15, 17, new C4());
  world.set(14, 17, new Fire());

  world.step();

  const initialFlames = world.grid.cells.filter((pixel) => pixel?.source === 'c4');
  const initialXs = initialFlames.map((pixel) => world.grid.cells.indexOf(pixel) % world.width);
  const minX = Math.min(...initialXs);
  const maxX = Math.max(...initialXs);
  stepN(world, 8);

  const flames = world.grid.cells
    .map((pixel, index) => pixel?.source === 'c4' ? { x: index % world.width, pixel } : null)
    .filter((flame) => flame !== null);
  assert.equal(flames.length, initialFlames.length);
  assert.ok(flames.some(({ x }) => x < minX || x > maxX));

  stepN(world, Fire.lifetime - 9);
  assert.equal(world.grid.cells.filter((pixel) => pixel?.source === 'c4').length, initialFlames.length);

  world.step();
  assert.equal(world.grid.cells.filter((pixel) => pixel?.source === 'c4').length, 0);
});

test('C4 blast edge varies by direction instead of forming a perfect circle', () => {
  const world = worldFromRows(Array(31).fill('.'.repeat(31)));
  world.set(15, 15, new C4());
  world.set(14, 15, new Fire());
  world.set(10, 15, new Stone());
  world.set(20, 15, new Stone());

  world.step();

  assert.equal(world.get(10, 15)?.type, 'fire');
  assert.ok(world.get(20, 15) instanceof Stone);
});

test('larger connected C4 charges extend the blast and throw edge liquids and powders', () => {
  const world = worldFromRows(Array(25).fill('.'.repeat(25)));
  for (const [x, y] of [[9, 9], [10, 10], [11, 11], [12, 12]]) world.set(x, y, new C4());
  world.set(13, 12, new Fire());
  world.set(10, 14, new Stone());
  world.set(10, 21, new Stone());
  const sand = new Sand();
  const water = new Water();
  const oil = new Oil();
  world.set(15, 10, sand);
  world.set(5, 10, water);
  world.set(5, 11, oil);
  world.random = () => 0.99;

  world.step();

  assert.equal(world.get(10, 14)?.type, 'fire');
  assert.ok(world.get(10, 21) instanceof Stone);
  assert.equal(world.get(15, 10), sand);
  assert.equal(world.get(5, 10), water);
  assert.equal(world.get(5, 11), oil);
  assert.equal(sand.blastMotion.steps, C4.throwDistance);
  assert.equal(water.blastMotion.steps, C4.throwDistance);
  assert.equal(oil.blastMotion.steps, C4.throwDistance);
  assert.equal(C4.blastRadius, 5);

  stepN(world, 2);

  const positionOf = (pixel) => {
    const index = world.grid.cells.indexOf(pixel);
    return { x: index % world.width, y: Math.floor(index / world.width) };
  };
  assert.ok(positionOf(sand).x > 15);
  assert.ok(positionOf(water).x < 5);
  assert.ok(positionOf(oil).x < 5);
});

test('C4 throws powder from deeper inside the blast', () => {
  const world = worldFromRows(Array(31).fill('.'.repeat(31)));
  const charge = new C4();
  const sand = new Sand();
  world.set(15, 15, charge);
  world.set(16, 15, sand);
  charge.detonate(world, 15, 15);

  assert.equal(world.get(16, 15), sand);
  assert.equal(sand.blastMotion.steps, C4.throwDistance);
});

test('long strip C4 blasts follow the strip without filling the whole screen', () => {
  const world = worldFromRows(Array(100).fill('.'.repeat(130)));
  for (let x = 15; x < 115; x++) {
    world.set(x, 50, new C4());
    world.set(x, 51, new Stone());
  }
  world.set(14, 50, new Fire());
  world.set(0, 50, new Stone());
  world.set(64, 10, new Stone());

  world.step();

  const destroyedStones = Array.from({ length: 100 }, (_, index) => world.get(index + 15, 51))
    .filter((pixel) => pixel?.type === 'fire').length;
  assert.ok(destroyedStones > 80);
  assert.ok(world.get(0, 50) instanceof Stone);
  assert.ok(world.get(64, 10) instanceof Stone);
});

test('L-shaped C4 blast follows both arms instead of its centroid', () => {
  const world = worldFromRows(Array(100).fill('.'.repeat(100)));
  for (let i = 20; i < 60; i++) {
    world.set(i, 20, new C4());
    world.set(20, i, new C4());
  }
  world.set(19, 20, new Fire());
  world.set(56, 24, new Stone());
  world.set(56, 44, new Stone());
  world.set(85, 85, new Stone());

  world.step();

  assert.equal(world.get(56, 24)?.type, 'fire');
  assert.ok(world.get(56, 44) instanceof Stone);
  assert.ok(world.get(85, 85) instanceof Stone);
});

test('ring-shaped C4 blast follows the ring and leaves its center intact', () => {
  const world = worldFromRows(Array(100).fill('.'.repeat(100)));
  for (let i = 20; i <= 80; i++) {
    world.set(i, 20, new C4());
    world.set(i, 80, new C4());
    world.set(20, i, new C4());
    world.set(80, i, new C4());
  }
  world.set(19, 20, new Fire());
  world.set(50, 24, new Stone());
  world.set(50, 50, new Stone());
  world.set(50, 0, new Stone());

  world.step();

  assert.equal(world.get(50, 24)?.type, 'fire');
  assert.ok(world.get(50, 50) instanceof Stone);
  assert.ok(world.get(50, 0) instanceof Stone);
});

test('oil has a deterministic ignition delay', () => {
  assert.equal(Oil.ignitionDelay, 2);
  assert.equal(new Oil().flammable, true);
});

test('wood is solid and burns slower than plant and oil', () => {
  const wood = new Wood();
  assert.equal(wood.isStatic, true);
  assert.equal(wood.flammable, true);
  assert.ok(Wood.ignitionDelay > Plant.ignitionDelay);
  assert.ok(Wood.ignitionDelay > Oil.ignitionDelay);
  assert.ok(Wood.burnRate > Plant.burnRate);
  assert.ok(Wood.burnRate > Fire.lifetime);
  assert.ok(Wood.flameBursts >= 2);
  assert.ok(Wood.flameChance > 0.35);
  assert.ok(Wood.flameBurstInterval >= 4);
});

test('fire spreads downward through wood from the top', () => {
  const world = worldFromRows(['###', '#f#', '#d#', '#d#', '###']);
  world.random = () => 0;
  stepN(world, Wood.ignitionDelay);
  assert.ok(world.get(1, 2) instanceof Fire);
});

test('burning wood produces additional short-lived fire', () => {
  const world = worldFromRows(['.....', '#fd.#', '.....']);
  world.random = () => 0;
  world.step();

  const flames = [];
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      if (world.get(x, y) instanceof Fire) flames.push(world.get(x, y));
    }
  }
  assert.ok(flames.some((flame) => flame.lifetime === Wood.flameLifetime));

  const emitted = flames.find((flame) => flame.source === 'wood');
  assert.ok(emitted);
  const emittedPosition = [];
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      if (world.get(x, y) === emitted) emittedPosition.push([x, y]);
    }
  }
  assert.equal(emittedPosition.length, 1);
  world.step();
  assert.ok([...Array(world.width)].some((_, x) =>
    [...Array(world.height)].some((_, y) => world.get(x, y) instanceof Fire)
  ));
});

test('metal is solid and progresses through heat stages near fire', () => {
  const metal = new Metal();
  assert.equal(metal.isStatic, true);
  assert.equal(metal.heatLevel, 0);
  assert.match(metal.color, /^#[0-9a-f]{6}$/);

  metal.heat();
  assert.equal(metal.heatLevel, 1);
  assert.equal(metal.color, '#c97a45');
  metal.heat();
  assert.equal(metal.heatLevel, 2);
  assert.equal(metal.color, '#ef5a32');
  metal.heat();
  assert.equal(metal.heatLevel, 3);
  assert.equal(metal.color, '#ff1a1a');
});

test('fire heats metal and heat spreads to adjacent metal', () => {
  const world = worldFromRows(['f', 'm', 'm']);
  stepN(world, Metal.directHeatTicks);
  assert.equal(world.get(0, 1).heatLevel, 1);

  stepN(world, Metal.spreadHeatTicks);
  assert.equal(world.get(0, 2).heatLevel, 1);
});

test('lava heats metal and heat spreads to adjacent metal', () => {
  const world = worldFromRows(['l', 'm', 'm']);
  stepN(world, Metal.directHeatTicks);
  assert.equal(world.get(0, 1).heatLevel, 1);

  stepN(world, Metal.spreadHeatTicks);
  assert.equal(world.get(0, 2).heatLevel, 1);
});

test('metal cools naturally when it is no longer heated', () => {
  const metal = new Metal();
  metal.heat(Metal.maxHeatLevel);
  const world = worldFromRows(['m']);
  const worldMetal = world.get(0, 0);
  worldMetal.heat(Metal.maxHeatLevel);

  stepN(world, Metal.naturalCoolTicks);
  assert.equal(worldMetal.heatLevel, 2);

  stepN(world, Metal.naturalCoolTicks);
  assert.equal(worldMetal.heatLevel, 1);

  stepN(world, Metal.naturalCoolTicks);
  assert.equal(worldMetal.heatLevel, 0);
});

test('metal block stops reheating after its fire source is removed', () => {
  const world = worldFromRows(['f', 'm']);
  stepN(world, 40);
  assert.equal(world.get(0, 1).heatLevel, 3);

  world.set(0, 0, null);
  stepN(world, Metal.naturalCoolTicks * 6);
  assert.equal(world.get(0, 1).heatLevel, 0);
});

test('holding fire against metal prevents natural cooling waves', () => {
  const world = worldFromRows([
    'm',
    'f',
  ]);
  stepN(world, 40);
  const metal = world.get(0, 0);
  assert.equal(metal.heatLevel, 3);

  for (let i = 0; i < Metal.naturalCoolTicks * 3; i++) {
    if (world.get(0, 1)?.type !== 'fire') world.set(0, 1, new Fire());
    world.step();
  }
  assert.equal(metal.heatLevel, 3);
  assert.equal(metal.coolTicks, 0);
});

test('sustained fire can heat an entire larger metal block', () => {
  const world = worldFromRows([
    'mmm',
    'mmm',
    'fff',
  ]);

  for (let i = 0; i < 30; i++) {
    for (let x = 0; x < world.width; x++) {
      if (world.get(x, 2)?.type !== 'fire') world.set(x, 2, new Fire());
    }
    world.step();
  }

  for (let y = 0; y < 2; y++) {
    for (let x = 0; x < world.width; x++) {
      assert.ok(world.get(x, y).heatLevel > 0);
    }
  }
});

test('metal object cools from its outside inward', () => {
  const world = worldFromRows([
    'mmm',
    'mmm',
    'mmm',
  ]);
  for (let y = 0; y < 3; y++) {
    for (let x = 0; x < 3; x++) {
      world.get(x, y).heat(Metal.maxHeatLevel);
    }
  }

  stepN(world, Metal.naturalCoolTicks * 4);
  const outside = world.get(0, 0);
  const center = world.get(1, 1);
  assert.ok(outside.heatLevel < center.heatLevel);
});

test('maximum-temperature metal ignites adjacent flammable material', () => {
  const world = worldFromRows(['m', 'o', '#']);
  const metal = world.get(0, 0);
  metal.heat(Metal.maxHeatLevel);
  stepN(world, Oil.ignitionDelay);
  assert.ok(world.get(0, 1) instanceof Fire);
});

test('hot metal boils adjacent water into steam', () => {
  const world = worldFromRows(['m', 'w']);
  world.random = () => 0;
  const metal = world.get(0, 0);
  metal.heat(Metal.maxHeatLevel);

  stepN(world, Metal.boilTicks);
  assert.ok(world.get(0, 1) instanceof Steam);
  assert.equal(metal.heatLevel, 3);
});

test('metal heating beats water cooling while fire is applied', () => {
  const world = worldFromRows(['f', 'm', 'w']);
  world.random = () => 0;
  stepN(world, 16);

  assert.equal(world.get(0, 1).heatLevel, 3);
  assert.ok(world.get(0, 2) instanceof Steam);
});

test('water in a metal container can boil under sustained external fire', () => {
  const world = worldFromRows([
    'ffffff',
    'mmmmm',
    'mwwwm',
    'mwwwm',
  ]);
  world.random = () => 0;

  for (let i = 0; i < 30; i++) {
    for (let x = 0; x < world.width; x++) {
      if (world.get(x, 0)?.type !== 'fire') world.set(x, 0, new Fire());
    }
    world.step();
  }

  assert.ok([...Array(world.width)].some((_, x) =>
    [...Array(world.height)].some((_, y) => world.get(x, y) instanceof Steam)
  ));
});

test('water cools metal and prolonged contact creates rust stages', () => {
  const world = worldFromRows(['m', 'w', '#']);
  const metal = world.get(0, 0);
  stepN(world, Metal.waterCoolTicks);
  assert.equal(metal.heatLevel, 0);
  assert.equal(metal.rustTicks, Metal.waterCoolTicks);

  stepN(world, Metal.rustThreshold - Metal.waterCoolTicks);
  assert.equal(metal.rustTicks, Metal.rustThreshold);
  assert.equal(metal.color, '#ad7a52');

  stepN(world, Metal.rustThreshold);
  assert.equal(metal.color, '#955a32');

  stepN(world, Metal.rustThreshold);
  assert.equal(metal.color, '#7a3f20');
});

test('rusted metal can still be heated by fire and adjacent metal', () => {
  const world = worldFromRows([
    'fm',
  ]);
  const rusted = world.get(1, 0);
  rusted.rustTicks = Metal.rustThreshold * 3;

  for (let i = 0; i < 300; i++) {
    if (world.get(0, 0)?.type !== 'fire') world.set(0, 0, new Fire());
    world.step();
  }
  assert.equal(rusted.heatLevel, Metal.maxHeatLevel);
  assert.equal(rusted.color, '#ff1a1a');
});

// --- Glass ---

/** Steps the world while keeping a fire burning at each given cell. */
function stepWithFire(world, n, cells) {
  for (let i = 0; i < n; i++) {
    for (const [x, y] of cells) if (world.get(x, y)?.type !== 'fire') world.set(x, y, new Fire());
    world.step();
  }
}

test('sand held against fire melts into molten glass', () => {
  const world = worldFromRows(['.', 's', '#']);
  stepWithFire(world, Sand.meltTicks - 1, [[0, 0]]);
  assert.equal(world.get(0, 1).type, 'sand');
  stepWithFire(world, 1, [[0, 0]]);
  const glass = world.get(0, 1);
  assert.ok(glass instanceof Glass);
  assert.ok(glass.isMolten);
});

test('fully heated metal also melts sand into glass', () => {
  const world = worldFromRows(['s', 'm', '#']);
  for (let i = 0; i < Sand.meltTicks; i++) {
    world.get(0, 1).heatLevel = Metal.maxHeatLevel;
    world.step();
  }
  assert.equal(world.get(0, 0).type, 'glass');
});

test('cold glass is a solid that does not fall', () => {
  const world = worldFromRows(['g', '.', '.']);
  stepN(world, 20);
  assert.deepEqual(rowsFromWorld(world), ['g', '.', '.']);
  assert.equal(createPixel('glass').isMolten, false);
});

test('unsupported molten glass falls at full speed instead of cooling in midair', () => {
  const world = worldFromRows(Array(11).fill('.'));
  const glass = new Glass(Glass.maxTemperature);
  world.set(0, 0, glass);
  stepN(world, 10);
  assert.equal(world.get(0, 10), glass);
  assert.ok(glass.isMolten);
});

test('molten glass spreads much more slowly than water', () => {
  /** Height of the pile 10 ticks after pouring a 5-tall column onto a floor. */
  const heightAfterPouring = (makePixel) => {
    const world = worldFromRows([...Array(5).fill('...............'), '###############']);
    for (let y = 0; y < 5; y++) world.set(7, y, makePixel());
    stepN(world, 10);
    return rowsFromWorld(world).slice(0, 5).filter((row) => row !== '...............').length;
  };
  assert.equal(heightAfterPouring(() => new Water()), 1);
  assert.ok(heightAfterPouring(() => new Glass(Glass.maxTemperature)) > 1);
});

/** Steps until every glass cell is solid, or gives up after `limit` ticks. Returns the ticks taken. */
function stepUntilSet(world, limit) {
  for (let ticks = 0; ticks < limit; ticks++) {
    if (!world.grid.cells.some((pixel) => pixel?.type === 'glass' && pixel.isMolten)) return ticks;
    world.step();
  }
  return limit;
}

test('molten glass levels out in a mold and then sets as a clear solid', () => {
  const world = worldFromRows(['#.....#', '#.....#', '#.....#', '#######']);
  for (let y = 0; y < 3; y++) world.set(3, y, new Glass(Glass.maxTemperature));
  assert.ok(stepUntilSet(world, 2000) < 2000);
  const rows = rowsFromWorld(world);
  // The 3-tall column has spread into a single layer along the floor of the mold...
  assert.deepEqual(rows.slice(0, 2), ['#.....#', '#.....#']);
  assert.equal([...rows[2]].filter((ch) => ch === 'g').length, 3);

  // ...and cooled into solid glass that no longer moves.
  stepN(world, 50);
  assert.deepEqual(rowsFromWorld(world), rows);
});

test('molten glass stays workable for a while before it sets', () => {
  const world = worldFromRows(['.........', '.........', '.........', '.........', '#########']);
  for (let x = 3; x < 6; x++) for (let y = 1; y < 4; y++) world.set(x, y, new Glass(Glass.maxTemperature));
  assert.ok(stepUntilSet(world, 2000) > 100);
});

test('cooled glass softens again when reheated and sags', () => {
  const world = worldFromRows(['.', 'g', '.', '.', '#']);
  const glass = world.get(0, 1);
  let ticks = 0;
  while (!glass.isMolten && ticks < 500) { stepWithFire(world, 1, [[0, 0]]); ticks++; }
  assert.ok(ticks > 1 && ticks < 500, `took ${ticks} ticks`);
  stepWithFire(world, 5, [[0, 0]]);
  assert.equal(world.get(0, 3), glass);
});

test('heat spreads through a glass block so every layer melts, not just the one touching the heat', () => {
  // A 4x4 block of cold glass in an open-topped metal cup kept at full heat.
  const world = worldFromRows([
    '..........',
    '.m......m.',
    '.m.gggg.m.',
    '.m.gggg.m.',
    '.m.gggg.m.',
    '.m.gggg.m.',
    '.mmmmmmmm.',
  ]);
  const glass = world.grid.cells.filter((pixel) => pixel?.type === 'glass');
  for (let i = 0; i < 400; i++) {
    for (const pixel of world.grid.cells) if (pixel?.type === 'metal') pixel.heatLevel = Metal.maxHeatLevel;
    world.step();
  }
  assert.ok(glass.every((pixel) => pixel.isMolten));
});

/** A metal box (with or without a lid) whose walls are kept at full heat. Returns the world and its center. */
function heatedMetalBox(lid, ticks) {
  const rows = ['............'];
  rows.push(lid ? '.mmmmmmmmmm.' : '.m........m.');
  for (let i = 0; i < 7; i++) rows.push('.m........m.');
  rows.push('.mmmmmmmmmm.', '............');
  const world = worldFromRows(rows);
  for (let i = 0; i < ticks; i++) {
    for (const pixel of world.grid.cells) if (pixel?.type === 'metal') pixel.heatLevel = Metal.maxHeatLevel;
    world.step();
  }
  return { world, center: [6, 5] };
}

test('a sealed hot metal container heats the air inside like an oven', () => {
  const sealed = heatedMetalBox(true, 300);
  const open = heatedMetalBox(false, 300);
  const sealedHeat = sealed.world.heat.get(...sealed.center);
  const openHeat = open.world.heat.get(...open.center);
  assert.ok(sealedHeat > Sand.meltTemperature, `sealed ${sealedHeat}`);
  assert.ok(openHeat < sealedHeat / 3, `open ${openHeat}, sealed ${sealedHeat}`);
  assert.ok(sealed.world.heat.isOpen(0, 0));
  assert.ok(!sealed.world.heat.isOpen(...sealed.center));
});

test('air near fire is warm, and the warmth fades with distance', () => {
  // Fire rises, so measure below a fire kept burning near the top.
  const world = worldFromRows(Array(12).fill('.........'));
  stepWithFire(world, 100, [[4, 0]]);
  const near = world.heat.get(4, 2);
  const far = world.heat.get(4, 7);
  assert.ok(near > 50, `near ${near}`);
  assert.ok(far < near / 2, `near ${near}, far ${far}`);
});

test('sand inside a hot oven melts into glass without touching fire', () => {
  const rows = ['............', '.mmmmmmmmmm.'];
  for (let i = 0; i < 6; i++) rows.push('.m........m.');
  rows.push('.m...ss...m.', '.mmmmmmmmmm.');
  const world = worldFromRows(rows);
  for (let i = 0; i < 400; i++) {
    for (const pixel of world.grid.cells) if (pixel?.type === 'metal') pixel.heatLevel = Metal.maxHeatLevel;
    world.step();
  }
  const counts = world.grid.countByType();
  assert.equal(counts.sand, undefined);
  assert.equal(counts.glass, 2);
});

test('particles carry their temperature with them when they move', () => {
  const world = worldFromRows(['s', '.', '.', '#']);
  world.heat.set(0, 0, 90);
  world.step();
  assert.ok(world.heat.get(0, 1) > 50);
  assert.ok(world.heat.get(0, 0) < 50);
});

test('water quenches molten glass faster than air', () => {
  const inAir = new Glass(Glass.maxTemperature);
  const quenched = new Glass(Glass.maxTemperature);
  const airWorld = worldFromRows(['#.#', '###']);
  airWorld.set(1, 0, inAir);
  const waterWorld = worldFromRows(['www', 'w.w', 'www', '###']);
  waterWorld.set(1, 1, quenched);
  stepN(airWorld, 60);
  stepN(waterWorld, 60);
  assert.ok(quenched.temperature < inAir.temperature * 0.75, `water ${quenched.temperature}, air ${inAir.temperature}`);
});

test('hot water boils into steam', () => {
  const world = worldFromRows(['w']);
  let boiled = false;
  for (let i = 0; i < 200 && !boiled; i++) {
    world.heat.set(0, 0, Water.boilTemperature + 50);
    world.step();
    boiled = world.get(0, 0)?.type === 'steam';
  }
  assert.ok(boiled);
});

test('glass temperature must be a non-negative number', () => {
  assert.throws(() => new Glass(-1), RangeError);
  assert.throws(() => new Glass(NaN), RangeError);
});

// --- Snow ---

test('cold snow falls and piles like a powder', () => {
  const world = worldFromRows(['.n.', '...', '...', '###']);
  world.set(1, 1, createPixel('snow'));
  stepN(world, 10);
  assert.equal(world.grid.countByType().snow, 2);
  assert.equal(world.get(1, 2)?.type, 'snow');
});

test('snow floats on water', () => {
  const world = worldFromRows(['n', 'w', '#']);
  stepN(world, 10);
  assert.deepEqual(rowsFromWorld(world), ['n', 'w', '#']);
});

test('water runs off snow instead of sinking into it', () => {
  const world = worldFromRows(['..w..', '.....', '..n..', '.nnn.', '#####']);
  stepN(world, 20);
  const rows = rowsFromWorld(world);
  // The mound keeps its shape, and the water has slid down its side to the floor.
  assert.equal(rows[2], '..n..');
  assert.equal(rows[3].slice(1, 4), 'nnn');
  assert.ok(rows[3][0] === 'w' || rows[3][4] === 'w', rows.join('\n'));
});

test('snow melts into water after a short while on anything hot', () => {
  const metal = worldFromRows(['n', 'm']);
  for (let i = 0; i < Snow.meltTicks - 1; i++) {
    metal.get(0, 1).heatLevel = 1;
    metal.step();
  }
  assert.equal(metal.get(0, 0)?.type, 'snow');
  metal.step();
  assert.equal(metal.get(0, 0)?.type, 'water');

  const glass = worldFromRows(['n', '.']);
  glass.set(0, 1, new Glass(Glass.maxTemperature));
  stepN(glass, Snow.meltTicks);
  assert.equal(glass.get(0, 0)?.type, 'water');
});

test('snow melts in warm air, using up some of the heat', () => {
  const world = worldFromRows(['n', '#']);
  for (let i = 0; i < Snow.meltTicks; i++) {
    world.heat.set(0, 0, Snow.meltTemperature + 50);
    world.step();
  }
  assert.equal(world.get(0, 0)?.type, 'water');
  assert.ok(world.heat.get(0, 0) < Snow.meltTemperature + 50 - Snow.meltHeat + 1);
});

test('fire held on snow melts it into water instead of boiling it into steam', () => {
  const world = worldFromRows(['.....', '.....', 'nnnnn', '#####']);
  for (let i = 0; i < 40; i++) {
    for (let x = 0; x < 5; x++) for (let y = 0; y < 2; y++) if (world.isEmpty(x, y)) world.set(x, y, new Fire());
    world.step();
  }
  const counts = world.grid.countByType();
  assert.equal(counts.snow, undefined);
  assert.equal(counts.water, 5);
  assert.equal(counts.steam, undefined);
});

test('meltwater only resists fire while it is fresh, then turns to steam like normal water', () => {
  const world = worldFromRows(['.', '.', '#']);
  world.set(0, 1, new Water(Water.meltChillTicks));
  world.set(0, 0, new Fire());
  world.step();
  assert.equal(world.get(0, 1)?.type, 'water');

  stepN(world, Water.meltChillTicks);
  world.set(0, 0, new Fire());
  world.step();
  assert.equal(world.get(0, 1)?.type, 'steam');
});

test('fire lifetime is half its previous 100-tick duration', () => {
  assert.equal(Fire.lifetime, 50);
});

test('fire dissipates after its lifetime', () => {
  const world = worldFromRows(['f']);
  stepN(world, Fire.lifetime);
  assert.deepEqual(rowsFromWorld(world), ['.']);
});


test('steam dissipates after its lifetime', () => {
  const world = worldFromRows(['v']);
  stepN(world, Steam.lifetime);
  assert.deepEqual(rowsFromWorld(world), ['.']);
});

test('gas instances use the lifetime defined by their material', () => {
  assert.equal(createPixel('steam').lifetime, Steam.lifetime);
});

test('gas lifetime can be configured for each created material', () => {
  const shortWorld = worldFromRows(['.']);
  shortWorld.set(0, 0, createPixel('steam', 1));
  shortWorld.step();
  assert.equal(shortWorld.get(0, 0), null);

  const longWorld = worldFromRows(['.']);
  longWorld.set(0, 0, createPixel('steam', 3));
  longWorld.step();
  assert.ok(longWorld.get(0, 0) instanceof Steam);
  longWorld.step();
  assert.ok(longWorld.get(0, 0) instanceof Steam);
  longWorld.step();
  assert.equal(longWorld.get(0, 0), null);
});

test('gas lifetime must be a non-negative integer', () => {
  assert.throws(() => createPixel('steam', -1), RangeError);
  assert.throws(() => createPixel('steam', 1.5), RangeError);
});

// --- Properties that must always hold ---

function randomWorldRows(width, height, seed) {
  const random = createRandom(seed);
  const rows = [];
  for (let y = 0; y < height; y++) {
    let row = '';
    for (let x = 0; x < width; x++) {
      const r = random();
      row += r < 0.15 ? '#' : r < 0.5 ? 's' : '.';
    }
    rows.push(row);
  }
  return rows;
}

function stonePositions(world) {
  const positions = [];
  for (let y = 0; y < world.height; y++) {
    for (let x = 0; x < world.width; x++) {
      if (world.get(x, y)?.type === 'stone') positions.push(`${x},${y}`);
    }
  }
  return positions;
}

for (const seed of [1, 2, 3]) {
  test(`pixel counts are conserved every tick (seed ${seed})`, () => {
    const world = worldFromRows(randomWorldRows(20, 20, seed), seed);
    const initial = world.grid.countByType();
    for (let i = 0; i < 100; i++) {
      world.step();
      assert.deepEqual(world.grid.countByType(), initial, `tick ${world.tick}`);
    }
  });

  test(`stone never moves (seed ${seed})`, () => {
    const world = worldFromRows(randomWorldRows(20, 20, seed), seed);
    const initial = stonePositions(world);
    for (let i = 0; i < 100; i++) {
      world.step();
      assert.deepEqual(stonePositions(world), initial, `tick ${world.tick}`);
    }
  });

  test(`sand eventually settles with nothing empty below it (seed ${seed})`, () => {
    const world = worldFromRows(randomWorldRows(20, 20, seed), seed);
    stepN(world, 100);
    const settled = rowsFromWorld(world);
    world.step();
    assert.deepEqual(rowsFromWorld(world), settled, 'grid still changing');
    for (let y = 0; y < world.height - 1; y++) {
      for (let x = 0; x < world.width; x++) {
        if (world.get(x, y)?.type === 'sand') assert.notEqual(world.get(x, y + 1), null, `(${x}, ${y})`);
      }
    }
  });
}

test('lava melts sand resting on it into glass', () => {
  const world = worldFromRows(['s', 'l', '#']);
  stepN(world, Sand.meltTicks);
  assert.equal(world.get(0, 0).type, 'glass');
});

test('lava heats the air around it', () => {
  const world = worldFromRows(['.', 'l', '#']);
  stepN(world, 5);
  assert.ok(world.heat.get(0, 0) > 0);
});

for (const [name, rows] of [
  ['water', ['w#', '#.']],
  ['oil', ['o#', '#.']],
  ['sand', ['s#', '#.']],
  ['steam', ['#.', 'v#']],
]) {
  test(`${name} can't squeeze diagonally between two solid cells that only touch at the corners`, () => {
    const world = worldFromRows(rows);
    stepN(world, 20);
    assert.deepEqual(rowsFromWorld(world), rows);
  });
}

test('a canvas full of C4 burns completely, deep cells included', () => {
  const world = worldFromRows(Array(40).fill('C'.repeat(60)));
  world.get(30, 20).detonate(world, 30, 20);
  assert.ok(world.grid.cells.every((pixel) => pixel?.type === 'fire'));
});

test('sand around a thick C4 block is thrown at the edge and burned deep inside the blast', () => {
  const rows = Array(60).fill('s'.repeat(80));
  for (let y = 20; y < 40; y++) rows[y] = 's'.repeat(20) + 'C'.repeat(40) + 's'.repeat(20);
  const world = worldFromRows(rows);
  world.get(40, 30).detonate(world, 40, 30);
  assert.equal(world.get(40, 30).type, 'fire');
  assert.equal(world.get(16, 30).type, 'fire');
  assert.ok(world.grid.cells.some((pixel) => pixel?.type === 'sand' && pixel.blastMotion));
});
