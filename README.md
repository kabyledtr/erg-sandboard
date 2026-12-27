# ERG

Sandboard down endless dunes with a storm on your back, and ride the giant worm when it comes up under your board. Dune inspired, runs in the browser, built with Three.js and WebGL 2.

**[Play it here](https://erg-sandboard.vercel.app)**: free, no install. Best on a computer, with the sound on.

![A giant worm rises out of the sand under the rider](docs/worm.gif)

| | |
|---|---|
| ![The rider standing on the worm](docs/rider.jpg) | ![The worm opens its mouth](docs/mouth.jpg) |
| ![The giant worm leaps in front of the sun](docs/leap.jpg) | ![Riding through a village](docs/town.jpg) |
| ![A herd of tall walkers](docs/walkers.jpg) | ![A flip above the dunes](docs/flip.jpg) |

## Run it yourself

```bash
npm install
npm run dev
```

Then open http://localhost:5188.

| Key | What it does |
|---|---|
| ← → | Carve on the ground, spin in the air |
| ↑ ↓ | Flip in the air. ↓ also brakes on the ground |
| Space | Hold to tuck, release to jump. Hold in the air to grab |
| C | Look back at the storm |
| R | Restart |
| Esc | Pause menu: sound, picture quality, start over |
| M | Sound on or off |

Landings never fail. Clip a rock and you bounce off it, hit it fast and you fall, roll and get back up. Two things end a ride: the storm, and what lives under the sand. Now and then the biggest one comes up under your board and carries you: steer it with ← →, press Space to jump off. There is no score and nothing is written on the screen while you ride.

A gamepad works too. The dunes change every day and are the same for everyone. Add `?seed=7` to the address to ride a fixed one.

## Other riders

Four riders are played by the game. They use the same physics and keys as you, react late, show off and sometimes stop in a village. Real people take their place when they are around.

Your longest run of the day comes back as a ghost. To see other people live, start the small relay and point the game at it:

```bash
npm run relay
VITE_RELAY=wss://your-relay.example npm run build
```

On localhost the game finds the relay by itself. It passes positions around and stores nothing on disk.

## Slower computers

The game picks a quality level from the graphics card, then lowers it if the frame rate drops. Force one with `?q=low`, `?q=mid` or `?q=high`. `?mute` starts without sound.

## How it works

- `src/terrain.js`: the dune height function, written once in GLSL to draw it and once in JS to ride it.
- `src/cascades.js`: normals and long dune shadows, baked on the GPU around the rider.
- `src/sand.js`: ripples, glints, blowing sand and the board's trail.
- `src/rider.js`: the rider has no animation clips. The pose is solved every frame.
- `src/physics.js`: carving, jumps, flips, landings and knocks.
- `src/ground.js` and `src/ramps.js`: ramps and terraces standing on the sand.
- `src/board.js`: the board and its bindings, built from code.
- `src/trail.js`: the bed and banks that boards press into the sand.
- `src/village.js`: villages built from code: houses, doors, stalls, wells, wind towers, dew masts and shade sails.
- `src/people.js`: the villagers and their camels.
- `src/bots.js`: the riders played by the game.
- `src/birds.js`: flocks that take off when you come.
- `src/ragdoll.js`: falls, and the storm picking you up, simulated with 13 points and the sticks between them.
- `src/creature.js` and `src/worm.js`: what lives under the sand, and riding it.
- `src/beasts.js`: hoppers, foxes and herds of tall walkers. Their models are built by `tools/beasts.py`.
- `src/monuments.js`: stone blades, stepped halls and wrecked machines.
- `src/gear.js`: the hood, mask, harness and cape. The cape is a small cloth simulation.
- `src/net.js` and `server/relay.mjs`: ghosts and live riders.
- `src/audio.js`: mixes real recordings (`public/sounds`, all CC0, see `public/sounds/CREDITS.md`) with the ride. There is no music.

The rider's body, the villagers and the camel were generated with Meshy. Everything else is code.

Made with Claude Opus 5.6. An original game, not affiliated with Dune or its owners.

[MIT licence](LICENSE).
