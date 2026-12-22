// Rivet Raid's player manual: shown and searched by the kit's Guide (kit/manual.js).
// Plain text, short sections. Keep it true to sim.js and game.js when the game changes.
export const MANUAL = [
  { title: 'The story and goal', body: 'You are Rook, a salvager turned commando, fighting the Brass Dominion. Run right through three missions, shoot your way past soldiers, turrets and tanks, free the tied-up captives, and scrap the boss machine at the end of each mission. Finish all three to bring the Dominion down.' },
  { title: 'Controls', body: 'Stick or d-pad: run left and right, aim up or diagonally, and crouch with down.\nA: jump. A quick tap makes a short hop, holding A jumps higher. Down + A drops through a thin platform.\nB: fire. Hold B for automatic fire. Up close, B uses your knife.\nX: throw a grenade.\nY: swap between the pistol and a picked-up gun, or climb into and out of the Strider walker.\nSTART: pause menu. You can also tap the top screen to start or continue.\n\nOn a keyboard: arrows or W A S D move, Z jump, X fire, C grenade, V swap, Enter pause.' },
  { title: 'Aiming', body: 'You shoot the way you face. Hold up to shoot straight up, or up and forward for a diagonal. Down aims downward only while you are in the air; on the ground down makes you crouch, which ducks under shots but moves slowly.' },
  { title: 'Lives and continues', body: 'One hit from a bullet, blast or hazard costs a life, and you come back a moment later with a short time of safety. You start with 2 spare lives and earn another every 30,000 points (1UP). When the lives run out you get a CONTINUE? countdown: press A or tap before it ends to use one of 3 credits and carry on. With no credits left it is game over.' },
  { title: 'Guns and grenades', body: 'Your pistol never runs out. Heavy guns come from pickups and freed captives:\nRattler: very fast machine gun (200 rounds).\nFanshot: a spread of shots (40).\nRockets: slow, powerful explosive rockets (24).\nFlamer: short-range stream of fire (140).\nPicking up the gun you already have adds ammo. When a gun runs out you are back on the pistol. You start each life with at least 10 grenades; a grenade pickup adds 10 (up to 30). Grenades arc and blow up everything near where they land.' },
  { title: 'Captives', body: 'Tied-up captives wait along the way. Touch or free them to rescue them: each is worth 500 points and they hand you supplies such as a gun, grenades or a bonus. The mission screen counts how many you freed.' },
  { title: 'The Strider', body: 'The Strider is a walking machine you can ride. Touch it and press Y, or land on top of it, to climb in. Inside, B fires its arm gun (it turns toward where you aim), X fires its heavy cannon (10 shells), and A jumps. Hits damage the Strider instead of you; when it breaks you are thrown clear. Press Y to jump out.' },
  { title: 'Enemies and points', body: 'Rifle soldiers 100 points, grenadiers 150 (they lob grenades), shield soldiers 300 (tough from the front), jetpack troopers 200, turrets 400 and tanks 1,500. Crates and barrels can be shot too: barrels explode. Point pickups are worth 1,000.' },
  { title: 'Missions', body: 'Mission 1: Rustwater Shore, ending with the Dredger.\nMission 2: Smelter Heights, ending with the Skyhook.\nMission 3: Brass Citadel, ending with the Overseer.\nEach boss has its own attacks: keep moving, watch for its wind-ups and use grenades and heavy guns on it.' },
  { title: 'Play a friend', body: 'Choose PLAY A FRIEND on the title screen to play with someone on another phone, anywhere with an internet connection. One chooses Invite a friend and shows the code; the other chooses Join a friend and scans it or types its four words. Player one is Rook and player two is Wren; you share the score, lives and credits. After a game over you are both back in the lobby, ready for another go. Two-phone games are not saved.' },
  { title: 'Pausing and saving', body: 'START pauses and opens the menu: Resume, Guide, Sound and Home. A one-player game is saved by itself and can be continued later. Your best score is kept on the high score board.' },
];

// Questions a player might ask, and the section that must answer each (tools/tests/bots/manual.mjs).
export const ASK = [
  ['how do I ride the Strider walker', 'The Strider'],
  ['what does the Fanshot gun do', 'Guns and grenades'],
  ['what happens when I run out of lives', 'Lives and continues'],
  ['who is the boss of Smelter Heights', 'Missions'],
];
