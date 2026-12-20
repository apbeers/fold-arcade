# Contributing to Fold Arcade

You don't need to be a programmer. Changes here are made by asking a coding agent (Claude Code, or another
agent that reads `AGENTS.md`) for what you want. This page is how to get good results.

## Before you start

- Open the repository in your agent. It reads `AGENTS.md` and the guides beside the code by itself, so it
  knows how the arcade works, what's already built, and how to test.
- Play the live arcade first (https://andrewbeers.me/fold-arcade/) so you can say what you'd like changed.

## Asking for things

Describe what you want as a player would see it. The agent works out the code.

- **A new game:** "Make a new game: a tower defence where you place cannons along a winding road. Three
  levels, high scores." Name the genre, how it plays, and anything you care about (look, controls, length).
- **A change to a game:** "In Cragmoor, let me put flowers in pots." "Make Snake speed up as it grows."
- **A fix:** say what you did, what happened, and what you expected. A screenshot helps.
- **Ask questions first if unsure:** "How would two-player work for this?" gets you a plan before any code.

Good things to say every time:

- *"Use the kit's shared pieces"*: the agent should reuse the controller, saves, scores, sound and
  multiplayer that already exist. (It's told this already; saying it doesn't hurt.)
- *"Keep it in the game's own folder"*: each game stays separate, so a change to one can't break another.
- *"Test it and tell me what you couldn't test"*: tests run automatically, but nothing replaces trying it on
  a real phone.

## What the agent does for you

1. Reads the guides: `AGENTS.md` first, then the map of the part it's changing (an `AGENTS.md` in that folder,
   like `games/cragmoor/AGENTS.md`), and a topic guide in `docs/` only when it needs one.
2. Makes the change, usually only inside `games/<your game>/`.
3. Runs the automated tests and adds new ones for what it built.
4. Commits it, and (if you've agreed with the owner how changes go live) pushes it so it deploys.
5. Tells you, in plain words, what changed and what to try.

## Trying it

- On a phone: open the arcade in Safari, Share → **Add to Home Screen**, and open it from the icon. It
  updates itself when a new version is live. Hold the phone upright.
- On a computer: the agent can run it locally (`npm run serve`, then open http://localhost:8080). Keys:
  arrows or WASD, Z = A, X = B, Enter = START, Esc = menu.

## House rules

- **Original games only.** A game can be in a familiar genre, but its name, characters, art, music and
  levels must be our own, never copied from an existing game.
- **Every game works by touch and with a controller**, on the iPhone Duo and on ordinary phones held upright.
- **No servers or accounts.** Everything runs on the phone; multiplayer pairs phones directly.
- **Several agents at once is fine** (one for weather, one for villagers…): each works in its own copy and
  they take turns with the big test run (`docs/parallel-work.md`). Ask for separate parts of a game.
- If something you want needs a change to the shared kit (it would affect every game), the agent will say so
  and test every game. That's fine, just expect it to take a little longer.
