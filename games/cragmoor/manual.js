// Cragmoor's player manual: shown and searched by the kit's Guide (kit/manual.js).
// It is built from the in-game Guide (guide.js), so there is one text to keep up to date:
// add or change topics there, never here.
import { GUIDE } from './guide.js';

export const MANUAL = GUIDE.map(([title, body]) => ({ title, body }));
