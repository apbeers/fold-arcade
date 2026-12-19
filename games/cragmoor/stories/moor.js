// Cragmoor: "The Moor Chronicle", the first story. Everything here is data for the story engine (story.js);
// stories/README.md explains each part. Act 1: the prologue and chapters 1 to 3 (Wren, the lighthouse, the
// monks and the wizards, the heart-shard). Act 2: chapters 4 to 6 (the long road to Emberhold, the
// Deserters, gathering allies, the siege, the Regent and the young Cragmaw, three endings) and the
// epilogue. siege.js runs the fighting at Emberhold; aftermath.js what each ending changes in the world.
//
// Text in the journal is written in the player's own voice. In any text:
//   {place:id}  the name of a story place, as found in this world (Amberfen Light)
//   {dir:id}    which way it lies from where you began (north-east)
//   {dist:id}   about how far, from where you began (about 350 blocks)
//   {who:id}    a character's name
//   {by:choice} who made a choice ("I", or another player's name)

// ---------------------------------------------------------------- books and letters
// n: the book's number within this story (books.js adds bookBase); never renumber one.
// chronicle: its place on the journal's Lore page (the history in order); letters without it aren't listed.
const BOOKS = [
  { n: 1, id: 'wren_letter', title: 'A Letter from Old Wren', author: 'Wren', pages: [
    `To whoever has just woken on the moor,\n\nDon't be alarmed. People do, now and then: the moor has always had a way of finding the ones it needs.\n\nMy cottage is on the hill, {dir:home} of where you stand, not far. There's a kettle on, and a fence round the garden, and a little telescope by the gate. You can't miss it.\n\nCome when you're ready. Bring nothing but yourself.\n\n            Wren`,
  ] },
  { n: 2, id: 'vol1', chronicle: 1, title: 'The Moor Chronicle I: The Lamplit Age', author: 'The Moonkeepers', where: { shelves: ['great'] }, pages: [
    `Before the villages, before the castles, before anyone now living can remember, the people of the moor lived beneath it.\n\nTheir city was called Deephollow. It was carved out of the living rock, street by street, over a thousand years, and it was never dark.`,
    `Deephollow was lit by lamp-stones: crystals that held light the way a cup holds water. Fill one in the sun and it would glow for a season.\n\nThe lamp-stones were kept by an order called the Sunwardens. They wore gold. They carried the stones up to the surface each spring to drink the sun, and down again each autumn, singing.`,
    `There was a second order, the Moonkeepers. They wore grey. They kept the records of the city: every birth, every name, every street. And they kept watch on the deep places beneath the deepest streets, where no lamps were carried.\n\nWhen asked what they watched for, the Moonkeepers would only say: "for quiet."`,
    `You will find their marks still, if you look. In the old temples, the carvings of a sun are the Sunwardens'. The carvings of a moon are the Moonkeepers'. They worked side by side for a very long time.\n\nThis is the first book of their chronicle. The rest were scattered when the city fell.`,
  ] },
  { n: 3, id: 'ledger', chronicle: 2, title: 'Ledger of the Lamp-Wardens', author: 'Sunwarden accounts, Deephollow', where: { shelves: ['deep', 'great'], chests: ['city', 'city_vault'], chance: 0.35 }, pages: [
    `Lamp-stones carried up, spring: 4,112. Carried down, autumn: 4,109.\nThree broken on the stair. Warden Hollis fined one week's bread.\n\nNew stones cut from the lower seam: 140. Smaller than last year. Smaller than the year before.`,
    `Note in a different hand:\n\nThe lower seam is failing. Master Ardent says the great crystal lies deeper still, under the Moonkeepers' quiet. He says one stone from it would light a street for a hundred years.\n\nThe Moonkeepers have refused us the stair. We are to petition the council.`,
    `Last entry:\n\nPetition granted. We go down tomorrow.\n\nPlease let it be enough.`,
  ] },
  { n: 4, id: 'vol2', chronicle: 3, title: 'The Moor Chronicle II: The Waking', author: 'The Moonkeepers', where: { shelves: ['great'] }, pages: [
    `The Sunwardens dug for bigger crystal. They dug past the last street and the last stair, into the Moonkeepers' quiet, and there they found what they were looking for: a crystal as large as a hall, warm to the touch, beating slowly, like a heart.\n\nIt was not a crystal. It was the heart of something sleeping.`,
    `The thing that woke was made of stone, and was older than the city. We named it the Cragmaw, because we had no better word and no time to find one.\n\nWhere it moved, the rock moved with it. The deep streets folded. The water came in.`,
    `We call what followed the Sinking. Deephollow sank and filled. Whole districts tore loose and rose, and did not stop rising, and you may see them still as the islands in the sky.\n\nThe lamps went out one by one. The last thing many of us saw of our city was a single lamp-stone, falling, still lit.`,
  ] },
  { n: 5, id: 'forager', chronicle: 4, title: 'A Forager\u2019s Diary', author: 'Merrin, who came up', where: { chests: ['caverns'], chance: 0.4, shelves: ['great'] }, pages: [
    `Day 9. We came up through the mushroom caves. They are bigger than the city ever was. The little ones cry for the lamps. I showed them the glowcaps and told them these were lamps too, just slower.\n\nDay 14. Food is toadstools. Toadstools and more toadstools.`,
    `Day 30. Somebody found a crack with daylight in it. We have been climbing toward it for three days. Nobody remembers what the sun looks like. Old Fennick says it is "like a lamp-stone, but rude about it".\n\nDay 33. We are out.\n\nIt is so big. Nobody told me it would be so big.`,
  ] },
  { n: 6, id: 'vol3', chronicle: 5, title: 'The Moor Chronicle III: The Climb', author: 'The Moonkeepers', where: { shelves: ['great'] }, pages: [
    `The survivors came up through the mushroom caverns into the light, and stood blinking on the moor, and wept, and then began to build.\n\nThe first villages were founded within sight of the caves. Some of them still stand. If you have ever drawn water from an old village well, it may have been dug by someone who was born under the ground.`,
    `The Moonkeepers did not rest. The Cragmaw had fallen still when the city filled, but its heart still beat.\n\nThey carried the heart, by ways we do not write down, to the tallest peak in the land, and sealed it in ice and song at the frozen shrine. It took nine of them a whole winter. Three did not come down.`,
    `Those who came down built the mountain monasteries, and became monks, and kept the watch from there. They still do.\n\nThe Sunwardens, ashamed, broke their order. But some of them kept on studying crystal in secret, in towers far from anyone. That is where the art of enchanting comes from. We do not forget it. We try to forgive it.`,
  ] },
  { n: 7, id: 'psalter', chronicle: 6, title: 'A Moonkeeper\u2019s Psalter', author: 'Sung at the monasteries', where: { chests: ['monastery'], chance: 0.5, shelves: ['great', 'library'] }, pages: [
    `Sleep, old stone, the moon is high.\nSleep, old stone, and let it lie.\nThe deep is quiet, the deep is cold,\nthe deep is ours to keep and hold.\n\n(To be sung at the turning of each watch.)`,
    `The song has a second verse, which is not written down. It is taught only from one keeper to the next, and only when the ice must be mended.\n\nIf you are reading this, and you are not a keeper, and the ice needs mending: find us. We will teach you. It will be late, but we will teach you.`,
  ] },
  { n: 8, id: 'notebook', chronicle: 7, title: 'A Sunwarden\u2019s Notebook', author: 'Unsigned, in a careful hand', where: { shelves: ['wizard', 'great'] }, pages: [
    `Observations on lamp-stones:\n\n1. A lamp-stone filled in sun glows gold. Filled under the moon, it glows silver, and gives no heat.\n2. A lamp-stone held against iron, while full, will lend the iron some of its nature. Our tools never dulled. We thought this was a kindness of the stone. It may have been a warning.`,
    `On the great crystal:\n\nIt was never ours. We know that now. But a shard of it broke away in the Sinking: I saw it fall, still burning, down past the mushroom caves.\n\nWhoever finds it holds half of the seal. With it, the Moonkeepers could mend their ice for good. With it, my own kind could light Deephollow again.`,
    `I do not know which is right. I only know which I would choose, and I am not to be trusted, because I am the one who carried the lamp down the stair that day.\n\nIf you find the shard, think carefully. Then think again.`,
  ] },
  { n: 9, id: 'vol4', chronicle: 8, title: 'The Moor Chronicle IV: The Moor Crown', author: 'The Moonkeepers', where: { shelves: ['great'], chests: ['castle', 'castle_vault'], chance: 0.3 }, pages: [
    `Centuries passed. The villages grew. A kingdom rose over them, the Moor Crown, and built castles on the hills.\n\nThe castles were built over the old ways down: the stairs and shafts that led to Deephollow. The first kings knew why. They set guards on doors that opened onto nothing but dark, and told them never to let anyone through.`,
    `The later kings did not know why. Kings forget faster than monks. The guards stayed, and the doors stayed shut, because that was how it had always been done.\n\nWe sent letters to the court, now and then, to remind them. The letters came back unopened, or not at all.`,
  ] },
  { n: 10, id: 'vol5', chronicle: 9, title: 'The Moor Chronicle V: The Ember Year', author: 'The Moonkeepers', where: { shelves: ['great'], chests: ['village_burned', 'castle', 'wreck'], chance: 0.3 }, pages: [
    `The last queen of the Moor Crown was clever and restless, and her treasury was empty. She read old books, and in one of them she found Deephollow, and its crystal.\n\nShe opened the castle doors.`,
    `What came up was not the Cragmaw. It was smaller: its young, born in the long dark from the heat of its heart. They came up hungry, and they breathed fire, and fire went across the land.\n\nWe call that year the Ember Year. You can still see it: the burned villages, the ruined castles, the black stone in the ground.`,
    `A fleet of ships took as many as it could carry and fled by sea, to wait out the fire somewhere safe. Lighthouses were lit all along the coast to guide them home.\n\nThe fire died down. The young went back below. The lighthouses stayed lit.\n\nThe fleet never came back.`,
  ] },
  { n: 11, id: 'logbook', chronicle: 10, title: 'The Keeper\u2019s Logbook', author: 'Keepers of the Light, one after another', pages: [
    `First entry. The queen's fleet sailed at dusk, forty ships, full to the rails. Captain Ysolde swore she'd bring them home by spring. I am to keep the lamp lit until then.\n\nIt is a good lamp. It can be seen for miles.`,
    `Spring. No sails.\n\nSummer. No sails. My daughter has learned to trim the wick.\n\nAutumn. A gull landed on the rail today with a scrap of blue sailcloth in its beak. I have kept it in the drawer. It may mean nothing.`,
    `(Many pages, many hands, many years. Weather. Gulls. "Still no sails.")\n\nLast entry, in Tamsin's grandmother's hand:\n\nThe Moonkeepers' books will tell you why the fire came, if you can find them. There are libraries still, if you know where to look. I never had time. Maybe you will.`,
  ] },
  { n: 12, id: 'vigil', chronicle: 11, title: 'The Last Vigil', author: 'Found at the frozen shrine', where: { chests: ['shrine', 'icecave'], chance: 0.5 }, pages: [
    `I am the ninth and the last. The others have gone down. I stay to sing the seal shut, and then I will follow them, if I can.\n\nThe ice is good and thick. The heart sleeps. It is very beautiful, really, glowing under the ice like a coal under snow.`,
    `To whoever reads this, in some later year:\n\nIf the ice is thin, it is not your fault. Ice thins. Nothing is kept forever without someone keeping it.\n\nBut it may be your turn.`,
  ] },
  { n: 13, id: 'orders', chronicle: 12, title: 'Orders, Sealed in Red Wax', author: 'The Ashen Regent', pages: [
    `To my seekers in the deep places:\n\nThe Crown's treasury is empty because the Crown forgot what it was guarding. I have not forgotten. Beneath us lies enough crystal to light every hall in the land, and to arm every one of my people.\n\nFind the shards. Bring them to Emberhold.`,
    `The monks will tell you the seal must hold. The monks have told that story for a thousand years, and what have they to show for it? Cold mountains and empty bowls.\n\nThe ice is thinning, and we will be ready when it breaks.\n\nWhen it does, the moor will remember that it once had a queen.\n\n            The Regent, at Emberhold`,
  ] },
  { n: 14, id: 'song', title: 'The Moonkeeper\u2019s Song', author: 'Taught by Sister Ide', pages: [
    `The second verse, as Sister Ide sang it to me, and as I wrote it down afterwards by the fire:\n\nWake, old stone, but only to sleep.\nTurn, old stone, but only in deep.\nThe moon has a hand and the hand is mine,\nand the ice will hold till the end of time.`,
    `Ide says the song is not magic. She says it is a promise, and that the ice remembers promises.\n\nI don't know if I believe her. But I've caught myself humming it, walking home, and I always feel steadier afterward.`,
  ] },
  { n: 15, id: 'relighting', title: 'On Relighting', author: 'Magister Orrel', pages: [
    `Notes, made the night the shard came to the tower:\n\nThe shard is warm and it hums. Held near a lamp-stone, the lamp-stone brightens. Held near an Enchanting Table, the table hums back.\n\nIf we could set it at the bottom of Deephollow, the whole city might light again, street by street, for the first time in a thousand years.`,
    `Of course, the Cragmaw's heart is still there, under the ice, and the shard is its other half. Waking one may wake the other.\n\nWe will be careful. We are always careful now. That is what a thousand years of being sorry teaches you.`,
  ] },

  // ---------------------------------------------------------------- act 2
  { n: 16, id: 'vol6', chronicle: 8.5, title: 'The Moor Chronicle VI: The Queen of Embers', author: 'The Moonkeepers', where: { shelves: ['great'] }, pages: [
    `Aldreth was the last queen of the Moor Crown. She came to the throne at nineteen, with an empty treasury, a leaking castle, and three villages already burning their own furniture to get through the winter.\n\nShe was not cruel. We want that written down. She was cold, and her people were cold, and she was clever enough to read old books.`,
    `She wrote to us twice. The first letter asked, very politely, what lay under the castle doors. We told her: nothing that would help her.\n\nThe second letter asked why, if there was nothing, we had kept watch on it for six hundred years.\n\nWe did not answer the second letter. That was our mistake, and it was a large one.`,
    `When the doors were opened and the fire came up, the queen stayed in the castle until the last cart was out of the gate. Then she sent her children north on the fleet with her captain, and went back in.\n\nNobody saw her again. The ballads say she went down the stair with a lamp to say sorry. The ballads are not always wrong.`,
  ] },
  { n: 17, id: 'letters', chronicle: 13, title: 'Letters Never Sent', author: 'Ismay Corvane, the Ashen Regent', pages: [
    `Mother,\n\nThe harbour froze again last night. We broke it with poles so the boats could get out, and the children cheered every time the ice cracked, as if it were a game.\n\nI keep thinking: there is enough warmth under the moor to keep every hearth in the north alight for a hundred years. And the monks sit on it like a hen on a stone egg.`,
    `To the Abbess of the high monastery (not sent: I tore up the first four):\n\nI am not asking for the crystal. I am asking for a little of its warmth, carried up the way your Sunwardens once carried it, and I am asking you to teach us how.\n\nYou wrote back to my grandmother "No" and nothing else. Please write me something else.`,
    `Corin,\n\nYou asked why I wear grey when the old queens wore gold. Because we are what is left after a fire, little one. Ash is honest.\n\nIf I am wrong about the deep, and it wakes, I will be standing on the seal when it does. I would not ask anyone else to stand there. Keep your scarf on.`,
    `Note, in the same hand, smaller:\n\nMaudry ran tonight, with eleven of the gate watch. I let the archers miss. Let her go where it is warmer. Let someone, at least, be warm.`,
  ] },
  { n: 18, id: 'vol7', chronicle: 9.5, title: 'The Moor Chronicle VII: The Fleet\u2019s Return', author: 'The Moonkeepers', where: { shelves: ['great'] }, pages: [
    `The fleet did come back.\n\nNot in the spring Captain Ysolde promised, and not to the lighthouses. Storms drove the forty ships north and then further north, and when at last they turned for home, eleven were left, and the coast they found was the cold one, far from any lamp.`,
    `They landed among the ruins of a castle that had burned in the Ember Year. They were tired and ashamed: they had run while the moor burned. They did not want to be seen.\n\nSo they built on the ruins instead, wall upon wall, and kept their own counsel, and called the place Emberhold.`,
    `The queen's children grew up there. Their children called themselves Regents, holding the Crown "in trust" for a queen who never came back up the stair.\n\nThe keepers at the lighthouses never knew. Somebody should tell them. Somebody should tell them the light was not for nothing.`,
  ] },
  { n: 19, id: 'lastrecord', chronicle: 14, title: 'The Last Record of the Moonkeepers', author: 'Kept at the high monastery', where: { shelves: ['great'], chests: ['monastery', 'emberhold_vault'], chance: 0.45 }, pages: [
    `This is the last book of the Chronicle. After it there are only the monasteries' daybooks, which are mostly about bees.\n\nWe record that a letter came from Emberhold, from a Regent called Corvane, asking for help in a hard winter. We record that we answered "No". We record that it was the wrong answer.`,
    `We record also a thing the Sunwardens knew and we did not like to write: the young of the Cragmaw were born from the heart's warmth, and they answer to the warmth of the one who woke them.\n\nThe queen's line opened the door. A child of that line, singing the old song, might close it more gently than any of us. Or it might not. We do not know. We have stopped pretending to know.`,
  ] },
  { n: 20, id: 'plan', title: 'A Plan of Emberhold', author: 'Drawn by Marshal Hollin, from what the deserters said', where: { chests: ['warcamp'], chance: 0.6 }, pages: [
    `Two rings of wall, and a moat round the outer. The great gate faces this camp. It is shut with planks the height of two men: a lever inside the gatehouse raises it, and another up on the wall walk beside it.\n\nIf nobody can reach a lever, we break it. Bring the strongest. Bring axes.`,
    `Archers on every tower. Keep moving; they're slow to turn. Guards in the wards and at the inner gate. The barracks are on the left as you go in, the armoury and stables on the right, the great hall straight ahead.\n\nBehind the hall stands the keep. The Regent sits there, over a stone in the floor carved with a moon.`,
    `When you're ready, ring the war bell by my tent. Everyone who will fight will come.\n\nIf it goes badly, fall back to the camp. Nobody is ashamed of living to try again. Not here.`,
  ] },
  { n: 21, id: 'quiet1', title: 'The Long Quiet', author: 'Written at the monastery', pages: [
    `The traveller sang the second verse in the broken keep, and the young beast listened.\n\nIt was not a battle song. It was the song a keeper sings walking home late, to keep their own feet steady. The beast lay down on the stair like a tired dog, and the stone closed over it, and the moon carved in the seal shone silver for a moment, as if someone had breathed on it.`,
    `The Regent was taken north to the monastery, to learn the song properly, and to keep bees, and to be bored, which Sister Ide says is the beginning of all wisdom.\n\nThe ice at the shrine is thick again. You can see your own face in it.`,
  ] },
  { n: 22, id: 'quiet2', title: 'A Harvest Song', author: 'Sister Ide', pages: [
    `The villages have decided there should be a festival, and nobody asked us, which is how the best festivals begin.\n\nOn the day after the seal was mended, and on that same day every year, there will be lanterns round every well, and pie, and the monks will come down from the mountain and sit in the squares and be given too much to eat.`,
    `I have agreed to go. I have also agreed to sing. Wren says she will come and laugh at me.\n\nLet her. A long quiet is a good thing to have earned. Let it be a noisy one, now and then.`,
  ] },
  { n: 23, id: 'relight1', title: 'The Relighting', author: 'Magister Orrel', pages: [
    `It is done, and I am still shaking.\n\nThe young beast fell in the keep, and the heart-shard, set at the bottom of Deephollow by my own clumsy hands, woke every lamp-stone it could reach. Street by street. We heard the old city hum like a hive.\n\nThe great Cragmaw sleeps on, under its ice, alone now. It does not seem to mind.`,
    `The Regent was led away and will stand trial in the villages. I asked that it be a fair one. I know something about being sorry.\n\nThere is light in the deep for the first time in a thousand years. Go and see. Bring a basket: someone has already set up a stall.`,
  ] },
  { n: 24, id: 'relight2', title: 'A Guide to Lit Deephollow', author: 'Quill Ambergast, crystal trader', pages: [
    `Visitors are welcome in the buried cities now that the lamps are burning. Please keep to the streets. Please do not lick the lamp-stones (you know who you are).\n\nThe pillars have been stood back up where they fell. The ring street is lit all the way round. On a quiet evening you can hear the fountain from the stair.`,
    `My stall is by the fountain. Shards, lamp-stones, and a very good pickaxe, if you've the coin.\n\nPrices are fair. The old Sunwardens would be proud. Or embarrassed. One of the two.`,
  ] },
  { n: 25, id: 'crown1', title: 'The Crown Mended', author: 'Ismay Corvane', pages: [
    `I will write this plainly, since I have been wrong in fancy words for long enough.\n\nThey beat me in my own keep. Then they let me get up. Then they let me kneel beside the thing I woke and hum it the song my mother hummed to me, which it turns out is the same song, near enough, that the monks sing. The beast lay down and slept. It is sleeping still.`,
    `Emberhold's gate stands open now. The banners are blue, which was the Crown's colour before it was anyone's grief.\n\nThere is no queen. There will not be one. There will be a town on a cold shore that trades with its neighbours and sends its children south to see the lighthouses, and tell the keepers: we came home. We did come home.`,
  ] },
  { n: 26, id: 'crown2', title: 'Letters, Sent', author: 'Ismay Corvane', pages: [
    `To the Abbess:\n\nThank you for your reply. It was very long and mostly about bees. I enjoyed it enormously.\n\nTo Keeper Tamsin at the light:\n\nForgive us for keeping you waiting four hundred years. The kettle is on, if you are ever north.`,
    `To Sergeant Maudry:\n\nCome home. Bring the others. There are beds, and I am told I am much less frightening without the crown.\n\nTo the traveller who came over the moor:\n\nYou could have finished me. You didn't. I am trying to deserve it.`,
  ] },
];

