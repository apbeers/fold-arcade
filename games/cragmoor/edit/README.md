# Changing a made world (`games/cragmoor/edit/`)

The Change this world screen (pause menu → Change this world…, title → Edit → Change…), the chat's
Change world mode, and History (undo). A change is a new **revision** of the recipe (`edits` in the save):
`live` fields apply at once; `new-land` fields (only chunk-local land settings, `LOCAL_KEYS` in
`worldgen.js`) start a new **land revision**, and each 8-chunk region is pinned to the revision it was first
made with, so made land never changes (`world.localAt` → the gen job's `local`). Tests:
`bots/cragmoor-edit-world.mjs`, `browser/cragmoor-edit-world.cjs`.

<!-- filemap: . -->
| File | What it is |
|---|---|
| `change.js` | Changing a world already made: what a change means, in a player's words, and making it. |
| `chat.js` | Changing a world by talking: the helper chat's "Change world" tab (k.chat.addMode), while a world is played (the host's, or your own) or open on Change this world's… |
| `history.js` | Changing a world already made, the record (saved with the world as `edits`, world scope): the recipe's revisions (for going back), and which settings each region of… |
| `index.js` | Changing a world already made (the feature's front door: game.js registers it from here). |
| `screen.js` | The Change this world screen (screens.js ownScreen 'world'): from the pause menu (the world being played) or the main menu's Edit World (a world on the phone). |
| `sync.js` | Changing a world, playing together (together.js T.extra): the host's change goes to every guest at once ('edits': the recipe and the whole record, edit/history.js), and… |
| `target.js` | Changing a world: which world. |
<!-- /filemap -->

