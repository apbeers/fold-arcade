// Cragmoor: the kinds of story step, in words, with the fields each one uses. Pure data, no imports: the
// story engine (story.js STEP_TYPES) has exactly these types, and recipes (recipe.js) check a story written
// as data against it and describe it to whoever writes one (a person, or the game's own helper).
//
// data: true  the step works in a story that is only data (a recipe's own story, stories/README.md).
// data: false it needs a feature written for one story (win: the siege of Emberhold, siege.js), or never
//             finishes (todo): a recipe's story can't use it.

export const STEP_DOCS = {
  talk: { data: true, fields: { who: 'character id', say: 'lines they say' }, about: 'Talk to a character.' },
  read: { data: true, fields: { book: 'book id', shelf: 'true: the first library shelf anyone tries holds it' }, about: 'Read a book (given earlier, found on a shelf, or in a chest).' },
  visit: { data: true, fields: { place: 'place id', arrive: 'lines shown on arriving' }, about: 'Reach a place (it goes on the map when the step starts).' },
  bring: { data: true, fields: { who: 'character id', items: '[[item, count]]', need: 'lines said until you have them', say: 'lines said when you bring them' }, about: 'Bring items to a character.' },
  choose: { data: true, fields: { choice: 'choice id', options: '{ optionId: { who, label, say, learned, give, item, confirm, done } }', at: 'place id (a place offers it instead of a person)', ask: 'the question, for at' }, about: 'A choice that changes the story: later steps with requires: { choiceId: optionId } follow one branch.' },
  rebuild: { data: true, fields: { place: 'place id (a burned village)' }, about: 'Rebuild a house in a burned village (or just reach the place, if the world has none).' },
  rally: { data: true, fields: { who: 'character id', need: 'how many allies', say: 'lines', need_say: 'lines until then' }, about: 'Talk to a character once enough allies would follow (the story\'s allies: houses rebuilt, villagers\' tasks done).' },
  win: { data: false, fields: { goal: 'bell, gate, regent or beast' }, about: 'Something a feature reports (the siege of Emberhold). Only the Moor Chronicle uses it.' },
  todo: { data: false, fields: {}, about: 'A placeholder that never finishes.' },
};

// The step types a story written only as data may use.
export const DATA_STEPS = Object.keys(STEP_DOCS).filter((k) => STEP_DOCS[k].data);

// A world's own story (a recipe's, recipe.js): always this id, its books numbers CUSTOM_BASE + n (1 to 999).
export const CUSTOM_STORY = 'custom';
export const CUSTOM_BASE = 9000;
