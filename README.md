# Tinyworks Tycoon

A cute 3D idle tycoon game for Jack and Ben, built with Claude from Kenney's free (CC0) asset packs.

**Play it at https://jonnymccormick-ops.github.io/tinyworks/** (once GitHub Pages is turned on).

Tap a machine to make something, watch it ride the belt to the shop and turn into coins, then level up, hire helpers and buy boosts.

## Worlds
1. **Snack Factory:** cookies, donuts, burgers, pizza, ice cream, party cakes. Customers walk up to the shop.
2. **Space Mine** (unlock with 1T snack coins): moon rocks, star crystals, meteors, rocket fuel, rovers, satellites. A cargo rocket launches from the pad.
3. **Survival Camp** (unlock with 1T space credits): logs, stones, fish, planks, metal, tents, beside a campfire and a trading post.

## How it plays
- Tap a machine (or its picture in the list) to make one item. Tapping a busy line hurries it.
- Level up a line to earn more; levels 10, 25, 50, 100, 150, 200, 300 and 400 make it twice as fast.
- Hire a helper and the line runs by itself, in every world, and while the game is closed (up to 8 hours).
- Boosts multiply what a line (or everything) earns.
- A glowing gift box floats by every minute or so: tap it for a bonus.
- Progress is saved on the device (localStorage, key `tinyworks-save-v1`).

## Files
- `index.html`, `game.js` (three.js scene, loop, UI), `data.js` (worlds, numbers, save).
- `assets/<kit>.json`: the GLB models packed as base64, because the Claude page host can't serve .glb files. The .glb originals sit in `assets/<kit>/`; run `python3 tools/pack_models.py` after changing them.
- `icons/` (Kenney previews), `sfx/` (Kenney sounds converted to mp3 for iPad Safari).