// ---------------------------------------------------------------- memorial stones
// What the stone by each kind of place says (sites.js puts them there; libraries.js MEMORIAL).
const STONES = {
  lighthouse: ['Here the keepers waited', 'for the fleet.', '', 'The light is still lit.'],
  burned: ['In the Ember Year this village burned.', 'Those who stayed rebuilt it.', 'Those who left: come home.'],
  shrine: ['Sealed by the last of the Moonkeepers.', 'Let it sleep.'],
  city: ['DEEPHOLLOW', 'Street of the Lamp-Wardens', '', 'Every light here was carried by hand.'],
  caverns: ['The way up.', 'We came this way, in the dark,', 'and found the sun.'],
  cottage: ['W.', 'Moonkeeper, retired.', 'Knock loudly. Kettle usually on.'],
  greatlib: ['Every book here was saved by someone.', 'Read them gently.'],
  emberhold: ['From this camp they marched.', 'May every one of them', 'come home to supper.'],
};

// ---------------------------------------------------------------- places
// Story places, found in each world when the story first needs them (story.js resolvePlace):
//   home: true   the cottage near where you begin (always there: libraries.js)
//   kinds        the kinds of place to look for, nearest to where you began first (a village kind as
//                'village:fishing'; 'library' is a village with a library)
//   then         kinds to try if none of `kinds` is within `max` blocks
//   max          how far to look for `kinds` (blocks; default 1200). Past everything: the nearest place at all.
const PLACES = {
  home: { home: true },
  light: { kinds: ['lighthouse'], then: ['dock', 'wreck', 'village:fishing'], max: 1100 },
  library: { kinds: ['library', 'wizard', 'greatlib'], max: 900 },
  monastery: { kinds: ['monastery'], then: ['watchpost', 'hillfort'], max: 1200 },
  shrine: { kinds: ['shrine'], then: ['icecave'], max: 1200 },
  tower: { kinds: ['wizard'], max: 1200 },
  deep: { kinds: ['caverns', 'city'], max: 1200 },
  // act 2: one: a place there is only one of in a world (sites.js oneSite), part: a piece of it
  greatlib: { kinds: ['greatlib'], then: ['library'], max: 1600 },
  deserters: { kinds: ['village:ruined'], then: ['village:burned', 'hillfort', 'camp'], max: 1300 },
  burned: { kinds: ['village:burned'], then: ['village'], max: 1500 },
  emberhold: { one: 'emberhold' },
  camp: { one: 'emberhold', part: 'camp' },
  keep: { one: 'emberhold', part: 'keep' },
};

