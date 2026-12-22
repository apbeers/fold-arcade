// Classic: the arcade's dark look since the start. Also what a game's own `menuTheme` is laid over
// (kit/theme.js applyTheme), so games keep their menus whatever theme the player picks.
export default {
  id: 'classic',
  name: 'Classic',
  about: 'Dark blue with bright buttons',
  values: {
    'color-scheme': 'normal',
    // ---- page and words
    bg: '#0b0d12', void: '#000', ink: '#e6e9ef', text: '#eef1f6', soft: '#c6ccd8', muted: '#aeb8cb', quiet: '#9aa3b5',
    faint: '#7d8799', dim: '#5d6678', ghost: '#4a5263', title: '#ffe28a', value: '#9fd0ff', link: '#8fc3ff', award: '#ffe9a0', heart: '#ff5f7e',
    // ---- surfaces and lines
    card: '#151923', 'card-line': '#2a3142', tile: '#151923', hair: '#222838', button: '#1d2433', hover: '#1a1f2b', 'hover-line': '#4a5a7a',
    badge: '#0b0d12c0', off: '#39404f', field: '#0d1322', 'field-line': '#2f3b58', more: '#2a3654', 'more-line': '#3a4a70', strip: 'transparent',
    // ---- menus, cards and notices
    panel: '#111827f2', 'panel-line': '#2a3550', backdrop: '#05070cb8', clear: 'linear-gradient(#05070c40, #05070c99)', notice: '#121a2cf2',
    item: '#1e2840', 'item-line': '#33415f', sel: '#2d3b5e', 'sel-line': '#ffe28a', 'sel-glow': '#ffe28a33',
    main: '#2a4a32', 'main-line': '#3f7a4c', 'main-sel': '#36603f', 'main-text': 'var(--fa-text)', 'join-text': '#e6ffe9', invite: '#15281d', 'invite-line': '#3f7a4c',
    danger: '#3a1f26', 'danger-line': '#6a3340', 'danger-sel': '#4e2630', 'danger-text': '#ffb4b4',
    close: '#3a2228', 'close-line': '#5a3238', 'close-text': '#ffb0b0', accent: '#3b82f6', 'accent-text': '#fff',
    // ---- good, careful, bad
    good: '#4cd47f', 'good-text': '#9fe0a8', 'good-glow': '#4cd47f99', warn: '#ffb547', 'warn-fill': '#3a2e17', 'warn-line': '#6a5323', 'warn-text': '#ffd08a',
    bad: '#ff5d6a', 'bad-text': '#ff8f9b', 'bad-glow': '#e0525a99',
    // ---- over the game or a picture: always light words on a dark veil
    veil: '#0b0f18b8', 'on-veil': '#eef1f6', stats: '#d8ffd8', 'pic-line': '#ffffff30', 'face-shade': '#0003', soil: '#6b4a2b', qr: '#fff',
    // ---- type
    font: '-apple-system, BlinkMacSystemFont, "SF Pro Rounded", system-ui, sans-serif',
    'font-page': '-apple-system, BlinkMacSystemFont, system-ui, sans-serif', mono: 'ui-monospace, Menlo, monospace',
    'head-font': 'var(--fa-font-page)', 'head-size': '28px', 'head-weight': '700', 'head-track': '.02em', 'head-gap': '0px',
    'title-font': 'var(--fa-font)', 'title-weight': '800', 'title-size': '1.2em',
    'label-font': 'var(--fa-font-page)', 'label-size': '13px', 'label-weight': '600', 'label-track': '.06em', 'label-case': 'uppercase',
    weight: '700', 'weight-mid': '600',
    // ---- corners, edges, shadows
    'panel-radius': '1em', 'panel-border': '1.5px', 'item-radius': '.7em', border: '2px', 'field-radius': '999px', 'notice-radius': '14px',
    'group-radius': '14px', 'group-edge': '1px', 'group-fill': '#151923', 'row-pad': '16px', 'row-in': '16px', 'btn-radius': '10px', 'pill-radius': '22px',
    'card-radius': '14px', 'tile-radius': '16px', 'tile-edge': '1px', 'tile-pad': '16px', 'tile-gap': '12px', 'tile-gap-wide': '16px', 'pic-radius': '10px',
    shadow: '0 .6em 2em #000a', 'notice-shadow': '0 6px 20px #000a', ring: 'none', blur: 'blur(5px)',
    // ---- motion
    ease: '.15s ease', lift: '-2px', 'arrow-from': '0', 'arrow-rest': '1', 'tile-arrow': 'none',
    // ---- folding sections (kit/fold.js)
    'fold-fill': '#151923', 'fold-time': '.15s', 'fold-gap': '10px', 'fold-pad': '10px', 'fold-end': '10px',
    // ---- the controller (kit/pad.js)
    'pad-bg': 'radial-gradient(circle at 50% 0%, #2a2f3b 0%, transparent 60%), linear-gradient(180deg, #1f232c, #15171d)', 'pad-edge': 'none',
    'pad-key': 'linear-gradient(#3a4050, #2a2e3a)', 'pad-key-line': '#4a5165', 'pad-key-on': 'linear-gradient(#6a7590, #4d566d)', 'pad-hub': '#2f3441',
    'pad-key-shadow': 'drop-shadow(0 4px 6px #0009)', 'pad-well': 'radial-gradient(#252935, #1a1d25)', 'pad-well-line': '#3a4050',
    'pad-knob': 'radial-gradient(circle at 40% 35%, #6a7590, #3a4050)', 'pad-knob-line': '#0000', 'pad-knob-shadow': '0 4px 8px #000a',
    'btn-a': '#e2405a', 'btn-b': '#f2b134', 'btn-x': '#3fa7ff', 'btn-y': '#4cd47f',
    'btn-a-ink': '#fff8', 'btn-b-ink': '#fff8', 'btn-x-ink': '#fff8', 'btn-y-ink': '#fff8',
    'btn-shadow': 'inset 0 -4px 0 #0004, 0 4px 8px #0008', 'btn-on-shadow': 'inset 0 2px 0 #0004, 0 1px 3px #0008', 'btn-on': 'brightness(1.35)',
    'btn-font': 'var(--fa-font)', 'btn-weight': '800',
    'fret-0': '#3ccf6e', 'fret-1': '#f0414f', 'fret-2': '#f4c430', 'fret-3': '#3a8cff',
    'pad-sys': '#2a2e3a', 'pad-sys-line': '#3d4354', 'pad-sys-ink': '#8a93a8', 'pad-sys-on': '#4d566d', 'pad-sys-on-ink': '#fff',
    'pad-look': '#ffffff06', 'pad-look-line': '#ffffff12', 'pad-look-on': '#ffffff10', 'pad-hint': '#ffffff30', 'pad-label': '#ffffff70', 'pad-mark': '#ffffff18',
  },
};
