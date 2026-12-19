// Every game in the arcade. The menu lists these, and play.html only loads ids found here.
// `npm run new <id> "<Title>"` adds an entry above the marker line.
// achievements: [id, name, how to get it, rule] (kit/achievements.js): rule { score: N }, { minutes: N },
// { plays: N }, or none when the game calls k.achieve(id) itself.

export const GAMES = [
  { id: 'snake', title: 'Snake', blurb: 'Eat, grow, don’t bite yourself.', color: '#4cd47f',
    achievements: [
    ['s100', 'First Bites', 'Score 100', { score: 100 }],
    ['s500', 'Coiled', 'Score 500', { score: 500 }],
    ['s1500', 'Endless Appetite', 'Score 1,500', { score: 1500 }],
    ['t30', 'Charmer', 'Play for 30 minutes', { minutes: 30 }],
  ] },
  { id: 'breakout', title: 'Breakout', blurb: 'Smash every brick. Catch the power-ups.', color: '#ff9f43',
    achievements: [
    ['s1000', 'Brick Breaker', 'Score 1,000', { score: 1000 }],
    ['s5000', 'Wall Wrecker', 'Score 5,000', { score: 5000 }],
    ['clear', 'Clean Sweep', 'Clear a level'],
    ['l5', 'Deep Wall', 'Reach level 5'],
  ] },
  { id: 'karts', title: 'Kart Rally', blurb: 'Four karts, three laps. Hit the boost pads.', color: '#3fa7ff',
    achievements: [
    ['finish', 'Over the Line', 'Finish a race'],
    ['win', 'Podium Top', 'Win a race'],
    ['t30', 'Track Regular', 'Race for 30 minutes', { minutes: 30 }],
  ] },
  { id: 'karts3d', title: 'Kart Rally 3D', blurb: 'The same race, from behind the wheel.', color: '#a66cff',
    achievements: [
    ['finish', 'Over the Line', 'Finish a race'],
    ['win', 'Podium Top', 'Win a race'],
    ['t30', 'Track Regular', 'Race for 30 minutes', { minutes: 30 }],
  ] },
  { id: 'trucks', title: 'Mud Monster', blurb: 'Jump, flip and grab coins. Upgrade your truck.', color: '#ff7a1a',
    achievements: [
    ['stage', 'Mud Bath', 'Finish a stage'],
    ['unlock', 'New Ground', 'Unlock a new stage'],
    ['all', 'Every Trail', 'Finish the last stage'],
    ['flip', 'Head Over Wheels', 'Land a flip'],
  ] },
  { id: 'cragmoor', title: 'Cragmoor', blurb: 'Dig, build and survive the night in an endless block world.', color: '#e0a050',
    achievements: [
    ['bench', 'Settler', 'Place a workbench'],
    ['bed', 'Home Base', 'Sleep in a bed'],
    ['iron', 'Ironmonger', 'Get iron'],
    ['farm', 'Green Thumb', 'Plant a crop'],
    ['animal', 'Herder', 'Keep or tame an animal'],
    ['fish', 'Angler', 'Catch a fish'],
    ['heart', 'Vault Breaker', 'Defeat the Cragmaw'],
    ['explorer', 'Explorer', 'Discover a place'],
    ['villages', 'Village Visitor', 'Find a village'],
    ['trader', 'Trader', 'Trade with a villager'],
    ['railway', 'Rail Rider', 'Ride a minecart 100 blocks'],
    ['treasure', 'X Marks the Spot', 'Dig up buried treasure'],
    ['wanderer', 'Wanderer', 'Discover ten places'],
    ['homemaker', 'Homemaker', 'Place ten pieces of furniture'],
    ['curator', 'Curator', 'Put something on show'],
    ['castle', 'Castle Crasher', 'Find a castle'],
    ['rebuilder', 'Rebuilder', 'Help rebuild a burned village'],
    ['summit', 'Summit', 'Reach a frozen shrine on a mountain top'],
    ['t60', 'Moorlander', 'Play for an hour', { minutes: 60 }],
  ] },
  { id: 'rivet', title: 'Rivet Raid', blurb: 'Run, gun and free the captives. Ride the Strider.', color: '#e0703a',
    achievements: [
    ['m1', 'Beachhead', 'Finish Mission 1'],
    ['all', 'Raid Complete', 'Finish all three missions'],
    ['s20000', 'Sharpshooter', 'Score 20,000', { score: 20000 }],
    ['free', 'Liberator', 'Free a captive'],
  ] },
  { id: 'knockabout', title: 'Knockabout', blurb: 'Platform brawler: launch them off the stage. Two phones by QR code.', color: '#ff7a4a',
    achievements: [
    ['ko', 'Knockout', 'Knock a fighter off the stage'],
    ['win', 'Last One Standing', 'Win a match'],
    ['arcade', 'Arcade Champion', 'Beat Arcade mode'],
    ['pair', 'Phone a Friend', 'Play a two-phone match'],
  ] },
  { id: 'strumline', title: 'Strumline', blurb: 'Hold the frets, strum the notes, play the band’s songs.', color: '#ff4fa3',
    achievements: [
    ['encore', 'Encore', 'Finish a song'],
    ['streak', 'Hundred Hands', 'Hit a 100-note streak'],
    ['hard5', 'Headliner', 'Get five stars on Hard'],
    ['setlist', 'Full Setlist', 'Finish every song'],
  ] },
  // @new-games-above
];
