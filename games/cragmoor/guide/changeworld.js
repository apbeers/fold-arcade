// Guide topics: changing a world you already play (edit/: the Change this world screen, the Change world chat,
// History and undo). Each [title, text] is one topic of the Guide tab (and a section of the manual and the Ask
// helper); `order` places this file's topics among the others (guide/index.js).

export const order = 1150;
export const topics = [
  ['Changing a world',
    "You can change a world's settings after you made it: more or less weather, gentler monsters, more villagers, more trees or caves. In play: the menu → Change this world…. From the title: Singleplayer → Edit → Change….\n" +
    "Each setting says what a change does. Changes now: weather, rules, creatures and the like take effect at once. New land only: trees, plants, ores and caves; land you have already been to stays exactly as it is, and only land you find afterwards follows the new setting. Fixed: things that can't change in a made world, like its seed, its land and where its places are (the screen says why).\n" +
    "The first row is the world's preset: ◀▶ moves it up or down (Plain to Everything), keeping any setting you changed yourself. Tap a row (or ▲▼ and A) to open it, ◀▶ to change a value, then Review (X) to see every change before you apply it. Chat… (Y) lets you say what you want in your own words, like \"less rain and no monsters\": the world maker shows what would change now, what only affects new land and what it can't change, and you choose Apply or Cancel. ✕ or B closes without changing anything.\n" +
    "History… lists the changes you made; pick one to go back to it. Settings that change now go straight back; land made while a change was on keeps it.\n" +
    "Playing together, only the host can change the world, and every phone gets the change."],
];
export const ask = [
  ['how do I change the weather in my world', 'Changing a world'],
  ['can I undo a world change', 'Changing a world'],
];
