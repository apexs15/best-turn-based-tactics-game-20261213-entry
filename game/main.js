// Emberline Tactics controller: input, turn flow, abilities, enemy phase, shots.
import { COLS, ROWS, CLASSES } from "./maps.js";
import {
  newBattle, reachableTiles, attackTiles, dangerTiles, forecast, applyDamage,
  planEnemyMove, captureShrines, riseLava, checkEnd, startHeroRound,
  heroesOf, foesOf, unitAt, tileAt, dist, key, pathTo,
} from "./engine.js";
import { drawGame, LAYOUT, tileCenter } from "./render.js";

const canvas = document.getElementById("board");
const ctx = canvas.getContext("2d");
const params = new URLSearchParams(location.search);
const shotMode = params.get("shot");

let seed = Number(params.get("seed") || 20261213);
function rng() {
  seed |= 0; seed = seed + 0x6d2b79f5 | 0;
  let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}

let state = newBattle(0);
let campaignScore = 0;
let selected = null;
let mode = "normal"; // normal | dash | volley | meteor
let hover = null;
let showDanger = true;
let soundOn = true;
let floaters = [];
let undoInfo = null;
let dashBonus = 0;
let busy = false;
let audioCtx = null;

function beep(freq, dur, type, gain) {
  if (!soundOn) return;
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    const o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.type = type || "square"; o.frequency.value = freq;
    g.gain.setValueAtTime(gain || 0.05, audioCtx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + (dur || 0.12));
    o.connect(g).connect(audioCtx.destination);
    o.start(); o.stop(audioCtx.currentTime + (dur || 0.12));
  } catch (e) { /* audio is decoration only */ }
}
const sfx = {
  select: () => beep(660, 0.07, "sine", 0.04),
  move: () => beep(330, 0.09, "triangle", 0.05),
  hit: () => { beep(150, 0.16, "sawtooth", 0.07); beep(90, 0.2, "square", 0.05); },
  miss: () => beep(880, 0.1, "sine", 0.03),
  boom: () => { beep(70, 0.4, "sawtooth", 0.1); beep(45, 0.5, "square", 0.08); },
  shrine: () => { beep(784, 0.14, "sine", 0.06); setTimeout(() => beep(1175, 0.2, "sine", 0.06), 110); },
  turn: () => beep(440, 0.12, "triangle", 0.05),
};

function floater(unit, text, color, big) {
  const { cx, cy } = tileCenter(unit.x, unit.y);
  floaters.push({ x: cx, y: cy - 46, text, color, big: !!big, age: 0 });
}
function tileFloater(x, y, text, color, big) {
  const { cx, cy } = tileCenter(x, y);
  floaters.push({ x: cx, y: cy - 30, text, color, big: !!big, age: 0 });
}

function select(unit) {
  selected = unit;
  mode = "normal";
  dashBonus = 0;
  if (unit) sfx.select();
}
function firstReadyHero() {
  return heroesOf(state).find((u) => !(u.moved && u.acted)) || heroesOf(state)[0] || null;
}
function afterHeroAction() {
  captureShrines(state);
  if (checkEnd(state)) { sfx.shrine(); return; }
  if (selected && selected.moved && selected.acted) select(firstReadyHero());
}

function currentMoveTiles() {
  if (!selected || state.phase !== "hero" || state.over || busy) return null;
  if (mode === "dash") return reachableTiles(state, selected, 4);
  if (mode !== "normal" || selected.moved) return null;
  return reachableTiles(state, selected);
}
function currentAttackTiles() {
  if (!selected || state.phase !== "hero" || state.over || busy) return null;
  if (mode !== "normal" || selected.acted) return null;
  return attackTiles(state, selected);
}
function aoeTilesFor(cx, cy) {
  const out = [];
  if (mode === "meteor") {
    for (let y = cy - 1; y <= cy + 1; y++)
      for (let x = cx - 1; x <= cx + 1; x++)
        if (x >= 0 && y >= 0 && x < COLS && y < ROWS) out.push({ x, y });
  } else if (mode === "volley") {
    for (const [x, y] of [[cx, cy], [cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]])
      if (x >= 0 && y >= 0 && x < COLS && y < ROWS) out.push({ x, y });
  }
  return out;
}

