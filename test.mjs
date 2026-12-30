// Offline smoke test with constructed pen strokes. Run with node test.mjs.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const read = name => readFile(new URL(name, import.meta.url), 'utf8');
const sources = await Promise.all(['index.html', 'lib/mini-kanji-char.js', 'lib/mini-kanji-line.js'].map(read));
for (const text of sources) {
  assert.doesNotMatch(text, /\/\*(MODEL|WASM|GEO|LM|CORE)\*\/|fetch\s*\(|XMLHttpRequest|sendBeacon|https?:\/\/localhost/);
}
const modules = async (text, tag) =>
  import('data:text/javascript;base64,' + Buffer.from(text).toString('base64') + '#' + tag);

const cross = [[[12, 38], [85, 38]], [[49, 8], [50, 94]]];
const second = cross.map(stroke => stroke.map(([x, y]) => [x + 110, y]));
const ink = [...cross, ...second];
const original = JSON.stringify(ink);

async function check(tag) {
  const {createCharReader} = await modules(sources[1], tag);
  const {createLineReader} = await modules(sources[2], tag);
  const single = createCharReader();
  assert.equal(single.engine, tag);
  assert.deepEqual(single.read([]), []);
  const options = single.read(cross, {frame: [0, 0, 100]});
  assert.ok(options.length && options.length <= 8);
  assert.ok(options.every(({score}) => Number.isFinite(score) && score >= 0 && score <= 1));
  const digits = single.read(cross, {allow: c => /[0-9]/.test(c)});
  assert.ok(digits.length && digits.every(({char}) => /^[0-9]$/.test(char)));
  const reader = createLineReader({background: false});
  try {
    for (let n = 1; n < ink.length; n++) await reader.read(ink.slice(0, n));
    const {text, chars} = await reader.read(ink);
    assert.ok(text.length);
    assert.equal(chars.map(c => c.char).join(''), text);
    assert.deepEqual(chars.flatMap(c => c.strokes).sort((a, b) => a - b), [0, 1, 2, 3]);
    const others = await reader.others(0);
    assert.ok(others.length);
    const chosen = await reader.read(ink, {fixed: others[0].fixed});
    assert.ok(others[0].text && chosen.text.startsWith(others[0].text));
    assert.equal(JSON.stringify(ink), original);
    return [options[0].char, digits[0].char, text, chosen.text];
  } finally {
    reader.close();
  }
}

const wasm = globalThis.WebAssembly;
const results = await check('WebAssembly');
try {
  globalThis.WebAssembly = undefined;
  assert.deepEqual(await check('JavaScript'), results);
} finally {
  globalThis.WebAssembly = wasm;
}
console.log('Offline libraries OK (WebAssembly and JavaScript)', results);
