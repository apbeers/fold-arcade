// Guide topics: cooking, the garden and the orchard (pastimes/kitchen.js, pastimes/orchard.js).

export const order = 210;
export const topics = [
  ['Cooking',
    'Tap a Cooking Pot or a Stove (6 stone bricks, an iron ingot and coal at a workbench) to cook. Dishes take several things (tomatoes, onions, herbs, fruit, grain, eggs, honey, fish), fill you up far more than they would alone, and most give a buff for a few minutes: Warm (hunger comes slower), Swift, Night sight or Well fed (health comes back).\n' +
    'The Recipe book page fills in as you go: you think of a dish the first time you carry everything it takes, and bounties teach some. Until then it gives a hint. "Brews & more" opens the pot\'s other recipes. Villagers each have a favourite dish: a good gift.'],
  ['Garden crops',
    'Tomatoes, onions and garden herbs come from wild grass: cutting tall grass now and then gives a tomato, an onion or herbs. Plant them on tilled soil like grain seeds; they grow through four stages, and a ripe plant gives two to four tomatoes, onions or herbs to cook or plant again.'],
  ['Orchards',
    'Plant an orchard: make an apple or pear sapling from crabapples and a sapling, a cherry or plum one from berries (or win them in bounties). Set it on grass or dirt with room above; in about two days it grows into a small orchard tree.\n' +
    'Early in the year an orchard tree is in blossom; cherries and plums ripen in summer, apples, pears and plums in autumn. Rain helps the crop; snow and hail spoil it. Tap ripe leaves to pick pears, plums, cherries or apples.'],
];
export const ask = [
  ['how do i cook', 'Cooking'],
  ['where do tomatoes come from', 'Garden crops'],
  ['how do i plant an orchard', 'Orchards'], ['when do cherries ripen', 'Orchards'],
];
