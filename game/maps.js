// Emberline Tactics data: hero classes, enemy kinds, terrain legend, five maps.
// Terrain letters: . ash plain   ^ high ground   c half cover   C full cover
//                  T ember tree  ~ lava          S shrine       = stone bridge
export const COLS = 10;
export const ROWS = 8;

export const CLASSES = {
  blade:  { name: "Blade",  letter: "B", hp: 38, move: 4, range: 1, dmg: 13, color: "#37c8ff",
            ability: "Dash Strike", abilityText: "Dash 4 tiles, strike +6 dmg" },
  archer: { name: "Archer", letter: "A", hp: 28, move: 4, range: 4, dmg: 10, color: "#7ee787",
            ability: "Volley", abilityText: "Rain arrows on a cross, 8 dmg" },
  pyro:   { name: "Pyro",   letter: "P", hp: 26, move: 3, range: 3, dmg: 11, color: "#ffb347",
            ability: "Meteor", abilityText: "3x3 blast, 14 dmg, cooldown 3" },
};

export const ENEMIES = {
  husk:    { name: "Husk Brute",    letter: "H", hp: 28, move: 3, range: 1, dmg: 8,  color: "#ff5a4e" },
  spitter: { name: "Ash Spitter",   letter: "S", hp: 18, move: 3, range: 3, dmg: 7,  color: "#ff4fd8" },
  wraith:  { name: "Cinder Wraith", letter: "W", hp: 16, move: 5, range: 1, dmg: 9,  color: "#b78cff" },
  lord:    { name: "Magma Lord",    letter: "M", hp: 58, move: 2, range: 2, dmg: 12, color: "#ff2e2e" },
};

export const TERRAIN = {
  ".": { name: "Ash plain",   cost: 1, cover: 0 },
  "=": { name: "Stone bridge", cost: 1, cover: 0 },
  "^": { name: "High ground", cost: 2, cover: 0, high: true },
  "c": { name: "Half cover",  cost: 2, cover: 25 },
  "C": { name: "Full cover",  cost: 99, cover: 45, blocked: true },
  "T": { name: "Ember tree",  cost: 2, cover: 25 },
  "~": { name: "Lava",        cost: 99, cover: 0, lava: true },
  "S": { name: "Shrine",      cost: 1, cover: 0, shrine: true },
};

// Each map: 8 rows of 10 tiles, hero spawns, enemy spawns, lava clock.
export const MAPS = [
  {
    name: "1 · ASHEN GATE", sub: "Take both shrines or break the guard",
    lavaEvery: 3,
    grid: [
      "..c....c..",
      ".^^..CC...",
      "...T....S.",
      "....cc....",
      ".S...T..c.",
      "...CC.....",
      ".c....^^..",
      "..........",
    ],
    heroes: [["blade", 1, 6], ["archer", 0, 7], ["pyro", 2, 7]],
    foes: [["husk", 7, 1], ["spitter", 8, 3], ["husk", 5, 2], ["wraith", 9, 5]],
  },
  {
    name: "2 · BRIDGE OF EMBERS", sub: "Hold the bridge, flank across the lava",
    lavaEvery: 3,
    grid: [
      "..~~..~~S.",
      ".c~~..~~..",
      "...======.",
      "^^.~~..~~c",
      "...~~..~~.",
      ".S.======.",
      "..c~~..~~.",
      "....~~..T.",
    ],
    heroes: [["blade", 1, 4], ["archer", 0, 6], ["pyro", 1, 7]],
    foes: [["husk", 8, 2], ["spitter", 9, 4], ["wraith", 7, 5], ["spitter", 8, 0], ["husk", 6, 3]],
  },
  {
    name: "3 · SHRINE TERRACES", sub: "High ground wins the terrace fight",
    lavaEvery: 2,
    grid: [
      "^^^....^^S",
      "^^..CC..^^",
      ".c......c.",
      "..T.cc.T..",
      ".S..CC....",
      "...T..T.c.",
      ".^^....^^.",
      "..........",
    ],
    heroes: [["blade", 4, 7], ["archer", 2, 6], ["pyro", 6, 7]],
    foes: [["wraith", 1, 2], ["spitter", 8, 2], ["husk", 6, 1], ["husk", 3, 3], ["wraith", 8, 5]],
  },
  {
    name: "4 · THE SUNKEN COURT", sub: "Cover everywhere — flank or miss",
    lavaEvery: 2,
    grid: [
      ".C..SS..C.",
      "..c....c..",
      "C..T..T..C",
      "...cccc...",
      ".T......T.",
      "..c.CC.c..",
      ".c......c.",
      "..........",
    ],
    heroes: [["blade", 4, 6], ["archer", 1, 7], ["pyro", 8, 7]],
    foes: [["husk", 2, 2], ["husk", 7, 2], ["spitter", 5, 1], ["wraith", 0, 4], ["wraith", 9, 4], ["spitter", 4, 3]],
  },
  {
    name: "5 · THRONE OF MAGMA", sub: "Slay the Magma Lord before the floor burns",
    lavaEvery: 2,
    grid: [
      ".S..^^..S.",
      "...cCCc...",
      ".T......T.",
      "..~~==~~..",
      "..~~..~~..",
      ".c..cc..c.",
      "^^......^^",
      "..........",
    ],
    heroes: [["blade", 4, 7], ["archer", 2, 6], ["pyro", 6, 7]],
    foes: [["lord", 5, 0], ["husk", 3, 2], ["husk", 6, 2], ["spitter", 1, 3], ["spitter", 8, 3], ["wraith", 5, 4]],
  },
];
