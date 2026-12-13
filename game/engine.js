// Emberline Tactics engine: pure rules, no DOM. Movement, forecasts, AI, lava.
import { COLS, ROWS, CLASSES, ENEMIES, TERRAIN, MAPS } from "./maps.js";

export const key = (x, y) => x + "," + y;
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < COLS && y < ROWS;
export const dist = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

let nextId = 1;
export function makeUnit(kind, side, x, y) {
  const base = side === "hero" ? CLASSES[kind] : ENEMIES[kind];
  return {
    id: nextId++, kind, side, x, y,
    name: base.name, letter: base.letter, color: base.color,
    hp: base.hp, maxHp: base.hp, move: base.move, range: base.range, dmg: base.dmg,
    moved: false, acted: false, cooldown: 0, alive: true, flash: 0,
  };
}

export function newBattle(mapIndex, carriedHp) {
  const map = MAPS[mapIndex];
  const grid = map.grid.map((row) => row.split(""));
  const units = [];
  for (const [kind, x, y] of map.heroes) {
    const u = makeUnit(kind, "hero", x, y);
    if (carriedHp && carriedHp[kind]) u.hp = Math.min(u.maxHp, carriedHp[kind] + 8);
    units.push(u);
  }
  for (const [kind, x, y] of map.foes) units.push(makeUnit(kind, "foe", x, y));
  return {
    mapIndex, map, grid, units,
    round: 1, phase: "hero", lavaRows: 0, shrines: 0,
    shrineTiles: findShrines(grid), captured: new Set(),
    log: ["Round 1 — your move. Blue tiles move, red tiles strike."],
    score: 0, over: null,
  };
}

export function findShrines(grid) {
  const out = [];
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++)
      if (grid[y][x] === "S") out.push({ x, y });
  return out;
}

export const tileAt = (state, x, y) => TERRAIN[state.grid[y][x]] || TERRAIN["."];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const heroesOf = (state) => state.units.filter((u) => u.side === "hero" && u.alive);
export const foesOf = (state) => state.units.filter((u) => u.side === "foe" && u.alive);

// Dijkstra over terrain costs; occupied and blocked tiles stop movement.
export function reachableTiles(state, unit, budget) {
  const limit = budget === undefined ? unit.move : budget;
  const best = new Map([[key(unit.x, unit.y), { x: unit.x, y: unit.y, cost: 0, from: null }]]);
  const queue = [{ x: unit.x, y: unit.y, cost: 0 }];
  while (queue.length) {
    queue.sort((a, b) => a.cost - b.cost);
    const cur = queue.shift();
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = cur.x + dx, y = cur.y + dy;
      if (!inGrid(x, y)) continue;
      const t = tileAt(state, x, y);
      if (t.blocked || t.lava) continue;
      const occ = unitAt(state, x, y);
      if (occ && occ.id !== unit.id) continue;
      const cost = cur.cost + t.cost;
      if (cost > limit) continue;
      const old = best.get(key(x, y));
      if (!old || cost < old.cost) {
        best.set(key(x, y), { x, y, cost, from: key(cur.x, cur.y) });
        queue.push({ x, y, cost });
      }
    }
  }
  best.delete(key(unit.x, unit.y));
  return best;
}

export function pathTo(reach, unit, x, y) {
  const path = [];
  let k = key(x, y);
  while (k && k !== key(unit.x, unit.y)) {
    const node = reach.get(k);
    if (!node) return path.reverse();
    path.push({ x: node.x, y: node.y });
    k = node.from;
  }
  return path.reverse();
}

// Tiles a unit could strike from where it stands (Manhattan ring, no friendly fire).
export function attackTiles(state, unit) {
  const out = [];
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) {
      const d = Math.abs(x - unit.x) + Math.abs(y - unit.y);
      if (d >= 1 && d <= unit.range) out.push({ x, y });
    }
  return out;
}

// Every tile any living enemy could strike next turn: the purple danger field.
export function dangerTiles(state) {
  const set = new Map();
  for (const foe of foesOf(state)) {
    const reach = reachableTiles(state, foe);
    const spots = [{ x: foe.x, y: foe.y }, ...reach.values()];
    for (const s of spots)
      for (let y = 0; y < ROWS; y++)
        for (let x = 0; x < COLS; x++) {
          const d = Math.abs(x - s.x) + Math.abs(y - s.y);
          if (d >= 1 && d <= foe.range) set.set(key(x, y), { x, y });
        }
  }
  return set;
}

export function isFlanked(state, attacker, target) {
  // Flanked when an ally of the attacker stands beside the target on another side.
  const ax = Math.sign(attacker.x - target.x);
  const ay = Math.sign(attacker.y - target.y);
  return state.units.some((u) => {
    if (!u.alive || u.side !== attacker.side || u.id === attacker.id) return false;
    if (dist(u, target) !== 1) return false;
    return Math.sign(u.x - target.x) !== ax || Math.sign(u.y - target.y) !== ay;
  });
}

