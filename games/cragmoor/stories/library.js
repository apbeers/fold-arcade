// Cragmoor: the land's own books, on library shelves and in chests whether a story is on or not: poems,
// recipes, almanacs, local legends. Numbers 1 to 999 (books.js); never renumber one. Each page is a screen
// of the book reader (reader.js), about 400 letters at most.
//
// where.shelves: the kinds of library they stand in ('library' a village's, 'great' a Great Library,
// 'wizard' a wizard's tower, 'deep' a buried city's hall of records, 'cottage' the cottage near where you
// begin); where.chests: chest kinds they may turn up in (structures.js), at where.chance (default 0.1).

export const LIBRARY_BOOKS = [
  { n: 1, id: 'sweetroot', title: 'Twelve Ways with Sweetroot', author: 'Hesper Gall, cook', where: { shelves: ['library', 'cottage', 'great'], chests: ['village_cook', 'village_farmer'] }, pages: [
    `Sweetroot is the moor's most patient vegetable. It will wait in the ground through frost and flood, and it asks only that you do not hurry it.\n\nThis book is for anyone who has ever pulled up a basket of the stuff and wondered what on earth to do with it all.`,
    `I. Roasted, plain. Scrub, do not peel. Into the hot ashes of a campfire until the skin cracks. Eat with your fingers and a little salt.\n\nII. Root pie. A crust of grain, a filling of sweetroot and whatever else is about. Every village argues over the "whatever else".`,
    `III. Harvest stew, for a cold night. Sweetroot, grain, and anything that once swam or grazed, in a pot over a slow fire.\n\nIV. Mashed with honey, for children and for those who are sad.\n\nV to XII I leave to you. A recipe is only a rumour until you cook it yourself.`,
  ] },
  { n: 2, id: 'river_songs', title: 'Songs for a Slow River', author: 'Unknown', where: { shelves: ['library', 'great', 'cottage'], chests: ['village_fisher', 'dock'] }, pages: [
    `The river does not hurry\nand neither, friend, should you.\nThe trout have read the weather\nand the herons have it too.\n\nSit down upon the landing.\nYour boots can wait to dry.\nThe evening is a lantern\nthat somebody hung in the sky.`,
    `I asked the reeds a question.\nThey answered with a sigh.\nI asked the moon the same one.\nShe only winked her eye.\n\nSo here's the thing I've gathered\nfrom water, moon and reed:\nmost questions keep their answers\nuntil the day you need.`,
  ] },
  { n: 3, id: 'hen_stars', title: 'The Hen Who Counted Stars', author: 'For small readers', where: { shelves: ['library', 'cottage'], chests: ['village_farmer', 'hamlet'] }, pages: [
    `Once there was a hen called Mabbit who could not sleep.\n\nEvery night, when the other hens tucked their heads under their wings, Mabbit climbed to the top of the henhouse and counted the stars.\n\n"One," she said. "Two. Three. Seventeen. Oh, bother."`,
    `She always lost her place. So the farmer's daughter gave her a pebble for every star, and Mabbit kept them in a heap by the water trough.\n\nBy midsummer the heap was taller than the farmer.\n\n"How many?" asked the farmer's daughter.\n\n"Enough," said Mabbit, and went to sleep at last.`,
  ] },
  { n: 4, id: 'almanac', title: 'A Shepherd\u2019s Almanac', author: 'Corm of Windyfen', where: { shelves: ['library', 'great'], chests: ['village_shepherd', 'camp'] }, pages: [
    `Rain before the sheep lie down: rain all night.\nSheep facing the wind: snow by morning.\nA ring round the moon: wet within three days.\nBees staying home: thunder.\n\nNone of these is always right. But none of them has ever cost me a sheep, which is more than I can say for the weather-glass my brother bought.`,
    `On shearing: wait until the wool lifts from the skin by itself. A sheep that is shorn too early is cross for a week.\n\nOn colours: red from the bloom by the stream, yellow from the gold bloom on the hill, blue from the frost flowers of the high places. Mix two and see what happens. That is how every colour in the world began.`,
  ] },
  { n: 5, id: 'bees', title: 'On Bees and Their Opinions', author: 'Orla Thistlewick', where: { shelves: ['library', 'great', 'wizard'], chests: ['village_cook'] }, pages: [
    `Bees have opinions about everything: flowers, weather, you.\n\nA hive near many flowers fills quickly and is content. A hive near few flowers fills slowly and complains about it at length.\n\nNever take honey without a jar. Never take comb without shears. Never, ever take either on a day the bees are in a mood.`,
    `How to tell if the bees are in a mood: they are always in a mood.\n\nThat is all I have learned in forty years of keeping them, and I would not trade a single sting of it.`,
  ] },
  { n: 6, id: 'lantern_maker', title: 'The Lantern-Maker\u2019s Apprentice', author: 'A tale from the hill villages', where: { shelves: ['library', 'great', 'cottage'], chests: ['village_smith', 'castle'] }, pages: [
    `There was once a lantern-maker who could make a light that never went out. People walked for days to buy one.\n\nHer apprentice asked her how it was done.\n\n"Patience," she said, "and a good wick."\n\nThe apprentice did not believe her. He thought there must be a secret.`,
    `So one night he opened her best lantern to look inside. There was nothing there but oil, a wick, and a scrap of paper that said: "Somebody must trim me every evening."\n\nHe closed it again, and trimmed it, and the next evening he trimmed it again.\n\nHe was an old man when he finally understood that this was the secret.`,
  ] },
  { n: 7, id: 'fishing', title: 'Notes on Moor Fishing', author: 'Bram Netley', where: { shelves: ['library'], chests: ['village_fisher', 'dock', 'wreck'] }, pages: [
    `Silverfin are everywhere and stupid. Moor trout are in the rivers and clever. Frostperch live where the water is cold enough to hurt. Glowgill come out at night, and nobody knows what they eat.\n\nWhen the float dips, wait. When it dips again, pull. If you pull on the first dip you will catch only disappointment.`,
    `I once caught a boot. Inside the boot was a smaller fish. Inside the smaller fish was a ring.\n\nI did not keep the ring. Some things are not meant to be pulled up out of the deep, and I have always been glad I put it back.`,
  ] },
  { n: 8, id: 'riddles', title: 'The Ferryman\u2019s Riddles', author: 'Collected at Brackish Landing', where: { shelves: ['library', 'great', 'wizard'], chests: ['dock', 'hamlet'] }, pages: [
    `I have a mouth but never eat, a bed but never sleep, I run but never walk.\n(A river.)\n\nThe more you take, the more you leave behind.\n(Footsteps.)\n\nWhat goes up the hill and down the hill and never moves?\n(The road.)`,
    `I am lit by the keeper and watched by the sea,\nthe ships look for me, but none come to me.\n(A lighthouse.)\n\nThe ferryman says that last one is not a riddle but a sorrow, and that you should not ask him about it after dark.`,
  ] },
  { n: 9, id: 'toadstools', title: 'Of Toadstools Great and Small', author: 'Magda Pell, forager', where: { shelves: ['library', 'great', 'wizard', 'deep'], chests: ['caverns', 'witch', 'grove'] }, pages: [
    `The common toadstool grows in damp groves and is good for nothing but sitting under.\n\nThe glowcap gives a pale light, and grows thickest in the great caverns under the moor, where some of them stand as tall as a house.\n\nI have seen caverns so full of them that you could read by their light.`,
    `Foragers say the glowcaps were planted. That long ago somebody lived down there and needed light, and that the glowcaps are what is left of their gardens.\n\nI do not know if that is true. But I have found worked stone in the caverns, and once a cup, very small, as if for a child.`,
  ] },
  { n: 10, id: 'sister_letters', title: 'Letters to a Faraway Sister', author: 'Elin Marrow', where: { shelves: ['library', 'great', 'cottage'], chests: ['village_ruined', 'castle'] }, pages: [
    `Dear Nessa,\n\nThe lambs came early this year. The well froze and then thawed. Dad's knee is bad again. I painted the door blue, as you said I should.\n\nThere is a new family in the house by the bell. They have a dog who steals hats.\n\nCome home soon. The door is very blue.`,
    `Dear Nessa,\n\nYou did not write back, so I am writing again, which is what sisters are for.\n\nThe dog has stolen eleven hats. Nobody knows where he keeps them.\n\nI went up to the old stones on the hill and sat a while. It is very quiet up there. I thought about you.\n\nThe door is still blue.`,
  ] },
  { n: 11, id: 'copper_fox', title: 'The Tale of the Copper Fox', author: 'A hearth tale', where: { shelves: ['library', 'great'], chests: ['hamlet', 'camp', 'village_ruined'] }, pages: [
    `In the hills there lives a fox made all of copper. It is only seen at dawn, when the light is low and red, and it never stays.\n\nThey say if you follow it, it will lead you to something you lost. Not the thing you are looking for. The thing you lost.`,
    `A miner followed it once, all the way to an old shaft nobody used. At the bottom he found the pocket-knife his father gave him, which he had dropped as a boy, forty years and forty miles away.\n\nHe did not try to explain it. He only said that the fox looked back at him once, as if to say: there, now.`,
  ] },
  { n: 12, id: 'stonework', title: 'Stonework for the Patient', author: 'Guild of the Square Stone', where: { shelves: ['library', 'great'], chests: ['village_smith', 'castle', 'mine'] }, pages: [
    `Rubble is stone that has given up. Brick is stone that has been persuaded.\n\nTo make brick: bake clay at the forge. To make stone brick: lay four good stones and they will make one of themselves.\n\nAlways build on stone, not on sand. Sand moves. It is not its fault. It is simply what sand does.`,
    `The old builders under the moor worked stone so finely that no knife will go between their blocks. We do not know how. We have tried.\n\nThe guild's advice, when you find such work: do not take it apart to see. Some things you learn by leaving them standing.`,
  ] },
  { n: 13, id: 'stars', title: 'A Primer of the Stars', author: 'For students of the sky', where: { shelves: ['library', 'great', 'wizard', 'cottage'], chests: ['monastery', 'watchpost', 'tower'] }, pages: [
    `The Plough: seven stars, low in the north. Farmers sow by it.\n\nThe Kettle: a crooked ring of stars that rises in autumn. When the Kettle is high, the year is boiling over and the harvest must come in.\n\nThe Lamp: one bright star that never moves. Sailors steer by it. Some call it the Keeper's Star.`,
    `And the moon, who is not a star at all, but who is more faithful than any of them. She changes every night and is the same every month.\n\nThe old Moonkeepers believed the moon kept watch over everything below the ground, as the sun keeps watch over everything above. It is a pretty idea. I have never found reason to doubt it.`,
  ] },
  { n: 14, id: 'colours', title: 'The Weaver\u2019s Colours', author: 'Teasel of Copperbrook', where: { shelves: ['library', 'great'], chests: ['village_shepherd', 'village_cook'] }, pages: [
    `White is the wool as it comes. Every other colour is a story somebody added.\n\nRed: a bride's cloak. Blue: a fisherman's hat, so his wife can see him from the shore. Green: for walking unseen in the woods. Purple: for wizards, who insist on it.`,
    `Black, we say, is for mourning. But in the old days under the moor, they say, people wore black for joy, because black is the colour of the deep and the deep was their home.\n\nI do not know where my grandmother heard that. She knew a great many things nobody else did.`,
  ] },
  { n: 15, id: 'hearth_tales', title: 'Hearth Tales of the Burned Coast', author: 'Gathered by Rowan Ash', where: { shelves: ['library', 'great', 'cottage'], chests: ['village_burned', 'wreck', 'lighthouse'] }, pages: [
    `On the coast where the old villages burned, the children have a game. One is the Fire and the others are the Fleet. The Fleet must reach the lighthouse before the Fire tags them.\n\nNobody ever wins. When the Fire tags the last ship, everyone sits down and is quiet for a moment. Then they play again.`,
    `The old women of the coast leave a light in the window every night. Ask why, and they say: in case.\n\nIn case of what?\n\nIn case, they say, and go back to their knitting.`,
  ] },
];
