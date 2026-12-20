// Guide topics: the weather's gifts and wonders (weather/): life in the rain, sky events, lightning and storm
// glass, winter fun, reading the weather, and the weather of each place and season.
// One file of the Guide registry (guide/_example.js); `order` sits it after guide/storms.js.

export const order = 820;
export const topics = [
  ["Rain, farms and animals",
    "Rain waters tilled soil out under the open sky, so crops grow there without a stream, and crops in the rain grow faster. After a dry spell the soil dries out again (sooner in summer heat).\n" +
    "A Barrel standing in the open fills with rain and waters tilled soil within 4 blocks of it for three days.\n" +
    "Animals caught out in the rain go and stand under trees. Villagers go home in a storm. Butterflies and fireflies hide from the rain; fireflies love warm, still nights. Fish bite better in the rain."],
  ["Meteors, moons and eclipses",
    "Some nights bring a meteor shower: stars streak across the sky, and now and then one falls to the ground near you. Find the glowing Star Fragment where it landed: two melt into skyiron at a forge.\n" +
    "In autumn a big gold harvest moon may rise: crops grow faster all that night. Rarely a red moon rises and monsters are restless (more of them come; never while everyone is Peaceful).\n" +
    "Some days at noon the moon slides over the sun: an eclipse darkens the day for a little while. After a storm clears, the light turns golden for a while.\n" +
    "The Sky Almanac tells you which nights bring what."],
  ["Lightning glass and rods",
    "When lightning strikes sand it fuses it into Storm Glass, which glows faintly: look for it on beaches and in deserts after thunder and lightning.\n" +
    "A Lightning Rod (three copper ingots at a forge), set up high, takes every strike within 16 blocks: nothing near it burns, and nobody near it is hit."],
  ["Snowballs, snowmen, sleds and skating",
    "Digging snow layers sometimes gives Snowballs; four pack into a Snow block. Hold one and press X to throw it: it bowls creatures over.\n" +
    "Build a snowman: stack two Snow blocks and use a snowball on the top one. It stays until the warm weather melts it.\n" +
    "Hold a Sled (planks and sticks) on snow and you slide fast, faster still downhill. On ice you skate: you glide, fast, and slow to stop."],
  ["Reading the weather",
    "A Weather Vane (copper and sticks at a forge): press X on it to read where the wind comes from and how strong it is.\n" +
    "A Barometer (glass and copper at a forge): hold it to see the air's pressure. Falling fast means bad weather is minutes away; rising means fair weather.\n" +
    "Sky signs: a deep red sunset means fair weather lies ahead; a pale, washed-out sunset warns of rain or worse."],
  ["Weather by place and season",
    "High peaks are windier and colder. Low valleys and coasts fill with mist on some mornings. Jungles get a downpour most afternoons, even on a fair day. Deserts raise dust devils on scorching, still days.\n" +
    "Each season has its own weather: thunderstorms as the year warms up, summer heatwaves (sweltering all day: you get hungry faster out in the sun), autumn gales, and winter blizzards. In deep winter lakes freeze right across, so you can walk over them; at dawn grass sparkles with dew, or frost when it's cold.\n" +
    "Storms whip the sea up: bigger waves, and boats pitch and roll. Sail with the wind behind you to go faster."],
];
export const ask = [
  ['how do i get a star fragment', 'Meteors, moons and eclipses'],
  ['how do i build a snowman', 'Snowballs, snowmen, sleds and skating'],
  ['what does a lightning rod do', 'Lightning glass and rods'],
  ['what does the barometer say', 'Reading the weather'],
];
