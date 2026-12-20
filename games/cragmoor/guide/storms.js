// Guide topics: the sky's weather systems, storm fronts and clouds, and the weather on you (weather/).
// One file of the Guide registry (guide/_example.js); `order` sits it after guide/weather.js.

export const order = 810;
export const topics = [
  ["Clouds and storm fronts",
    "Clouds are blocky and move with the wind: small puffs on fair days, grey decks when it's overcast, and thunderheads that tower high into the sky with flat anvil tops when storms build.\n" +
    "Weather comes in on the wind. A few minutes before it changes you can see its front: a wall of cloud rolling toward you from upwind, the sky darkening, the cloud base dropping, the wind rising and thunder rumbling closer. When a storm passes the clouds break up and the sun comes through.\n" +
    "Storms, rain, snow and fog banks also drift across the map as weather systems: look out over another valley and you may see a storm there, with grey curtains of rain under it and lightning inside its clouds. Count from the flash to the thunder: the longer the wait, the farther away it is. Everyone playing together sees the same ones.\n" +
    "Cloud shadows slide over the land, and the sun goes in and out as they pass.\n" +
    "Rain and snow come with the wind: in a storm the rain drives in slanted, in sheets with the gusts, and in a blizzard snow streams along nearly level, swirling round walls. Stand on the side of a house away from the wind and it stays dry. Snow piles up in drifts on the sheltered side of walls and cliffs."],
  ["The weather on you",
    "In Survival the weather matters. Rain and snow soak you where they reach you, and swimming does too. Wet, windy and cold together chill you fast; frost creeps round the edges of the screen as you get colder, you get hungry faster, and if you freeze it starts to hurt (never below two hearts).\n" +
    "Freezing? To warm up and dry off: stand near a fire, a campfire or lava, go indoors, bathe in a steaming pool, or wear hide armor, the warmest clothing. You dry out in the sun too.\n" +
    "In deserts the midday sun makes you hungry faster out in the open: find shade or water.\n" +
    "Strong storm and blizzard winds shove you about in the open. In a thunderstorm out in the open your hair may stand on end: that means lightning is about to strike, so get under cover quickly.\n" +
    "Peaceful players don't feel the weather unless they turn it on: Options -> Weather on you (Auto follows your mode, or On or Off). A world's recipe can turn it off for everyone (skies: weatherMatters false)."],
];
export const ask = [
  ['how do i warm up when i am freezing', 'The weather on you'],
  ['what is the frost round the screen', 'The weather on you'],
  ['how do i know a storm is coming', 'Clouds and storm fronts'],
];
