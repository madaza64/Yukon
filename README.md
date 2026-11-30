# Yukon

*Working title.* A cosy, atmospheric life simulation: live the whole life of a wild animal in a boreal forest valley in the Yukon, from birth to old age.

This repository holds the **first playable prototype**. It's a red fox kit's first evenings outside the den in late spring. It runs in any modern browser with nothing to install.

The full design and roadmap are in **[docs/DESIGN.md](docs/DESIGN.md)**.

## Play

Every push to `main` is automatically published to **GitHub Pages** (see `.github/workflows/pages.yml`).
The link will be `https://<your-username>.github.io/<repo-name>/`.

> One-time setup: in the repo on GitHub go to **Settings → Pages → Build and deployment → Source** and choose **GitHub Actions**.

## Controls

| Key | Action |
|---|---|
| W A S D | Move |
| Shift | Run (uses energy) |
| C | Sneak quietly |
| Hold Space, release | Crouch, aim with the mouse, pounce (tap to hop) |
| Hold Q / right mouse | Sniff: reveals scent plumes (voles = gold, home = blue) |
| E | Rest in the den (saves on Easy/Normal) |
| Mouse / wheel | Look around / zoom (click the game to capture the mouse) |
| J | Field journal |
| H | Controls · M mute · Esc pause |
| [ ] | Prototype only: shift the time of day |

## What's in the prototype

- Character select (red fox playable; other animals shown as "coming later"), female/male, Easy / Normal / Hardcore.
- A fixed, hand-shaped valley: meltwater river, lake, spruce and aspen forest, a meadow, an old burn with fireweed, and a fire lookout tower on a hill.
- Painterly, flat-shaded art; a day/night cycle using real sun angles for about 61°N in late spring, so the night never gets fully dark.
- Hunting: voles hear you (running is loud, sneaking is quiet), freeze or flee; sniff to find them, and use the mousing pounce to catch them.
- Survival: hunger, energy, cold water; a golden eagle that circles and dives when you linger in the open, so get under the spruce.
- Saves at the den; on death you wake at your last rest (or, on Hardcore, that life is over).
- Instinct prompts and a field journal with real Yukon natural history.
- Procedural ambience: wind, river, Swainson's thrush at dusk, loons at night.

## Running it locally (optional)

It's a static site, so any web server works:

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000.

## Tech

Plain JavaScript + [three.js](https://threejs.org) r160 (vendored in `lib/`), no build step.