// ---------------------------------------------------------------- characters
// Each lives at a story place, from the step named in `from` on (before that they aren't there). The
// host brings them in when someone is near. talk: what they say when you talk to them and no step wants
// them, by chapter id (the last one up to the current chapter is used).
const CHARACTERS = {
  wren: { name: 'Old Wren', title: 'Moonkeeper', at: 'home', color: 1, from: null, talk: {
    p: ['Come in, come in. Mind the step.'],
    c1: ['Off to the coast, then? Take a scarf. The wind off the sea has teeth.', 'And read that book. Properly. Not just the pictures.'],
    c2: ['The monks and I don\u2019t always agree, but they\u2019re good people. Give Ide my love. She\u2019ll pretend not to want it.'],
    c3: ['A shard of the great crystal. Oh, my dear. Be careful who you tell.'],
    c4: ['Rest. Eat something. You\u2019ve done a great deal, and there\u2019s more to come.', 'The Great Library first. Then we\u2019ll talk about roads.'],
    c5: ['Every house you raise back up is a family that will stand beside you. That\u2019s how it has always worked, here.'],
    c6: ['I can\u2019t march any more. But I\u2019ll keep the kettle on until you\u2019re home. That\u2019s my part.'],
    ep: ['Sit. Tell me everything. Slowly, mind: I want all of it.'],
  } },
  keeper: { name: 'Keeper Tamsin', title: 'Lighthouse keeper', at: 'light', color: 9, from: 'c1.light', talk: {
    c1: ['Lamp\u2019s still lit, thanks to you.'],
    c2: ['Still no sails. I look every evening, all the same.'],
    c3: ['If you find that fleet, you tell them we kept the light. You tell them that.'],
    c5: ['The fleet came home? North? Then the light wasn\u2019t for nothing. Oh, I need to sit down.'],
    ep: ['I\u2019m keeping the light lit anyway. You never know who\u2019s still out there.'],
  } },
  ide: { name: 'Sister Ide', title: 'Moonkeeper', at: 'monastery', color: 2, from: 'c2.mon', talk: {
    c2: ['The climb to the shrine is hard on old knees. That\u2019s why I sent yours.'],
    c3: ['If you bring it here, we will keep it safe. That is all we have ever done.'],
    c4: ['The song is yours now, if you need it. Use it well.'],
    ep: ['We are going down to the villages for the festival. Every one of us. Even Brother Calloway, who hates pie.'],
  } },
  orrel: { name: 'Magister Orrel', title: 'Wizard', at: 'tower', color: 10, from: 'c2.tower', talk: {
    c2: ['Mind the stairs. They\u2019re older than they look, and they look very old.'],
    c3: ['If you bring it here, I swear we will use it gently. We have learned. I hope we have learned.'],
    c4: ['The table hums louder every night. Something below is listening.'],
    ep: ['Have you been down to see the lamps? Go and see the lamps. I\u2019ll wait. I\u2019ve waited a thousand years, I can wait an afternoon.'],
  } },
  maudry: { name: 'Sergeant Maudry', title: 'Deserter', at: 'deserters', color: 3, from: 'c4.find', gone: { deserters: 'turnedin' }, talk: {
    c4: ['Keep your voice down. Half of us haven\u2019t slept a whole night since we left.'],
    c5: ['When you march on Emberhold, we march with you. We know every stair in that place.'],
    c6: ['The north gate sticks in the cold. Hit it low. Trust me.'],
    ep: ['A letter came, with a blue seal. She says come home. I think we might.'],
  } },
  hollin: { name: 'Marshal Hollin', title: 'Marshal of the villages\u2019 muster', at: 'camp', color: 9, from: 'c5.camp', talk: {
    c5: ['Mind the tent ropes. And the tents. And me, I\u2019m right here.'],
    c6: ['When you\u2019re ready, ring the bell. Not before: they only come once a bell\u2019s rung, and they don\u2019t like being rung for nothing.', 'If it goes badly, fall back here. I\u2019ll have soup on.'],
    ep: ['Packing up. Most of them want to be home by harvest. Can\u2019t blame them.'],
  } },
  regent: { name: 'Ismay Corvane', title: 'Once the Ashen Regent', at: 'keep', color: 3, requires: { seal: 'crown' }, talk: {
    ep: ['The beast sleeps under the stair. I go down and hum to it, evenings. I think it likes the company.', 'You may call me Ismay. Nobody has, for years.'],
  } },
};

