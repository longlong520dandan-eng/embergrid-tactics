# Embergrid Tactics

[![make.fun](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/longlong520dandan-eng/embergrid-tactics/rank.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)
[![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/longlong520dandan-eng/embergrid-tactics/reward.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600)

A complete, original turn-based tactics game for the desktop browser. Lead four
heroes — Kael the Blade, Wren the Archer, Sable the Pyromancer and Mira the
Cleric — across three ember-lit battlefields against the Ember Warden's host.
Plain static files, zero network requests, synthesized sound, no libraries.

![Mid-battle: movement range, attack range, turn order and the shrine objective](screenshots/1-cover.jpg)

## How to play

Win each battle by **defeating every foe**, or by ending your turn with a hero
standing on the glowing **Ember Shrine**. Lose if all four heroes fall. Heroes
recover most of their HP between the three battles; the enemy grows tougher.

1. Click a hero (or press **Tab**). **Blue tiles** are the movement range
   (Dijkstra over terrain costs); the **red outline** is the attack range.
2. Click a blue tile to move, then click a foe to see the **damage preview**:
   hit chance, expected damage, whether it is lethal, and the counterattack
   you would take. Click the foe again to strike.
3. Use each hero's **skill** when it matters, then **End Turn** and watch the
   enemy phase resolve with full battle-log narration.

![Damage preview with hit chance, damage and counterattack](screenshots/2-preview.jpg)

## Mechanics

- **Terrain matters.** Forest gives cover (−20% chance to be hit); highland
  grants ranged units +1 range and +10% hit; rivers and ruined walls block
  movement, and walls block shots; bridges are the only river crossings.
- **Four distinct heroes**, each with its own silhouette, movement, range and
  cooldown skill: *Ember Charge* (160% damage + shove), *Piercing Volley*
  (cross-shaped area), *Ember Nova* (3×3 blast) and *Mending Light* (heal).
- **Six foes per battle** — goblins, brutes, hexers, stingers and the elite
  Ember Warden — driven by an AI that evaluates every reachable tile, prefers
  kills and weak targets, and uses cover and highlands.
- **Readable combat:** hit/miss/critical feedback, floating damage numbers,
  projectiles, screen shake, counterattacks, a turn-order roster showing who
  has acted and skill cooldowns, and a scrolling battle log.
- **Three hand-built maps** with rising enemy stats and a campaign ending.

![Sable's Ember Nova targeting a 3×3 area](screenshots/3-skill.jpg)

## Controls

| Input | Action |
| --- | --- |
| Mouse click | Select hero / move / target / confirm attack |
| Mouse hover | Tile & unit info, damage preview |
| WASD / arrow keys | Move the cursor |
| Enter / Space | Confirm at cursor |
| Tab | Next ready hero |
| X / Q / Z / U | Attack mode / skill / wait / undo move |
| E | End turn |
| H / M / R | Help / mute / restart |

## Running

Open `game/index.html` in any desktop browser — it works fully offline.
`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/`
to the output directory and writes `dossier.json` via the vendored
`vendor/makefun-game.ts` library:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html` — page shell
- `game/src/game.js` — the whole game: data, rules, AI, rendering, input, audio
- `screenshots/` — real rendered screenshots (the first is the cover)
- `main.ts`, `vendor/makefun-game.ts` — make.fun hand-in

![Victory screen](screenshots/4-victory.jpg)

MIT licensed — see [LICENSE](LICENSE).
