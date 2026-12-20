# Creatures (`games/cragmoor/mobs/`)

Every creature's data, a file per creature or family. `mobs.js` merges each file's `mobs` into `MOBS` by the
file's `order` (and keeps the behaviour: thinking, breeding, riding, spawning, saving). `mobs/index.js` is
generated: never edit it, run `node tools/precache.mjs`.

## Files

<!-- filemap: .. mobs.js creatures.js pets.js bees.js wool.js bugs.js villagers.js carts.js vault.js siege.js -->
| File | What it is |
|---|---|
| `../bees.js` | Bees and honey. Wild hives hang on trees in meadows and forests (gen.js); a hive's meta is how much honey it holds (0-5). Near flowers it slowly fills. Bees fly about… |
| `../bugs.js` | Bugs to catch with a net. |
| `../carts.js` | Minecarts on rails. A cart is a creature (MOBS.cart in mobs.js) that only rolls: on a rail it keeps to the track, turning at corners, and slows to a stop where the… |
| `../creatures.js` | The player and creatures: feeding and taming, riding horses and boats, the hooks creatures call (hurting players, laying, births, deaths), spit. |
| `../mobs.js` | Creatures: how they think, breed, ride, spawn and are saved (each creature's data is a file in mobs/, mobs/README.md). |
| `../pets.js` | Pets and companions. A tamed dog or cat (and a horse, for a name and staying put) is yours: X on it with nothing it eats in hand opens its menu (Follow me, Sit, Stay… |
| `../siege.js` | The siege of Emberhold. emberhold.js builds the fortress and plans where everyone stands; the story (stories/moor.js) leads there and decides what comes after. This… |
| `../vault.js` | Sunken vaults (built by structures.js): the Cragmaw wakes when a player comes down into its hall, the vault's chests stay sealed until it falls, and its ground slam… |
| `../villagers.js` | Villagers: the people of the villages sites.js builds (and a museum's curator, museum.js, and the travelling seller some days, daily.js; a villager you talk to on their… |
| `../wool.js` | Sheep and wool. Shears take a sheep's wool (it grows back), a dye colours a sheep, and the host's world ticks the regrowth. Wool, carpets, beds and dyes themselves are… |
<!-- /filemap -->

<!-- filemap: . -->
| File | What it is |
|---|---|
| `_example.js` | Creatures: (what your creature is, where it lives, what it does). |
| `_soldier.js` | Creatures: the box model every soldier and corsair shares (body, tabard, helm with a crest, a sword or a bow), coloured per side. |
| `bandit.js` | Creatures: bandits. Highwaymen who wait on the roads between towns in worlds whose recipe allows them (towns.bandits; towns/roads.js brings them out near players and… |
| `bee.js` | Creatures: Bees: they fly about near their hive (bees.js) and sting back if you hit them or take their honey. |
| `boat.js` | Creatures: The rowing boat: a "creature" that only floats, ridden with the stick (creatures.js). |
| `bosses.js` | Creatures: the dungeons' bosses (land 7, gen/dungeons.js: one waits in the deepest room of each era's dungeon): the Gravelgut, the Hollow Abbot, the Barrow Jarl, the… |
| `cart.js` | Creatures: The minecart: a "creature" that rolls along rails (carts.js `cartStep`) and can be ridden. |
| `cragmaw.js` | Creatures: The Cragmaw: the underground mini-boss that guards a sunken vault (structures.js, vault.js). |
| `farm.js` | Creatures: Farm animals that wander the meadows by day: Tuskers, Hoppers, Cows, Sheep, Hens and Pigs. |
| `index.js` | @registry each file exports `order` (a number: where its creatures go in MOBS) and `mobs` ({ key: creature }) Every creature, a file per kind or family… |
| `night.js` | Creatures: Night monsters of the dark: Skitters (fast cave crawlers that leap) and Spitters (floating sacs that keep their distance and spit glowing gel). |
| `pirates.js` | Creatures: land 4's ports (eras/pirates, villagers.js crewAt): a hostile recipe's corsairs, who guard their ships and forts, and the sloop: a bigger, faster boat with a… |
| `players.js` | Creatures: other players, when playing together: drawn like creatures, never spawned. |
| `shambler.js` | Creatures: The Shambler: a night monster, slow and hitting hard. |
| `snowman.js` | Creatures: the Snowman, built by players (weather/winter.js: a snowball on two Snow blocks stacked): it stands where it was built, is kept with the world, and melts… |
| `soldiers.js` | Creatures: soldiers (siege.js): the players' allies in blue and green, the Ashen Regent's guards in ash grey and ember red, swordsmen and archers. |
| `tame.js` | Creatures: Animals you can tame (`tames`): Horses (ridden with a saddle), Dogs and Cats (follow you and fight for you; pets.js makes them pets). |
| `villager.js` | Creatures: Villagers: they live in villages and towns (villagers.js); the robe is the colour of their trade. |
| `wild.js` | Creatures: The wild lands' own creatures (land 2 and 3 kinds; `WILD` in mobs.js picks them by the kind of land): frogs, foxes, goats, turtles, parrots and reef darters… |
<!-- /filemap -->

## To add a creature

1. Copy `_example.js` to `mobs/<creature>.js` (no underscore) and fill it in: name, size (`w`, `h`), `hp`,
   `speed`, food (`eats`), taming (`tames`, `tameAfter`, `pet`, `rideable`), `drops`, its box model.
   Original look and name only. Flags the game already understands: `hostile`, `neutral`, `boss`, `flies`,
   `swims`, `hops`, `boat`, `vehicle`, `soldier` (with `side`), `yields`, `slams`, `figure`.
2. Pick an `order` after the last file's (the key order of `MOBS` is kept for everything already there).
3. If it turns up by itself: add its share to `SPAWNS` in `mobs.js` (animals, monsters or wild); a wild-land
   creature also gets its land in `WILD` and ground in `WILD_GROUND`. The recipe (`recipe/sections/creatures.js`)
   and the world maker pick it up from there by themselves.
4. Anything it does that no flag covers goes in the feature's own file (like `bees.js`, `pets.js`), called
   from `updateMobs` through a flag, not a `type ===` check scattered about.
5. A Guide line (`guide/farm-animals.js` or a new `guide/<feature>.js`) if players need to learn it.
6. `node tools/precache.mjs`, then `tools/tests/run.sh --area cragmoor-play` (`bots/cragmoor-animals.mjs`
   spawns, feeds and breeds every creature).

## Rules

- **Never rename or remove a shipped key**: kept animals are saved by it (`packAnimals` in `mobs.js`).
- Bosses are creatures with `boss: true` (a bar) and their own file for the fight (`vault.js`, `siege.js`). A dungeon
  boss also has `fights: true` (its moves are run by `dungeons/boss.js` through hooks.fight; a hit on it goes to
  hooks.struck), `gentle` (kept in Peaceful worlds, it only turns on a player who strikes it), `moves` per phase,
  a `minion`, and a `trophy` (a curio in `collect.js`).
- Files starting with `_` (like `_soldier.js`, a shared model) aren't creatures; they're imported by the
  files that use them.
