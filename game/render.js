// Emberline Tactics renderer: full-frame canvas board, overlays, side panel.
import { COLS, ROWS } from "./maps.js";
import { tileAt, unitAt, heroesOf, foesOf, key } from "./engine.js";

export const LAYOUT = { bx: 20, by: 84, tile: 76, px: 796, pw: 464, w: 1280, h: 720 };
export const tileCenter = (x, y) => ({
  cx: LAYOUT.bx + x * LAYOUT.tile + LAYOUT.tile / 2,
  cy: LAYOUT.by + y * LAYOUT.tile + LAYOUT.tile / 2,
});

const TERRAIN_FILL = {
  ".": ["#4a3428", "#423026"], "=": ["#6b5a4a", "#5f5042"], "^": ["#7a5c33", "#6e522c"],
  "c": ["#54402e", "#4a3828"], "C": ["#3d3d4a", "#343442"], "T": ["#3f4a2a", "#374226"],
  "~": ["#c63c08", "#a82f04"], "S": ["#2e5a66", "#274e59"],
};

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}
function text(ctx, s, x, y, size, color, align, weight) {
  ctx.fillStyle = color;
  ctx.font = (weight || 700) + " " + size + "px 'Segoe UI', system-ui, sans-serif";
  ctx.textAlign = align || "left";
  ctx.textBaseline = "middle";
  ctx.fillText(s, x, y);
}

export function drawGame(ctx, view) {
  const { state, time } = view;
  const g = ctx.createLinearGradient(0, 0, 0, 720);
  g.addColorStop(0, "#241009"); g.addColorStop(0.6, "#180b06"); g.addColorStop(1, "#2b0f04");
  ctx.fillStyle = g; ctx.fillRect(0, 0, 1280, 720);
  drawEmberDust(ctx, time);
  drawHeader(ctx, view);
  drawBoard(ctx, view);
  drawPanel(ctx, view);
  drawFloaters(ctx, view);
  if (state.over) drawEndBanner(ctx, view);
}

function drawEmberDust(ctx, time) {
  ctx.save();
  for (let i = 0; i < 46; i++) {
    const x = (i * 173 + Math.sin(time / 900 + i) * 14) % 1280;
    const y = 720 - ((i * 97 + time / 28) % 720);
    ctx.fillStyle = "rgba(255," + (120 + (i % 5) * 22) + ",40," + (0.25 + (i % 4) * 0.12) + ")";
    ctx.beginPath(); ctx.arc(x, y, 1.6 + (i % 3), 0, 7); ctx.fill();
  }
  ctx.restore();
}

function chip(ctx, x, y, w, label, value, color) {
  rr(ctx, x, y, w, 40, 9); ctx.fillStyle = "rgba(0,0,0,0.45)"; ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.stroke();
  text(ctx, label, x + 10, y + 20, 12, "#cbb59a");
  text(ctx, value, x + w - 10, y + 20, 17, color, "right", 900);
}

function drawHeader(ctx, view) {
  const { state } = view;
  text(ctx, "EMBERLINE TACTICS", 20, 30, 31, "#ffd9a0", "left", 900);
  text(ctx, "5 MAPS · 3 HERO CLASSES · 2 SHRINES · RISING LAVA · FLANK +50%", 22, 58, 14, "#ff9a55", "left", 800);
  const phase = state.over ? "BATTLE OVER" : state.phase === "hero" ? "▶ YOUR TURN" : "☠ ENEMY TURN";
  const pc = state.phase === "hero" && !state.over ? "#37c8ff" : "#ff5a4e";
  chip(ctx, 796, 14, 200, "TURN", phase, pc);
  chip(ctx, 1006, 14, 104, "ROUND", String(state.round), "#ffd9a0");
  chip(ctx, 1120, 14, 140, "SHRINES", "◆ " + state.shrines + "/" + state.shrineTiles.length, "#4fe3d0");
  chip(ctx, 796, 60, 200, "MAP", state.map.name.split("·")[0].trim() + " / 5", "#ffb347");
  const lavaIn = state.map.lavaEvery - (state.round % state.map.lavaEvery);
  chip(ctx, 1006, 60, 254, "🌋 LAVA RISES IN", lavaIn + (lavaIn === 1 ? " ROUND" : " ROUNDS"), "#ff7a3c");
}