// ---------------------------------------------------------------- the chapters
// A chapter is a list of steps, done in order. A step:
//   type        talk | read | visit | bring | choose | (act 2:) rebuild | rally | win
//   journal     the journal's page while this is the step to do (what to do next, in the player's voice)
//   learned     added to "What I know" when it's done
//   rumours     what villagers say while it's the step to do
//   ink         story places to ink on the Chronicle Map when it starts (a visit step inks its own place)
//   give        what the player who did it gets: [what, how many] ('book:<id>' for a book, or an item key)
//   say         what the character says (talk, bring: when done; choose: per option)
//   requires    { flag: value }: skipped unless the flags match (for steps after a choice)
const CHAPTERS = [
  { id: 'p', label: 'Prologue', title: 'A Kettle On', steps: [
    { id: 'p.wren', type: 'talk', who: 'wren',
      journal: 'A letter in my pocket, from someone called Old Wren. Her cottage is on the hill, {dir:home} of where I woke. I should go and see her.',
      rumours: ['Old Wren up on the hill keeps asking if anyone new has come over the moor.', 'There\u2019s an old woman in the cottage with the telescope. She talks to the moon. Nice enough, though.'],
      say: [
        'There you are. I wondered when the moor would send someone. Sit down. Tea first, then troubles.',
        'I was a Moonkeeper, once. Do you know what that means? No. Nobody does any more. We kept the records, and we kept watch on the deep places. That\u2019s all. That was everything.',
        'Something is wrong under the moor. I can feel it in my teeth, the way you feel rain coming.',
        'Here: a journal for your journey, and a map. Write down what you learn. And this book is the first of our Chronicle. Read it, and then go to the coast. The lighthouse keeper there knows more than she thinks she does.',
      ],
      give: [['journal', 1], ['chronmap', 1], ['book:vol1', 1]], ink: ['home', 'light'],
      learned: 'Old Wren, in the cottage on the hill, was a Moonkeeper once: a keeper of records and a watcher of deep places. She thinks something is wrong under the moor.' },
  ] },
  { id: 'c1', title: 'The Keeper\u2019s Light', steps: [
    { id: 'c1.read', type: 'read', book: 'vol1',
      journal: 'Wren pressed an old book into my hands: the first volume of something she calls the Moor Chronicle. "Read it by a good fire," she said. I should read it before I go anywhere. (Hold it and use it to read.)',
      rumours: ['They say there\u2019s a whole city under our feet. My gran said she heard bells down the well once.'],
      learned: 'Long ago, people lived under the moor in a city called Deephollow, lit by crystal lamp-stones. The Sunwardens kept the lamps; the Moonkeepers kept the records and watched the deep.' },
    { id: 'c1.light', type: 'visit', place: 'light',
      journal: 'Wren says the lighthouse keeper at {place:light} knows what became of the fleet that fled the fire. It lies {dir:light} of the cottage, {dist:light}. She inked it on my map.',
      rumours: ['The keeper at {place:light} has never once let that lamp go out. Not once.', 'My uncle sails past {place:light}. He says the keeper waves at every ship, just in case.'],
      arrive: ['A memorial stone by the door: "Here the keepers waited for the fleet."'],
      learned: 'At {place:light}, a stone says the keepers waited for the fleet. The light is still lit.' },
    { id: 'c1.keeper', type: 'talk', who: 'keeper',
      journal: 'Someone is still keeping the light at {place:light}. I should find the keeper and ask about the fleet.',
      rumours: ['The keeper\u2019s called Tamsin. Her family\u2019s kept that light for longer than anyone can count.'],
      say: [
        'A visitor! Nobody visits. Come in out of the wind.',
        'The fleet? Wren sent you, didn\u2019t she. Yes. Forty ships, in the Ember Year. My great-great-something grandmother lit this lamp to bring them home. We\u2019ve kept it lit ever since.',
        'I\u2019ll tell you the rest, gladly. But the lamp\u2019s nearly out of coal, and I can\u2019t leave it to fetch more. Bring me eight coal and I\u2019ll show you the logbook.',
      ],
      learned: 'Keeper Tamsin\u2019s family has kept the light since the Ember Year, when forty ships fled the fire. They never came back.' },
    { id: 'c1.coal', type: 'bring', who: 'keeper', items: [['coal', 8]],
      journal: 'Keeper Tamsin needs coal for the lamp before she can leave it. I promised her eight. (Coal seams are dark specks in stone; a pickaxe digs them out.)',
      rumours: ['Coal\u2019s easy enough to find, if you don\u2019t mind a bit of digging. Look for black specks in the stone.'],
      need: ['Eight coal, if you can. The lamp eats it faster than I can carry it.'],
      say: ['Bless you. There: she\u2019s burning bright again.', 'Here. The logbook. Every keeper wrote in it. I think the last pages are the ones you want.'],
      give: [['book:logbook', 1]],
      learned: 'I brought Tamsin coal, and she lent me the lighthouse logbook.' },
    { id: 'c1.log', type: 'read', book: 'logbook',
      journal: 'Tamsin lent me the Keeper\u2019s Logbook. Generations of keepers wrote in it. I should read it, especially the last pages.',
      rumours: ['Bits of blue sailcloth wash up on the coast sometimes. Nobody knows whose.'],
      learned: 'The logbook ends with a note: the Moonkeepers\u2019 books, scattered in the old libraries, would tell why the fire came.' },
    { id: 'c1.lib', type: 'visit', place: 'library', ink: ['library'],
      journal: 'The logbook says the Moonkeepers\u2019 books were kept in the old libraries. The nearest one I know of is at {place:library}, {dir:library} of the cottage, {dist:library}.',
      rumours: ['There\u2019s a library at {place:library}. Never been inside. Books make me sneeze.', 'Librarians will ink places on your map, if you pay them. Handy, if you\u2019re always lost like me.'],
      learned: 'I found a library at {place:library}. Its librarian can ink places on my map for a few coins.' },
    { id: 'c1.vol2', type: 'read', book: 'vol2', shelf: true,
      journal: 'The shelves at {place:library} are a muddle. Somewhere among them should be the second volume of the Chronicle. I\u2019ll try the shelves. (Use a bookshelf.)',
      rumours: ['They say the islands in the sky fell upward, once. Fell upward! Imagine.'],
      learned: 'The Sunwardens dug too deep and woke the Cragmaw, a beast of stone. Deephollow sank and filled, and land tore loose into the sky: that was the Sinking.' },
  ] },
  { id: 'c2', title: 'Sun and Moon', steps: [
    { id: 'c2.mon', type: 'visit', place: 'monastery',
      journal: 'The Chronicle says the last Moonkeepers became the monks of the mountain monasteries. There\u2019s one at {place:monastery}, {dir:monastery} of the cottage, {dist:monastery}. I should find them.',
      rumours: ['The monks at {place:monastery} sing at night. You can hear it in the valley when the wind\u2019s right.', 'Those mountain monks keep bees. Best honey on the moor, and they won\u2019t sell it.'],
      learned: 'The monastery at {place:monastery} still keeps the Moonkeepers\u2019 watch.' },
    { id: 'c2.ide', type: 'talk', who: 'ide',
      journal: 'I\u2019m at {place:monastery}. One of the monks should know about the Chronicle. I\u2019ll ask.',
      say: [
        'Wren\u2019s traveller. She wrote to say you might come. She writes to say a great many things.',
        'Yes, we are what is left of the Moonkeepers. We keep the watch. We sing the song. And lately we have been afraid.',
        'The seal on the Cragmaw\u2019s heart is at {place:shrine}. None of us can make the climb any more. Will you go and look at the ice for us? And take this: the third volume. You should know what it was we sealed.',
      ],
      give: [['book:vol3', 1]], ink: ['shrine'],
      learned: 'Sister Ide, of the monastery, asked me to climb to the seal at {place:shrine} and see the ice for myself.' },
    { id: 'c2.vol3', type: 'read', book: 'vol3',
      journal: 'Sister Ide gave me the Chronicle\u2019s third volume. I should read it before I climb.',
      rumours: ['They say the first villages were dug by people who\u2019d never seen the sun. That\u2019s why our wells are so deep.'],
      learned: 'The survivors climbed out through the mushroom caverns. The Moonkeepers sealed the Cragmaw\u2019s heart in ice at the frozen shrine, then became the monks. Some Sunwardens kept studying crystal in secret, in towers: that is where enchanting began.' },
    { id: 'c2.shrine', type: 'visit', place: 'shrine',
      journal: 'The seal is at {place:shrine}, {dir:shrine} of the cottage, {dist:shrine}, high on the tallest peak. Ide asked me to see the ice with my own eyes. I should dress warmly.',
      rumours: ['Nobody climbs to the shrine on the peak any more. Too cold, too high, too quiet.'],
      arrive: ['The ice at the heart of the shrine is grey, and thin as a winter pond.', 'Beneath it something glows, slowly. Like breathing.'],
      learned: 'At the frozen shrine, the ice is thinning. Something under it glows, slowly, like breathing.' },
    { id: 'c2.tower', type: 'visit', place: 'tower',
      journal: 'The ice is thinning. Ide spoke coldly of the wizards, the Sunwardens\u2019 heirs, but if anyone knows how to mend a seal of ice and crystal, they might. A wizard\u2019s tower stands at {place:tower}, {dir:tower} of the cottage, {dist:tower}.',
      rumours: ['There\u2019s a wizard in the tower at {place:tower}. Purple hat on the roof. Very hard to miss.', 'Wizards enchant tools, they say. For a price.'],
      learned: 'A wizard lives at {place:tower}: one of the Sunwardens\u2019 heirs.' },
    { id: 'c2.orrel', type: 'talk', who: 'orrel',
      journal: 'I\u2019m at the tower at {place:tower}. The wizard should be about somewhere. I should tell them what I saw at the shrine.',
      say: [
        'Thinning? Already? Then it\u2019s worse than we feared.',
        'You know what we are, I suppose. The monks will have told you. We are the ones who carried the lamps down the stair. We have had a long time to be sorry.',
        'There is something you should read. One of us wrote it, long ago. It speaks of a shard of the great crystal that fell in the Sinking, down below {place:deep}. If the ice is failing, that shard matters more than anything.',
      ],
      give: [['book:notebook', 1]], ink: ['deep'],
      learned: 'Magister Orrel, at the tower, says a shard of the great crystal fell in the Sinking, somewhere below {place:deep}.' },
    { id: 'c2.note', type: 'read', book: 'notebook',
      journal: 'Orrel gave me a Sunwarden\u2019s notebook. He said to read it all, and slowly.',
      rumours: ['Lamp-stones! My grandad had one. Glowed in the dark like a cat\u2019s eye.'],
      learned: 'The shard holds half of the seal. With it, the monks could mend the ice for good; or the wizards could light Deephollow again. The Sunwarden who wrote the notebook didn\u2019t know which was right.' },
  ] },
  { id: 'c3', title: 'The Heart-Shard', steps: [
    { id: 'c3.deep', type: 'visit', place: 'deep',
      journal: 'The shard should be somewhere at {place:deep}, deep under ground, {dir:deep} of the cottage, {dist:deep}. I\u2019ll need torches, food, and a good pickaxe.',
      rumours: ['Strangers were asking about the deep caves last week. Wore red. Didn\u2019t buy anything.', 'Someone\u2019s been digging near {place:deep}. You can hear it at night.'],
      arrive: ['In a hollow of black crystal, half buried: something warm. A shard of the great crystal, beating faintly, like a heart.', 'Someone dug here before you. They dropped a letter, sealed in red wax.'],
      give: [['heartshard', 1], ['book:orders', 1]],
      learned: 'I found the heart-shard below {place:deep}. Someone had been digging there before me, and dropped a letter sealed in red wax.' },
    { id: 'c3.orders', type: 'read', book: 'orders',
      journal: 'The letter was sealed in red wax and signed by someone calling themselves the Ashen Regent. I should read it.',
      rumours: ['They say the old queen had an heir. They say a lot of things.'],
      learned: 'The Ashen Regent, heir of the last queen, is gathering followers at Emberhold to break the seal and take Deephollow\u2019s crystal. Their seekers are hunting for shards.' },
    { id: 'c3.choose', type: 'choose', choice: 'shard',
      journal: 'The Regent wants this shard. Two people would know what to do with it. Magister Orrel at {place:tower} says the wizards could use it to light Deephollow again. Sister Ide at {place:monastery} says the monks could use it to sing the seal whole. I must choose, and once it\u2019s given, it\u2019s given.',
      rumours: ['Wizards or monks? If it were me I\u2019d flip a coin. Then I\u2019d do the opposite of the coin. Always works.'],
      options: {
        wizards: { who: 'orrel', label: 'Give the heart-shard to the wizards', item: 'heartshard',
          confirm: 'The wizards will use it to relight Deephollow, and they will owe you.',
          say: ['You\u2019d trust us with it? After everything?', 'Then we won\u2019t waste it. We\u2019ll set it at the bottom of Deephollow when the time comes, and the old city will light again.', 'Here: a pick, enchanted with the shard\u2019s own warmth, and my notes. Go and tell Wren.'],
          give: [['book:relighting', 1], ['pick:iron:keen', 1]],
          learned: '{by:shard} gave the heart-shard to the wizards. Orrel means to relight Deephollow with it, when the time comes.' },
        monks: { who: 'ide', label: 'Give the heart-shard to the monks', item: 'heartshard',
          confirm: 'The monks will teach you the song that can mend the seal.',
          say: ['Oh. Oh, you brought it here.', 'Sit down. I\u2019m going to teach you the second verse of the song. It isn\u2019t written anywhere, so listen carefully.', 'There. Now you know it. Wear this, against the cold, and go and tell Wren. She\u2019ll be glad. She won\u2019t say so.'],
          give: [['book:song', 1], ['helm:iron:warded', 1]],
          learned: '{by:shard} gave the heart-shard to the monks. Ide taught me the Moonkeepers\u2019 song that can mend the seal.' },
      },
      learned: '' },
    { id: 'c3.home', type: 'talk', who: 'wren',
      journal: 'I should go back to Wren\u2019s cottage and tell her about the shard, and about the Regent.',
      say: [
        'So. The Ashen Regent. I knew the old queen had an heir. I\u2019d hoped they\u2019d be the forgetting kind.',
        'You did well with the shard. Whatever you chose, you chose it with your eyes open, and that\u2019s all anyone can ask.',
        'Now listen. The Regent\u2019s people were seen on the old roads, heading {dir:emberhold} for a fortress called Emberhold. Far from here: farther than you have been. They are gathering. When the ice breaks, they mean to be first through.',
        'Rest. Mend your boots. Then we\u2019ll see.',
      ],
      learned: 'Wren says the Regent\u2019s people were seen on the old roads, heading {dir:emberhold} for a fortress called Emberhold, far away. They mean to be first through when the ice breaks.' },
  ] },
  // ---------------------------------------------------------------- act 2
  { id: 'c4', title: 'The Long Road', act: 2, steps: [
    { id: 'c4.wren', type: 'talk', who: 'wren',
      journal: 'I\u2019ve slept, and eaten, and mended my boots. Wren will want to talk about Emberhold before I go anywhere near it.',
      rumours: ['Folk on the far roads say soldiers in grey and red have been passing at night. Lots of them.', 'Emberhold? That\u2019s just a story to scare children. Isn\u2019t it?'],
      say: [
        'Better. You look like a person again, instead of a coat with mud in it.',
        'Emberhold lies {dir:emberhold} of here, {dist:emberhold}. A long road. Don\u2019t go yet.',
        'The Chronicle has more volumes than I ever kept: the deeper ones, about the queen, and the fleet. They\u2019re at the Great Library, {place:greatlib}. I\u2019ve inked it. Read what happened before you go knocking on the Regent\u2019s door.',
      ],
      ink: ['greatlib'],
      learned: 'Wren says Emberhold lies {dir:emberhold} of the cottage, {dist:emberhold}. She sent me to the Great Library at {place:greatlib} first, for the Chronicle\u2019s deeper volumes.' },
    { id: 'c4.lib', type: 'visit', place: 'greatlib',
      journal: 'The Great Library is at {place:greatlib}, {dir:greatlib} of the cottage, {dist:greatlib}. Wren says the deeper volumes of the Chronicle are there.',
      rumours: ['The Great Library has more books than there are sheep on the moor. I counted the sheep. Not the books.', 'They say the Great Library\u2019s librarian has read every book in it twice. Once forwards.'],
      learned: 'I reached the Great Library at {place:greatlib}.' },
    { id: 'c4.vol6', type: 'read', book: 'vol6', shelf: true,
      journal: 'Somewhere on these shelves is the Chronicle\u2019s sixth volume, about the last queen. I\u2019ll look along the shelves. (Use a bookshelf.)',
      rumours: ['The old queen went down the stair with a lamp. That\u2019s what my nan sang, anyway.'],
      learned: 'The last queen, Aldreth, opened the castle doors because her people were cold. When the fire came, she sent her children away with the fleet and went back down the stair.' },
    { id: 'c4.find', type: 'visit', place: 'deserters',
      journal: 'A reader at the Library swore she\u2019d seen soldiers in grey cloaks hiding in the ruins at {place:deserters}, {dir:deserters} of the cottage, {dist:deserters}. Not marching: hiding. I want to know why.',
      rumours: ['There\u2019s smoke over the old ruins at {place:deserters} some mornings. Nobody lives there. Nobody\u2019s supposed to.', 'My lad swears he saw a soldier in grey stealing turnips. Gave him a turnip back, he says. Odd sort of thief.'],
      arrive: ['Smoke from a cookfire, stamped out quickly. Someone in a grey cloak is watching from a broken doorway.'],
      learned: 'At {place:deserters}, soldiers in grey are hiding in the ruins.' },
    { id: 'c4.maudry', type: 'talk', who: 'maudry',
      journal: 'Someone in grey is watching me from the ruins at {place:deserters}. I\u2019ll keep my hands where they can see them and talk to them.',
      say: [
        'That\u2019s close enough. You\u2019re not one of hers. You\u2019re the one the villages keep talking about.',
        'Sergeant Maudry, of the gate watch at Emberhold. Was. Twelve of us walked out one night and kept walking. We wouldn\u2019t dig any deeper for her. Not under that stone.',
        'So. Now you know where we are. What are you going to do about it?',
      ],
      learned: 'Sergeant Maudry and eleven of the gate watch deserted Emberhold rather than dig under the sealed stone. They\u2019ve been hiding ever since.' },
    { id: 'c4.choose', type: 'choose', choice: 'deserters',
      journal: 'The deserters are hiding at {place:deserters}. I could keep their secret, or tell the villages, who\u2019ve been robbed and frightened by the Regent\u2019s soldiers for months. Maudry is waiting for my answer.',
      rumours: ['If I found the Regent\u2019s soldiers I\u2019d march them straight to the reeve. Or give them soup. One of those.'],
      options: {
        spared: { who: 'maudry', label: 'Keep their secret, and ask them to stand with you',
          confirm: 'The deserters will fight beside you at Emberhold. The villages may never know.',
          say: ['You\u2019d trust us? After what we wore?', 'Then when you march, we march. All twelve of us.', 'And take these. She wrote them and never sent them. I took them off her desk the night we ran. I don\u2019t know why. I think I wanted someone to read them.'],
          give: [['book:letters', 1]], done: 'kept the deserters\u2019 secret',
          learned: '{by:deserters} kept the deserters\u2019 secret. Maudry\u2019s band will fight beside us at Emberhold, and she gave me the Regent\u2019s own letters.' },
        turnedin: { who: 'maudry', label: 'Tell them you\u2019ll take them to the villages',
          confirm: 'The villages will trust you more, and send more fighters. The deserters will be taken away.',
          say: ['Fair. I\u2019d have done the same, once.', 'We\u2019ll go quietly. Tell the reeve we can dig ditches, at least. We\u2019re good at ditches.'],
          give: [['coin', 15], ['shield', 1]], done: 'took the deserters to the villages',
          learned: '{by:deserters} took the deserters to the villages. Word went round fast: the villages trust us now, and will send more to fight.' },
      },
      learned: '' },
    { id: 'c4.letters', type: 'read', book: 'letters', requires: { deserters: 'spared' },
      journal: 'Maudry gave me a bundle of letters the Regent wrote and never sent. It feels like reading someone\u2019s diary. I should read them anyway.',
      rumours: ['They say the Regent has a little brother up north. Or a son. Nobody\u2019s ever seen him.'],
      learned: 'The Regent, Ismay Corvane, wanted the deep\u2019s warmth for her people\u2019s cold hearths. She\u2019d stand on the seal herself if it broke. She let Maudry go.' },
  ] },
  { id: 'c5', title: 'Gathering', act: 2, steps: [
    { id: 'c5.wren', type: 'talk', who: 'wren',
      journal: 'I know more about the Regent now than I expected to. I should go home and tell Wren, and ask her how anyone takes a fortress.',
      rumours: ['Wren up on the hill has been writing letters all week. Dozens. My cousin carries them.'],
      say: [
        'So that\u2019s the Regent. Not a monster. A frightened person with a lot of soldiers. Those are worse, sometimes.',
        'You can\u2019t take Emberhold alone, and you shouldn\u2019t try. The villages owe you more than they know, and they\u2019ll stand with you if you stand with them first. Rebuild what burned. Help where you\u2019re asked.',
        'Marshal Hollin is gathering a camp within sight of Emberhold\u2019s walls. I\u2019ve written to her. And take this: the seventh volume. My mother\u2019s copy. Read it before you look at those walls.',
      ],
      give: [['book:vol7', 1]], ink: ['burned'],
      learned: 'Wren says the villages will stand with me if I stand with them first: rebuild what burned, help where I\u2019m asked. Marshal Hollin is gathering a camp outside Emberhold.' },
    { id: 'c5.vol7', type: 'read', book: 'vol7',
      journal: 'Wren gave me the Chronicle\u2019s seventh volume, her mother\u2019s copy. "Read it before you look at those walls," she said.',
      rumours: ['Blue sailcloth! My gran had a scrap of it in her sewing box. Said it came off a ship that never came home.'],
      learned: 'The fleet did come home: eleven ships of forty, to the cold north shore. They built Emberhold on a burned castle, and their leaders became the Regents. The keepers at the lighthouses never knew.' },
    { id: 'c5.rebuild', type: 'rebuild', place: 'burned',
      journal: 'Wren says start with the villages. {place:burned}, {dir:burned} of the cottage, {dist:burned}, still has families waiting to come home. The survivor by the well knows what\u2019s needed: planks and stone. (Every house I help rebuild, and every task I do for villagers, means more will march.)',
      rumours: ['Folk from the burned villages would come home if they had roofs. Wood and stone, that\u2019s all it takes. And a lot of both.', 'Help a villager with a task and they\u2019ll remember it. Ask them to fight and they might.'],
      learned: 'I helped rebuild a house in a village that burned in the Ember Year. A family came home to it.' },
    { id: 'c5.camp', type: 'visit', place: 'camp', ink: ['emberhold'],
      journal: 'Time to go. Marshal Hollin\u2019s camp is within sight of Emberhold, {dir:camp} of the cottage, {dist:camp}. A long road. I\u2019ll pack food, torches, and everything I can carry, and keep my eyes open on the way: Wren says the old roads are full of things worth finding.',
      rumours: ['There\u2019s a camp out by Emberhold, they say. Blue and green tents. Folk from every village.', 'My brother went to join the muster. Took his best boots and my second-best pan.'],
      arrive: ['Tents in blue and green, a cookfire, a bell on a post. Beyond them, across the moat, the walls of Emberhold go up and up.'],
      learned: 'I reached the muster\u2019s camp outside Emberhold. The fortress is huge: two rings of wall, towers everywhere, and a keep behind them.' },
    { id: 'c5.hollin', type: 'talk', who: 'hollin',
      journal: 'I\u2019m at the camp outside Emberhold. Marshal Hollin is expecting me.',
      say: [
        'Wren\u2019s traveller. Good. You look smaller than she said. Everyone does.',
        'Here: the plan of the place, as best we know it. Two walls, a great gate with levers, archers on every tower, the Regent in the keep at the back.',
        'Now: how many will march? Talk to me again when you\u2019ve had a look round. I\u2019ll count heads.',
      ],
      give: [['book:plan', 1]],
      learned: 'Marshal Hollin gave me a plan of Emberhold: two walls, a great gate opened by levers (or broken), archers on the towers, and the Regent in the keep.' },
    { id: 'c5.rally', type: 'rally', who: 'hollin', need: 10,
      journal: 'Hollin is counting who will march: {count:allies} so far, and she wants at least 10. Every house rebuilt in a burned village and every task done for villagers brings more. When there are enough, I should tell her.',
      rumours: ['They\u2019re saying anyone who helped rebuild should go to the muster. I helped carry a door once. Does that count?'],
      say: ['{count:allies}. That\u2019s enough to take a gate.', 'Rest tonight. When you\u2019re ready, ring the war bell, and we march.'],
      need_say: ['{count:allies} would march today. I want 10 at least before I send anyone at those walls.', 'Rebuild a house in a burned village. Do a task or two for villagers. Word gets round.'],
      learned: 'Enough people will march: {count:allies} of them. When I ring the war bell at the camp, they come.' },
  ] },
  { id: 'c6', title: 'The Siege of Emberhold', act: 2, steps: [
    { id: 'c6.bell', type: 'win', goal: 'bell',
      journal: 'The war bell hangs by Hollin\u2019s tents. When I\u2019m ready (armour on, food in my bag, a bed set down at the camp if I\u2019m wise) I ring it, and everyone who will fight comes.',
      rumours: ['They say if you listen, you can hear the bell from Emberhold all the way to the sea. I\u2019ve never heard it. Hope I don\u2019t have to.'],
      learned: 'I rang the war bell, and they came.' },
    { id: 'c6.gate', type: 'win', goal: 'gate',
      journal: 'The great gate is shut. A lever in the gatehouse raises it, another up on the wall walk; or my allies can break it down, if I lead them to it. Archers on the towers: keep moving.',
      learned: 'The great gate of Emberhold is open.' },
    { id: 'c6.regent', type: 'win', goal: 'regent',
      journal: 'Through the gate, through the wards, past the great hall: the Regent waits in the keep at the back. Whatever happens, I mustn\u2019t let them break the seal.',
      learned: 'I faced the Ashen Regent in the keep, and beat them. But the seal was broken: something came up the stair.' },
    { id: 'c6.beast', type: 'win', goal: 'beast',
      journal: 'A young Cragmaw has climbed out of the shaft under the seal. It has to be stopped, here, before it gets out into the moor.',
      learned: 'The young Cragmaw is beaten. It lies on the broken seal, breathing slowly, like a coal under snow.' },
    { id: 'c6.seal', type: 'choose', choice: 'seal', at: 'keep', title: 'The broken seal', sub: 'The keep of Emberhold',
      ask: ['The young Cragmaw lies by the broken seal, beaten. The Regent kneels nearby, watching me. What now?'],
      journal: 'The beast is beaten and the Regent kneels. Standing in the keep by the broken seal, I have to decide what happens now.',
      options: {
        quiet: { label: 'Sing the beast back to sleep, and seal the stair', requires: { shard: 'monks' }, fallback: true,
          confirm: 'The Long Quiet: the song closes the seal for good. The Regent will go to the monks.',
          give: [['book:quiet1', 1]], done: 'sang the beast back to sleep',
          learned: '{by:seal} sang the second verse over the broken seal. The young Cragmaw slept, and the stone closed over the stair.' },
        relight: { label: 'Slay the beast, and relight Deephollow', requires: { shard: 'wizards' },
          confirm: 'The Relighting: the beast dies, and the heart-shard lights the buried city again.',
          give: [['book:relight1', 1], ['sunstone', 3]], done: 'slew the beast and relit Deephollow',
          learned: '{by:seal} ended the young Cragmaw. Far below, the heart-shard woke the old lamps of Deephollow.' },
        crown: { label: 'Spare the Regent, and let them calm the beast', requires: { deserters: 'spared' }, after: ['c4.letters'],
          confirm: 'The Crown Mended: the Regent, humbled, hums the old song. Emberhold becomes a friend.',
          give: [['book:crown1', 1]], done: 'spared the Regent',
          learned: '{by:seal} let the Regent up. Ismay knelt by the beast and hummed the old song, and it slept.' },
      },
      learned: '' },
  ] },
  { id: 'ep', title: 'Afterwards', act: 2, steps: [
    { id: 'ep.quiet', type: 'talk', who: 'ide', requires: { seal: 'quiet' },
      journal: 'It\u2019s over. The stair is sealed and the beast is asleep. Sister Ide will want to hear it from me, at {place:monastery}.',
      rumours: ['There\u2019s to be a festival! Lanterns round the well and the monks coming down. I\u2019m making three pies. Possibly four.'],
      say: ['You sang it. I could feel it from here: the whole mountain went still, like a held breath let out.', 'There is a festival in the villages tomorrow. I am told I am going. Here: I wrote it down, for the Chronicle.'],
      give: [['book:quiet2', 1]],
      learned: 'Sister Ide felt the seal close from the monastery. The villages will hold a harvest festival, the day after, and every year.' },
    { id: 'ep.relight', type: 'talk', who: 'orrel', requires: { seal: 'relight' },
      journal: 'It\u2019s over. Deephollow is lit again. Magister Orrel will want to hear everything, at {place:tower}.',
      rumours: ['They say there\u2019s light in the old cities under the moor now. Real light! My uncle went down to see and came back with a lamp-stone and a very sore head.'],
      say: ['You did it. I set the shard at the bottom of the city, and the lamps came on one street at a time. I wept. I am not ashamed.', 'Someone has already opened a stall down there. Take this: a guide, of sorts.'],
      give: [['book:relight2', 1]],
      learned: 'Magister Orrel set the heart-shard deep in the buried city, and its lamps came back on. A crystal trader keeps a stall by the fountain.' },
    { id: 'ep.crown', type: 'talk', who: 'regent', requires: { seal: 'crown' },
      journal: 'It\u2019s over. The beast sleeps, and Ismay Corvane, who was the Ashen Regent, is still in the keep at Emberhold. I should talk to her before I go home.',
      rumours: ['Emberhold\u2019s flying blue banners now! Blue! Who\u2019d have thought.'],
      say: ['You let me up. I keep thinking about that.', 'The banners are coming down. Blue ones going up: the Crown\u2019s colour before it was anyone\u2019s grief. I\u2019ve been writing letters. Real ones, this time. Here are copies.'],
      give: [['book:crown2', 1]],
      learned: 'Ismay Corvane opened Emberhold\u2019s gates to the moor. Its banners are blue now, and its people trade with their neighbours.' },
    { id: 'ep.home', type: 'talk', who: 'wren',
      journal: 'Time to go home. Wren will have the kettle on.',
      rumours: ['Did you hear? It\u2019s over, up at Emberhold. I don\u2019t know what "it" was, but I\u2019m glad it\u2019s over.'],
      say: [
        'There you are. I wondered when the moor would send you back.',
        'Sit down. Tea first. Then you can tell me everything, and I\u2019ll write it in the Chronicle, in my own hand, and it will be the first new page in a very long time.',
        'Whatever you chose, you chose it with your eyes open. That\u2019s all the Moonkeepers ever asked of anyone. Welcome home.',
      ],
      learned: 'I went home, and Wren wrote it all in the Chronicle. The moor carries on, and so do I.' },
  ] },
];

