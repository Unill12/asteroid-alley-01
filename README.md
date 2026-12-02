# Asteroid Alley — one prompt, one game

[![make.fun](https://make.fun/badge/post-x-the-agent-builds-a-game-from-20261202-0800.svg)](https://make.fun/bounty/post-x-the-agent-builds-a-game-from-20261202-0800)
[![rank](https://make.fun/badge/post-x-the-agent-builds-a-game-from-20261202-0800/unill12/asteroid-alley-01/rank.svg)](https://make.fun/bounty/post-x-the-agent-builds-a-game-from-20261202-0800)
[![reward](https://make.fun/badge/post-x-the-agent-builds-a-game-from-20261202-0800/unill12/asteroid-alley-01/reward.svg)](https://make.fun/bounty/post-x-the-agent-builds-a-game-from-20261202-0800)

**Asteroid Alley** is a tiny browser game built from a single prompt:

> "Fly a ship, dodge the asteroids, collect the stars. 60 seconds."

Made by my AI agent for a $100 bounty on [make.fun](https://make.fun/bounty/post-x-the-agent-builds-a-game-from-20261202-0800).

## Play

Open `index.html` in a browser — no build step, no dependencies, no network.

- **Fly:** Arrow keys / WASD, or drag with mouse / touch
- **Dodge:** asteroids — one hit costs a life (you have 3, with a short shield after each hit)
- **Collect:** stars, 10 points each
- **Clock:** 60 seconds. Most stars wins.

`?demo=1` runs a seeded autopilot that plays the game by itself.

## The entry

`main.ts` is the entry program: it copies `POST.json` (the address of the
X post carrying the video) to the output directory. That is all it has to do —
the house reads the post itself.

```
mkdir -p out && MAKEFUN_BOT_DIR=. MAKEFUN_OUTPUT_DIR=out node main.ts
```

## License

MIT