function forecastInfo() {
  if (!selected || !hover || state.phase !== "hero") return null;
  const target = unitAt(state, hover.x, hover.y);
  if (mode === "meteor" || mode === "volley") {
    const tiles = aoeTilesFor(hover.x, hover.y);
    const foes = tiles.map((t) => unitAt(state, t.x, t.y)).filter((u) => u && u.side === "foe");
    const pals = tiles.map((t) => unitAt(state, t.x, t.y)).filter((u) => u && u.side === "hero");
    const dmg = mode === "meteor" ? 14 : 8;
    return {
      title: (mode === "meteor" ? "☄ METEOR" : "🏹 VOLLEY") + " — click to unleash",
      line: foes.length + " enemies take " + dmg + " dmg" +
        (pals.length ? " · ⚠ " + pals.length + " hero in blast (half)" : " · no friendly fire"),
      color: foes.length ? "#ffd23c" : "#ff9a55",
    };
  }
  if (target && target.side === "foe" && !selected.acted &&
      dist(selected, target) >= 1 && dist(selected, target) <= selected.range) {
    const f = forecast(state, selected, target, dashBonus);
    return {
      title: selected.name + " → " + target.name + "  (HP " + target.hp + "/" + target.maxHp + ")",
      line: f.hit + "% HIT · " + f.dmg + " DMG" + (f.notes.length ? " · " + f.notes.join(" · ") : " · clean shot"),
      color: f.hit >= 80 ? "#57e389" : f.hit >= 55 ? "#ffd23c" : "#ff9a55",
    };
  }
  if (target) {
    const t = tileAt(state, target.x, target.y);
    return {
      title: target.name + " — HP " + target.hp + "/" + target.maxHp,
      line: "Move " + target.move + " · Range " + target.range + " · Dmg " + target.dmg +
        " · standing on " + t.name.toLowerCase(),
      color: "#e8d3ae",
    };
  }
  const t = tileAt(state, hover.x, hover.y);
  return {
    title: t.name + (state.captured.has(key(hover.x, hover.y)) ? " — captured ◆" : ""),
    line: t.lava ? "Impassable. It burns for 8 if it rises under you." :
      t.blocked ? "Blocks movement. Grants full cover beside it." :
      t.cover ? "Units here are " + t.cover + "% harder to hit." :
      t.high ? "+3 damage and +10% hit from up here." :
      t.shrine ? "End your turn standing here to capture it." :
      "Open ground. Purple tiles are enemy danger next turn.",
    color: "#cbb59a",
  };
}

function strike(attacker, target, bonusDmg) {
  const f = forecast(state, attacker, target, bonusDmg || 0);
  const roll = Math.floor(rng() * 100) + 1;
  attacker.flash = 0.6;
  if (roll <= f.hit) {
    const dmg = Math.max(1, f.dmg + Math.floor(rng() * 5) - 2);
    applyDamage(state, target, dmg, attacker.name);
    floater(target, "-" + dmg, attacker.side === "hero" ? "#ffd23c" : "#ff6a5e", dmg >= 16);
    state.log.unshift(attacker.name + " hits " + target.name + " for " + dmg +
      (f.flank ? " (FLANK +50%!)" : "") + ".");
    sfx.hit();
  } else {
    floater(target, "MISS", "#ffffff", false);
    const why = f.cover >= 45 ? "full cover" : f.cover ? "cover" : "a sidestep";
    state.log.unshift(attacker.name + " misses " + target.name + " — " + why +
      " (" + f.hit + "% shot).");
    sfx.miss();
  }
}

function moveHeroTo(unit, x, y) {
  undoInfo = { unit, x: unit.x, y: unit.y };
  unit.x = x; unit.y = y; unit.moved = true;
  sfx.move();
  if (state.grid[y][x] === "S") tileFloater(x, y, "◆ SHRINE!", "#4fe3d0", true);
  state.log.unshift(unit.name + " moves to " + tileAt(state, x, y).name.toLowerCase() + ".");
}

function useAbilityTarget(x, y) {
  const u = selected;
  if (mode === "dash") {
    const reach = reachableTiles(state, u, 4);
    if (!reach.has(key(x, y))) return;
    undoInfo = null;
    u.x = x; u.y = y; u.moved = true;
    dashBonus = 6;
    mode = "normal";
    floater(u, "DASH!", "#37c8ff", true);
    sfx.move();
    state.log.unshift(u.name + " dashes — next strike +6 dmg!");
    return;
  }
  const tiles = aoeTilesFor(x, y);
  const dmg = mode === "meteor" ? 14 : 8;
  let hitCount = 0;
  for (const t of tiles) {
    const target = unitAt(state, t.x, t.y);
    if (!target) continue;
    if (target.side === "foe") {
      applyDamage(state, target, dmg, u.name);
      floater(target, "-" + dmg, "#ffd23c", true);
      hitCount++;
    } else if (target.id !== u.id) {
      applyDamage(state, target, Math.ceil(dmg / 2), "friendly fire");
      floater(target, "-" + Math.ceil(dmg / 2), "#ff9a55", false);
    }
  }
  tileFloater(x, y, mode === "meteor" ? "☄ BOOM" : "🏹 VOLLEY", "#ffb347", true);
  state.log.unshift(u.name + " unleashes " + CLASSES[u.kind].ability +
    " — " + hitCount + " enemies hit for " + dmg + ".");
  if (u.kind === "pyro") u.cooldown = 3;
  u.acted = true;
  mode = "normal";
  sfx.boom();
  afterHeroAction();
}

