// Guide topics: living towns (towns/): villagers' days, towns mending, growing and declining, settlers,
// asking a friend to build something or do you a favour, prices and standing, the roads, and the
// noticeboard. Each [title, text] is one topic of the Guide tab (and a section of the manual and the Ask
// helper); `order` places this file's topics among the others (guide/index.js).

export const order = 520;
export const topics = [
  ['Living towns',
    'Villagers keep their own days: farmers harvest and sow their fields, smiths work the forge with sparks flying, fishers sit by the water, shopkeepers mind their doors and stalls, guards walk their rounds. They go home for a midday meal, meet at the tavern or the square of an evening, and sleep in their own beds at night. When it rains most stay in; on a rest day the faithful go to the temple.\n' +
    'On the first day of each season a town holds its festival in the square. A villager who likes you waves as you pass.'],
  ['Towns that mend and grow',
    'Break a block of a town\'s houses (or a fire or a blast does) and its builders put it back over the next while: they fetch materials from the square, walk over and set the blocks one by one. They never take away anything you built, and a block you put in a hole is yours.\n' +
    'A town with food, safety and trade grows: new houses (a family moves in), farms, market stalls, watchtowers, babies who grow up. Hard times (hunger, raids, bandits) make families leave: houses stand empty and fields go fallow until things pick up. Settlers come back to ruined villages and mend them house by house, and found new hamlets beside the roads.\n' +
    'Towns change while you are away too: when you come back, what they did meanwhile is done.'],
  ['Asking a friend to build',
    'A villager who counts you as a friend (or a town where you are well liked) will build for you. Talk to them and choose "Could you build me something?": a house, a farm plot, a fenced pen, a well, a watchtower, a wall, a bridge, or a road to their town. Each has a price in Moorcoins, plus planks or stone: whatever wood or stone you don\'t bring costs a few more coins.\n' +
    'Agree, then show them the spot: look at the ground there and press X (Use). Their builders come out and put it up over the next day or so. It goes in the town\'s history, and they think the better of you.\n' +
    '"Could you do me a favour?" asks for something else: tend your crops for a day, feed your animals, guard your house at night, take what you hold to another town, or walk with you a while.'],
  ['Prices and standing',
    'A town\'s prices follow what it has: bread costs more when food is short, and sell it forty fish and it will want more before it pays. Your standing in a town is all your friendships there together: it takes coins off what you buy and what you have built.\n' +
    'Travelling traders walk the roads between towns; in some worlds bandits wait on them, and the town\'s guards come out to fight them.'],
  ['Noticeboards',
    'Each town puts up a noticeboard by its square. Press X on it to read how the town is doing (its people, food, safety, trade, what is being built or mended) and its history: when it grew, who left, what was built and for whom. Villagers talk about the same things.'],
];
export const ask = [
  ['how do I get a villager to build me a house', 'Asking a friend to build'],
  ['do towns grow and build new houses, and repair broken blocks', 'Towns that mend and grow'],
  ['why are the villagers at the tavern in the evening', 'Living towns'],
  ['why does bread cost more in this town', 'Prices and standing'],
  ['where can I read a town\'s history noticeboard', 'Noticeboards'],
];
