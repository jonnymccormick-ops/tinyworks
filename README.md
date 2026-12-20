# Tinyworks Tycoon

A cute 3D idle tycoon game for Jack and Ben, built with Claude from Kenney's free (CC0) asset packs.

**Play it at https://jonnymccormick-ops.github.io/tinyworks/** (once GitHub Pages is turned on).

Tap a machine to make something, watch it ride the belt to the shop and turn into coins, then level up, hire helpers and buy boosts.

## How it plays
- Drag anywhere on the screen to walk (arrow keys or WASD on a computer).
- Walk up to a machine to pick up what it makes; it stacks up in your arms.
- Walk to the orange **Drop** mat to put it on the counter. Customers queue up and take what they want.
- Stand on the green **Serve** mat so they can pay, then pick up the coins by the counter.
- Stand on a square to spend coins on it: new machines, faster machines, carrying more, running shoes, up to 8 workers who carry for you (the square appears after your first 5 sales), and a cashier who serves for you.
- **Belts** (after 15 sales) carry from a machine to the counter by themselves.
- **Drive-through** (after 3 machines): cars queue on the road and buy several things at once for 1.5 times the price.
- **Tastier food / Shinier rocks / Better tools** raise prices, and **Bigger shop** lets more customers queue.
- **VIP customers** with a gold crown want two things and pay 3 times as much, but leave after 2 minutes. **Rush hour** brings customers twice as fast and they pay 1.5 times as much.
- **Goals** at the top left: tap when green to collect a reward.
- Build all six machines, then buy the star square to open the next world: **Snack Factory**, then **Space Mine**, then **Survival Camp**.
- A world with a cashier and at least one worker keeps earning while you are away (up to 4 hours).
- Progress is saved on the device (localStorage, key `tinyworks-save-v2`).

## Files
- `index.html`, `game.js` (three.js scene, loop, UI), `data.js` (worlds, numbers, save).
- `assets/<kit>.json`: the GLB models packed as base64, because the Claude page host can't serve .glb files. The .glb originals sit in `assets/<kit>/`; run `python3 tools/pack_models.py` after changing them.
- `icons/` (Kenney previews), `sfx/` (Kenney sounds converted to mp3 for iPad Safari).
