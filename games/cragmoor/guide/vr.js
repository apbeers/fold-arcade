// Guide topics: playing Cragmoor in a VR headset (vr.js, the kit's k.xr). One file of the Guide registry
// (guide/_example.js); `order` sits it after the worlds' topics.

export const order = 1120;
export const topics = [
  ['VR headsets',
    'On a VR headset\u2019s browser (Meta Quest, Apple Vision Pro and others) open Cragmoor and choose Enter VR (the button on the page, or the pause menu): you stand inside your world. Look round with your head; the left stick walks where you face, the right stick turns you (Snap or Smooth, in Options \u2192 VR turning or the menu\u2019s VR options).\n' +
    'Your right hand aims: its beam shows the block or creature you\u2019d hit. The right trigger mines and attacks, the left trigger uses and places, A jumps, B mines too, X uses, Y opens the bag, the grips change the item in your hand, and clicking the right stick sprints. Click the left stick for the menu.\n' +
    'Your health, hunger and hotbar float low in front of you. The bag, books, the map and the menus come up on a screen nearer to you: point at it and pull the trigger to tap. Left-handed? Settings \u2192 VR \u2192 Pointer hand swaps the hands.\n' +
    'Comfort: the edge of sight darkens while you move (Comfort vignette), and Seated raises you to standing height. Steps you take round the room move you too, unless a block is in the way.\n' +
    'VR quality on Auto keeps the headset\u2019s full frame rate and only lowers sharpness at the edges when frames come late. Low, Medium and High stay as chosen. Shaders mode is off while in VR; everything else looks as you set it. Exit VR (pause menu) brings you back to the screen.'],
];
export const ask = [['how do I play in VR', 'VR headsets'], ['how do I turn around in the headset', 'VR headsets']];
