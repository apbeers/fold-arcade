// Guide topics: modes and worlds, looks, playing together, online servers, photo mode and album, sharing worlds. Each [title, text] is one topic of the Guide tab (and a section of the
// manual and the Ask helper); `order` places this file's topics among the others (guide/index.js).

export const order = 1100;
export const topics = [
  ["Modes and worlds",
    "Survival: health, hunger and monsters. Peaceful: no monsters and no hunger, for building and farming. Creative: every item, flying, no harm, and you can set the time of day.\n" +
    "Your mode is your own: change it in Options → Your mode. Playing together, each player picks theirs, so one friend can play Peaceful while another plays Survival. Night monsters leave a Peaceful player alone and only come out near Survival players (when everyone is Peaceful there are none at all). Wolves, guards, bees and other creatures still fight back if you provoke them, but they only nibble a Peaceful player: a quarter of the harm, and one hit never takes your last heart. The Cragmaw wakes only for a Survival player, then fights everyone in its hall, gently with Peaceful ones. When you join a world you keep the mode you last played there (a toast says which). Creative in someone else's world only if its owner allows it: Edit World → Creative for guests, or Options while hosting.\n" +
    "Every world stays on this phone. The main menu has Singleplayer, Multiplayer, Options and Guide. Singleplayer opens Select World: your own worlds, newest first and already picked, each with its mode, day and when you last played it. Play Selected World (A) goes in; Create New World (Y) picks a name, game mode, seed and goal hints; Edit (X) renames a world, changes its mode or goal hints, or hosts it for nearby phones; Delete asks before it removes one. Tap a world to pick it and tap it again to play. The Continue line under the main buttons opens your newest world too.\n" +
    "Goal hints show your next goal at the top of the screen. They are off unless you turn them on, for each world: when you create it, in Edit World, or in Options while you play.\n" +
    "While playing, the Main menu button beside Options (or X there) saves and takes you there. Menu → New game opens Create New World.\n" +
    "Game updates keep your worlds: an old world is brought up to date when you open it. If one can't be opened yet, it says it needs an update and is kept safe, untouched; open it again after the next update."],
  ["Looks",
    "Options → Textures picks how blocks look. Classic: the original pixels. Detailed: finer, sharper textures in the same colours. Relief: the classic pixels, each one a little raised or sunk, so sunlight and torchlight pick out their edges, with Shaders on or off.\n" +
    "Shaders turns on the richer light, sky and water; Shadows and View distance trade looks for speed on older phones. Distant land (Off, Near, Far or Very far: about half a kilometre, one or two) draws the land beyond the view distance in big blocks, bigger further away, so mountains, seas and forests show on the horizon; turn it down or off if a phone runs slow."],
  ["Playing together",
    "Up to four phones can share a world. On the main menu one phone picks Multiplayer → Host Nearby and a world (or Edit World → Host for nearby phones), and shows a code; the others pick Multiplayer → Direct Connect → A nearby phone and scan it. The phones talk directly, so be on the same Wi-Fi or a hotspot. While you play together, the menu has a Players tab: who is here, invite another phone, or leave. When everyone has left, the host just plays on.\n" +
    "Worlds you joined are listed in Multiplayer, not Singleplayer, with who hosts them. To play one together again, the host hosts it again and you pick it and Join, then scan their code; Play my copy alone opens your copy without them.\n" +
    "Each phone keeps a copy of a shared world and can play it alone. When you meet again, the changes are merged; where you both changed the same block, the host's version wins."],
  ["Online servers",
    "An online server keeps a world running on the internet all the time, so nobody's phone has to host and friends can play anywhere, any time. Open it from the main menu: Multiplayer lists the servers you made or joined, with whether each is online and how many are playing.\n" +
    "Add Server makes a server: name it, and it shows a QR code and the server id. Others choose Direct Connect → An online server and scan the code, or type or paste the id (Copy it and send it in a message). To rejoin, pick a server in the list and Join. Delete takes one off your list (the server stays on); Refresh checks them again.\n" +
    "There is no password: the server id is the key, so share it only with people you want there. Your character name is shown over your player; change it in the arcade's Settings → Account.\n" +
    "The world lives on the server and keeps time and growing crops while you're away; your phone also keeps a copy to play alone, like a shared world. Online play needs the internet; everything else works offline."],
  ["Photo mode",
    "Pause (START) → Photo mode hides the HUD and your hand and gives you a free camera. Drag on the picture or use the look pad to aim. The camera orbits round you (the stick moves round and nearer or further) or flies (the stick moves, ZL / ZR go down and up), staying near you.\n" +
    "Along the bottom: tap a setting's name (or L / R) to pick Camera, Time, Weather, Zoom, Filter, Vignette, Depth haze or You, and ◀ ▶ (or X / Y) to change it. Time and Weather only change the picture: the world's own clock and weather carry on and are back when you leave. You can be hidden, standing, waving, cheering or sitting.\n" +
    "Tap the round shutter (or A) to take the picture; Hide (or SELECT) clears the bar for a look, and a tap brings it back. ✕ or B leaves."],
  ["Photo album",
    "Pause (START) → Photo album shows your pictures one at a time, with the world each was taken in. L / R (or ◀ ▶) go through them. Save to phone (X) shares the picture or saves it to the phone; Delete (Y, twice) removes it.\n" +
    "The album keeps up to 60 photos on this phone (the space they take is shown at the top); delete some to make room. Photos are kept with the arcade's backup."],
  ["Sharing worlds",
    "To give a friend your world, open Singleplayer, pick it, Edit → Share…. Share as a file… saves one file with everything you built; send it any way you like. Your things: Keep them sends your bag and where you stand, Fresh start sends the world with a new player's bag at the start.\n" +
    "World code… shows a short code and a QR code: the world's recipe and seed, but not your builds, so your friend gets the same land and places fresh.\n" +
    "To open one: Singleplayer → Import… (or Create New World → Import…) → From a file… or From a world code… (type it, paste it or scan the QR code). It becomes a new world called \"… (shared)\"; your own worlds are never touched, and a file from a newer version asks you to update first."],
];