function drawBoard(ctx, view) {
  const { state, time } = view;
  const { bx, by, tile } = LAYOUT;
  ctx.save();
  rr(ctx, bx - 6, by - 6, COLS * tile + 12, ROWS * tile + 12, 14);
  ctx.fillStyle = "#0d0503"; ctx.fill();
  ctx.strokeStyle = "#8a4a22"; ctx.lineWidth = 3; ctx.stroke();
  for (let y = 0; y < ROWS; y++)
    for (let x = 0; x < COLS; x++) drawTile(ctx, view, x, y);
  // Lava warning stripes on the next row to burn.
  const warnY = ROWS - 1 - state.lavaRows;
  if (!state.over && warnY >= 0) {
    ctx.save();
    ctx.globalAlpha = 0.35 + 0.25 * Math.sin(time / 180);
    ctx.fillStyle = "#ff3c00";
    for (let x = 0; x < COLS; x++)
      if (state.grid[warnY][x] !== "~" && state.grid[warnY][x] !== "S")
        ctx.fillRect(bx + x * tile + 3, by + warnY * tile + tile - 10, tile - 6, 6);
    ctx.restore();
  }
  drawOverlays(ctx, view);
  for (const u of state.units) if (u.alive) drawUnit(ctx, view, u);
  ctx.restore();
}

function drawTile(ctx, view, x, y) {
  const { state, time } = view;
  const { bx, by, tile } = LAYOUT;
  const px = bx + x * tile, py = by + y * tile;
  const ch = state.grid[y][x];
  const fills = TERRAIN_FILL[ch] || TERRAIN_FILL["."];
  ctx.fillStyle = fills[(x + y) % 2];
  ctx.fillRect(px + 1, py + 1, tile - 2, tile - 2);
  ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = 1;
  ctx.strokeRect(px + 1, py + 1, tile - 2, tile - 2);
  const cx = px + tile / 2, cy = py + tile / 2;
  if (ch === "~") {
    ctx.fillStyle = "rgba(255,190,40," + (0.55 + 0.3 * Math.sin(time / 240 + x * 1.7 + y)) + ")";
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      ctx.arc(px + 16 + i * 22 + Math.sin(time / 300 + i + x) * 4, py + 20 + ((i * 19 + y * 7) % 36), 6 - i, 0, 7);
      ctx.fill();
    }
    text(ctx, "LAVA", cx, py + tile - 12, 11, "#ffe9b0", "center", 900);
  } else if (ch === "^") {
    ctx.fillStyle = "#a67c3f";
    ctx.beginPath(); ctx.moveTo(cx - 24, py + 52); ctx.lineTo(cx, py + 18); ctx.lineTo(cx + 24, py + 52); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffe2a8";
    ctx.beginPath(); ctx.moveTo(cx - 8, py + 30); ctx.lineTo(cx, py + 18); ctx.lineTo(cx + 8, py + 30); ctx.lineTo(cx, py + 36); ctx.closePath(); ctx.fill();
    text(ctx, "HIGH +3", cx, py + tile - 11, 10, "#ffd9a0", "center", 900);
  } else if (ch === "C") {
    ctx.fillStyle = "#565668"; ctx.fillRect(px + 10, py + 16, 56, 44);
    ctx.fillStyle = "#6e6e84"; ctx.fillRect(px + 10, py + 16, 56, 12);
    ctx.strokeStyle = "#22222e"; ctx.lineWidth = 2; ctx.strokeRect(px + 10, py + 16, 56, 44);
    text(ctx, "FULL COVER", cx, py + tile - 11, 9, "#cfcfe0", "center", 900);
  } else if (ch === "c") {
    ctx.fillStyle = "#7a6248"; ctx.fillRect(px + 14, py + 38, 48, 24);
    ctx.fillStyle = "#93765a"; ctx.fillRect(px + 14, py + 38, 48, 8);
    text(ctx, "COVER", cx, py + tile - 11, 10, "#e8d3ae", "center", 900);
  } else if (ch === "T") {
    ctx.fillStyle = "#5a3a20"; ctx.fillRect(cx - 4, py + 40, 8, 24);
    ctx.fillStyle = "#e8641e";
    ctx.beginPath(); ctx.arc(cx, py + 30, 21, 0, 7); ctx.fill();
    ctx.fillStyle = "#ffb347";
    ctx.beginPath(); ctx.arc(cx - 7, py + 24, 11, 0, 7); ctx.fill();
    text(ctx, "COVER", cx, py + tile - 11, 10, "#ffd9a0", "center", 900);
  } else if (ch === "S") {
    const taken = state.captured.has(key(x, y));
    const glow = 0.6 + 0.4 * Math.sin(time / 260 + x);
    ctx.save();
    ctx.shadowColor = taken ? "#ffe95a" : "#4fe3d0"; ctx.shadowBlur = 18 * glow;
    ctx.fillStyle = taken ? "#ffe95a" : "#4fe3d0";
    ctx.beginPath();
    ctx.moveTo(cx, py + 10); ctx.lineTo(cx + 17, cy); ctx.lineTo(cx, py + 58); ctx.lineTo(cx - 17, cy);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    text(ctx, taken ? "◆ TAKEN" : "◆ SHRINE", cx, py + tile - 11, 11, taken ? "#ffe95a" : "#aef7ec", "center", 900);
  } else if (ch === "=") {
    ctx.strokeStyle = "rgba(255,220,170,0.5)"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(px + 4, py + 22); ctx.lineTo(px + tile - 4, py + 22);
    ctx.moveTo(px + 4, py + 54); ctx.lineTo(px + tile - 4, py + 54); ctx.stroke();
  }
}

