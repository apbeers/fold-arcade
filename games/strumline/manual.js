// Strumline's player manual: shown by the kit's Guide viewer and used by the game helper (Ask).
// Plain text, short sections. Keep it true to game.js and chart.js when the game changes.
export const MANUAL = [
  { title: 'The goal', body: 'Strumline is a fret-and-strum rhythm game. Coloured notes ride down a highway toward the line at the bottom. Hold the matching coloured fret and strum just as the note crosses the line. The notes are the band\'s lead line, so when you hit them you hear the song; when you miss, the lead drops out until your next hit.' },
  { title: 'Controls', body: 'Touch: the four coloured fret buttons on the left are green, red, yellow and blue. Tap or swipe up and down on the strum zone on the right to strum; each swipe back the other way strums again.\nController: A, B, X and Y are the green, red, yellow and blue frets; the d-pad (up or down) strums; L or R releases Surge.\nKeyboard: Z, X, C and V are the frets, the up and down arrows strum, Q or E releases Surge.\nSTART opens the pause menu.' },
  { title: 'Hitting notes', body: 'Hold the fret first, then strum when the note reaches the line. Two notes joined together are a chord: hold both frets and strum once. For a single note it is fine to keep lower frets held as well. Strumming the wrong frets counts as WRONG, and strumming when no note is there counts as OOPS: both break your streak.' },
  { title: 'Streak and multiplier', body: 'Each note is worth 50 points (per fret in a chord) times your multiplier. Every 10 notes in a row raise the multiplier by one, up to x4; the ring on the left fills as you go. A miss, a wrong note or an extra strum resets the streak and the multiplier.' },
  { title: 'Surge', body: 'Starred notes fill the Surge meter. When it is at least half full the game shows READY: L / R. Press L or R (or tap the game screen) to release it: for a while every note is worth double points and the highway glows. A full meter lasts 16 beats.' },
  { title: 'The crowd', body: 'Missing notes drains the crowd\'s energy, and hitting notes wins it back. If it runs out, THE CROWD WALKED OUT and the song ends. You can turn this off in the menu: set Crowd can walk out to Off and you always reach the end of the song.' },
  { title: 'Difficulty', body: 'Easy uses only three frets (green, red, yellow), with slower notes, more time between them and a wider timing window. Normal uses all four frets. Hard uses four frets, adds chords, closer notes and a faster highway with a tighter window. Choose it with Difficulty in the menu.' },
  { title: 'Songs', body: 'The set list has eight original songs in five styles: Neon Gravel and Static Hearts (rock), Backseat Comet (punk), Riptide Radio and Saltwater Getaway (surf), Iron Lantern and Cinder Throne (metal), and Paper Moonlight (a ballad). Random song makes a new song every time. Your best stars for each song and difficulty are shown in the list.' },
  { title: 'Stars and scores', body: 'At the end of a song you get one to five stars from how many notes you hit: 97% or more gives five stars, 88% four, 72% three, 50% two. The results show your score, the percentage hit and your best streak. Then choose Play again, Pick a song or Menu.' },
  { title: 'Audio offset', body: 'Phones and Bluetooth headphones play sound a little late. If notes feel out of time with the music, use Tap along to set the offset in the menu: tap in time with the clicks and the game works out the delay. You can also change Audio offset by hand, in steps of 10 milliseconds.' },
  { title: 'Menus', body: 'Strum up and down to move through a menu, the green fret (A) picks and the red fret (B) goes back. You can also tap rows on the game screen. How to play in the menu shows a short reminder of the controls.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I use surge for double points', 'Surge'],
  ['the notes feel late, how do I fix the audio offset', 'Audio offset'],
  ['what does the multiplier do', 'Streak and multiplier'],
  ['how many stars do I need', 'Stars and scores'],
];
