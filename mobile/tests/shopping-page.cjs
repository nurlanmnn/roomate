// Ticking, deleting and restoring must keep rows, order and totals right without asking the server.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.join(__dirname, '../src/utils/shoppingPage.ts');
const mod = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(mod, mod.exports, require);
const { patchItem, settle, removeItem, insertItem, withLoadedTail, EMPTY_PAGE } = mod.exports;

const item = (id, day, completed = false) => ({ _id: id, createdAt: `2026-12-${String(day).padStart(2, '0')}T10:00:00Z`, completed });
const ids = (list) => list.map((entry) => entry._id).join();
const page = { items: [item('e', 5), item('c', 3), item('a', 1)], completedItems: [item('d', 4, true), item('b', 2, true)], activeTotal: 3, completedTotal: 2 };

// A tick changes the row in place, then moves it to its date order.
const ticked = patchItem(page, 'c', { completed: true });
assert.equal(ids(ticked.items), 'e,c,a');
let next = settle(ticked);
assert.equal(ids(next.items), 'e,a');
assert.equal(ids(next.completedItems), 'd,c,b');
assert.deepEqual([next.activeTotal, next.completedTotal], [2, 3]);
// Unticking brings back exactly what was there; tapping twice quickly moves nothing.
next = settle(patchItem(next, 'c', { completed: false }));
assert.deepEqual(next, page);
assert.equal(settle(page), page);

// Several at once, both ways.
next = settle(patchItem(patchItem(page, 'e', { completed: true }), 'b', { completed: false }));
assert.equal(ids(next.items), 'c,b,a');
assert.equal(ids(next.completedItems), 'e,d');

// Older than what is loaded: counted, not shown out of place.
next = settle(patchItem({ ...page, completedItems: [item('d', 4, true)], completedTotal: 9 }, 'a', { completed: true }));
assert.equal(ids(next.completedItems), 'd');
assert.equal(next.completedTotal, 10);

// Delete and its undo, and an item that isn't there.
assert.deepEqual(insertItem(removeItem(page, 'c'), item('c', 3)), page);
assert.deepEqual(removeItem(page, 'x'), page);
assert.equal(insertItem(page, item('c', 3)), page);
assert.equal(insertItem(EMPTY_PAGE, item('a', 1)).activeTotal, 1);

// A refresh keeps rows loaded below the first page.
assert.equal(ids(withLoadedTail([item('f', 6), item('c', 3)], 3, page.items)), 'f,c,a');
assert.equal(ids(withLoadedTail([item('f', 6)], 1, page.items)), 'f');
console.log('shopping page: ok');
