# Emerald Lab

A free, fan-made reimagining of an old favourite. It plays your own copy of Pokémon Emerald in the browser and draws a modern 3D view over it while the original story runs underneath.

**No game files are included.** There is no ROM, artwork, music or save file in this repository, and none will be added. You need your own copy of the game.

## What it changes

- A 3D view of towns, routes and rooms, with day and night, weather and shadows
- Battles staged in the place you are standing, with a moving camera
- Running from the start, indoors too, and faster text
- Tougher trainers, more Pokémon to find in the wild, and no trading needed to evolve
- Sea conditions that decide which Pokémon can carry you
- Optional hero and battle artwork, read from your own copy of Pokémon Black

The story, the rival and the Pokémon stay the same.

## Run it

You need Node.js and Python 3.

1. Install:

   ```bash
   npm ci
   ```

2. Put your own unmodified US Emerald at `roms/original.gba`, then make the modded copy. The original is never changed.

   ```bash
   python3 scripts/patch.py
   ```

3. Optional: put your own copy of Pokémon Black at `roms/black/black.nds`, then pack its artwork for the player. This has only been tested with the Japanese release.

   ```bash
   python3 scripts/black.py
   ```

4. Start it, open http://127.0.0.1:5179 and choose `roms/emerald-modded.gba`.

   ```bash
   npm run dev
   ```

Everything stays on your computer. ROMs, extracted artwork and saves are ignored by git, so please keep them out of issues and pull requests. Requests for game files will be closed.

## Legal

This is an unofficial, non-commercial fan project. It is not affiliated with, endorsed by or sponsored by Nintendo, Creatures Inc., GAME FREAK inc. or The Pokémon Company. Pokémon and all related names, characters and artwork belong to their owners, and nothing here claims any right to them.

The code written for this project is free to use under the [MIT licence](LICENSE). That licence covers this code only, not the games. The emulator is [mGBA](https://mgba.io), through [@thenick775/mgba-wasm](https://github.com/thenick775/mgba), under the Mozilla Public License 2.0. It is installed from npm and is not part of this repository. The HD test is drawn with [three.js](https://threejs.org) (MIT). Its trees and bushes come from the [Stylized Nature MegaKit](https://quaternius.com/packs/stylizednaturemegakit.html) by Quaternius (CC0).
