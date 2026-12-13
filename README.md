# EMBERLINE TACTICS — 5 Maps · 3 Hero Classes · 2 Shrines · Rising Lava

A turn-based tactics game in a volcanic ruin. Command a Blade, an Archer and a
Pyro across five hand-built maps: blue tiles move, red tiles strike, purple
tiles show where enemies can hit you next turn. Capture both shrines or break
the enemy guard before the lava eats the floor row by row.

- Positioning matters: half/full cover cuts hit chance, high ground adds
  damage, and flanking a target with an ally beside it deals +50%.
- Every shot shows a forecast first — hit chance, damage, and why.
- Abilities combine: Dash Strike, cross-shaped Volley, 3x3 Meteor.
- Enemy AI hunts your weakest hero and uses cover; the Magma Lord waits on
  map 5.

Play: `node serve.ts`, then open http://localhost:8080 (keyboard + mouse:
click to move/strike, Tab next hero, E end turn, D danger field, M sound).
Static files under `game/`, no build step, no network requests. MIT license.