function drawOverlays(ctx, view) {
  const { bx, by, tile } = LAYOUT;
  const paint = (tiles, fill, stroke, inset) => {
    for (const t of tiles) {
      const px = bx + t.x * tile, py = by + t.y * tile;
      ctx.fillStyle = fill;
      ctx.fillRect(px + inset, py + inset, tile - inset * 2, tile - inset * 2);
      if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 3; ctx.strokeRect(px + inset, py + inset, tile - inset * 2, tile - inset * 2); }
    }
  };
  if (view.showDanger && view.danger) paint([...view.danger.values()], "rgba(168,60,255,0.13)", null, 6);
  if (view.attackTiles) paint(view.attackTiles, "rgba(255,45,45,0.22)", "rgba(255,90,80,0.95)", 3);
  if (view.moveTiles) {
    // Blue movement drawn last so it stays readable inside the red range ring.
    paint([...view.moveTiles.values()], "rgba(30,140,255,0.55)", "rgba(150,225,255,1)", 4);
    for (const t of view.moveTiles.values()) {
      const { cx, cy } = tileCenter(t.x, t.y);
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath(); ctx.arc(cx, cy + 24, 3.5, 0, 7); ctx.fill();
    }
  }
  if (view.attackTiles) {
    // Red strike outlines on top, so range reads even over blue move tiles.
    ctx.strokeStyle = "rgba(255,70,60,0.95)"; ctx.lineWidth = 3;
    for (const t of view.attackTiles)
      ctx.strokeRect(bx + t.x * tile + 2, by + t.y * tile + 2, tile - 4, tile - 4);
  }
  if (view.aoeTiles) paint(view.aoeTiles, "rgba(255,140,0,0.55)", "#ffd23c", 2);
  if (view.pathTiles) {
    ctx.fillStyle = "#ffffff";
    for (const t of view.pathTiles) {
      const { cx, cy } = tileCenter(t.x, t.y);
      ctx.beginPath(); ctx.arc(cx, cy, 6, 0, 7); ctx.fill();
    }
  }
  if (view.hover && view.state.phase === "hero") {
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 3;
    ctx.strokeRect(bx + view.hover.x * tile + 2, by + view.hover.y * tile + 2, tile - 4, tile - 4);
  }
  if (view.selected && view.selected.alive) {
    const { cx, cy } = tileCenter(view.selected.x, view.selected.y);
    ctx.strokeStyle = "#ffe95a"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy + 4, 31 + Math.sin(view.time / 200) * 2, 0, 7); ctx.stroke();
  }
}

