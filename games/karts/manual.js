// Kart Rally's player manual: shown by the kit's Guide viewer and used by the game helper (Ask).
// Plain text, short sections. Keep it true to race.js when the race changes.
export const MANUAL = [
  { title: 'The goal', body: 'Race your red kart against three computer drivers, Blu, Sun and Moss, over three laps. Finish first to win. The view is from above and turns with your kart, so up on the screen is always straight ahead.' },
  { title: 'Controls', body: 'Hold A to accelerate (gas). Hold B to brake; keep holding B when stopped to reverse. Steer with the d-pad or a stick. START opens the pause menu.\n\nOn a keyboard: Z or Space is gas, X is brake, arrow keys or A and D steer, Enter is START.' },
  { title: 'Title screen', body: 'Press left or right on the first row to pick the track. Move up and down to choose RACE or ONLINE and press A, or tap a row on the game screen. Your best race time and best lap time for the chosen track are shown under its name.' },
  { title: 'Tracks', body: 'There are two tracks. Meadow Loop is a green loop through fields and trees. Canyon Twist winds through red rock with more and tighter bends. Each track has three boost pads.' },
  { title: 'Driving tips', body: 'Stay on the road: driving on the grass or dirt beside it cuts your top speed by more than half. The kart slides a little in corners, so ease off and turn early on sharp bends. Bumping into other karts pushes you both apart and slows you slightly.' },
  { title: 'Boost pads', body: 'Yellow boost pads with orange arrows lie across the road, three on each track. Drive over one for a burst of extra speed lasting about a second; the screen says BOOST!. Line up your kart before a pad so you hit it squarely, and use the boost on straights rather than into a sharp bend.' },
  { title: 'Race screen', body: 'The top line shows your lap (LAP 1/3), the race clock in the middle and your place on the right (1ST to 4TH). A small map shows the track and every kart. A countdown from 3 starts the race; you can rev on the grid by holding A.' },
  { title: 'Records', body: 'When you finish, the game shows your place, your race time and your best lap. If either beats your record for that track it says NEW RECORD! Records are kept separately for each track. Press A to continue.' },
  { title: 'Online', body: 'Choose ONLINE on the title screen to race friends anywhere over the internet, up to four players. HOST A RACE makes a race with a code of four words; SHOW CODE shows it as a QR code too. Friends choose JOIN WITH A CODE and type the words or scan the QR code. The host picks the track and starts the race; computer karts fill the empty places. Your kart answers your buttons at once; the others are shown a moment behind so they move smoothly. If the host\'s phone drops out, another player\'s phone carries the race on, and a player who leaves has their kart driven home by the computer. After the race, RACE AGAIN goes back to the lobby. The chat button sends quick messages; you can mute a player in the chat panel.' },
  { title: 'Pausing and saving', body: 'START pauses and opens the menu: Resume, Guide, Ask, Sound and Home. A race in progress against the computer is saved by itself and resumes with a short countdown.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['what do the yellow boost pads do', 'Boost pads'],
  ['what happens if I drive on the grass', 'Driving tips'],
  ['how do I race my friend on another phone', 'Online'],
  ['how do I brake and reverse', 'Controls'],
  ['race friends online with an invite code', 'Online'],
];
