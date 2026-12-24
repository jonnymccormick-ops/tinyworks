# Tinyworks Tycoon

A cute 3D idle tycoon game for Jack and Ben, built with Claude from Kenney's free (CC0) asset packs.

**Play it at https://jonnymccormick-ops.github.io/tinyworks/** (once GitHub Pages is turned on).

Walk around a little shop: carry what the machines make to the counter, serve the queue, pick up the coins and spend them on floor squares. Each world plays differently.

## How it plays
- Drag anywhere on the screen to walk (arrow keys or WASD on a computer).
- Walk up to a machine to pick up what it makes; it stacks up in your arms.
- Walk to the orange **Drop** mat to put it on the counter. Customers queue up and take what they want.
- Stand on the green **Serve** mat so they can pay, then walk onto the yellow **Money** mat to pick up the coins. They pile up on your back.
- Stand still on a square to spend the coins on your back (a quick walk across one spends nothing; a square takes about 2 seconds to fill): new machines, faster machines, carrying more, running shoes, up to 8 workers who carry for you (the square appears after your first 5 sales), and a cashier who serves for you.
- **Belts** (after 15 sales) carry from a machine to the counter by themselves, and to the second counter too once it's open. Helpers take things to whichever counter has less. Belts and helpers also keep the back-kitchen recipe stations stocked with ingredients.
- **Drive-through** (after 3 machines): cars queue on the road and buy several things at once for 1.5 times the price.
- **Tastier food / Shinier rocks / Better tools** raise prices, and **Bigger shop** lets more customers queue.
- **VIP customers** with a gold crown want two things and pay 3 times as much, but leave after 2 minutes. **Rush hour** brings customers twice as fast and they pay 1.5 times as much.
- **Goals** at the top left: tap when green to collect a reward.
- **Bigger rooms**: a west wing, a back kitchen with recipe stations, and a south hall with a **second counter** and its own queue and cashier.
- **Events**: party orders, machines that jam (stand next to fix, or hire a mechanic) and golden items to grab.
- Build all six machines, then buy the star square to open the next world: **Snack Factory**, then **Space Mine**, then **Survival Camp**, then **Fruit Farm**, **Robot Factory**, **Pirate Cove**, **Delivery Town**, **Pit Stop**, **Haunted Hollow**, **Fort Defence**, **Arcade Hall**, **Hex Kingdom** and **Brick City**.

- **Boss battles**: now and then a big boss (a different one in each world) heads for your counter. Stand next to it to fight it for a big prize, or it grabs half the counter stock.
- **Rush mode**: the stopwatch button starts a 3-minute challenge with customers coming twice as fast. Your best in each world is saved.

## The worlds
- **Snack Factory**: the drive-through road and sneaky thieves (up to 3 at once) who grab from the counter. Thieves raid the Survival Camp too.
- **Space Mine**: an alien field past a force field. Walk into aliens and your shield zaps them for **royal jelly**. Bigger shield, **laser troopers** who hunt aliens, three **laser cannons** (each with a double-laser upgrade) that beam jelly to the jelly tank, and **alien raids** on the counter.
- **Survival Camp**: a forest past the fence. Stand next to a tree to chop logs (trees fall and grow back). Sharper axe, **lumberjacks**, three **woodcutter huts**, and a **campfire**: at night campers only come while it burns, pay 1.5 times as much, and a whole night with the fire lit pays a bonus.
- **Fruit Farm**: an orchard past the fence. Stand next to an apple tree to pick apples (they grow back). Vegetable patches grow carrots, corn, pumpkins and watermelons. **Crows** land on trees and eat apples: run over to shoo them, or build up to three **scarecrows**. **Fruit pickers** and **picker sheds** help.
- **Robot Factory**: every machine except the battery maker needs **power**. Carry batteries to the **generator** in the yard, or the factory stops. **Solar panels** charge it slowly, a **bigger generator** holds more, **robot helpers** top it up, and **rogue robots** try to steal parts.
- **Pirate Cove**: stand on the red **X** marks on the beach to dig up treasure (new ones appear). **Pirate rowboats** come in from the sea and their raiders run for your counter: catch them, or build up to three **shore cannons** to sink the boats first. A **bigger shovel**, **deckhands** and **digger shacks** help.
- **Delivery Town**: houses across the road put in **doorstep orders**. Carry what they want to their front door before the timer runs out for double pay. Later, **delivery vans** take stock from the counter and drive it round for you.
- **Pit Stop**: race cars lap the track and pull into the red **pit mats** wanting parts. Bring them over to send the car back out for double pay. Buy more **pit boxes** and hire **pit crew** to keep up.
- **Haunted Hollow**: a graveyard at night. Stand next to a ghost and your **lantern** catches it in a jar to sell. Some ghosts float into the shop to scare customers away. A **brighter lantern**, **ghost hunters** and three **ghost lamps** help.
- **Fort Defence**: UFOs fly down a dirt path towards the shop and take stock from the counter if they get there. Walk near them and your **blaster** zaps them for crystals. Build a **ballista, cannon, catapult and turret** along the path (each can be made stronger) and hire **soldiers**.
- **Arcade Hall**: buy up to six **arcade games** for the hall. Gamers play them, but only if they have **tokens**: stand on a game's pink Tokens mat to fill it and pick up the coins it has made. **Attendants** fill games for you.
- **Hex Kingdom**: an island kingdom. Buy **new pieces of land**; each one makes **royal gold**. Walk onto your land to collect it. Full land sends gold to the cart, and **villagers** collect it too.
- **Brick City**: make coloured bricks, start up to four **building sites** and carry bricks to them floor by floor. Every finished floor pays **rent** on the site's mat. **Builders** carry bricks for you.
- A world with a cashier and at least one worker keeps earning while you are away (up to 4 hours).
- Progress is saved on the device (localStorage, key `tinyworks-save-v2`).

## Files
- `index.html`, `game.js` (three.js scene, loop, UI), `data.js` (worlds, numbers, save).
- `assets/<kit>.json`: the GLB models packed as base64, because the Claude page host can't serve .glb files. The .glb originals sit in `assets/<kit>/`; run `python3 tools/pack_models.py` after changing them.
- `icons/` (Kenney previews), `sfx/` (Kenney sounds converted to mp3 for iPad Safari).
