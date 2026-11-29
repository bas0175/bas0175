# Prototype: the sphere room

A standalone test of a puzzle space for the deep ways. Now in the game as the round hall (`game/src/sphere.js`, `SPHERE` in `game/pilgrimage.html`); this prototype is kept for reference.

She walks east along a passage and drops into a great round chamber, as if into a sphere entered two thirds of the way up. The way on is a passage high on the far side, out of reach. Stomping (**S**) or calling out (**E**) shakes boulders wedged in the roof: each time they sag and dust falls. On the third or fourth time (chosen at random each try) they come down and settle as steps on the far side. She climbs them, jumps, and pulls herself up into the passage out.

Controls: ← → run, Space jump (hold for height), S stomp, E call, R restart.

- `src/main.js`: everything. Gameplay is 2D in the game's coordinates and movement numbers (run 237, jump 760, gravity 1800, the same ledge catch as the shaft); the 3D view only draws it. The camera pulls back inside the chamber so the whole sphere and its roof are in view.
- Veyra's sprite sheet comes from `game25d/assets`.
- Sounds are synthesized placeholders.

```
npm install        # or link node_modules from game25d
npm run build      # dist/prototype-sphere-room.html, one self-contained file
node play.mjs      # scripted playthrough with screenshots in shots/
```
