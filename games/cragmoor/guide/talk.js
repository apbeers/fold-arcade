// Guide topics: talking with villagers (talk/): conversations, news and gossip, friendship and gifts, leads
// for the story, speech bubbles and voices. Each [title, text] is one topic of the Guide tab (and a section of
// the manual and the Ask helper); `order` places this file's topics among the others (guide/index.js).

export const order = 510;
export const topics = [
  ['Talking with villagers',
    'Press X on a villager to talk. Their words are at the top; below are two or three things you might say, Trade, and Say something else… to type your own words.\n' +
    'Tap a line, or pick it with up and down and A. On a computer the number keys pick a line and Enter types your own. B, Esc or the ✕ ends the talk.\n' +
    'Villagers only say what they could really know: the news they have heard, places near their town, who lives there. Ask them where to find iron, a smith or what lies east, and they may mark it on your map (a blue ring on the big map).\n' +
    'With the helper\'s model on this phone (Settings), they answer in their own words; without it they still talk, in shorter set lines.'],
  ['News and gossip',
    'Villagers notice what happens: fires, raids, storms, a boss beaten, a new house, a lost hen. Those who saw it know at once; the rest of the town hears over a day or two, and traders carry big news to nearby towns. Ask "What\'s the news?" and they tell you who told them.\n' +
    'After a fire, a raid, a storm or a dry spell a town may ask for help: planks, bread or torches. Ask "Can I help with anything?".'],
  ['Friends and gifts',
    'Every villager remembers you: talking, trading, gifts and tasks make you friends; hitting them or their animals makes them wary, and their neighbours hear of it. Playing together, each player is remembered on their own.\n' +
    'Hold something and choose "Here, have this…" to give it. Everyone has favourites and things they dislike: ask around ("Who likes what round here?") to find out. A good friend may give you something from their stock now and then, or walk with you a little way.'],
  ['Leads and rumours',
    'When your story has a next step, word of it starts with one villager and spreads from town to town. The longer you are stuck, the plainer the talk gets: a rumour, then which way, then the place and how far, and at last they offer to mark it on your map.\n' +
    'What you hear goes in your journal\'s Now page, with who told you and where. Some villagers like a good tale: their leads stay unconfirmed until someone else says the same, or you see it for yourself.'],
  ['Speech bubbles and voices',
    'As you pass, villagers call out about the weather, your armour, the dark or a fire, and sometimes chat to each other. Options → Villagers (outside Creative): Bubbles, Bubbles + voices (spoken aloud with the phone\'s own voices, a different one each where it has them), or Quiet.'],
];
export const ask = [
  ['how do I talk to a villager and type my own question', 'Talking with villagers'],
  ['how do villagers know about the fire in their town', 'News and gossip'],
  ['what gift does a villager like', 'Friends and gifts'],
  ['I am stuck in the story, who knows where to go next', 'Leads and rumours'],
  ['how do I turn on villager voices or turn off the speech bubbles', 'Speech bubbles and voices'],
];