function drawUnit(ctx, view, u) {
  const { cx, cy } = tileCenter(u.x, u.y);
  const bob = Math.sin(view.time / 320 + u.id * 1.9) * 2;
  const done = u.side === "hero" && u.moved && u.acted;
  ctx.save();
  if (done) ctx.globalAlpha = 0.55;
  // Ground shadow + team ring.
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath(); ctx.ellipse(cx, cy + 27, 24, 7, 0, 0, 7); ctx.fill();
  ctx.strokeStyle = u.side === "hero" ? "#37c8ff" : "#ff5a4e";
  ctx.lineWidth = 3;
  ctx.beginPath(); ctx.ellipse(cx, cy + 27, 25, 8, 0, 0, 7); ctx.stroke();
  ctx.translate(cx, cy + bob);
  if (u.flash > 0) { ctx.shadowColor = "#ffffff"; ctx.shadowBlur = 22 * u.flash; }
  const body = (color, w, h) => {
    ctx.fillStyle = color;
    rr(ctx, -w / 2, -h + 24, w, h, 9); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.55)"; ctx.lineWidth = 2; ctx.stroke();
  };
  const head = (skin, r, dy) => {
    ctx.fillStyle = skin;
    ctx.beginPath(); ctx.arc(0, dy, r, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = "#16100c";
    ctx.beginPath(); ctx.arc(-r * 0.35, dy - 1, 2, 0, 7); ctx.arc(r * 0.35, dy - 1, 2, 0, 7); ctx.fill();
  };
  if (u.kind === "blade") {
    body("#1d6fb8", 34, 38); head("#f2c79b", 11, -20);
    ctx.fillStyle = "#cfd8e3"; ctx.fillRect(-19, -14, 13, 30); // shield
    ctx.strokeStyle = "#7d8aa0"; ctx.strokeRect(-19, -14, 13, 30);
    ctx.strokeStyle = "#e8f4ff"; ctx.lineWidth = 5; // sword up
    ctx.beginPath(); ctx.moveTo(15, 8); ctx.lineTo(28, -26); ctx.stroke();
    ctx.strokeStyle = "#ffd23c"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(10, 2); ctx.lineTo(20, 8); ctx.stroke();
  } else if (u.kind === "archer") {
    body("#2e8b3a", 30, 38); head("#e8b58a", 11, -20);
    ctx.fillStyle = "#1f5c28"; // hood
    ctx.beginPath(); ctx.arc(0, -24, 13, Math.PI, 0); ctx.fill();
    ctx.strokeStyle = "#a8743c"; ctx.lineWidth = 5; // bow
    ctx.beginPath(); ctx.arc(17, -4, 24, -1.25, 1.25); ctx.stroke();
    ctx.strokeStyle = "#ffffff"; ctx.lineWidth = 1.6;
    ctx.beginPath(); ctx.moveTo(24.5, -26); ctx.lineTo(24.5, 18); ctx.stroke();
    ctx.strokeStyle = "#ffe9b0"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(2, -4); ctx.lineTo(30, -4); ctx.stroke();
  } else if (u.kind === "pyro") {
    body("#b8541e", 32, 40); head("#f2c79b", 11, -20);
    ctx.fillStyle = "#7a2c10"; // pointed hat
    ctx.beginPath(); ctx.moveTo(-14, -26); ctx.lineTo(2, -52); ctx.lineTo(14, -26); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#6b4423"; ctx.lineWidth = 5; // staff
    ctx.beginPath(); ctx.moveTo(18, 24); ctx.lineTo(22, -26); ctx.stroke();
    ctx.fillStyle = "#ffb347"; ctx.shadowColor = "#ff8c1a"; ctx.shadowBlur = 16;
    ctx.beginPath(); ctx.arc(22, -33, 9 + Math.sin(view.time / 130) * 1.6, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
  } else if (u.kind === "husk") {
    body("#8c2b22", 42, 42); head("#c98a6a", 13, -24);
    ctx.fillStyle = "#e8dcc8"; // horns
    ctx.beginPath(); ctx.moveTo(-12, -32); ctx.lineTo(-24, -46); ctx.lineTo(-6, -38); ctx.closePath(); ctx.fill();
    ctx.beginPath(); ctx.moveTo(12, -32); ctx.lineTo(24, -46); ctx.lineTo(6, -38); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#5c1a12"; ctx.fillRect(-24, -8, 12, 30); ctx.fillRect(12, -8, 12, 30);
  } else if (u.kind === "spitter") {
    body("#8c2b7a", 32, 38); head("#d88ac9", 12, -20);
    ctx.fillStyle = "#ff4fd8"; // spit sac
    ctx.beginPath(); ctx.arc(0, 6, 11 + Math.sin(view.time / 200 + u.id) * 1.5, 0, 7); ctx.fill();
    ctx.strokeStyle = "#5c1a50"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(-14, 0); ctx.lineTo(-26, -18); ctx.moveTo(14, 0); ctx.lineTo(26, -18); ctx.stroke();
  } else if (u.kind === "wraith") {
    ctx.globalAlpha *= 0.92;
    ctx.fillStyle = "#5a3a9e"; // tattered cloak, no legs
    ctx.beginPath();
    ctx.moveTo(-17, 24); ctx.lineTo(-13, -16); ctx.quadraticCurveTo(0, -34, 13, -16);
    ctx.lineTo(17, 24); ctx.lineTo(8, 16); ctx.lineTo(0, 25); ctx.lineTo(-8, 16);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "rgba(0,0,0,0.5)"; ctx.lineWidth = 2; ctx.stroke();
    head("#e6dcff", 11, -18);
    ctx.strokeStyle = "#cfc0ff"; ctx.lineWidth = 4; // claws
    ctx.beginPath(); ctx.moveTo(-14, 2); ctx.lineTo(-27, 12); ctx.moveTo(14, 2); ctx.lineTo(27, 12); ctx.stroke();
  } else if (u.kind === "lord") {
    body("#7a1408", 48, 48); head("#e07850", 15, -30);
    ctx.fillStyle = "#ffd23c"; // crown of horns
    for (const dx of [-16, 0, 16]) {
      ctx.beginPath(); ctx.moveTo(dx - 6, -40); ctx.lineTo(dx, -60); ctx.lineTo(dx + 6, -40); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "#ffb347"; ctx.shadowColor = "#ff6a00"; ctx.shadowBlur = 18;
    ctx.beginPath(); ctx.arc(0, 4, 13 + Math.sin(view.time / 160) * 2, 0, 7); ctx.fill();
    ctx.shadowBlur = 0;
  }
  ctx.restore();
  // Class badge + HP bar + AP pips, always readable.
  ctx.save();
  if (done) ctx.globalAlpha = 0.6;
  ctx.fillStyle = u.color;
  ctx.beginPath(); ctx.arc(cx - 26, cy - 30, 11, 0, 7); ctx.fill();
  ctx.strokeStyle = "#120806"; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, u.letter, cx - 26, cy - 29, 13, "#120806", "center", 900);
  const bw = 56, bx0 = cx - bw / 2, by0 = cy + 32;
  ctx.fillStyle = "rgba(0,0,0,0.7)"; ctx.fillRect(bx0 - 1, by0 - 1, bw + 2, 10);
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? "#57e389" : frac > 0.25 ? "#ffd23c" : "#ff5a4e";
  ctx.fillRect(bx0, by0, bw * frac, 8);
  text(ctx, u.hp + "", cx + 33, cy - 30, 14, "#ffffff", "center", 900);
  if (u.side === "hero") {
    for (let i = 0; i < 2; i++) {
      const spent = i === 0 ? u.moved : u.acted;
      ctx.fillStyle = spent ? "#5a4a3a" : "#ffe95a";
      ctx.beginPath(); ctx.arc(cx - 8 + i * 16, cy - 44, 5, 0, 7); ctx.fill();
      ctx.strokeStyle = "#120806"; ctx.lineWidth = 1.5; ctx.stroke();
    }
  }
  ctx.restore();
}

function drawPanel(ctx, view) {
  const { state } = view;
  const px = LAYOUT.px, pw = LAYOUT.pw;
  rr(ctx, px, 108, pw, 584, 14);
  ctx.fillStyle = "rgba(24,12,7,0.92)"; ctx.fill();
  ctx.strokeStyle = "#8a4a22"; ctx.lineWidth = 2; ctx.stroke();
  text(ctx, state.map.name, px + 16, 130, 21, "#ffd9a0", "left", 900);
  text(ctx, state.map.sub, px + 16, 153, 14, "#cbb59a");
  text(ctx, "SCORE " + (view.campaignScore + state.score), px + pw - 16, 130, 16, "#ffe95a", "right", 900);
  drawTurnOrder(ctx, view, px + 16, 166);
  drawSelectedCard(ctx, view, px + 16, 226);
  drawForecastBox(ctx, view, px + 16, 356);
  drawButtons(ctx, view);
  drawLog(ctx, view, px + 16, 610);
  text(ctx, "Click: blue move · red strike · Tab next · E end · D danger",
    px + 16, 680, 12.5, "#9a8468");
}

function drawTurnOrder(ctx, view, x, y) {
  const { state } = view;
  text(ctx, "TURN ORDER", x, y, 12, "#9a8468", "left", 900);
  const order = [...heroesOf(state), ...foesOf(state)];
  order.forEach((u, i) => {
    const cx = x + 24 + i * 46;
    ctx.fillStyle = u.side === "hero" ? "rgba(55,200,255,0.18)" : "rgba(255,90,78,0.18)";
    rr(ctx, cx - 20, y + 12, 40, 34, 8); ctx.fill();
    if (view.selected && view.selected.id === u.id) {
      ctx.strokeStyle = "#ffe95a"; ctx.lineWidth = 2.5; ctx.stroke();
    }
    ctx.fillStyle = u.color;
    ctx.beginPath(); ctx.arc(cx, y + 26, 10, 0, 7); ctx.fill();
    text(ctx, u.letter, cx, y + 27, 12, "#120806", "center", 900);
    text(ctx, u.hp + "hp", cx, y + 52, 10.5, "#e8d3ae", "center", 800);
  });
}

function drawSelectedCard(ctx, view, x, y) {
  const u = view.selected;
  const pw = LAYOUT.pw - 32;
  rr(ctx, x, y, pw, 118, 11);
  ctx.fillStyle = "rgba(255,255,255,0.05)"; ctx.fill();
  ctx.strokeStyle = u ? u.color : "#5a4a3a"; ctx.lineWidth = 2; ctx.stroke();
  if (!u) {
    text(ctx, "Select a hero — blue tiles are moves,", x + 16, y + 38, 17, "#e8d3ae");
    text(ctx, "red tiles are strikes, purple is enemy danger.", x + 16, y + 64, 17, "#e8d3ae");
    return;
  }
  ctx.fillStyle = u.color;
  ctx.beginPath(); ctx.arc(x + 34, y + 40, 22, 0, 7); ctx.fill();
  text(ctx, u.letter, x + 34, y + 41, 24, "#120806", "center", 900);
  text(ctx, u.name.toUpperCase(), x + 68, y + 30, 22, "#ffffff", "left", 900);
  text(ctx, "HP " + u.hp + "/" + u.maxHp + "   MOVE " + u.move + "   RANGE " + u.range + "   DMG " + u.dmg,
    x + 68, y + 56, 16, "#ffd9a0", "left", 800);
  const bw = pw - 32;
  ctx.fillStyle = "rgba(0,0,0,0.6)"; ctx.fillRect(x + 16, y + 72, bw, 12);
  ctx.fillStyle = u.hp / u.maxHp > 0.3 ? "#57e389" : "#ff5a4e";
  ctx.fillRect(x + 16, y + 72, bw * Math.max(0, u.hp / u.maxHp), 12);
  const ability = view.abilityText || "";
  text(ctx, "★ " + ability + (u.cooldown > 0 ? "  (cooldown " + u.cooldown + ")" : ""),
    x + 16, y + 102, 15, u.cooldown > 0 ? "#9a8468" : "#ffe95a", "left", 800);
  text(ctx, (u.moved ? "○ moved" : "● move") + "  " + (u.acted ? "○ acted" : "● action"),
    x + pw - 16, y + 30, 14, "#cbb59a", "right", 800);
}

function drawForecastBox(ctx, view, x, y) {
  const pw = LAYOUT.pw - 32;
  rr(ctx, x, y, pw, 64, 11);
  ctx.fillStyle = "rgba(0,0,0,0.4)"; ctx.fill();
  ctx.strokeStyle = "#5a4a3a"; ctx.lineWidth = 1.5; ctx.stroke();
  const f = view.forecastInfo;
  if (f) {
    text(ctx, f.title, x + 14, y + 20, 16, "#ffffff", "left", 900);
    text(ctx, f.line, x + 14, y + 45, 17, f.color || "#ffd23c", "left", 900);
  } else {
    text(ctx, "Hover an enemy in red range for the damage forecast.", x + 14, y + 20, 14.5, "#cbb59a");
    text(ctx, "Cover cuts hit chance · flank +50% · high ground +3 dmg.", x + 14, y + 45, 14.5, "#9a8468");
  }
}

function drawButtons(ctx, view) {
  for (const b of view.buttons) {
    rr(ctx, b.x, b.y, b.w, b.h, 10);
    ctx.fillStyle = b.disabled ? "#3a2c20" : b.hot ? "#c63c08" : b.active ? "#1d6fb8" : "#4a3428";
    ctx.fill();
    ctx.strokeStyle = b.disabled ? "#5a4a3a" : b.hot ? "#ffb347" : "#cbb59a";
    ctx.lineWidth = 2; ctx.stroke();
    text(ctx, b.label, b.x + b.w / 2, b.y + b.h / 2 + 1, b.size || 16,
      b.disabled ? "#8a7660" : "#ffffff", "center", 900);
  }
}

function drawLog(ctx, view, x, y) {
  text(ctx, "BATTLE LOG", x, y - 8, 11, "#9a8468", "left", 900);
  view.state.log.slice(0, 3).forEach((line, i) => {
    text(ctx, "› " + line, x, y + 12 + i * 19, 13.5, i === 0 ? "#ffe9c9" : "#b49a7c");
  });
}

function drawFloaters(ctx, view) {
  for (const f of view.floaters) {
    const a = Math.max(0, 1 - f.age / 1100);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = "900 " + (f.big ? 34 : 26) + "px 'Segoe UI', system-ui, sans-serif";
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    ctx.lineWidth = 5; ctx.strokeStyle = "rgba(0,0,0,0.75)";
    const yy = f.y - f.age / 22;
    ctx.strokeText(f.text, f.x, yy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, f.x, yy);
    ctx.restore();
  }
}

function drawEndBanner(ctx, view) {
  const { state } = view;
  const win = state.over === "victory";
  const last = state.mapIndex >= 4;
  ctx.fillStyle = "rgba(8,3,1,0.62)";
  ctx.fillRect(20, 84, COLS * LAYOUT.tile, ROWS * LAYOUT.tile);
  const cx = 20 + COLS * LAYOUT.tile / 2;
  text(ctx, win ? (last ? "🏆 CAMPAIGN WON!" : "★ VICTORY ★") : "☠ DEFEAT",
    cx, 300, 54, win ? "#ffe95a" : "#ff5a4e", "center", 900);
  text(ctx, win ? state.map.name + " cleared in " + state.round + " rounds · " +
      heroesOf(state).length + " heroes standing" : "The lava claims another squad…",
    cx, 348, 21, "#ffe9c9", "center", 800);
  text(ctx, "MAP SCORE " + state.score + "   ·   CAMPAIGN " + (view.campaignScore + state.score),
    cx, 386, 24, "#ffd23c", "center", 900);
  text(ctx, win && !last ? "Press ENTER for the next map" :
    win ? "Press ENTER to play the campaign again" : "Press ENTER to retry this map",
    cx, 428, 19, "#ffffff", "center", 800);
}
