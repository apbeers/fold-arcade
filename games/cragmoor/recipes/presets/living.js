// Preset 'living': Explorer, and towns that live: villagers' days (work, meals, the tavern, their own beds),
// towns that mend, grow and decline, settlers, traders and festivals, prices that follow a town's stock,
// villagers who talk (with the on-phone model, when it's there) and pass on news, commissions, a town of your
// own, shared projects, party roles, and adding things to the world from the chat.
export const key = 'living';
export const rank = 4;
export const adds = 'Adds living towns, villagers who talk, commissions and a town of your own.';
export default {
  "format": 1,
  "name": "Living World",
  "about": "Explorer, with living towns, talking villagers, commissions, your own town, projects and party roles.",
  "preset": "explorer",
  "talk": { "chattiness": 1, "gossip": 1, "hints": 1, "model": true },
  "towns": { "life": 1, "repair": 1, "growth": 1, "decline": 1, "settlers": 1, "commissions": true, "traders": 1, "economy": 1, "festivals": true },
  "community": { "charters": true, "movers": 1, "projects": 1, "roles": true, "addWorld": "on" }
};
