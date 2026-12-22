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
      + 'A new phone or your other devices can be you too: on the new one tap Scan on the home screen and scan your private code (Settings → Your player → Sign in on another device: Show my private code, then scan it from the new device, or type its six words), or on the new one open Settings → Your player → Add this device and approve it from a device that is already you. Your saves and settings then follow you there. Settings → Your player lists your devices: rename one, or sign it out.',
  },
  {
    title: 'Player card and codes',
    body: 'You are a player: a name, a colour and a picture (Settings → Your player; change them any time). The first time you open the arcade online it gives you a friendly name you can change there and then.\n'
      + 'There are two codes. Your FRIEND code is safe to share: My code (on the home screen, and in every game\'s pause menu) shows it as a QR code and five words, and it only lets people add you as a friend. New friend code (Settings → Your player) makes a new one and stops the old one working. Your PRIVATE code (Settings → Your player → Sign in on another device) works like a password: anyone with it can play as you and use your saves. It is hidden until you ask, never has a Share button, and hides itself again; never give it to anyone. Reset private code makes a new one.\n'
      + 'Scan (home screen and pause menu) reads any Fold Arcade code with the camera, or type its words in the box under it: six words are a private sign-in code (it warns you first: only for your own code), five words are a friend\'s code (it asks to add them as a friend), four words are an invite to a friend\'s world or race, three words are a device asking to be added. It always asks first.',
  },
  {
    title: 'Playing together',
    body: 'Games that can be played together have it in their own menu (for example Cragmoor: Multiplayer, Host a game or Join a friend; Knockabout and Rivet Raid: Play a friend; Kart Rally: Online). It needs an internet connection on each phone (Wi-Fi or mobile data); everything else works without one. One phone hosts and shows a code, as a QR code and four words; the others scan it with the camera or type the words. Online, friends can play with you from anywhere, in your world or your race. Up to four can play a Cragmoor world or a Kart Rally race together.\n'
      + 'In a world of yours the pause menu has Share world: an invite card with a QR code and four words (Copy, Share, Always for every friend or Once for one), the people in it (tap one to remove them), and Friends can play without me. A friend scans it with Scan, or Join a friend in the game\'s Multiplayer menu, and the world is theirs to come back to on every device.\n'
      + 'While you play together one phone hosts; if it leaves, another player\'s phone carries on. Chat with the 💬 button: quick messages or your own, and mute anyone.',
  },
  {
    title: 'Friends',
    body: 'To add a friend, scan their friend code (Scan on the home screen, or in any pause menu), or let them scan yours. Anyone you play with online becomes a friend by themselves, and so does anyone who scans your friend code (My code). The top of the home screen shows friends who are online, the game they are playing and which world or map, with Join: straight in if you are in that world or it is an open race, otherwise Ask to join, which asks the owner (only owners invite). Asks to join your worlds show at the top too, and in the pause menu, with Yes or No.\n'
      + 'Settings → Your player → Friends: remove a friend, turn off adding the people you play with, or turn off Show me online so nobody sees what you are playing.',
  },
  {
    title: 'Pause menu',
    body: 'START (the ☰ button, Esc on a computer, or Back on Android) pauses any game. From the pause menu: Resume, Guide, My QR code, your friend code (Share world in a world of yours), Scan code, Sound, Music, Graphics (in games that have it), Controls (on a computer) and Home (saves and leaves the game: how to quit). Starting a new game is on each game\'s own main screen.',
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