// The forecast panel: hit chance and damage, with every modifier named.
export function forecast(state, attacker, target, bonusDmg) {
  const cover = tileAt(state, target.x, target.y).cover || 0;
  const high = tileAt(state, attacker.x, attacker.y).high ? 1 : 0;
  const targetHigh = tileAt(state, target.x, target.y).high ? 1 : 0;
  const flank = isFlanked(state, attacker, target);
  let hit = 90 - cover + (high ? 10 : 0) - (targetHigh && !high ? 10 : 0) + (flank ? 15 : 0);
  hit = Math.max(25, Math.min(100, hit));
  let dmg = attacker.dmg + (bonusDmg || 0) + (high ? 3 : 0);
  if (flank) dmg = Math.round(dmg * 1.5);
  const notes = [];
  if (cover) notes.push("COVER -" + cover + "%");
  if (high) notes.push("HIGH GROUND +3");
  if (flank) notes.push("FLANK +50%");
  return { hit, dmg, flank, cover, notes };
}

export function applyDamage(state, target, amount, sourceName) {
  target.hp -= amount;
  target.flash = 1;
  if (target.hp <= 0) {
    target.hp = 0;
    target.alive = false;
    state.log.unshift(target.name + " falls" + (sourceName ? " to " + sourceName : "") + "!");
    if (target.side === "foe") state.score += target.kind === "lord" ? 500 : 120;
  }
  return target.alive;
}

// One enemy decision: hunt the weakest hero it can reach, else close distance.
export function planEnemyMove(state, foe) {
  const heroes = heroesOf(state);
  if (!heroes.length) return null;
  const reach = reachableTiles(state, foe);
  const spots = [{ x: foe.x, y: foe.y, cost: 0 }, ...reach.values()];
  let bestPlan = null;
  for (const spot of spots) {
    for (const hero of heroes) {
      const d = Math.abs(hero.x - spot.x) + Math.abs(hero.y - spot.y);
      if (d >= 1 && d <= foe.range) {
        const f = forecast(state, { ...foe, x: spot.x, y: spot.y }, hero);
        const value = f.dmg * f.hit / 100 + (hero.hp <= f.dmg ? 40 : 0) + (30 - hero.hp) * 0.4;
        if (!bestPlan || value > bestPlan.value)
          bestPlan = { moveTo: spot, target: hero, value, reach };
      }
    }
  }
  if (bestPlan) return bestPlan;
  // Nobody in range: advance toward the nearest hero, preferring cover.
  const target = heroes.slice().sort((a, b) => dist(foe, a) - dist(foe, b) || a.hp - b.hp)[0];
  let bestSpot = { x: foe.x, y: foe.y, cost: 0 };
  let bestScore = -Infinity;
  for (const spot of spots) {
    const d = Math.abs(target.x - spot.x) + Math.abs(target.y - spot.y);
    const cover = tileAt(state, spot.x, spot.y).cover || 0;
    const score = -d * 10 + cover * 0.2 - spot.cost * 0.1;
    if (score > bestScore) { bestScore = score; bestSpot = spot; }
  }
  return { moveTo: bestSpot, target: null, value: 0, reach };
}

export function captureShrines(state) {
  let gained = 0;
  for (const s of state.shrineTiles) {
    const u = unitAt(state, s.x, s.y);
    if (u && u.side === "hero" && !state.captured.has(key(s.x, s.y))) {
      state.captured.add(key(s.x, s.y));
      state.shrines++;
      state.score += 250;
      gained++;
      state.log.unshift(u.name + " captures a shrine! " + state.shrines + "/" + state.shrineTiles.length);
    }
  }
  return gained;
}

// Lava eats the bottom row on the map's clock; standing in it burns.
export function riseLava(state) {
  if (state.round % state.map.lavaEvery !== 0) return [];
  if (state.lavaRows >= ROWS - 2) return [];
  const y = ROWS - 1 - state.lavaRows;
  const burned = [];
  for (let x = 0; x < COLS; x++) {
    if (state.grid[y][x] !== "S") state.grid[y][x] = "~";
    const u = unitAt(state, x, y);
    if (u && state.grid[y][x] === "~") burned.push(u);
  }
  state.lavaRows++;
  state.log.unshift("LAVA RISES! Row " + (y + 1) + " burns — move up!");
  for (const u of burned) applyDamage(state, u, 8, "the lava");
  return burned;
}

export function checkEnd(state) {
  if (heroesOf(state).length === 0) state.over = "defeat";
  else if (foesOf(state).length === 0) state.over = "victory";
  else if (state.shrines >= state.shrineTiles.length && state.shrineTiles.length > 0)
    state.over = "victory";
  if (state.over === "victory" && !state.scoredEnd) {
    state.scoredEnd = true;
    state.score += heroesOf(state).length * 150 + Math.max(0, 14 - state.round) * 40;
  }
  return state.over;
}

export function startHeroRound(state) {
  state.round++;
  state.phase = "hero";
  for (const u of heroesOf(state)) {
    u.moved = false; u.acted = false;
    if (u.cooldown > 0) u.cooldown--;
  }
  state.log.unshift("Round " + state.round + " — your move.");
}
