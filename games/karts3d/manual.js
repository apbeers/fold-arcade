// Kart Rally 3D's player manual: shown by the kit's Guide viewer and used by the game helper (Ask).
// Plain text, short sections. The race itself is shared with Kart Rally (games/karts/race.js).
export const MANUAL = [
  { title: 'The goal', body: 'Kart Rally 3D is the same race as Kart Rally, seen in 3D from a camera behind your red kart. Race three computer drivers, Blu, Sun and Moss, over three laps and finish first to win.' },
  { title: 'Controls', body: 'Hold A to accelerate (gas). Hold B to brake; keep holding B when stopped to reverse. Steer with the d-pad or a stick. START opens the pause menu.\n\nOn a keyboard: Z or Space is gas, X is brake, arrow keys or A and D steer, Enter is START.' },
  { title: 'Title screen', body: 'Press left or right on the first row to pick the track. Move up and down to choose RACE or ONLINE and press A, or tap a row on the game screen. Your best race time and best lap for the chosen track are shown under its name.' },
  { title: 'Tracks', body: 'Meadow Loop runs through green fields with trees, hills, a fence and a pond. Canyon Twist winds through red rock and boulders under an orange sky, with tighter bends. Each track has three boost pads.' },
  { title: 'Driving tips', body: 'Stay on the road: the grass or dirt beside it cuts your top speed by more than half. The kart slides a little in corners, so turn early on sharp bends. Bumping into other karts pushes you apart and slows you slightly.' },
  { title: 'Boost pads', body: 'Yellow boost pads with orange arrows lie across the road, three on each track. Drive over one for a burst of extra speed lasting about a second; the screen says BOOST!. Line up your kart before a pad so you hit it squarely, and use the boost on straights rather than into a sharp bend.' },
  { title: 'Race screen', body: 'The top line shows your lap (LAP 1/3), the race clock and your place (1ST to 4TH). A small map shows the whole track and every kart. A countdown from 3 starts the race.' },
  { title: 'Records', body: 'At the finish you see your place, race time and best lap, with NEW RECORD! when you beat your best on that track. Records are kept per track. Press A to continue.' },
  { title: 'Online', body: 'Choose ONLINE to race friends anywhere over the internet, up to four players. HOST A RACE makes a race with a code of four words (SHOW CODE shows it as a QR code too); friends choose JOIN WITH A CODE and type or scan it. The host picks the track and starts; computer karts fill the empty places. If the host\'s phone drops out, another player\'s phone carries the race on. The chat button sends quick messages.' },
  { title: 'Pausing and saving', body: 'START pauses and opens the menu: Resume, Guide, Ask, Sound and Home. A race against the computer is saved by itself and resumes with a short countdown. The 3D view needs more power than the 2D game; if it runs slowly, Kart Rally plays the same race from above.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I choose a different track', 'Title screen'],
  ['where are my best lap records', 'Records'],
  ['play with a friend on two phones', 'Online'],
];
