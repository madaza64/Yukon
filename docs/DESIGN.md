# Project Yukon — Design & Development Plan

*Working title. Living document — update as decisions are made.*

## 1. Vision

A cosy, atmospheric life-simulation set in a boreal forest valley in the Yukon.
You choose an animal and its sex, are born as a tiny young animal, and live a
**full, realistic life cycle** — learning to hunt, surviving the seasons,
raising young of your own, and eventually growing old. It should feel like a
nature documentary you can walk around in: calm, beautiful, honest about how
wild animals really live, and quietly educational.

**Pillars**

1. **Atmosphere first** — light, weather, sound and silence do the storytelling.
2. **Authentic ecology** — real behaviours, real species, real seasons. If an animal wouldn't do it, you don't do it.
3. **A whole life** — the arc from birth to old age is the "main quest".
4. **Learn by living** — education is woven into play, never a lecture.
5. **Cosy, not toothless** — death is real, but the tone stays gentle and respectful.

**Audience:** everyone / family. Nature-documentary tone; predation shown tastefully, never gory.

## 2. Art direction

- **Style:** stylised, painterly flat-colour 3D. Simple shapes, flat shading, strong
  colour gradients and layered silhouetted ridgelines fading into atmospheric haze.
  (Not photorealism. A realistic style stays an option for much later.)
- **Mood:** golden-hour warmth. Warm/cool colour contrast, long shadows,
  a full day–night cycle with rich sunrises and sunsets, stars and (later) aurora.
- **Camera:** third person (first person is a future toggle).
- **Animation:** procedural, characterful motion on simple meshes for the prototype;
  hand-keyed or motion-matched animation later.

## 3. Core loop (per life stage)

Explore → sense (sniff, listen) → find food / avoid danger → return to den / rest →
discover (journal) → reach a **milestone** → time jumps forward, you age.

### Survival & difficulty (decided)

| Difficulty | Predators | Saving | On death |
|---|---|---|---|
| **Easy** | Rarely succeed | Save anytime at the den | Reload last save |
| **Normal** | Realistic | Save at the den | Reload last save |
| **Hardcore** | Realistic | No saves | Permanent. That life is over (reflection screen) |

Needs: **hunger**, **energy/stamina**, later **warmth** (winter) and **thirst**.

### Ageing: milestones (decided, alternatives parked)

Life stages advance through **story milestones**, like key story beats in a big RPG.
Each plays a short cinematic, time jumps ahead, and the animal changes (size, abilities, world reactions).

Red fox example arc:
1. **Kit** (spring): born in the den, first steps outside, mousing practice near the den.
2. **Juvenile** (summer): first solo hunt; the family begins to disperse.
3. **Dispersal** (autumn): leave home, find your own territory.
4. **First winter**: hunt voles under snow by sound; survive the cold.
5. **Mating** (late winter): find a mate, dig a den.
6. **Parent** (spring): raise your own kits.
7. **Elder / end of life**: a quiet, dignified final chapter, with a reflection on the life lived.

*Parked alternatives to test later:* seasons as freely-explored chapters; a continuous clock; a hybrid of seasons and milestones.

## 4. Animals (character select)

Pick an animal and **female / male** at the start. Sex affects realistic behaviours (e.g. who tends the den, antler growth for moose, territory roles).

| Animal | Status | Why it's interesting |
|---|---|---|
| **Red fox** | **Demo** | Hunter and hunted; mousing pounce; family den life |
| Snowshoe hare | Planned | Prey perspective; coat colour change; lynx cycle |
| Canada lynx | Planned | Ambush predator; tied to the hare population cycle |
| Moose | Planned | Calf-mother bond; scale; wetlands |
| Grizzly bear | Planned | Hibernation, salmon runs, long cub-hood |
| Common raven | Planned | Flight; intelligence; follows other predators |
| Beaver / caribou / wolf | Ideas | Ecosystem engineer / migration / pack life |

## 5. The world

- **Demo:** one **fixed, hand-shaped valley** (a deterministic layout, the same every time).
- **Later decision checkpoint:** stay fixed and handcrafted, or go endless/procedural (or a hybrid: fixed core valley, generated wilderness around it). We decide after testing the base open world.
- Landmarks: river, small lake, spruce/aspen forest, meadows of fireweed, rocky ridges,
  a **fire lookout tower** with a resident park ranger, hiking trail.
- A **map** (fox-style: scent-and-memory map rather than a paper map) is likely needed once the world grows.

### Humans
Rare and meaningful: occasional hikers on the trail, and the **park ranger at the fire tower**,
who animals can watch and approach. The ranger is a natural voice for ecological facts.

## 6. Education (to be validated by playtests)

All three below will be prototyped; we keep what tests best.
- **Instinct prompts:** short in-world hints ("A vole rustles beneath the grass…") that teach real behaviour.
- **Field journal:** illustrated entries unlocked by discovering species, plants, tracks and behaviours, each with a real fact.
- **Ranger conversations:** the ranger talks (to themselves, or to hikers) about the valley's ecology.
- *(Possible)* life-stage recaps at each milestone.

Facts should be reviewed against reputable sources (Yukon Government Environment, Parks Canada, etc.) before release.

## 7. Technology

- **Prototype:** Three.js (WebGL) in the browser, no build step. Runs on any laptop, nothing to install.
- **Hosting:** GitHub repository; GitHub Actions publishes each push to **GitHub Pages** — you play from a link.
- **Saves:** browser local storage (prototype).
- **Later:** if the scope grows (rich animation, large worlds, consoles), evaluate moving to a full engine (Godot is a strong candidate and also exports to the web).

## 8. Roadmap

| Phase | Goal | Output |
|---|---|---|
| **0. Plan** ✅ | Interview, vision, scope | This document |
| **1. Vertical slice demo** ← *now* | Prove the base open world feels good | Fox kit in a small spring valley: explore, day/night, atmosphere, sniff & pounce hunting, hunger/stamina, eagle threat, den saves, difficulties, instinct prompts |
| 2. Feel pass | Iterate on movement, camera, lighting, sound from your feedback | Tuned demo |
| 3. Life & time | First milestone (kit → juvenile), cinematic, field journal, ranger at the tower | Milestone prototype |
| 4. World decision | Fixed vs endless vs hybrid; map design; world size | Decision + larger valley |
| 5. Second animal | Snowshoe hare (prey perspective) to validate the multi-animal structure | Character select becomes real |
| 6. Seasons | Summer, autumn, winter visuals and behaviours | Full-year cycle |
| 7. Full fox life | All milestones end-to-end | First complete playthrough |
| 8+. Expansion | More animals, first-person toggle, art upgrade, engine decision | — |

## 9. Open questions

- How long should a full life take to play? (e.g. 4–8 hours per animal?)
- Can lives connect, e.g. play as your own offspring next, or as a different species in the same valley?
- Should animals you've played appear in other playthroughs (shared valley memory)?
- Music: ambient-only, or a light score?
- Do multiple animal stories intersect (the fox you were is hunted by the lynx you are)?