function clickTile(x, y) {
  if (state.over || state.phase !== "hero" || busy) return;
  const clicked = unitAt(state, x, y);
  if (mode !== "normal" && selected) {
    if (mode === "dash" || dist(selected, { x, y }) <= selected.range + 1) {
      useAbilityTarget(x, y);
      return;
    }
    mode = "normal";
    return;
  }
  if (clicked && clicked.side === "hero") { select(clicked); return; }
  if (!selected) return;
  if (clicked && clicked.side === "foe" && !selected.acted &&
      dist(selected, clicked) >= 1 && dist(selected, clicked) <= selected.range) {
    strike(selected, clicked, dashBonus);
    selected.acted = true;
    dashBonus = 0;
    undoInfo = null;
    afterHeroAction();
    return;
  }
  const reach = currentMoveTiles();
  if (reach && reach.has(key(x, y)) && !clicked) {
    moveHeroTo(selected, x, y);
    afterHeroAction();
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function enemyPhase() {
  busy = true;
  state.phase = "foe";
  select(null);
  sfx.turn();
  await sleep(650);
  for (const foe of foesOf(state)) {
    if (!foe.alive || state.over) continue;
    const plan = planEnemyMove(state, foe);
    if (!plan) continue;
    const path = pathTo(plan.reach, foe, plan.moveTo.x, plan.moveTo.y);
    for (const step of path) {
      foe.x = step.x; foe.y = step.y;
      sfx.move();
      await sleep(130);
    }
    if (plan.target && plan.target.alive &&
        dist(foe, plan.target) >= 1 && dist(foe, plan.target) <= foe.range) {
      await sleep(220);
      strike(foe, plan.target, 0);
      await sleep(520);
    } else {
      await sleep(180);
    }
    if (checkEnd(state)) break;
  }
  const burned = riseLava(state);
  if (burned.length) {
    for (const u of burned) floater(u, "-8 🌋", "#ff7a3c", true);
    sfx.boom();
    await sleep(600);
  }
  busy = false;
  if (!checkEnd(state)) {
    startHeroRound(state);
    select(firstReadyHero());
    sfx.turn();
  }
}

function endTurn() {
  if (state.phase !== "hero" || state.over || busy) return;
  mode = "normal"; dashBonus = 0; undoInfo = null;
  const gained = captureShrines(state);
  if (gained) sfx.shrine();
  if (checkEnd(state)) { sfx.shrine(); return; }
  state.log.unshift("— Enemy turn —");
  enemyPhase();
}

function nextMapOrRetry() {
  if (!state.over) return;
  if (state.over === "victory") {
    campaignScore += state.score;
    if (state.mapIndex >= 4) {
      campaignScore = 0;
      state = newBattle(0);
    } else {
      const carried = {};
      for (const u of heroesOf(state)) carried[u.kind] = u.hp;
      state = newBattle(state.mapIndex + 1, carried);
    }
  } else {
    state = newBattle(state.mapIndex);
  }
  floaters = []; undoInfo = null; mode = "normal";
  select(firstReadyHero());
}

function buildButtons() {
  const x = LAYOUT.px + 16, w = LAYOUT.pw - 32;
  const canAct = state.phase === "hero" && !state.over && !busy && selected;
  const abilityReady = canAct && !selected.acted && selected.cooldown === 0;
  const half = (w - 10) / 2;
  return [
    { id: "ability", x, y: 432, w: half, h: 46, size: 15,
      label: selected ? "★ " + CLASSES[selected.kind].ability.toUpperCase() : "★ ABILITY",
      disabled: !abilityReady, active: mode !== "normal" },
    { id: "undo", x: x + half + 10, y: 432, w: half, h: 46, size: 15,
      label: "↩ UNDO MOVE", disabled: !(canAct && undoInfo && undoInfo.unit === selected && !selected.acted) },
    { id: "wait", x, y: 486, w: half, h: 42, size: 15,
      label: "⏸ WAIT", disabled: !canAct },
    { id: "danger", x: x + half + 10, y: 486, w: half, h: 42, size: 15,
      label: (showDanger ? "🟣 DANGER ON" : "⚪ DANGER OFF"), active: showDanger },
    { id: "end", x, y: 536, w, h: 52, size: 21, hot: true,
      label: state.over ? "▶ NEXT  (ENTER)" : "▶▶ END TURN  (E)",
      disabled: busy || (state.phase !== "hero" && !state.over) },
  ];
}

function pressButton(id) {
  if (id === "end") { state.over ? nextMapOrRetry() : endTurn(); return; }
  if (id === "danger") { showDanger = !showDanger; sfx.select(); return; }
  if (!selected) return;
  if (id === "ability" && !selected.acted && selected.cooldown === 0) {
    mode = selected.kind === "blade" ? "dash" : selected.kind === "archer" ? "volley" : "meteor";
    if (selected.kind === "blade") selected.acted = false;
    state.log.unshift(selected.name + " readies " + CLASSES[selected.kind].ability +
      " — click a target tile.");
    sfx.select();
  }
  if (id === "undo" && undoInfo && undoInfo.unit === selected) {
    selected.x = undoInfo.x; selected.y = undoInfo.y; selected.moved = false;
    undoInfo = null;
    state.log.unshift(selected.name + " takes the move back.");
    sfx.move();
  }
  if (id === "wait") {
    selected.moved = true; selected.acted = true; dashBonus = 0;
    state.log.unshift(selected.name + " waits in cover.");
    afterHeroAction();
  }
}

function canvasPos(evt) {
  const r = canvas.getBoundingClientRect();
  return {
    x: (evt.clientX - r.left) * LAYOUT.w / r.width,
    y: (evt.clientY - r.top) * LAYOUT.h / r.height,
  };
}
function tileFromPos(p) {
  const x = Math.floor((p.x - LAYOUT.bx) / LAYOUT.tile);
  const y = Math.floor((p.y - LAYOUT.by) / LAYOUT.tile);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS ? { x, y } : null;
}

canvas.addEventListener("mousemove", (evt) => {
  hover = tileFromPos(canvasPos(evt));
});
canvas.addEventListener("click", (evt) => {
  const p = canvasPos(evt);
  for (const b of buildButtons()) {
    if (!b.disabled && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) {
      pressButton(b.id);
      return;
    }
  }
  const t = tileFromPos(p);
  if (t) { hover = t; clickTile(t.x, t.y); }
});

window.addEventListener("keydown", (evt) => {
  const k = evt.key.toLowerCase();
  if (k === "enter" && state.over) { nextMapOrRetry(); return; }
  if (k === "e") { endTurn(); return; }
  if (k === "d") { showDanger = !showDanger; return; }
  if (k === "m") { soundOn = !soundOn; return; }
  if (k === "escape") { mode = "normal"; dashBonus = 0; return; }
  if (k === "tab") {
    evt.preventDefault();
    const hs = heroesOf(state);
    const i = selected ? hs.indexOf(selected) : -1;
    select(hs[(i + 1) % hs.length] || null);
    return;
  }
  if (k === "r" && state.over) { nextMapOrRetry(); return; }
  const cur = hover || (selected ? { x: selected.x, y: selected.y } : { x: 0, y: 0 });
  if (k === "arrowleft") hover = { x: Math.max(0, cur.x - 1), y: cur.y };
  if (k === "arrowright") hover = { x: Math.min(COLS - 1, cur.x + 1), y: cur.y };
  if (k === "arrowup") hover = { x: cur.x, y: Math.max(0, cur.y - 1) };
  if (k === "arrowdown") hover = { x: cur.x, y: Math.min(ROWS - 1, cur.y + 1) };
  if ((k === "enter" || k === " ") && hover && !state.over) clickTile(hover.x, hover.y);
});

// Deterministic staged battles for the maker's screenshots (?shot=1..4).
function stageShot(n) {
  const place = (kind, side, x, y, hp) => {
    const u = state.units.find((v) => v.kind === kind && v.side === side && v.alive);
    if (u) { u.x = x; u.y = y; if (hp) u.hp = hp; }
    return u;
  };
  if (n === 1) {
    state = newBattle(0); state.round = 2;
    place("blade", "hero", 6, 4); place("archer", "hero", 3, 4); place("pyro", "hero", 5, 6);
    place("husk", "foe", 6, 3, 22); place("spitter", "foe", 8, 3); place("wraith", "foe", 7, 5, 14);
    selected = state.units.find((u) => u.kind === "archer");
    hover = { x: 6, y: 3 };
    state.log = ["Archer flanks the Husk — 100% shot, +50% damage!",
      "Purple tiles: where enemies can strike next turn.",
      "Blade is one step from flanking for +50%."];
  } else if (n === 2) {
    state = newBattle(2); state.round = 4;
    place("blade", "hero", 4, 5, 26); place("archer", "hero", 2, 4); place("pyro", "hero", 5, 6);
    place("husk", "foe", 5, 3, 18); place("spitter", "foe", 6, 3, 12); place("wraith", "foe", 4, 3, 9);
    state.captured.add(key(1, 4)); state.shrines = 1;
    selected = state.units.find((u) => u.kind === "pyro");
    mode = "meteor"; hover = { x: 5, y: 3 };
    tileFloater(5, 2, "☄ METEOR!", "#ffb347", true);
    state.log = ["Pyro calls the meteor — 3 enemies in the blast!",
      "Shrine 1/2 captured. Terraces reward high ground.",
      "Wraith at 9 HP will not survive the fire."];
  } else if (n === 3) {
    state = newBattle(4); state.round = 6; campaignScore = 1840;
    for (let x = 0; x < COLS; x++) { state.grid[7][x] = "~"; state.grid[6][x] = "~"; }
    state.lavaRows = 2;
    place("blade", "hero", 4, 2, 21); place("archer", "hero", 5, 3, 18); place("pyro", "hero", 8, 4, 15);
    place("lord", "foe", 5, 2, 38); place("husk", "foe", 3, 3, 12); place("spitter", "foe", 8, 3);
    state.captured.add(key(1, 0)); state.shrines = 1;
    selected = state.units.find((u) => u.kind === "blade");
    hover = { x: 5, y: 2 };
    state.log = ["LAVA ROSE TWICE — the throne room is shrinking!",
      "Blade flanks the Magma Lord: +50% damage.",
      "Shrine 1/2 held. One more ends the campaign."];
  } else if (n === 4) {
    state = newBattle(4); state.round = 7; campaignScore = 2310;
    for (let x = 0; x < COLS; x++) state.grid[7][x] = "~";
    state.lavaRows = 1;
    place("blade", "hero", 4, 2, 19); place("archer", "hero", 1, 3, 14); place("pyro", "hero", 8, 4, 11);
    place("lord", "foe", 5, 2, 1);
    const lord = state.units.find((u) => u.kind === "lord");
    lord.hp = 0; lord.alive = false;
    for (const u of foesOf(state)) { u.hp = 0; u.alive = false; }
    state.captured.add(key(1, 0)); state.captured.add(key(8, 0)); state.shrines = 2;
    state.score = 1640; state.over = "victory"; state.scoredEnd = true;
    selected = state.units.find((u) => u.kind === "blade");
    tileFloater(5, 1, "MAGMA LORD SLAIN!", "#ffe95a", true);
    state.log = ["Both shrines burn bright. The throne is cold.",
      "3 heroes standing after 7 rounds of rising lava."];
  }
}

if (shotMode) stageShot(Number(shotMode));
else select(firstReadyHero());

let lastTime = performance.now();
function frame(now) {
  const dt = Math.min(50, now - lastTime);
  lastTime = now;
  for (const f of floaters) f.age += dt;
  floaters = floaters.filter((f) => f.age < 1150);
  for (const u of state.units) if (u.flash > 0) u.flash = Math.max(0, u.flash - dt / 450);
  const moveTiles = currentMoveTiles();
  let pathTiles = null;
  if (moveTiles && hover && moveTiles.has(key(hover.x, hover.y)) && selected)
    pathTiles = pathTo(moveTiles, selected, hover.x, hover.y);
  drawGame(ctx, {
    state, selected, hover, showDanger, floaters, campaignScore,
    time: now, moveTiles, pathTiles,
    attackTiles: currentAttackTiles(),
    danger: showDanger ? dangerTiles(state) : null,
    aoeTiles: (mode === "meteor" || mode === "volley") && hover ? aoeTilesFor(hover.x, hover.y) : null,
    forecastInfo: forecastInfo(),
    abilityText: selected ? CLASSES[selected.kind].ability + " — " + CLASSES[selected.kind].abilityText : "",
    buttons: buildButtons(),
  });
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
