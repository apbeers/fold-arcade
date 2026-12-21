// The worlds screen any game with worlds or saves can use (k.worldsScreen): a page on the kit's menu frame
// listing the game's worlds, its own and friends' shared ones, newest first, each with its picture, when it was
// last played, "kept safe" when it can't open yet, a friend icon and whose it is for a shared world, a green
// light and "Sam is playing" when someone is in it now, and a dot for synced (green) or not yet (red). A
// tap plays it; ⋯ (X) opens its page: Play, Share (the owner, online), the game's own Edit, Delete (the owner)
// or Leave (a friend's world). Create New World and Back sit under the list.
//
//   const page = k.worldsScreen({
//     title: 'Select World',
//     rows: () => [{ id, name, sub, at, kept, icon }],   the game's own list (sub: its own line, e.g. the mode)
//     play(row), create(), edit(row) (optional), remove(row) (the game deletes its own copy; the kit does
//     the rest), back(), hint, extra: [items] (more buttons under the list)
//   })
//   k.menu.show(page)  (a function: read again whenever it's shown, so the list stays live)
//   page.refresh()     look the worlds up again (after a sync, a join)
// Also says whether everything is synced (k.syncState(): green or red, as the pause menu's dots).
// Rows for friends' worlds this device has never opened come from the kit (k.worlds.list()): picking one
// calls play({ id, name, shared: true, fromCloud: true }).

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function playedAt(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  return `${MONTHS[d.getMonth()]} ${d.getDate()}${d.getFullYear() !== now.getFullYear() ? ` ${d.getFullYear()}` : ''}, ${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
}
const GREEN = '#4cd47f';

export function createWorldsScreen(k, o) {
  let info = new Map(), at = 0, busy = null;
  const look = () => {
    if (busy || Date.now() - at < 8000) return busy;
    if (!k.worlds?.list) return null;
    busy = k.worlds.list().then((list) => { info = new Map(list.map((w) => [w.id, w])); at = Date.now(); k.menu.refresh?.(); }, () => {}).finally(() => { busy = null; });
    return busy;
  };
  // one world's line: whose, who's in it, synced, when played
  function line(row, w) {
    const bits = [];
    if (row.kept) bits.push(row.sub || 'Kept safe');
    else if (row.sub) bits.push(row.sub);
    if (w?.role === 'member') bits.push(`👥 ${w.owner?.name ? `${w.owner.name}’s world` : 'A friend’s world'}`);
    else if (w?.shared) bits.push('👥 Shared');
    if (w?.here?.length) bits.push(`${w.here[0].name}${w.here.length > 1 ? ` +${w.here.length - 1}` : ''} ${w.here.length > 1 ? 'are' : 'is'} playing`);
    if (row.at) bits.push(playedAt(row.at));
    return bits.join(' · ');
  }
  function rowPage(row) {
    const w = info.get(row.id);
    const mine = !w || w.role !== 'member';
    return () => ({
      title: row.name,
      text: [line(row, w)],
      items: [
        { label: 'Play', main: true, off: !!row.kept && !o.playKept, pick: () => { k.menu.back(); o.play(row); } },
        mine && k.share ? { label: 'Share', sub: 'Its QR code and words for friends', pick: () => k.share({ world: { id: row.id, name: row.name, picture: w?.picture || null } }) } : null,
        o.edit && mine && !row.kept && !row.fromCloud ? { label: 'Edit', pick: () => { k.menu.back(); o.edit(row); } } : null,
        mine
          ? { label: 'Delete', danger: true, pick: () => k.menu.confirm({ title: `Delete ${row.name}?`, text: [w?.shared ? 'It will be gone for good, for you and your friends: its land and everything built there.' : 'It will be gone for good: its land and everything built there.'], yes: 'Delete', danger: true, go: () => { k.menu.back(); gone(row); } }) }
          : { label: 'Leave', danger: true, pick: () => k.menu.confirm({ title: `Leave ${row.name}?`, text: [`It leaves your worlds. ${w?.owner?.name || 'Its owner'} can invite you again.`], yes: 'Leave', danger: true, go: () => { k.menu.back(); gone(row); } }) },
        { label: 'Back', pick: () => k.menu.back() },
      ],
    });
  }
  async function gone(row) {
    try { if (o.remove) await o.remove(row); else await k.worlds.remove(row.id); } catch (e) { console.warn(e); }
    info.delete(row.id);
    k.menu.refresh?.();
  }
  const page = () => {
    look();
    const own = (o.rows() || []).slice();
    const known = new Set(own.map((r) => r.id));
    for (const w of info.values()) {
      if (known.has(w.id) || w.role !== 'member') continue;     // a friend's world not opened here yet
      own.push({ id: w.id, name: w.name || 'A friend’s world', shared: true, fromCloud: true, at: 0 });
    }
    const items = own.map((row) => {
      const w = info.get(row.id);
      const live = !!w?.here?.length;
      return {
        label: row.name,
        sub: line(row, w),
        subColor: row.kept ? '#ffd08a' : null,
        pic: w?.picture || null,
        icon: row.kept ? '#8a8a90' : row.icon || '#8a7a5a',
        dot: live ? GREEN : null,
        fromCloud: !!row.fromCloud,
        pick: () => o.play(row),
        more: { label: '⋯', name: `More for ${row.name}`, pick: () => k.menu.push(rowPage(row)) },
      };
    });
    const sync = k.syncState?.();
    return {
      title: o.title || 'Select World',
      text: o.text ? [].concat(o.text) : [],
      items: [
        ...items,
        ...(items.length ? [] : [{ label: o.empty || 'No worlds yet.', kind: 'note' }]),
        ...(sync ? [{ label: sync.ok ? '🟢 Synced: on your other devices too' : '🔴 Not synced yet: they upload when you’re online', kind: 'note' }] : []),
        ...(o.extra || []),
        o.create ? { label: 'Create New World', main: true, row: 'act', pick: o.create } : null,
        { label: 'Back', row: 'act', pick: o.back },
      ],
      back: o.back,
      keys: o.create ? { y: o.create } : undefined,
      hint: o.hint || '↑↓ choose · A play · X more · Y create · B back',
    };
  };
  page.refresh = () => { at = 0; return look(); };
  page.info = () => info;
  return page;
}
