// Reading in the background: writing never waits for the reader. backReader(source, here, off): source = JavaScript that makes FR, a freeReader (line.js), in a worker; here() = the same reader in this thread, where no worker is allowed
//   .read(strokes, {before, fixed}) -> Promise of {text, chars: [{c, strokes, box}], ms}, or of null when a newer line came before its turn. Pass the same stroke arrays again: only new ones are sent
//   .others(i) -> Promise of [{text, fixed}]: other readings of character i of the last result   .close()
function serve(R) {                                            // the answers of one reader, in the worker or in the page
  const held = new Map(); let last = null; R.read([[[0, 0], [1, 0]], [[.5, -.5], [.5, .6]]]);                    // a first reading, so that the browser has everything compiled when writing starts
  return m => {
    if (m.other != null) return last && last.chars[m.other] ? R.others(last, m.other).map(({ text, fixed }) => ({ text, fixed })) : [];
    for (const [i, s] of m.add) held.set(i, s); const keep = new Set(m.ids); for (const i of [...held.keys()]) if (!keep.has(i)) held.delete(i);
    const t = performance.now(); last = R.read(m.ids.map(i => held.get(i)), m.opts); return { text: last.text, chars: last.chars.map(({ c, strokes, box }) => ({ c, strokes, box })), ms: performance.now() - t, engine: R.name };
  };
}
function backReader(source, here, off) {
  const ids = new WeakMap(), queue = []; let next = 0, sent = new Set(), busy = null, answer = null, worker = null; const id = s => { if (!ids.has(s)) ids.set(s, next++); return ids.get(s); };
  const step = () => { if (!busy && queue.length) go(queue.shift()); }, done = r => { const j = busy; busy = null; if (j) j.ok(r); step(); };
  if (!off && typeof Worker != 'undefined') try {
    const u = URL.createObjectURL(new Blob([source, ';const answer=serve(FR);onmessage=e=>postMessage(answer(e.data))'], { type: 'text/javascript' })); worker = new Worker(u); worker.onmessage = e => done(e.data);
    worker.onerror = e => { e.preventDefault?.(); worker = null; sent = new Set(); if (busy) go(busy); };                      // no worker here: read in the page instead
  } catch (e) { worker = null; }
  function go(j) {
    busy = j; let m = { other: j.other }; if (j.strokes) { const all = j.strokes.map(id); m = { ids: all, add: j.strokes.filter((s, k) => !sent.has(all[k])).map(s => [id(s), s]), opts: j.opts }; sent = new Set(all); }
    if (worker) worker.postMessage(m); else setTimeout(() => { answer = answer || serve(here()); done(answer(m)); });
  }
  const ask = j => new Promise(ok => { if (j.strokes) for (let i = queue.length - 1; i >= 0; i--) if (queue[i].strokes) queue.splice(i, 1)[0].ok(null); queue.push({ ...j, ok }); step(); });
  return { read: (strokes, opts) => ask({ strokes: [...strokes], opts }), others: i => ask({ other: i }), close() { worker?.terminate(); worker = null; }, get background() { return !!worker; } };
}
if (typeof module != 'undefined') module.exports = { serve, backReader };
