// Tinyworks Tycoon: worlds, prices and the save. No three.js in here, so node can test it.

export const SAVE_KEY = 'tinyworks-save-v2';
export const OFFLINE_CAP = 4 * 3600; // seconds of away earnings at most

// The same number shape in every world; each world has its own money.
const PRICE = [2, 5, 12, 30, 75, 180];        // paid per item sold
const MAKE = [1.6, 2.2, 2.8, 3.4, 4.0, 4.6];   // seconds per item at machine level 1
const BUILD = [0, 60, 300, 1200, 4500, 15000]; // cost to build each machine (the first is free)

function lines(defs) { return defs.map((d, i) => ({ ...d, price: d.price || PRICE[i], make: MAKE[i], build: BUILD[i] })); }
// Recipe stations in the back kitchen: take one of each input, make something worth much more.
function recipes(defs) { return defs.map((d, k) => ({ ...d, in: k ? [2, 3] : [0, 1], price: Math.round((PRICE[k ? 2 : 0] + PRICE[k ? 3 : 1]) * 2.5), make: 3, build: k ? 9000 : 2500 })); }

export const WORLDS = [
  {
    id: 'snack', name: 'Snack Factory', coin: 'coins',
    sky: [0xffe1b8, 0xffb6c8], ground: 0xf6d9a8, floor: 0xffe9c9, counterColor: 0xff8a5c,
    register: ['shop', 'cash-register'], hero: ['chars', 'character-male-b'], worker: ['chars', 'character-worker'], cashier: ['shop', 'character-employee'],
    customers: ['character-female-a', 'character-male-a', 'character-female-b', 'character-male-c', 'character-female-c', 'character-male-e', 'character-female-d'], customerKit: 'chars',
    lines: lines([
      { name: 'Cookies', item: ['food', 'cookie-chocolate'], src: ['factory', 'machine'], icon: 'cookie-chocolate' },
      { name: 'Donuts', item: ['food', 'donut-sprinkles'], src: ['factory', 'machine-window'], icon: 'donut-sprinkles' },
      { name: 'Burgers', item: ['food', 'burger-cheese'], src: ['factory', 'machine-fortified'], icon: 'burger-cheese' },
      { name: 'Pizza', item: ['food', 'pizza'], src: ['factory', 'machine'], icon: 'pizza' },
      { name: 'Ice cream', item: ['food', 'ice-cream'], src: ['factory', 'machine-window'], icon: 'ice-cream' },
      { name: 'Party cakes', item: ['food', 'cake-birthday'], src: ['factory', 'machine-fortified'], icon: 'cake-birthday' },
    ]),
    recipes: recipes([
      { name: 'Cookie sundaes', item: ['food', 'sundae'], src: ['factory', 'hopper-round'], icon: 'sundae' },
      { name: 'Party boxes', item: ['food', 'pizza-box'], src: ['factory', 'hopper-round'], icon: 'pizza-box' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-male-e'],
  },
  {
    id: 'space', name: 'Space Mine', coin: 'credits',
    sky: [0x1b1442, 0x4a2a7a], ground: 0x5a4a80, floor: 0x7d6ea6, counterColor: 0x5fa8ff,
    register: ['space', 'machine_generator'], hero: ['space', 'astronautA'], worker: ['chars', 'character-soldier'], cashier: ['space', 'astronautB'],
    customers: ['astronautA', 'astronautB'], customerKit: 'space',
    lines: lines([
      { name: 'Royal jelly', item: ['proc', 'jelly'], src: ['space', 'machine_barrel'], icon: 'royal-jelly', aliens: true, wild: true, price: 4 },
      { name: 'Star crystals', item: ['space', 'rock_crystals'], src: ['space', 'rock_crystalsLargeA'], icon: 'rock_crystals' },
      { name: 'Meteors', item: ['space', 'meteor'], src: ['space', 'meteor_detailed'], icon: 'meteor' },
      { name: 'Rocket fuel', item: ['space', 'barrel'], src: ['space', 'machine_barrelLarge'], icon: 'barrel' },
      { name: 'Moon rovers', item: ['space', 'rover'], src: ['space', 'hangar_smallA'], icon: 'rover' },
      { name: 'Satellites', item: ['space', 'satelliteDish'], src: ['space', 'satelliteDish_large'], icon: 'satelliteDish' },
    ]),
    recipes: recipes([
      { name: 'Crystal cores', item: ['space', 'rock_crystalsLargeB'], src: ['space', 'machine_wireless'], icon: 'rock_crystalsLargeB' },
      { name: 'Rocket noses', item: ['space', 'rocket_topA'], src: ['space', 'machine_wireless'], icon: 'rocket_topA' },
    ]),
    thief: ['space', 'alien'], mechanic: ['space', 'astronautA'],
  },
  {
    id: 'camp', name: 'Survival Camp', coin: 'gold',
    sky: [0xbfe8ff, 0xd8f5c8], ground: 0x8fcf6a, floor: 0xd9c08f, counterColor: 0xb7794a,
    register: ['camp', 'chest'], hero: ['chars', 'character-male-c'], worker: ['chars', 'character-worker'], cashier: ['chars', 'character-knight'],
    customers: ['character-soldier', 'character-female-d', 'character-male-a', 'character-female-b'], customerKit: 'chars',
    lines: lines([
      { name: 'Logs', item: ['camp', 'resource-wood'], src: ['camp', 'resource-wood'], icon: 'resource-wood', chop: true, wild: true, price: 3 },
      { name: 'Stones', item: ['camp', 'resource-stone'], src: ['camp', 'rock-a'], icon: 'resource-stone' },
      { name: 'Fish', item: ['camp', 'fish-large'], src: ['camp', 'campfire-fishing-stand'], icon: 'fish-large' },
      { name: 'Planks', item: ['camp', 'resource-planks'], src: ['camp', 'workbench'], icon: 'resource-planks' },
      { name: 'Metal', item: ['camp', 'metal-panel'], src: ['camp', 'workbench-anvil'], icon: 'metal-panel' },
      { name: 'Tents', item: ['camp', 'tent-canvas'], src: ['camp', 'tent-canvas'], icon: 'tent-canvas' },
    ]),
    recipes: recipes([
      { name: 'Campfire kits', item: ['camp', 'campfire-pit'], src: ['camp', 'workbench-grind'], icon: 'campfire-pit' },
      { name: 'Fish buckets', item: ['camp', 'bucket'], src: ['camp', 'workbench-grind'], icon: 'bucket' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-soldier'],
  },
  {
    id: 'farm', name: 'Fruit Farm', coin: 'coins',
    sky: [0xcdeeff, 0xfff1c2], ground: 0x9ad36a, floor: 0xe9cf9b, counterColor: 0xe2574c,
    register: ['camp', 'chest'], hero: ['chars', 'character-male-a'], worker: ['chars', 'character-worker'], cashier: ['chars', 'character-female-c'],
    customers: ['character-female-a', 'character-male-b', 'character-female-d', 'character-male-e', 'character-female-b'], customerKit: 'chars',
    lines: lines([
      { name: 'Apples', item: ['food', 'apple'], src: ['camp', 'barrel-open'], icon: 'apple', pick: true, wild: true, price: 3 },
      { name: 'Carrots', item: ['food', 'carrot'], src: ['proc', 'bed:carrot'], icon: 'carrot' },
      { name: 'Corn', item: ['food', 'corn'], src: ['proc', 'bed:corn'], icon: 'corn' },
      { name: 'Pumpkins', item: ['food', 'pumpkin'], src: ['proc', 'bed:pumpkin'], icon: 'pumpkin' },
      { name: 'Watermelons', item: ['food', 'watermelon'], src: ['proc', 'bed:watermelon'], icon: 'watermelon' },
      { name: 'Honey', item: ['food', 'honey'], src: ['camp', 'structure'], icon: 'honey' },
    ]),
    recipes: recipes([
      { name: 'Apple pies', item: ['food', 'pie'], src: ['food', 'pot-stew'], icon: 'pie' },
      { name: 'Salads', item: ['food', 'salad'], src: ['food', 'pot-stew'], icon: 'salad' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-male-c'],
  },
  {
    id: 'robot', name: 'Robot Factory', coin: 'bolts',
    sky: [0xdde6f3, 0xaebbd8], ground: 0x8b94a8, floor: 0xcdd2dd, counterColor: 0xffb020,
    register: ['factory', 'screen-small'], hero: ['chars', 'character-female-c'], worker: ['chars', 'character-robot'], cashier: ['chars', 'character-robot'],
    customers: ['character-female-a', 'character-male-b', 'character-soldier', 'character-male-e', 'character-female-d'], customerKit: 'chars',
    lines: lines([
      { name: 'Batteries', item: ['proc', 'battery'], src: ['factory', 'machine'], icon: 'battery' },
      { name: 'Cogs', item: ['factory', 'cog-a'], src: ['factory', 'machine-window'], icon: 'cog-a' },
      { name: 'Boxes', item: ['factory', 'box-small'], src: ['factory', 'hopper-high-round'], icon: 'box-small' },
      { name: 'Pipes', item: ['factory', 'pipe-large'], src: ['factory', 'machine-fortified'], icon: 'pipe-large' },
      { name: 'Screens', item: ['factory', 'screen-small'], src: ['factory', 'scanner-high'], icon: 'screen-small' },
      { name: 'Robot arms', item: ['factory', 'robot-arm-a'], src: ['factory', 'crane'], icon: 'robot-arm-a' },
    ]),
    recipes: recipes([
      { name: 'Gear boxes', item: ['factory', 'box-wide'], src: ['factory', 'machine-bed'], icon: 'box-wide' },
      { name: 'Mini robots', item: ['chars', 'character-robot'], src: ['factory', 'machine-bed'], icon: 'character-robot' },
    ]),
    thief: ['chars', 'character-robot'], mechanic: ['chars', 'character-worker'],
  },
  {
    id: 'pirate', name: 'Pirate Cove', coin: 'doubloons',
    sky: [0xbfeaff, 0xfff0c9], ground: 0xf0d79a, floor: 0xc99a62, counterColor: 0x8a5a33,
    register: ['pirate', 'chest'], hero: ['chars', 'character-male-e'], worker: ['chars', 'character-raider'], cashier: ['chars', 'character-female-d'],
    customers: ['character-female-a', 'character-male-b', 'character-soldier', 'character-male-c', 'character-female-b'], customerKit: 'chars',
    lines: lines([
      { name: 'Treasure', item: ['pirate', 'chest'], src: ['pirate', 'structure-platform'], icon: 'chest', dig: true, wild: true, price: 4 },
      { name: 'Bottles', item: ['pirate', 'bottle'], src: ['pirate', 'crate-bottles'], icon: 'bottle' },
      { name: 'Barrels', item: ['pirate', 'barrel'], src: ['pirate', 'structure'], icon: 'barrel-pirate' },
      { name: 'Cannonballs', item: ['pirate', 'cannon-ball'], src: ['pirate', 'cannon-mobile'], icon: 'cannon-ball' },
      { name: 'Pirate flags', item: ['pirate', 'flag-pirate'], src: ['pirate', 'mast'], icon: 'flag-pirate' },
      { name: 'Model ships', item: ['pirate', 'ship-small'], src: ['pirate', 'tower-complete-small'], icon: 'ship-small' },
    ]),
    recipes: recipes([
      { name: 'Treasure maps', item: ['pirate', 'bottle-large'], src: ['pirate', 'structure-roof'], icon: 'bottle-large' },
      { name: 'Ship kits', item: ['pirate', 'crate'], src: ['pirate', 'structure-roof'], icon: 'crate' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-male-a'],
  },
  {
    id: 'town', name: 'Delivery Town', coin: 'coins',
    sky: [0xcfeaff, 0xe6f7ff], ground: 0x8fd17a, floor: 0xe4dccb, counterColor: 0x3c8dff,
    register: ['shop', 'cash-register'], hero: ['chars', 'character-male-b'], worker: ['chars', 'character-worker'], cashier: ['shop', 'character-employee'],
    customers: ['character-female-a', 'character-male-a', 'character-female-c', 'character-male-c', 'character-female-d'], customerKit: 'chars',
    lines: lines([
      { name: 'Parcels', item: ['cars', 'box'], src: ['factory', 'machine'], icon: 'box' },
      { name: 'Pizzas', item: ['food', 'pizza-box'], src: ['factory', 'machine-window'], icon: 'pizza-box' },
      { name: 'Burgers', item: ['food', 'burger-cheese'], src: ['factory', 'machine-fortified'], icon: 'burger-cheese' },
      { name: 'Ice cream', item: ['food', 'ice-cream'], src: ['factory', 'machine-window'], icon: 'ice-cream' },
      { name: 'Cakes', item: ['food', 'cake-birthday'], src: ['factory', 'machine-fortified'], icon: 'cake-birthday' },
      { name: 'Toy cars', item: ['cars', 'taxi'], src: ['factory', 'hopper-high-round'], icon: 'taxi' },
    ]),
    recipes: recipes([
      { name: 'Party packs', item: ['food', 'sundae'], src: ['factory', 'hopper-round'], icon: 'sundae' },
      { name: 'Gift boxes', item: ['toycar', 'item-box'], src: ['factory', 'hopper-round'], icon: 'item-box' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-male-e'],
  },
  {
    id: 'race', name: 'Pit Stop', coin: 'coins',
    sky: [0xd5ecff, 0xfde7c2], ground: 0x86c96a, floor: 0xd8d8de, counterColor: 0xe2392f,
    register: ['factory', 'screen-small'], hero: ['chars', 'character-female-c'], worker: ['chars', 'character-worker'], cashier: ['chars', 'character-male-a'],
    customers: ['character-female-a', 'character-male-b', 'character-soldier', 'character-male-e', 'character-female-d'], customerKit: 'chars',
    lines: lines([
      { name: 'Tyres', item: ['cars', 'wheel-racing'], src: ['factory', 'machine'], icon: 'wheel-racing' },
      { name: 'Bumpers', item: ['cars', 'debris-bumper'], src: ['factory', 'machine-window'], icon: 'debris-bumper' },
      { name: 'Spoilers', item: ['cars', 'debris-spoiler-a'], src: ['factory', 'machine-fortified'], icon: 'debris-spoiler-a' },
      { name: 'Doors', item: ['cars', 'debris-door'], src: ['factory', 'hopper-high-round'], icon: 'debris-door' },
      { name: 'Engines', item: ['cars', 'debris-drivetrain'], src: ['factory', 'scanner-high'], icon: 'debris-drivetrain' },
      { name: 'Trophies', item: ['arena', 'trophy'], src: ['factory', 'crane'], icon: 'trophy' },
    ]),
    recipes: recipes([
      { name: 'Race kits', item: ['toycar', 'item-box'], src: ['factory', 'machine-bed'], icon: 'item-box' },
      { name: 'Gold cups', item: ['toycar', 'item-coin-gold'], src: ['factory', 'machine-bed'], icon: 'item-coin-gold' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-worker'],
  },
  {
    id: 'ghost', name: 'Haunted Hollow', coin: 'coins',
    sky: [0x2e2a5c, 0x6b5a9e], ground: 0x4c5a45, floor: 0x77708a, counterColor: 0x6b4aa0,
    register: ['grave', 'candle-multiple'], hero: ['chars', 'character-male-c'], worker: ['grave', 'character-keeper'], cashier: ['grave', 'character-vampire'],
    customers: ['character-female-a', 'character-male-a', 'character-female-b', 'character-male-e', 'character-female-c'], customerKit: 'chars',
    lines: lines([
      { name: 'Ghost jars', item: ['grave', 'lantern-glass'], src: ['grave', 'crypt'], icon: 'lantern-glass', ghost: true, wild: true, price: 4 },
      { name: 'Candles', item: ['grave', 'candle'], src: ['grave', 'altar-wood'], icon: 'candle' },
      { name: 'Pumpkins', item: ['grave', 'pumpkin-carved'], src: ['grave', 'fire-basket'], icon: 'pumpkin-carved' },
      { name: 'Shovels', item: ['grave', 'shovel-dirt'], src: ['grave', 'crypt-small'], icon: 'shovel-dirt' },
      { name: 'Spooky urns', item: ['grave', 'urn-round'], src: ['grave', 'altar-stone'], icon: 'urn-round' },
      { name: 'Golden cups', item: ['grave', 'detail-chalice'], src: ['grave', 'gravestone-decorative'], icon: 'detail-chalice' },
    ]),
    recipes: recipes([
      { name: 'Pumpkin lamps', item: ['grave', 'pumpkin-tall-carved'], src: ['factory', 'hopper-round'], icon: 'pumpkin-tall-carved' },
      { name: 'Candle sets', item: ['grave', 'candle-multiple'], src: ['factory', 'hopper-round'], icon: 'candle-multiple' },
    ]),
    thief: ['grave', 'character-skeleton'], mechanic: ['chars', 'character-male-a'],
  },
  {
    id: 'fort', name: 'Fort Defence', coin: 'coins',
    sky: [0xcde8ff, 0xf7e7c6], ground: 0x7cc36a, floor: 0xd9cdb5, counterColor: 0x8a6a4a,
    register: ['arena', 'weapon-rack'], hero: ['arena', 'character-soldier'], worker: ['chars', 'character-soldier'], cashier: ['chars', 'character-knight'],
    customers: ['character-female-a', 'character-male-b', 'character-knight', 'character-male-c', 'character-female-d'], customerKit: 'chars',
    lines: lines([
      { name: 'Crystals', item: ['tower', 'detail-crystal'], src: ['tower', 'tower-round-base'], icon: 'detail-crystal', ufo: true, wild: true, price: 4 },
      { name: 'Foam darts', item: ['blaster', 'bullet-foam'], src: ['factory', 'machine'], icon: 'bullet-foam' },
      { name: 'Targets', item: ['blaster', 'target-small'], src: ['factory', 'machine-window'], icon: 'target-small' },
      { name: 'Swords', item: ['arena', 'weapon-sword'], src: ['arena', 'weapon-rack'], icon: 'weapon-sword' },
      { name: 'Blasters', item: ['blaster', 'blaster-a'], src: ['factory', 'machine-fortified'], icon: 'blaster-a' },
      { name: 'Big blasters', item: ['blaster', 'blaster-g'], src: ['factory', 'hopper-high-round'], icon: 'blaster-g' },
    ]),
    recipes: recipes([
      { name: 'Blaster kits', item: ['blaster', 'crate-wide'], src: ['factory', 'hopper-round'], icon: 'crate-wide' },
      { name: 'Target sets', item: ['blaster', 'target-large'], src: ['factory', 'hopper-round'], icon: 'target-large' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-male-a'],
  },
  {
    id: 'arcade', name: 'Arcade Hall', coin: 'coins',
    sky: [0x2b1f4f, 0x7a3fa0], ground: 0x3b2f5c, floor: 0x5a4d8c, counterColor: 0xff4fa3,
    register: ['arcade', 'cash-register'], hero: ['plat', 'character-oobi'], worker: ['arcade', 'character-employee'], cashier: ['arcade', 'character-employee'],
    customers: ['character-oodi', 'character-ooli', 'character-oopi', 'character-oozi'], customerKit: 'plat',
    lines: lines([
      { name: 'Tokens', item: ['plat', 'coin-gold'], src: ['arcade', 'ticket-machine'], icon: 'coin-gold' },
      { name: 'Prizes', item: ['arcade', 'prizes'], src: ['arcade', 'vending-machine'], icon: 'prizes' },
      { name: 'Stars', item: ['plat', 'star'], src: ['arcade', 'prize-wheel'], icon: 'star' },
      { name: 'Jewels', item: ['plat', 'jewel'], src: ['arcade', 'gambling-machine'], icon: 'jewel' },
      { name: 'Hearts', item: ['plat', 'heart'], src: ['factory', 'machine-window'], icon: 'heart' },
      { name: 'Keys', item: ['plat', 'key'], src: ['factory', 'machine-fortified'], icon: 'key' },
    ]),
    recipes: recipes([
      { name: 'Treasure chests', item: ['plat', 'chest'], src: ['factory', 'hopper-round'], icon: 'chest-plat' },
      { name: 'Mystery boxes', item: ['plat', 'crate-item'], src: ['factory', 'hopper-round'], icon: 'crate-item' },
    ]),
    thief: ['arcade', 'character-gamer'], mechanic: ['chars', 'character-worker'],
  },
  {
    id: 'hex', name: 'Hex Kingdom', coin: 'gold',
    sky: [0xbfe7ff, 0xe9f7ff], ground: 0xe6d6a2, floor: 0xe0cfa8, counterColor: 0x3c7a4a,
    register: ['fantasy', 'lantern'], hero: ['chars', 'character-knight'], worker: ['blocky', 'character-k'], cashier: ['blocky', 'character-a'],
    customers: ['character-a', 'character-c', 'character-e', 'character-h', 'character-n'], customerKit: 'blocky',
    lines: lines([
      { name: 'Royal gold', item: ['plat', 'coin-gold'], src: ['fantasy', 'cart'], icon: 'coin-gold', land: true, wild: true, price: 4 },
      { name: 'Saplings', item: ['hex', 'unit-tree'], src: ['fantasy', 'stall'], icon: 'unit-tree' },
      { name: 'Cart wheels', item: ['fantasy', 'wheel'], src: ['fantasy', 'windmill'], icon: 'wheel' },
      { name: 'Banners', item: ['fantasy', 'banner-red'], src: ['fantasy', 'stall-green'], icon: 'banner-red' },
      { name: 'Toy ships', item: ['hex', 'unit-ship'], src: ['hex', 'building-port'], icon: 'unit-ship' },
      { name: 'Toy castles', item: ['hex', 'unit-tower'], src: ['hex', 'building-wizard-tower'], icon: 'unit-tower' },
    ]),
    recipes: recipes([
      { name: 'Gift carts', item: ['fantasy', 'cart'], src: ['factory', 'hopper-round'], icon: 'cart' },
      { name: 'Flag sets', item: ['fantasy', 'banner-green'], src: ['factory', 'hopper-round'], icon: 'banner-green' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['blocky', 'character-e'],
  },
  {
    id: 'city', name: 'Brick City', coin: 'coins',
    sky: [0xcfe6ff, 0xffe6cc], ground: 0xa9a9b4, floor: 0xece4d8, counterColor: 0xf28c28,
    register: ['shop', 'cash-register'], hero: ['chars', 'character-male-b'], worker: ['chars', 'character-worker'], cashier: ['shop', 'character-employee'],
    customers: ['character-female-a', 'character-male-a', 'character-female-c', 'character-male-c', 'character-female-d'], customerKit: 'chars',
    lines: lines([
      { name: 'Bricks', item: ['brick', 'bevel-hq-brick-2x4'], src: ['factory', 'machine'], icon: 'bevel-hq-brick-2x4', tint: 0xe8453c },
      { name: 'Blocks', item: ['brick', 'bevel-hq-brick-2x2'], src: ['factory', 'machine-window'], icon: 'bevel-hq-brick-2x2', tint: 0x3c7dff },
      { name: 'Roof tiles', item: ['brick', 'bevel-hq-brick-slope-2x2'], src: ['factory', 'machine-fortified'], icon: 'bevel-hq-brick-slope-2x2', tint: 0xff8a3c },
      { name: 'Round bricks', item: ['brick', 'bevel-hq-brick-1x1-round'], src: ['factory', 'machine'], icon: 'bevel-hq-brick-1x1-round', tint: 0x2fbf71 },
      { name: 'Plates', item: ['brick', 'bevel-hq-plate-4x4'], src: ['factory', 'machine-window'], icon: 'bevel-hq-plate-4x4', tint: 0x9b5cff },
      { name: 'Long bricks', item: ['brick', 'bevel-hq-brick-1x8'], src: ['factory', 'machine-fortified'], icon: 'bevel-hq-brick-1x8', tint: 0xffc928 },
    ]),
    recipes: recipes([
      { name: 'Corner sets', item: ['brick', 'bevel-hq-brick-corner'], src: ['factory', 'hopper-round'], icon: 'bevel-hq-brick-corner', tint: 0x2ec4c4 },
      { name: 'Shop signs', item: ['shops', 'detail-awning'], src: ['factory', 'hopper-round'], icon: 'detail-awning' },
    ]),
    thief: ['chars', 'character-raider'], mechanic: ['chars', 'character-male-e'],
  },
];

// product p: 0-5 are machine lines, 6-7 are kitchen recipes
export const NP = 8;
export const prod = (w, p) => p < 6 ? WORLDS[w].lines[p] : WORLDS[w].recipes[p - 6];
export const ROOMS = {
  shop: { x0: -4.45, x1: 6.3, z0: -5.2, z1: 5.4 },
  west: { x0: -7.2, x1: -4.45, z0: -5.2, z1: 5.4, cost: 1500, label: 'West wing' },
  kitchen: { x0: -4.45, x1: 4.0, z0: -9.6, z1: -5.2, cost: 5000, label: 'Back kitchen' },
  south: { x0: -4.45, x1: 5.2, z0: 5.4, z1: 9.8, cost: 6000, label: 'Second counter' },
};
export const MECHANIC_COST = 2500, CASHIER2_COST = 1500;

// ---- Space Mine: shield, aliens and laser cannons ----
export const SHIELD = [{ r: 1.1, dps: 1.3 }, { r: 1.4, dps: 2 }, { r: 1.7, dps: 3 }, { r: 2.0, dps: 4.5 }, { r: 2.4, dps: 6.5 }];
export const shieldCost = lvl => [150, 700, 2800, 9000][lvl];
export const CANNONS = 3;
export const cannonCost = (k, lvl) => lvl ? [1500, 6000, 18000][k] : [300, 1800, 6500][k];
export const CANNON_RATE = [0, 1.4, 0.7]; // seconds between shots: none, single, double
export const CANNON_RANGE = 3.8, CANNON_DMG = 2.5;
export const ALIEN = { hp: 2, bigHp: 7, speed: 0.75 };
export const maxAliens = lvl => 3 + lvl;           // lvl is the jelly tank's level
export const alienEvery = lvl => 3.6 * Math.pow(0.85, Math.max(0, lvl - 1));
export const TROOPER = { range: 2.7, rate: 0.9, dmg: 2.5 };

// ---- Survival Camp: chopping trees, woodcutter huts and the campfire at night ----
export const AXE = [1.0, 0.75, 0.55, 0.42, 0.32];       // seconds to chop one log
export const axeCost = lvl => [150, 700, 2800, 9000][lvl];
export const TREE_LOGS = 3, treeRegrow = lvl => 26 * Math.pow(0.85, Math.max(0, lvl - 1));
export const HUTS = 3;
export const hutCost = (k, lvl) => lvl ? [1500, 6000, 18000][k] : [300, 1800, 6500][k];
export const HUT_RATE = [0, 2.6, 1.3];                   // seconds per log: none, hut, bigger hut
export const JACK_CHOP = 1.1;                            // a lumberjack's seconds per log
export const FIRE_MAX = 10, FIRE_BURN = { day: 22, night: 7 }; // seconds per log burnt
export const DAY_LEN = 150, NIGHT_LEN = 45, NIGHT_MULT = 1.5;

// ---- Fruit Farm: picking apples, crows and scarecrows (the axe level is picking speed, huts are picker sheds) ----
export const PICK = [0.8, 0.6, 0.45, 0.35, 0.28];
export const TREE_FRUIT = 4;
export const SCARECROWS = 3, SCARE_RANGE = 3.4;
export const scareCost = k => [250, 1500, 5500][k];
export const MAX_CROWS = 4, crowEvery = sold => Math.max(7, 16 - sold / 40);

// ---- Robot Factory: the generator, batteries and solar panels ----
export const GEN_CAP = [10, 20, 40], genCost = lvl => [800, 5000][lvl];
export const BATTERY_POWER = 2, POWER_USE = 0.25;
// ---- Pirate Cove: digging for treasure, rowboat raids and shore cannons (the axe level is shovel speed, huts are digger shacks) ----
export const DIG = [1.2, 0.9, 0.7, 0.55, 0.42];
export const DIG_SPOTS = 7, digRespawn = lvl => 9 * Math.pow(0.85, Math.max(0, lvl - 1));
export const SHORE_CANNONS = 3, shoreCannonCost = k => [400, 2200, 7000][k], SHORE_RANGE = 10, SHORE_RATE = 1.5;
export const raidEvery = sold => Math.max(35, 80 - sold / 20);

// ---- Delivery Town: houses order things and you (or a van) take them round ----
export const HOUSES = 6, ORDER_TIME = 75, DELIVERY_MULT = 2;
export const orderEvery = sold => Math.max(8, 22 - sold / 30);
export const VANS = 3, vanCost = k => [500, 2500, 8000][k];

// ---- Pit Stop: race cars pull into the pit lane for parts ----
export const PIT_WAIT = 45, PIT_MULT = 2;
export const pitEvery = sold => Math.max(6, 16 - sold / 40);
export const BOXES = 3, boxCost = k => [0, 1500, 6000][k];      // the first pit box is free
export const crewCost = n => [300, 1500, 5000][n];

// ---- Haunted Hollow: catching ghosts with your lantern, ghost lamps ----
export const LANTERN = [{ r: 1.0, t: 0.9 }, { r: 1.3, t: 0.7 }, { r: 1.6, t: 0.55 }, { r: 1.9, t: 0.42 }, { r: 2.2, t: 0.32 }]; // reach, seconds to catch
export const lanternCost = lvl => [150, 700, 2800, 9000][lvl];
export const GHOST_LAMPS = 3, lampCost = k => [300, 1800, 6500][k], LAMP_RANGE = 3.4, LAMP_RATE = 2.2;
export const maxGhosts = lvl => 3 + lvl, ghostEvery = lvl => 3.8 * Math.pow(0.85, Math.max(0, lvl - 1));
export const hauntEvery = sold => Math.max(25, 60 - sold / 20); // a ghost floats into the shop to spook customers
export const HUNTER_CATCH = 1.0;

// ---- Fort Defence: UFOs march down the path, towers and your blaster stop them ----
export const GUN = [{ r: 1.2, dps: 2 }, { r: 1.5, dps: 3 }, { r: 1.8, dps: 4.5 }, { r: 2.1, dps: 6.5 }, { r: 2.4, dps: 9 }];
export const gunCost = lvl => [150, 700, 2800, 9000][lvl];
export const TOWERS = 4, towerCost = (k, lvl) => lvl ? [1500, 5000, 14000, 30000][k] : [300, 1200, 4000, 9000][k];
export const TOWER = [{ range: 3.4, rate: 1.2, dmg: 2 }, { range: 3.8, rate: 1.6, dmg: 4 }, { range: 4.4, rate: 2.2, dmg: 7 }, { range: 3.6, rate: 0.5, dmg: 2 }]; // ballista, cannon, catapult, turret
export const UFO = { hp: 3, bigHp: 9, speed: 0.85 };
export const waveEvery = sold => Math.max(14, 24 - sold / 40), waveSize = sold => 3 + Math.min(5, Math.floor(sold / 50));
export const SOLDIER = { range: 2.6, rate: 0.9, dmg: 2.5 };

// ---- Arcade Hall: gamers play the cabinets, which need tokens ----
export const CABS = 6, cabCost = k => [100, 800, 2500, 7000, 16000, 32000][k];
export const CAB_TOKENS = 8, PLAY_TIME = 6, cabPay = k => [6, 10, 16, 25, 40, 60][k];
export const gamerEvery = n => Math.max(2.5, 9 - n * 1.1);

// ---- Hex Kingdom: buy new land tiles, each one makes royal gold ----
export const LANDS = 10, landCost = k => k ? Math.round(120 * Math.pow(2.05, k - 1)) : 40;
export const LAND_RATE = 5, LAND_CAP = 6;

// ---- Brick City: carry bricks to building sites, finished floors pay rent ----
export const SITES = 4, siteCost = k => [200, 1500, 6000, 18000][k];
export const MAX_FLOORS = 5, floorBricks = f => 6 + 2 * f;
export const RENT_TIME = 18, rentPay = (k, floors) => Math.round([6, 14, 30, 60][k] * floors), RENT_CAP = 6;

// ---- Boss battles and rush mode (every world) ----
export const BOSS_FIRST = [150, 240], BOSS_EVERY = [240, 360], BOSS_SPEED = 0.36, BOSS_REACH = 1.8;
export const bossHp = built => 10 + 2 * built;                     // seconds of standing next to it
export const bossPrize = (w, sw) => Math.round(Math.max(250, 60 * WORLDS[w].lines.reduce((t, l, i) => t + (sw.mach[i] ? l.price : 0), 0)) * PRICE_UP[sw.price]);
export const RUSH_TIME = 180;

export const SOLARS = 3, solarCost = k => [400, 2500, 8000][k], SOLAR_EVERY = 7; // seconds per power from each panel
export const PARTY_MULT = 4, GOLD_MULT = 10;

// ---- numbers ----
export const MAX_MACHINE_LVL = 6;
export const makeTime = (w, i, lvl) => WORLDS[w].lines[i].make * Math.pow(0.8, Math.max(0, lvl - 1));
export const trayCap = lvl => 6 + 2 * lvl;
export const upgradeCost = (w, i, lvl) => Math.round(Math.max(30, WORLDS[w].lines[i].build) * 0.6 * Math.pow(2.2, lvl - 1) + 25 * lvl);
export const BAG = [4, 6, 8, 10, 12, 15];
export const bagCost = lvl => [40, 150, 500, 1600, 5000][lvl];
export const MAX_WORKERS = 8;
export const workerCost = n => [120, 400, 1200, 3500, 9000, 20000, 45000, 90000][n];
export const workerCarry = bag => Math.max(3, BAG[bag] - 1); // workers carry a little less than you
export const CASHIER_COST = 350;
export const SPEED = [3.4, 4.0, 4.6, 5.2];
export const speedCost = lvl => [120, 700, 3000][lvl];
export const NEXT_WORLD_COST = 40000;
export const beltCost = (w, i) => Math.round(Math.max(150, WORLDS[w].lines[i].build * 1.5));
export const DRIVE_COST = 2500;
export const PRICE_UP = [1, 1.25, 1.6, 2];          // better recipes multiply prices
export const priceCost = lvl => [800, 4000, 20000][lvl];
export const SHOP = [{ q: 6, rate: 1 }, { q: 8, rate: 1.25 }, { q: 10, rate: 1.5 }]; // queue length, customers coming faster
export const shopCost = lvl => [1500, 9000][lvl];
export const VIP_MULT = 3, CAR_MULT = 1.5, RUSH_MULT = 1.5;

// Goals: done one after another, each pays a reward when you tap it.
export function goal(w, n) {
  const L = WORLDS[w].lines.map(l => l.name.toLowerCase());
  const camp = WORLDS[w].id === 'camp' && [
    { text: 'Chop 5 logs', kind: 'chopped', target: 5, reward: 20 },
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 30 },
    { text: 'Put 3 logs on the campfire', kind: 'fed', target: 3, reward: 40 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 50 },
    { text: 'Get a sharper axe', kind: 'axe', target: 1, reward: 60 },
    { text: 'Hire a lumberjack', kind: 'workers', target: 1, reward: 80 },
    { text: 'Keep the fire going all night', kind: 'nights', target: 1, reward: 200 },
    { text: 'Build a woodcutter hut', kind: 'huts', target: 1, reward: 150 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Chop 100 logs', kind: 'chopped', target: 100, reward: 500 },
    { text: 'Build a conveyor belt', kind: 'belts', target: 1, reward: 400 },
    { text: 'Build 3 woodcutter huts', kind: 'huts', target: 3, reward: 1500 },
    { text: 'Keep the fire going 5 nights', kind: 'nights', target: 5, reward: 2000 },
    { text: 'Build 4 machines', kind: 'mach', target: 4, reward: 1000 },
    { text: 'Serve 5 VIPs', kind: 'vip', target: 5, reward: 2500 },
    { text: 'Build all 6 machines', kind: 'mach', target: 6, reward: 4000 },
    { text: 'Sell 1,000 things', kind: 'sold', target: 1000, reward: 8000 },
    { text: 'Open the west wing', kind: 'west', target: 1, reward: 1000 },
    { text: 'Fix a jammed machine', kind: 'fixed', target: 1, reward: 600 },
    { text: 'Find a golden item', kind: 'golds', target: 1, reward: 1000 },
    { text: 'Finish a party order', kind: 'parties', target: 1, reward: 3000 },
    { text: 'Open the back kitchen', kind: 'kitchen', target: 1, reward: 3000 },
    { text: `Build the ${WORLDS[w].recipes[0].name.toLowerCase()} station`, kind: 'recipe', target: 1, reward: 4000 },
    { text: 'Open a second counter', kind: 'counter2', target: 1, reward: 5000 },
  ];
  const tail = [
    { text: 'Build 4 machines', kind: 'mach', target: 4, reward: 1000 },
    { text: 'Serve 5 VIPs', kind: 'vip', target: 5, reward: 2500 },
    { text: 'Build all 6 machines', kind: 'mach', target: 6, reward: 4000 },
    { text: 'Sell 1,000 things', kind: 'sold', target: 1000, reward: 8000 },
    { text: 'Open the west wing', kind: 'west', target: 1, reward: 1000 },
    { text: 'Fix a jammed machine', kind: 'fixed', target: 1, reward: 600 },
    { text: 'Find a golden item', kind: 'golds', target: 1, reward: 1000 },
    { text: 'Finish a party order', kind: 'parties', target: 1, reward: 3000 },
    { text: 'Open the back kitchen', kind: 'kitchen', target: 1, reward: 3000 },
    { text: `Build the ${WORLDS[w].recipes[0].name.toLowerCase()} station`, kind: 'recipe', target: 1, reward: 4000 },
    { text: 'Open a second counter', kind: 'counter2', target: 1, reward: 5000 },
  ];
  const farm = WORLDS[w].id === 'farm' && [
    { text: 'Pick 5 apples', kind: 'chopped', target: 5, reward: 20 },
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 30 },
    { text: `Plant the ${L[1]} patch`, kind: 'mach', target: 2, reward: 40 },
    { text: 'Shoo 3 crows', kind: 'shooed', target: 3, reward: 50 },
    { text: 'Pick faster', kind: 'axe', target: 1, reward: 60 },
    { text: 'Hire a fruit picker', kind: 'workers', target: 1, reward: 80 },
    { text: 'Build a scarecrow', kind: 'scare', target: 1, reward: 150 },
    { text: 'Build a picker shed', kind: 'huts', target: 1, reward: 150 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Pick 100 apples', kind: 'chopped', target: 100, reward: 500 },
    { text: 'Build 3 scarecrows', kind: 'scare', target: 3, reward: 1500 },
    ...tail,
  ];
  const robot = WORLDS[w].id === 'robot' && [
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 20 },
    { text: 'Put 3 batteries in the generator', kind: 'charged', target: 3, reward: 30 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 40 },
    { text: 'Hire a robot helper', kind: 'workers', target: 1, reward: 80 },
    { text: 'Build a solar panel', kind: 'solar', target: 1, reward: 150 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Build a bigger generator', kind: 'gen', target: 1, reward: 300 },
    { text: 'Catch a rogue robot', kind: 'caught', target: 1, reward: 400 },
    { text: 'Put 100 batteries in the generator', kind: 'charged', target: 100, reward: 1000 },
    { text: 'Build 3 solar panels', kind: 'solar', target: 3, reward: 1500 },
    ...tail,
  ];
  const pirate = WORLDS[w].id === 'pirate' && [
    { text: 'Dig up 5 treasure chests', kind: 'chopped', target: 5, reward: 20 },
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 30 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 40 },
    { text: 'Get a bigger shovel', kind: 'axe', target: 1, reward: 60 },
    { text: 'Hire a deckhand', kind: 'workers', target: 1, reward: 80 },
    { text: 'Build a shore cannon', kind: 'shore', target: 1, reward: 150 },
    { text: 'Sink a raiding rowboat', kind: 'sunk', target: 1, reward: 300 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Catch a pirate thief', kind: 'caught', target: 1, reward: 400 },
    { text: 'Build a digger shack', kind: 'huts', target: 1, reward: 300 },
    { text: 'Sink 10 rowboats', kind: 'sunk', target: 10, reward: 2000 },
    ...tail,
  ];
  const town = WORLDS[w].id === 'town' && [
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 20 },
    { text: 'Deliver to a house', kind: 'delivered', target: 1, reward: 40 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 50 },
    { text: 'Hire a worker', kind: 'workers', target: 1, reward: 80 },
    { text: 'Deliver 5 orders', kind: 'delivered', target: 5, reward: 150 },
    { text: 'Buy a delivery van', kind: 'vans', target: 1, reward: 200 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Deliver 25 orders', kind: 'delivered', target: 25, reward: 1000 },
    { text: 'Buy 3 delivery vans', kind: 'vans', target: 3, reward: 2000 },
    ...tail,
  ];
  const race = WORLDS[w].id === 'race' && [
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 20 },
    { text: 'Fix a race car in the pit', kind: 'pits', target: 1, reward: 40 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 50 },
    { text: 'Hire a pit crew member', kind: 'workers', target: 1, reward: 80 },
    { text: 'Fix 10 race cars', kind: 'pits', target: 10, reward: 300 },
    { text: 'Open a second pit box', kind: 'boxes', target: 2, reward: 400 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Fix 50 race cars', kind: 'pits', target: 50, reward: 2000 },
    { text: 'Open all 3 pit boxes', kind: 'boxes', target: 3, reward: 3000 },
    ...tail,
  ];
  const ghost = WORLDS[w].id === 'ghost' && [
    { text: 'Catch 5 ghosts with your lantern', kind: 'ghosts', target: 5, reward: 20 },
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 30 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 40 },
    { text: 'Get a brighter lantern', kind: 'lamp', target: 1, reward: 60 },
    { text: 'Hire a ghost hunter', kind: 'workers', target: 1, reward: 80 },
    { text: 'Build a ghost lamp', kind: 'lamps', target: 1, reward: 150 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Catch 100 ghosts', kind: 'ghosts', target: 100, reward: 600 },
    { text: 'Build 3 ghost lamps', kind: 'lamps', target: 3, reward: 1500 },
    ...tail,
  ];
  const fort = WORLDS[w].id === 'fort' && [
    { text: 'Blast 3 UFOs', kind: 'ufos', target: 3, reward: 20 },
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 30 },
    { text: 'Build a ballista tower', kind: 'towers', target: 1, reward: 50 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 50 },
    { text: 'Get a bigger blaster', kind: 'gun', target: 1, reward: 60 },
    { text: 'Hire a soldier', kind: 'workers', target: 1, reward: 80 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Build 2 towers', kind: 'towers', target: 2, reward: 400 },
    { text: 'Blast 100 UFOs', kind: 'ufos', target: 100, reward: 1000 },
    { text: 'Build all 4 towers', kind: 'towers', target: 4, reward: 3000 },
    ...tail,
  ];
  const arcade = WORLDS[w].id === 'arcade' && [
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 20 },
    { text: 'Buy your first arcade game', kind: 'cabs', target: 1, reward: 30 },
    { text: 'Put 5 tokens in the games', kind: 'tokens', target: 5, reward: 40 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 50 },
    { text: 'Hire an attendant', kind: 'workers', target: 1, reward: 80 },
    { text: 'Have 20 games played', kind: 'plays', target: 20, reward: 200 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Buy 3 arcade games', kind: 'cabs', target: 3, reward: 600 },
    { text: 'Have 200 games played', kind: 'plays', target: 200, reward: 2000 },
    { text: 'Buy all 6 arcade games', kind: 'cabs', target: 6, reward: 5000 },
    ...tail,
  ];
  const hex = WORLDS[w].id === 'hex' && [
    { text: 'Buy a new piece of land', kind: 'land', target: 1, reward: 20 },
    { text: 'Collect 10 royal gold', kind: 'gathered', target: 10, reward: 30 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 40 },
    { text: 'Own 3 pieces of land', kind: 'land', target: 3, reward: 80 },
    { text: 'Hire a villager', kind: 'workers', target: 1, reward: 80 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Own 6 pieces of land', kind: 'land', target: 6, reward: 800 },
    { text: 'Collect 300 royal gold', kind: 'gathered', target: 300, reward: 1500 },
    { text: 'Own the whole island', kind: 'land', target: 10, reward: 6000 },
    ...tail,
  ];
  const city = WORLDS[w].id === 'city' && [
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 20 },
    { text: 'Start a building', kind: 'sites', target: 1, reward: 30 },
    { text: 'Finish the first floor', kind: 'floors', target: 1, reward: 50 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 50 },
    { text: 'Collect rent', kind: 'rents', target: 1, reward: 60 },
    { text: 'Hire a builder', kind: 'workers', target: 1, reward: 80 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Build 5 floors', kind: 'floors', target: 5, reward: 500 },
    { text: 'Start all 4 buildings', kind: 'sites', target: 4, reward: 2500 },
    { text: 'Build 20 floors', kind: 'floors', target: 20, reward: 6000 },
    ...tail,
  ];
  const list = camp || farm || robot || pirate || town || race || ghost || fort || arcade || hex || city || (WORLDS[w].id === 'space' ? [
    { text: 'Zap 5 aliens with your shield', kind: 'zapped', target: 5, reward: 20 },
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 30 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 40 },
    { text: 'Make your shield bigger', kind: 'shield', target: 1, reward: 60 },
    { text: 'Hire a laser trooper', kind: 'workers', target: 1, reward: 80 },
    { text: 'Build a laser cannon', kind: 'cannons', target: 1, reward: 150 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 150 },
    { text: 'Stop an alien raid', kind: 'raids', target: 1, reward: 300 },
    { text: 'Zap 100 aliens', kind: 'zapped', target: 100, reward: 500 },
    { text: 'Build a conveyor belt', kind: 'belts', target: 1, reward: 400 },
    { text: 'Build 3 laser cannons', kind: 'cannons', target: 3, reward: 1500 },
    { text: 'Build 4 machines', kind: 'mach', target: 4, reward: 1000 },
    { text: 'Serve 5 VIPs', kind: 'vip', target: 5, reward: 2500 },
    { text: 'Build all 6 machines', kind: 'mach', target: 6, reward: 4000 },
    { text: 'Zap 1,000 aliens', kind: 'zapped', target: 1000, reward: 6000 },
    { text: 'Sell 1,000 things', kind: 'sold', target: 1000, reward: 8000 },
    { text: 'Open the west wing', kind: 'west', target: 1, reward: 1000 },
    { text: 'Fix a jammed machine', kind: 'fixed', target: 1, reward: 600 },
    { text: 'Find a golden item', kind: 'golds', target: 1, reward: 1000 },
    { text: 'Finish a party order', kind: 'parties', target: 1, reward: 3000 },
    { text: 'Open the back kitchen', kind: 'kitchen', target: 1, reward: 3000 },
    { text: `Build the ${WORLDS[w].recipes[0].name.toLowerCase()} station`, kind: 'recipe', target: 1, reward: 4000 },
    { text: 'Open a second counter', kind: 'counter2', target: 1, reward: 5000 },
  ] : [
    { text: `Sell 10 ${L[0]}`, kind: 'soldP', p: 0, target: 10, reward: 20 },
    { text: `Build the ${L[1]} machine`, kind: 'mach', target: 2, reward: 30 },
    { text: 'Sell 25 things', kind: 'sold', target: 25, reward: 40 },
    { text: 'Hire a worker', kind: 'workers', target: 1, reward: 60 },
    { text: 'Hire a cashier', kind: 'cashier', target: 1, reward: 100 },
    { text: 'Serve a VIP', kind: 'vip', target: 1, reward: 150 },
    { text: 'Build a conveyor belt', kind: 'belts', target: 1, reward: 200 },
    { text: `Sell 50 ${L[1]}`, kind: 'soldP', p: 1, target: 50, reward: 300 },
    { text: 'Build 4 machines', kind: 'mach', target: 4, reward: 500 },
    { text: 'Open the drive-through', kind: 'drive', target: 1, reward: 800 },
    { text: 'Serve 10 cars', kind: 'cars', target: 10, reward: 1500 },
    { text: 'Serve 5 VIPs', kind: 'vip', target: 5, reward: 2500 },
    { text: 'Build all 6 machines', kind: 'mach', target: 6, reward: 4000 },
    { text: 'Sell 1,000 things', kind: 'sold', target: 1000, reward: 8000 },
    { text: 'Open the west wing', kind: 'west', target: 1, reward: 1000 },
    { text: 'Fix a jammed machine', kind: 'fixed', target: 1, reward: 600 },
    { text: 'Catch a thief', kind: 'caught', target: 1, reward: 800 },
    { text: 'Find a golden item', kind: 'golds', target: 1, reward: 1000 },
    { text: 'Finish a party order', kind: 'parties', target: 1, reward: 3000 },
    { text: 'Open the back kitchen', kind: 'kitchen', target: 1, reward: 3000 },
    { text: `Build the ${WORLDS[w].recipes[0].name.toLowerCase()} station`, kind: 'recipe', target: 1, reward: 4000 },
    { text: 'Open a second counter', kind: 'counter2', target: 1, reward: 5000 },
  ]);
  list.push(
    { text: 'Beat a boss', kind: 'bosses', target: 1, reward: 2000 },
    { text: 'Sell 30 things in rush mode', kind: 'rushBest', target: 30, reward: 3000 },
    { text: 'Beat 5 bosses', kind: 'bosses', target: 5, reward: 10000 },
  );
  if (n < list.length) return list[n];
  const k = n - list.length + 1, t = 1000 * Math.pow(2, k);
  return { text: `Sell ${t.toLocaleString('en')} things`, kind: 'sold', target: t, reward: 8000 * Math.pow(2, k) };
}
export function goalProgress(sw, g) {
  switch (g.kind) {
    case 'soldP': return sw.soldBy[g.p] || 0;
    case 'sold': return sw.sold;
    case 'mach': return sw.mach.slice(0, 6).filter(Boolean).length;
    case 'workers': return sw.workers;
    case 'cashier': return sw.cashier ? 1 : 0;
    case 'vip': return sw.vip;
    case 'belts': return sw.belt.filter(Boolean).length;
    case 'drive': return sw.drive ? 1 : 0;
    case 'cars': return sw.cars;
    case 'west': return sw.rooms.west ? 1 : 0;
    case 'kitchen': return sw.rooms.kitchen ? 1 : 0;
    case 'fixed': return sw.fixed;
    case 'caught': return sw.caught;
    case 'golds': return sw.golds;
    case 'parties': return sw.parties;
    case 'recipe': return sw.mach[6] ? 1 : 0;
    case 'counter2': return sw.counter2 ? 1 : 0;
    case 'zapped': return sw.zapped;
    case 'shield': return sw.shield;
    case 'cannons': return sw.cannons.filter(Boolean).length;
    case 'raids': return sw.raids;
    case 'chopped': return sw.chopped;
    case 'fed': return sw.fed;
    case 'axe': return sw.axe;
    case 'huts': return sw.huts.filter(Boolean).length;
    case 'nights': return sw.nights;
    case 'shooed': return sw.shooed;
    case 'scare': return sw.scare.filter(Boolean).length;
    case 'charged': return sw.charged;
    case 'solar': return sw.solar.filter(Boolean).length;
    case 'gen': return sw.gen;
    case 'shore': return sw.shore.filter(Boolean).length;
    case 'sunk': return sw.sunk;
    case 'delivered': return sw.delivered;
    case 'vans': return sw.vans.filter(Boolean).length;
    case 'pits': return sw.pits;
    case 'crew': return sw.crew;
    case 'boxes': return sw.boxes;
    case 'ghosts': return sw.ghosts;
    case 'lamp': return sw.lamp;
    case 'lamps': return sw.lamps.filter(Boolean).length;
    case 'ufos': return sw.ufos;
    case 'gun': return sw.gun;
    case 'towers': return sw.towers.filter(Boolean).length;
    case 'cabs': return sw.cabs.filter(Boolean).length;
    case 'tokens': return sw.tokens;
    case 'plays': return sw.plays;
    case 'land': return sw.land;
    case 'gathered': return sw.gathered;
    case 'sites': return sw.sites.filter(f => f >= 0).length;
    case 'floors': return sw.floorsBuilt;
    case 'rents': return sw.rents;
    case 'bosses': return sw.bosses;
    case 'rushBest': return sw.rushBest;
  }
  return 0;
}

// What a world earns a second while nobody is playing it (needs a cashier and a worker).
export function awayRate(sw, w) {
  const belts = sw.belt.filter(Boolean).length;
  if (!sw.open || !sw.cashier || !(sw.workers || belts)) return 0;
  const built = sw.mach.slice(0, 6).map((lvl, i) => [lvl, i]).filter(([lvl]) => lvl > 0);
  if (!built.length) return 0;
  const share = Math.min(1, (sw.workers + belts) / built.length);
  return 0.35 * share * PRICE_UP[sw.price] * built.reduce((t, [lvl, i]) => t + WORLDS[w].lines[i].price / makeTime(w, i, lvl), 0);
}

export function newWorld(w) {
  return { open: w === 0, coins: w === 0 ? 0 : 50, mach: [1, 0, 0, 0, 0, 0, 0, 0], tray: [0, 0, 0, 0, 0, 0, 0, 0], stock: [0, 0, 0, 0, 0, 0, 0, 0], pile: 0, paid: {}, bag: 0, speed: 0, workers: 0, cashier: false, sold: 0, soldBy: [0, 0, 0, 0, 0, 0, 0, 0], recIn: [[0, 0], [0, 0]], rooms: { west: false, kitchen: false, south: false }, stock2: [0, 0, 0, 0, 0, 0, 0, 0], pile2: 0, counter2: false, cashier2: false, mech: false, parties: 0, caught: 0, golds: 0, fixed: 0, belt: [false, false, false, false, false, false], drive: false, price: 0, shop: 0, goal: 0, vip: 0, cars: 0, shield: 0, cannons: [0, 0, 0], zapped: 0, raids: 0, axe: 0, huts: [0, 0, 0], chopped: 0, fed: 0, nights: 0, fuel: 5, shooed: 0, scare: [0, 0, 0], power: 6, gen: 0, solar: [0, 0, 0], charged: 0, shore: [0, 0, 0], sunk: 0, delivered: 0, vans: [0, 0, 0], pits: 0, crew: 0, boxes: 1, lamp: 0, lamps: [0, 0, 0], ghosts: 0, spooked: 0, gun: 0, towers: [0, 0, 0, 0], ufos: 0, stolen: 0, cabs: [0, 0, 0, 0, 0, 0], cabTok: [0, 0, 0, 0, 0, 0], tokens: 0, plays: 0, land: 0, gathered: 0, sites: [-1, -1, -1, -1], siteBricks: [0, 0, 0, 0], floorsBuilt: 0, rents: 0, bosses: 0, rushBest: 0 };
}
export function newSave() {
  return { v: 2, world: 0, worlds: WORLDS.map((_, w) => newWorld(w)), muted: false, last: Date.now(), seenHelp: false };
}
const num = x => { x = +x; return Number.isFinite(x) && x > 0 ? x : 0; };
const int = (x, lo, hi) => Math.min(hi, Math.max(lo, Math.floor(num(x))));
export function loadSave(raw) {
  const s = newSave();
  if (!raw) return s;
  try {
    const o = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!o || o.v !== 2 || !Array.isArray(o.worlds)) return s;
    s.world = int(o.world, 0, WORLDS.length - 1); s.muted = !!o.muted; s.last = +o.last || Date.now(); s.seenHelp = !!o.seenHelp;
    o.worlds.forEach((ow, w) => {
      if (!ow || w >= WORLDS.length) return;
      const sw = s.worlds[w];
      sw.open = w === 0 || !!ow.open; sw.coins = num(ow.coins); sw.pile = num(ow.pile); sw.sold = num(ow.sold);
      sw.bag = int(ow.bag, 0, BAG.length - 1); sw.speed = int(ow.speed, 0, SPEED.length - 1);
      sw.workers = int(ow.workers, 0, MAX_WORKERS); sw.cashier = !!ow.cashier;
      sw.drive = !!ow.drive; sw.price = int(ow.price, 0, PRICE_UP.length - 1); sw.shop = int(ow.shop, 0, SHOP.length - 1);
      sw.goal = int(ow.goal, 0, 999); sw.vip = int(ow.vip, 0, 1e9); sw.cars = int(ow.cars, 0, 1e9);
      sw.mech = !!ow.mech; sw.parties = int(ow.parties, 0, 1e9); sw.caught = int(ow.caught, 0, 1e9); sw.golds = int(ow.golds, 0, 1e9); sw.fixed = int(ow.fixed, 0, 1e9);
      if (ow.rooms) { sw.rooms.west = !!ow.rooms.west; sw.rooms.kitchen = !!ow.rooms.kitchen; sw.rooms.south = !!ow.rooms.south; }
      sw.counter2 = sw.rooms.south; sw.cashier2 = sw.counter2 && !!ow.cashier2; sw.pile2 = num(ow.pile2);
      sw.shield = int(ow.shield, 0, SHIELD.length - 1); sw.zapped = int(ow.zapped, 0, 1e12); sw.raids = int(ow.raids, 0, 1e9);
      sw.axe = int(ow.axe, 0, AXE.length - 1); sw.chopped = int(ow.chopped, 0, 1e12); sw.fed = int(ow.fed, 0, 1e12); sw.nights = int(ow.nights, 0, 1e9);
      sw.fuel = ow.fuel === undefined ? 5 : Math.min(FIRE_MAX, num(ow.fuel));
      sw.shooed = int(ow.shooed, 0, 1e12); sw.charged = int(ow.charged, 0, 1e12); sw.gen = int(ow.gen, 0, GEN_CAP.length - 1);
      sw.power = ow.power === undefined ? 6 : Math.min(GEN_CAP[sw.gen], num(ow.power));
      sw.sunk = int(ow.sunk, 0, 1e9); sw.delivered = int(ow.delivered, 0, 1e9); sw.pits = int(ow.pits, 0, 1e9); sw.crew = int(ow.crew, 0, 3); sw.boxes = Math.max(1, int(ow.boxes, 1, 3));
      for (let k = 0; k < 3; k++) { sw.shore[k] = int(ow.shore && ow.shore[k], 0, 1); sw.vans[k] = int(ow.vans && ow.vans[k], 0, 1); }
      sw.lamp = int(ow.lamp, 0, LANTERN.length - 1); sw.ghosts = int(ow.ghosts, 0, 1e9); sw.spooked = int(ow.spooked, 0, 1e9);
      sw.gun = int(ow.gun, 0, GUN.length - 1); sw.ufos = int(ow.ufos, 0, 1e9); sw.stolen = int(ow.stolen, 0, 1e9);
      sw.tokens = int(ow.tokens, 0, 1e9); sw.plays = int(ow.plays, 0, 1e9); sw.land = int(ow.land, 0, LANDS); sw.gathered = int(ow.gathered, 0, 1e9);
      sw.floorsBuilt = int(ow.floorsBuilt, 0, 1e9); sw.rents = int(ow.rents, 0, 1e9);
      sw.bosses = int(ow.bosses, 0, 1e9); sw.rushBest = int(ow.rushBest, 0, 1e9);
      for (let k = 0; k < 3; k++) sw.lamps[k] = int(ow.lamps && ow.lamps[k], 0, 1);
      for (let k = 0; k < 4; k++) { sw.towers[k] = int(ow.towers && ow.towers[k], 0, 2); sw.sites[k] = ow.sites ? int(ow.sites[k], -1, MAX_FLOORS) : -1; sw.siteBricks[k] = int(ow.siteBricks && ow.siteBricks[k], 0, 99); }
      for (let k = 0; k < 6; k++) { sw.cabs[k] = int(ow.cabs && ow.cabs[k], 0, 1); sw.cabTok[k] = int(ow.cabTok && ow.cabTok[k], 0, CAB_TOKENS); }
      for (let k = 0; k < 3; k++) { sw.scare[k] = int(ow.scare && ow.scare[k], 0, 1); sw.solar[k] = int(ow.solar && ow.solar[k], 0, 1); }
      for (let k = 0; k < HUTS; k++) sw.huts[k] = int(ow.huts && ow.huts[k], 0, 2);
      for (let k = 0; k < CANNONS; k++) sw.cannons[k] = int(ow.cannons && ow.cannons[k], 0, 2);
      if (Array.isArray(ow.recIn)) for (let k = 0; k < 2; k++) for (let j = 0; j < 2; j++) sw.recIn[k][j] = int(ow.recIn[k] && ow.recIn[k][j], 0, 20);
      // a save from before the west wing: if lines 5 or 6 are already built there, open it
      if (ow.mach && (ow.mach[4] || ow.mach[5]) && !ow.rooms) sw.rooms.west = true;
      for (let i = 0; i < 8; i++) {
        sw.mach[i] = int(ow.mach && ow.mach[i], i === 0 ? 1 : 0, i < 6 ? MAX_MACHINE_LVL : 1);
        sw.tray[i] = int(ow.tray && ow.tray[i], 0, 40); sw.stock[i] = int(ow.stock && ow.stock[i], 0, 60);
        sw.soldBy[i] = int(ow.soldBy && ow.soldBy[i], 0, 1e12); sw.stock2[i] = int(ow.stock2 && ow.stock2[i], 0, 60); if (i < 6) sw.belt[i] = !!(ow.belt && ow.belt[i]) && sw.mach[i] > 0;
      }
      if (ow.paid && typeof ow.paid === 'object') for (const k of Object.keys(ow.paid).slice(0, 40)) if (/^[a-z0-9-]{1,20}$/.test(k)) sw.paid[k] = num(ow.paid[k]);
    });
    if (!s.worlds[s.world].open) s.world = 0;
  } catch (e) { return newSave(); }
  return s;
}

export function awayEarnings(save, now = Date.now()) {
  const secs = Math.min(Math.max((now - save.last) / 1000, 0), OFFLINE_CAP);
  return { secs, perWorld: save.worlds.map((sw, w) => awayRate(sw, w) * secs) };
}

const SUF = ['', 'K', 'M', 'B', 'T', 'Qa', 'Qi'];
export function fmt(n) {
  if (!Number.isFinite(n)) return '∞';
  if (n < 1000) return Math.floor(n).toString();
  let k = 0;
  while (n >= 1000 && k < SUF.length - 1) { n /= 1000; k++; }
  return (n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)) + SUF[k];
}
