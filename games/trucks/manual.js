// Mud Monster's player manual: shown by the kit's Guide viewer and used by the game helper (Ask).
// Plain text, short sections. Keep it true to game.js when the game changes.
export const MANUAL = [
  { title: 'The goal', body: 'Drive your monster truck from the start sign to the finish flag over hills, ramps, junked cars and steep climbs. Grab coins on the way, land flips for bonus coins, and spend your coins in the garage to upgrade the truck. If the roof of the truck hits the ground, it is wrecked and the run is over.' },
  { title: 'Controls', body: 'Hold A for gas. Hold B to brake; keep holding B to reverse. Press left or right on the d-pad (or stick) to lean the truck: left tips the nose up and back, right tips it forward. On the ground leaning helps with wheelies and hill crests; in the air it spins the truck, which is how you flip and line up your landing. SELECT restarts the stage. START opens the pause menu.\n\nOn a keyboard: Z or Space is gas, X is brake, arrow keys lean, Shift is SELECT, Enter is START.' },
  { title: 'Title screen', body: 'Press left or right to choose a stage. A drives the chosen stage, B opens the garage. The title shows your best time on the stage and how many coins you have. A locked stage says which stage to finish first.\n\nYou can also tap the game screen: tap near the left or right edge to change stage, the middle to drive, and the GARAGE button at the bottom to open the garage.' },
  { title: 'Stages', body: 'There are four stages, each unlocked by finishing the one before.\n1. Dusty Hills: gentle hills and bumps, good for learning.\n2. Big Air Canyon: lots of kickers for big jumps.\n3. Junkyard: junked cars to drive over.\n4. Mudslide Mountain: the longest, with steep climbs.' },
  { title: 'Coins', body: 'Each coin you drive through is worth 1. Coins often hang in arcs over jumps: hit the ramp with speed to collect them. Landing a full flip pays 10 coins per flip (a backflip or frontflip, x2 for a double). A long jump without a flip pays 5 for BIG AIR. Finishing a stage pays a bonus that grows with the stage, doubled the first time you finish it. You keep coins even when you wreck.' },
  { title: 'Garage and upgrades', body: 'Open the garage with B on the title, wreck or finish screen. Move up and down to choose an upgrade and press A to buy it; B goes back. By touch, tap an upgrade to choose it, tap it again to buy it, and tap ✕ to go back. Each upgrade has five levels, costing 30, 60, 100, 160 and 240 coins.\nEngine: more power and top speed.\nTires: more grip on steep hills.\nSuspension: softer, longer springs for rough landings.\nAir control: lean and flip faster in the air.' },
  { title: 'Wrecks and getting stuck', body: 'Land on your wheels: touching the ground with the roof wrecks the truck. Lean in the air so the truck comes down level with the slope. If the truck is stuck for a few seconds the game suggests backing up with B, or pressing SELECT to restart the stage. After a wreck, A tries again and B opens the garage.' },
  { title: 'Finishing', body: 'At the finish flag you see your time (with NEW RECORD! if it is your best on that stage), the coins earned in the run, and the next stage if you just unlocked it. A goes to the next stage (or drives again), B opens the garage. A tap on the game screen does the same as A.' },
  { title: 'Pausing and saving', body: 'START pauses and opens the menu: Resume, Guide, Ask, Sound and Home. Coins, upgrades, unlocked stages and best times are kept on the phone, and a run in progress is saved by itself.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I upgrade my engine', 'Garage and upgrades'],
  ['how many coins for a backflip', 'Coins'],
  ['my truck is stuck what do I do', 'Wrecks and getting stuck'],
  ['how do I unlock Junkyard', 'Stages'],
];
