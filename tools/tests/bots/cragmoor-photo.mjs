// Cragmoor checks, in plain Node: photo mode (the pause menu's entries, the free camera, the preview time,
// weather and look, leaving it as it was) and the Photo Album (keeping, browsing, the cap, deleting).
//
//   node tools/tests/bots/cragmoor-photo.mjs

import { check, done } from '../lib/kit-stub.mjs';
import { startGame, run } from '../lib/cragmoor.mjs';

let texts = [];
const ctx = new Proxy({}, { get: (o, p) => p in o ? o[p] : p === 'measureText' ? (s) => ({ width: String(s).length * 4 }) : (...a) => { if (p === 'fillText') texts.push(String(a[0])); }, set: (o, p, v) => { o[p] = v; return true; } });
const draw = (g) => { texts = []; g.game.draw(ctx, g.k); return texts; };
const tapAt = (g, x, y) => {
  g.ctl.ptr = { x, y, down: true, pressed: true, released: false }; g.game.update(1 / 60, g.k);
  g.ctl.ptr = { x, y, down: false, pressed: false, released: true }; g.game.update(1 / 60, g.k);
  g.ctl.ptr = null;
};

const g = await startGame();
const d = g.debug, S = d.S, P = S.player, ph = d.photo;
run(g, 1);
const menu = g.game.menuItems(g.k).map((m) => m[0]);
check('the pause menu has Photo mode and Photo album while playing', menu.includes('Photo mode') && menu.includes('Photo album'), menu.join());
const time0 = S.time, at0 = [P.x, P.y, P.z].join();
g.game.menuItems(g.k).find((m) => m[0] === 'Photo mode')[1]();
check('Photo mode opens', !!S.photo);
check('the HUD is hidden: the photo bar shows instead', draw(g).some((t) => t.startsWith('Camera:')) && !draw(g).some((t) => /Punch a tree/.test(t)));
const v0 = { mobs: [], viewDist: 60, eye: { x: 0, y: 0, z: 0 }, yaw: 0, pitch: 0, hand: 5, time: S.time, fov: 70 };
let v = ph.photoFrame(v0);
check('the hand is hidden and you are shown standing (orbit camera)', v.hand === -2 && v.mobs.some((m) => m.id === 'photo-me' && m.pose === 'standing'));
const e0 = v.eye;
check('the orbit camera looks back at you from a few blocks off', Math.hypot(e0.x - P.x, e0.z - P.z) > 1, JSON.stringify(e0));
// R: next setting (Time), Y: next value (Dawn)
g.tap('r'); g.tap('y');
v = ph.photoFrame(v0);
check('Time: Dawn previews the sun low in the sky, not the world clock', S.photo.time === 1 && v.time === 0 && S.time !== 0 && v.daylight < 0.5);
g.tap('r'); g.tap('y'); g.tap('y');   // Weather: Rain
const kindNow = S.weather?.kind;
v = ph.photoFrame(v0);
check('Weather previews rain without changing the world’s', v.precip > 0 && v.wet > 0.5 && S.weather?.kind === kindNow);
g.tap('r'); g.tap('x');                // Zoom 60°
check('Zoom changes the field of view', ph.photoFrame(v0).fov === 60);
g.tap('r'); g.tap('y'); g.tap('y'); g.tap('y'); g.tap('y'); g.tap('y');   // Filter: Mono
v = ph.photoFrame(v0);
check('a filter grades the picture (Mono: no colour) with a vignette', v.grade.sat === 0 && v.grade.vignette > 0);
g.tap('r'); g.tap('y');                // Vignette: Strong
g.tap('r'); g.tap('y');                // Haze: Light
check('Depth haze brings the fog in', ph.photoFrame(v0).viewDist < 60);
g.tap('r'); g.tap('y');                // You: Wave
check('you can pose (Wave)', ph.photoFrame(v0).mobs.find((m) => m.id === 'photo-me')?.pose === 'wave');
g.tap('y'); g.tap('y'); g.tap('y');    // Hidden
check('or hide yourself', !ph.photoFrame(v0).mobs.some((m) => m.id === 'photo-me'));
// fly: tap the label round to Camera, change to Fly, move forward
for (let i = 0; i < 20 && S.photo.sel !== 0; i++) tapAt(g, 140, 210);
tapAt(g, 236, 210);
check('tapping the bar chooses the setting and its value (Camera: Fly)', S.photo.sel === 0 && S.photo.cam === 1);
const f0 = [S.photo.x, S.photo.z];
g.ctl.y = -1; run(g, 1); g.ctl.y = 0;
check('the fly camera moves with the stick, you stay put', Math.hypot(S.photo.x - f0[0], S.photo.z - f0[1]) > 2 && Math.hypot(P.x - Number(at0.split(',')[0]), P.z - Number(at0.split(',')[2])) < 0.5);
// the shutter (no renderer in Node: kept straight in the album)
g.tap('a');
check('A presses the shutter', S.photo.snap === true);
ph.photoAfter();
check('a phone that can’t read the picture says so', !S.photo.snap && /couldn’t take/.test(S.toast?.text));
// leaving
tapAt(g, 10, 210);
check('✕ leaves photo mode; the clock went on as before', !S.photo && S.time > time0);
check('the HUD is back', !draw(g).some((t) => t.startsWith('Camera:')));
g.game.menuItems(g.k).find((m) => m[0] === 'Photo mode')[1](); g.tap('b');
check('B leaves photo mode too', !S.photo);

// the album
const jpg = new Uint8Array(5000).fill(7);
await ph.savePhoto(jpg, 640, 450);
await ph.savePhoto(jpg, 640, 450);
check('photos are kept in the album, with the world’s name', ph.albumList().length === 2 && ph.albumList()[0].world === S.name && ph.albumBytes() === 10000);
g.game.menuItems(g.k).find((m) => m[0] === 'Photo album')[1]();
check('the album opens at the newest photo', S.album && S.album.i === 1);
let t = draw(g);
check('it shows which photo, how many and the space they take', t.some((x) => x.startsWith('2 / 2')) && t.some((x) => /2 of 60 · 10 KB/.test(x)), t.join('|'));
g.tap('l');
check('L / R go through them', S.album.i === 0);
g.tap('y');
check('Delete asks first', ph.albumList().length === 2 && S.album.confirm > 0);
g.tap('y'); await new Promise((r) => setTimeout(r, 0)); run(g, 0.1);
check('…and deletes on the second press', ph.albumList().length === 1);
g.tap('b');
check('B closes the album', !S.album);
// the cap
g.store.photos = Array.from({ length: ph.ALBUM_MAX }, (_, i) => ({ id: `photo:x${i}`, t: i, world: '', size: 1 }));
check('a full album keeps no more', (await ph.savePhoto(jpg, 1, 1)) === null && ph.albumList().length === ph.ALBUM_MAX);
check('photo mode isn’t offered on the title', (() => { S.phase = 'title'; const n = g.game.menuItems(g.k).length; S.phase = 'play'; return n === 0; })());
done();
