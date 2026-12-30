// Three.js comes from the kit (k.three.THREE), once the game is open: game.js hands it over here, and only then
// loads the rest of the engine (world.js), whose files take THREE from here.

export let THREE = null;
export const useThree = (lib) => { THREE = lib; };