export default {
  id: 'moor',
  title: 'The Moor Chronicle',
  blurb: 'Old Wren\u2019s story of the buried city and the thinning ice',
  bookBase: 1000,               // its books are numbers 1001 up (books.js)
  start: { letter: 'wren_letter' },   // in your bag when a new world begins
  books: BOOKS,
  stones: STONES,
  places: PLACES,
  characters: CHARACTERS,
  chapters: CHAPTERS,
  choices: {
    shard: { title: 'The Shard', flag: 'shard' },
    deserters: { title: 'The Deserters', flag: 'deserters' },
    seal: { title: 'The Broken Seal', flag: 'seal' },
  },
  // act 1 ended on a placeholder step; a world still on it goes on from here
  moved: { 'c4.todo': 'c4.wren' },
  // who would march on Emberhold (story.js allyCount): a few from the start, each house rebuilt in a burned
  // village, each villager task done (up to 8), the deserters if spared; turning them in sends fewer of
  // their own but the villages trust you twice as much
  allies: { base: 4, house: 2, task: 1, tasks: 8, flags: { deserters: { spared: 6, turnedin: 3 } }, trust: { flag: 'deserters', is: 'turnedin', by: 2 } },
  // the siege of Emberhold (siege.js): its ending is the choice 'seal'
  siege: { ends: 'seal' },
  // achievements (games/games.js) at moments of the story
  achievements: { start: 'chronicle_begun', choose: 'shard_choice', chapter: { c1: 'chronicle_c1', c3: 'chronicle_act1', c6: 'siege_won' },
    flags: { 'seal:quiet': 'ending_quiet', 'seal:relight': 'ending_relight', 'seal:crown': 'ending_crown' } },
  // the rarest books turn up a little more often while the story is on (books' own where.chance)
};
