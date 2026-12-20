// Cragmoor Options rows: the Performance report, to share what this phone's frames cost (perfreport.js).
// One file of the Options registry (options/README.md): screens.js lists every file's rows by `order`.
import { sharePerfReport } from '../perfreport.js';

export const order = 700;

export function rows() {
  return [{ label: 'Performance report', value: 'Share…', change: () => { sharePerfReport(); } }];
}
