// Roommates keep one colour each: the same on every phone, and nobody shares while there are enough.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.join(__dirname, '../src/utils/personHue.ts');
const mod = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(mod, mod.exports, require);
const { hashId, personHues } = mod.exports;

const COLORS = 8;
const ids = (start, n) => Array.from({ length: n }, (_, i) => `65a1f0c2e4b0a1d2c3${(start + i).toString(16).padStart(6, '0')}`);

const spread = new Array(COLORS).fill(0);
for (let i = 0; i < 2000; i++) {
  const house = ids(i * 7, (i % 12) + 1);
  const hues = personHues(house, COLORS);
  assert.deepEqual([...hues], [...personHues(house, COLORS)]);
  assert.equal(hues.size, house.length);
  assert.equal(new Set(hues.values()).size, Math.min(house.length, COLORS), 'shared a colour too early');
  for (const hue of hues.values()) assert.ok(Number.isInteger(hue) && hue >= 0 && hue < COLORS);
  // Someone new never changes the colours people already have.
  const grown = personHues([...house, 'newcomer'], COLORS);
  house.forEach((id) => assert.equal(grown.get(id), hues.get(id)));
  spread[hashId(house[0]) % COLORS] += 1;
}
assert.ok(Math.min(...spread) > 150, `uneven: ${spread}`);
assert.equal(personHues([], COLORS).size, 0);
console.log('person hue ok');
