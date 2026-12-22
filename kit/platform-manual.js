// The platform manual: how the arcade itself works, for players, in plain words. Every game's Guide ends with
// these pages and its search covers them, so a question about saving, playing together or settings gets an
// answer in any game.
// Keep it short and true to what the arcade does today: anything not live yet says "coming".

export const PLATFORM_MANUAL = [
  {
    title: 'Saving your game',
    body: 'Every game saves by itself: every few minutes while you play, and the moment you pause, go Home or switch apps. Your save is kept on this device first, so it is safe with no connection at all: airplane mode is fine.\n'
      + 'Each save is written twice and checked before the old one is replaced, so a crash or a full phone never loses it. Updates never throw a save away: an older save is converted, and one that can\'t be opened yet is kept for a later update.\n'
      + 'Settings → Backup saves every game and world to one file, and puts them back from it.',
  },
  {
    title: 'Cloud saves and your devices',
    body: 'Cloud saves are on by default: whenever you have a connection, your saves, worlds, scores and settings are also copied online in the background. Play never waits for it, and with no connection everything keeps working and catches up later. The pause menu shows two dots: saved on this device, and synced online (green: done, red: not yet).\n'
      + 'Graphics, the screen split and your keys belong to each device, so they are not copied.\n'
      + 'A new phone or your other devices can be you too: on the new one tap Scan on the home screen and scan your private code (Settings → Your player → Sign in on another device: Show my private code, then scan it from the new device, or type its six words). Your saves and settings then follow you there. Settings → Your player lists your devices: rename one, or sign it out.',
  },
  {
    title: 'Invites and the private code',
    body: 'You are a player: a name, a colour and a picture (Settings → Your player; change them any time). The first time you open the arcade online it gives you a friendly name you can change there and then.\n'
      + 'The code to show a friend is an Invite: open it from the pause menu of a world or a game of yours. Your friend taps Scan and points the camera at it, picks a picture of it, or types its words, and is in the game with you.\n'
      + 'Your PRIVATE code is in Settings → Your player (Sign in on another device): it works like a password, so never give it to anyone. Anyone with it can play as you and use your saves. It is hidden until you ask and hides itself again; Reset private code makes a new one.',
  },
  {
    title: 'Playing together',
    body: 'Games that can be played together have it in their own menu (Cragmoor: Multiplayer; Kart Rally: Race friends; Knockabout and Rivet Raid: Play a friend). You play online with friends anywhere: each phone needs an internet connection (everything else works without one). Invite a friend shows a code, as a QR code and four words; your friend chooses Join a friend, or Scan on their home screen, and scans it or types the words. You can also send them the invite as a message. Up to four can play a Cragmoor world or a Kart Rally race together.\n'
      + 'In a world of yours the pause menu has Invite: its code, the people in it (tap one to remove them), Friends can play without me, and New code. The world stays in your friend\'s list on all their devices.\n'
      + 'While you play together one phone hosts; if it leaves, another player\'s phone carries on. Chat with the 💬 button: quick messages or your own, and mute anyone.',
  },
  {
    title: 'Friends',
    body: 'Anyone you play with online becomes a friend by themselves: use Invite in a game, or Scan a friend\'s code. The top of the home screen shows friends who are online, the game they are playing and which world or map, with Join: straight in if you are in that world or it is an open race, otherwise Ask to join, which asks the owner (only owners invite). Asks to join your worlds show at the top too, and in the pause menu, with Yes or No.\n'
      + 'Settings → Your player → Friends: remove a friend (they stay removed until you invite them again with a new code), turn off adding the people you play with, or turn off Show me online so nobody sees what you are playing.',
  },
  {
    title: 'Pause menu',
    body: 'START (the ☰ button, Esc on a computer, or Back on Android) pauses any game. From the pause menu: Resume, Guide, Invite (in a world or game of yours), Scan code, Sound, Music, Graphics (in games that have it), Controls (on a computer) and Home (saves and leaves the game: how to quit). Starting a new game is on each game\'s own main screen.',
  },
  {
    title: 'Guide',
    body: 'The Guide, in every game\'s pause menu, is where to look for help: how to play this game, then these pages about the arcade. Type a word or a whole question in its search box (Y on a controller), like "gold apple" or "how do I play with a friend". It works offline.',
  },
  {
    title: 'Controls on a phone, controller or computer',
    body: 'On a phone the game is on top and the controller below; on the iPhone Duo the split sits on the fold. A Bluetooth or USB controller works in every game: the touch controller hides and the game fills the screen. On a computer play with the keyboard and mouse; the pause menu\'s Controls shows and changes the keys.\n'
      + 'Settings → Controls has a left-handed controller and lets you swap what each button does.',
  },
  {
    title: 'Settings',
    body: 'Settings (the gear on the home screen) has Sound, Controls, Keyboard and mouse (computers), Screen (Adjust split moves the line between game and controller to your phone\'s fold; Show stats, the fps), saved games and scores with Erase for one game or everything, Backup, Updates and Copy report.',
  },
  {
    title: 'Graphics',
    body: 'Games with big 3D worlds have Graphics in their pause menu or options: Auto, Low, Medium, High and Ultra, and Resolution on a computer. Auto keeps the game smooth by drawing less when frames run slow. The choice is kept for each game on each device, because a phone and a computer can do different amounts: a simple game has no Graphics setting at all.',
  },
  {
    title: 'Offline and updates',
    body: 'Once the arcade has been opened online, every game works with no connection. Updates download in the background, one game at a time, and never change a game while you are playing it. Settings → Updates shows each game\'s version and checks for new ones.',
  },
];
