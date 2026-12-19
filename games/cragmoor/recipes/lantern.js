// A theme world with a story of its own, written right here as data (no code): a short coastal mystery with
// a choice and two endings. It shows every part of a recipe's story: a letter to begin, books (one found in a
// wreck), places chosen by kind, two characters, talk, visit, bring, read and choose steps, and endings.
export default {
  "format": 1,
  "name": "Lantern Coast",
  "about": "A misty coast of lighthouses, wrecks and fishing villages, with a short mystery of its own.",
  "world": { "intro": "Fog rolls in off the sea every evening here. Somewhere along the coast a lighthouse has gone dark." },
  "land": { "ocean": 1.4, "mountains": 0.8, "biomes": { "shore": 2, "stonyshore": 2, "basalt": 1.5, "moor": 2, "reef": 1.5 } },
  "places": {
    "kinds": { "lighthouse": 2, "dock": 2, "wreck": 2, "village:fishing": 1 },
    "wonders": { "stack": 3, "arch": 2 },
    "names": { "first": ["Gull", "Salt", "Brine", "Kelp", "Mist", "Tide", "Shell", "Wrack"], "second": ["haven", "cove", "mouth", "point", "head", "strand", "port", "sands"] }
  },
  "creatures": { "spawns": { "turtle": 2, "reeffish": 2 } },
  "story": {
    "title": "The Keeper's Lantern",
    "blurb": "A lighthouse gone dark, a wreck on the rocks, and a lens that two people want.",
    "start": { "letter": "note" },
    "books": [
      { "n": 1, "id": "note", "title": "A Note Under the Door", "author": "Ada Fenwick", "pages": [
        "Whoever's moved in down the lane,\n\nI'm the old keeper. My cottage is {dir:home} of yours, the one with the blue shutters. The light on the point went dark three nights ago and nobody in the village will tell me why.\n\nMy legs won't take the cliff path any more. Yours might. Come and have tea.\n\n        Ada"
      ] },
      { "n": 2, "id": "log", "title": "The Last Log of the Gannet", "author": "Skipper Orla Venn", "where": { "chests": ["wreck"], "chance": 0.4 }, "pages": [
        "Day 1. Out of the harbour on the morning tide with a hold of salt cod and a new lens for the point light, packed in straw. Wind fair.",
        "Day 3. Fog. Could not see the bow from the wheel. We steered for the light and never saw it. Somebody had let it go out.\n\nDay 3, later. Struck the rocks below the point. All hands safe in the boat. The lens is still aboard. I'm sorry, Ada. We nearly had it home."
      ] }
    ],
    "places": {
      "home": { "home": true },
      "light": { "kinds": ["lighthouse"], "then": ["dock", "village:fishing"] },
      "wreck": { "kinds": ["wreck"], "then": ["dock", "lighthouse"] },
      "harbour": { "kinds": ["village:fishing"], "then": ["village", "dock"] }
    },
    "characters": {
      "ada": { "name": "Ada Fenwick", "title": "Keeper, retired", "at": "home", "color": 4, "talk": {
        "c1": ["Kettle's on. It's always on."], "c2": ["A wreck, you say? Under the point? Oh, those poor souls."], "c3": ["Sit down, sit down. Tell me about the sea."] } },
      "bram": { "name": "Bram Saltash", "title": "Harbourmaster", "at": "harbour", "color": 9, "from": "c2.harbour", "talk": {
        "c2": ["Mind the nets. And the gulls. Mostly the gulls."], "c3": ["Boats are coming home after dark again. That's your doing."] } }
    },
    "chapters": [
      { "id": "c1", "title": "The Dark Lamp", "steps": [
        { "id": "c1.ada", "type": "talk", "who": "ada",
          "journal": "A note under my door from the old keeper, Ada Fenwick. Her cottage is {dir:home} of where I woke. I should go and have that tea.",
          "rumours": ["Old Ada keeps asking about the light on the point. Nobody likes to tell her."],
          "say": ["You came! Sit, sit.", "The light on the point has gone out, and every boat that comes home after dark is in danger.", "Take this journal and this map. I've marked the light on it. Go and see what's wrong."],
          "give": [["journal", 1], ["chronmap", 1]], "ink": ["light"],
          "learned": "Ada Fenwick kept the point light for forty years. It has gone dark, and she wants to know why." },
        { "id": "c1.light", "type": "visit", "place": "light",
          "journal": "The dark lighthouse is {place:light}, {dir:light} of Ada's cottage, {dist:light}.",
          "rumours": ["The light on the point? Out three nights now. Fog's been thick as porridge."],
          "arrive": ["The lamp room is cold. The old lens is cracked right across, and the oil has run dry."],
          "learned": "The light's lens is cracked and its oil is gone." },
        { "id": "c1.coal", "type": "bring", "who": "ada", "items": [["coal", 4]],
          "journal": "Ada can render lamp oil from coal, the old way. I should bring her 4 coal.",
          "rumours": ["Coal's in any hillside, if you dig for it."],
          "need": ["Four lumps of coal, dear, and I'll have oil by morning."],
          "say": ["Lovely. That's the oil sorted.", "But a cracked lens is no good to anyone. There was a new one coming on the Gannet. She never came in."],
          "learned": "Ada made lamp oil. A new lens was coming on a boat called the Gannet, which never arrived." }
      ] },
      { "id": "c2", "title": "The Gannet", "steps": [
        { "id": "c2.wreck", "type": "visit", "place": "wreck", "ink": ["harbour"],
          "journal": "If the Gannet struck the rocks in the fog, her wreck may be {place:wreck}, {dir:wreck}.",
          "rumours": ["A boat went down off the point, the night the light went out."],
          "arrive": ["Barnacles, broken spars, and in the hold a crate packed with straw: a great glass lens, not a scratch on it. And the skipper's log, wrapped in oilcloth."],
          "give": [["book:log", 1], ["glass", 1]],
          "learned": "I found the wreck of the Gannet, her log, and the new lens, whole." },
        { "id": "c2.log", "type": "read", "book": "log",
          "journal": "The Gannet's log might say what happened. I should read it.",
          "learned": "The Gannet steered for the light, but someone had let it go out." },
        { "id": "c2.harbour", "type": "visit", "place": "harbour",
          "journal": "The harbourmaster at {place:harbour} will want to know about the Gannet.",
          "rumours": ["Bram at the harbour lost a good boat in that fog."],
          "learned": "I went to the harbour to tell them about the Gannet." },
        { "id": "c2.bram", "type": "talk", "who": "bram",
          "journal": "I should find Bram Saltash, the harbourmaster.",
          "say": ["The Gannet's lens? Whole? Then listen.", "The point light was never safe: that cliff's crumbling. Give the lens to the harbour and we'll put up a new light on the breakwater, where it'll last.", "Ada will want it back on the point, I know. It's your find. You choose."],
          "learned": "Bram wants the lens for a new light on the breakwater. Ada will want it back on the point." },
        { "id": "c2.lens", "type": "choose", "choice": "lens", "title": "The Lens",
          "journal": "Two lights, one lens. Ada wants the point lit again; Bram wants a new light on the breakwater. I should decide, and take the lens to one of them.",
          "options": {
            "point": { "who": "ada", "label": "Give the lens to Ada", "item": "glass", "done": "gave the lens to Ada, for the point",
              "confirm": "The point light will shine again, cliff or no cliff.",
              "say": ["Oh. Oh, look at it. Not a scratch.", "Forty years I kept that light. I'll see it lit once more, if I have to be carried up."],
              "learned": "I gave the lens to Ada. The point light is lit again." },
            "harbour": { "who": "bram", "label": "Give the lens to Bram", "item": "glass", "done": "gave the lens to Bram, for the harbour",
              "confirm": "The harbour gets a new light; the point stays dark.",
              "say": ["Good. Sensible. The breakwater light will be up by the new moon.", "Go easy on Ada. She'll understand, in time."],
              "learned": "I gave the lens to Bram, for a new light on the breakwater." }
          } }
      ] },
      { "id": "c3", "title": "Afterwards", "steps": [
        { "id": "c3.point", "type": "talk", "who": "ada", "requires": { "lens": "point" },
          "journal": "The point light is burning. I should tell Ada.",
          "say": ["I saw it from my window last night. First time in a week I've slept."],
          "give": [["coin", 8]], "learned": "Ada slept well, with the light burning on the point." },
        { "id": "c3.harbour", "type": "talk", "who": "bram", "requires": { "lens": "harbour" },
          "journal": "The breakwater light is up. I should see Bram.",
          "say": ["Every boat home safe this week. Here: the harbour's thanks."],
          "give": [["coin", 8]], "learned": "The new breakwater light brought every boat home." }
      ] }
    ],
    "endings": [
      { "requires": { "lens": "point" }, "text": "The point light shines again, as it did for forty years. Ada still keeps the kettle on." },
      { "requires": { "lens": "harbour" }, "text": "A new light stands on the breakwater, and the old point is dark and quiet. Ada watches the new light some evenings, and doesn't say much." }
    ],
    "end": "The coast is lit again."
  },
  "weather": { "climate": "wet", "wind": 1.5, "frequency": { "fog": 2.5, "rain": 1.5, "storm": 1.2 } },
  "seasons": { "start": "autumn" },
  "theme": { "fog": "#c4ccd6", "haze": 0.35 }
};
