// What can be typed into an amount, and that an even split always adds up.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.join(__dirname, '../src/utils/money.ts');
const mod = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(mod, mod.exports, require);
const { cleanAmountInput, parseCents, splitEvenly } = mod.exports;

for (const [typed, kept] of [
  ['', ''], ['25', '25'], ['25.5', '25.5'], ['25,50', '25.50'], ['25.999', '25.99'], ['.5', '.5'], ['25.', '25.'],
  ['0', '0'], ['0.05', '0.05'], ['007', '7'], ['000', '0'], [' -$12a', '12'],
  ['999999999', '999999999'], ['9999999991', '999999999'], ['999999999.99', '999999999.99'], ['9999999991.999', '999999999.99'],
]) assert.equal(cleanAmountInput(typed), kept, JSON.stringify(typed));

const largest = parseCents('999999999.99');
assert.equal(largest, 99999999999);
const parts = splitEvenly(largest, ['a', 'b', 'c', 'd']);
assert.equal(parts.reduce((sum, part) => sum + Math.round(part.amount * 100), 0), largest);
console.log('money: ok');
