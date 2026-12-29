// The history on a person's page must always add up to the balance above it.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.join(__dirname, '../src/utils/personHistory.ts');
const mod = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(mod, mod.exports, require);
const { historyBetween } = mod.exports;

const expense = (id, date, paidBy, shares) => ({ _id: id, date, paidBy, shares: Object.entries(shares).map(([userId, amount]) => ({ userId, amount })) });
const payment = (id, date, fromUserId, toUserId, amount) => ({ _id: id, date, fromUserId, toUserId, amount });

const rows = historyBetween('me', 'jo', [
  expense('rent', '2026-12-01', { _id: 'me' }, { me: 30, jo: 30, al: 30 }),
  expense('food', '2026-12-05', 'jo', { me: 12.5, jo: 12.5 }),
  expense('theirs', '2026-12-06', 'al', { me: 5, jo: 5 }),
  expense('notmine', '2026-12-07', 'jo', { jo: 9, al: 9 }),
], [
  payment('p1', '2026-12-10', { _id: 'jo' }, { _id: 'me' }, 10),
  payment('p2', '2026-12-03', 'me', 'al', 99),
  payment('p3', '2026-12-04', 'me', null, 5),
]);

assert.deepEqual(rows.map((r) => r.id), ['p1', 'food', 'rent']);
// Positive: they owe me. A payment I made raises it, one I received lowers it.
const net = rows.reduce((sum, r) => sum + (r.kind === 'expense' ? (r.owedToMe ? 1 : -1) : r.iPaid ? 1 : -1) * r.amount, 0);
assert.equal(net, 30 - 12.5 - 10);
console.log('PASS person history matches the pair balance, newest first');
