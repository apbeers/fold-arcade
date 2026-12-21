// The platform manual: how the arcade itself works, for players, in plain words. Every game's Guide ends with
// these pages and Ask answers from them as well as from the game's own manual (manual-data.js joins them), so
// a question about saving, playing together or settings gets an answer in any game.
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
      + 'Coming: signing your other devices in as you, so your games follow you there. Until then use Settings → Backup to move everything to another device.',
  },
  {
    title: 'Player card and codes',
    body: 'Coming: a player card with your name, colour and picture, and a player code to sign your other devices in as you. Treat a player code like a password.',
  },
  {
    title: 'Playing together',
    body: 'Games that can be played together have it in their own menu (for example Cragmoor: Multiplayer, Host a game or Join a game). One phone hosts and shows a QR code; the other phone scans it with the camera, then shows its own code for the host to scan. On a computer, copy and paste the code instead.\n'
      + 'Both need the same Wi-Fi, or one phone\'s personal hotspot: no internet is needed. Up to four phones can play a Cragmoor world together.\n'
      + 'Coming: sharing a world by its QR code or a short text code, joining a friend over the internet, the host handing over to another player, and chat.',
  },
  {
    title: 'Pause menu',
    body: 'START (the ☰ button, Esc on a computer, or Back on Android) pauses any game. From the pause menu: Resume, Guide, Ask, Sound, Music, Stats, Graphics (in games that have it), Controls (on a computer) and Home. Starting a new game is on each game\'s own main screen.',
  },
  {
    title: 'Guide and Ask',
    body: 'Guide is the game\'s manual: topics, pages and search, ending with these pages about the arcade. Ask answers a question from the Guide, right on your device and offline. Type your question in the box and tap the arrow. Swipe Ask away, or tap ✕, to go back.',
  },
  {
    title: 'Controls on a phone, controller or computer',
    body: 'On a phone the game is on top and the controller below; on the iPhone Duo the split sits on the fold. A Bluetooth or USB controller works in every game: the touch controller hides and the game fills the screen. On a computer play with the keyboard and mouse; the pause menu\'s Controls shows and changes the keys.\n'
      + 'Settings → Controls has a left-handed controller and lets you swap what each button does.',
  },
  {
    title: 'Settings',
    body: 'Settings (the gear on the home screen) has Sound, Controls, Keyboard and mouse (computers), Screen (Adjust split moves the line between game and controller to your phone\'s fold; Show stats), saved games and scores, Backup, Updates, the Game helper download and Copy report.',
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
