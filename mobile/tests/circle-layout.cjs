// The circles on Home must fit, never overlap, and keep people you owe left of you.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

const file = path.join(__dirname, '../src/utils/circleLayout.ts');
const mod = { exports: {} };
new Function('module', 'exports', 'require', ts.transpileModule(fs.readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 },
}).outputText)(mod, mod.exports, require);
const { circleLayout } = mod.exports;

const me = { id: 'me', name: 'Me', me: true };
const household = (amounts) => [me, ...amounts.map((v, i) => ({ id: `p${i}`, name: `P${i}`, amount: Math.abs(v), owedToMe: v > 0 }))];

const check = (amounts, width, height) => {
  const { circles, height: used, hidden } = circleLayout(household(amounts), width, height);
  const where = `${JSON.stringify(amounts)} at ${width}x${height}`;
  const mine = circles.find((c) => c.me);
  assert.ok(used <= height + 1, `too tall: ${where}`);
  assert.equal(hidden, Math.max(0, amounts.filter((a) => Math.abs(a) >= 0.005).length - 5), where);
  circles.forEach((a, i) => {
    assert.ok(a.x - a.r >= -1 && a.x + a.r <= width + 1, `off the side: ${where}`);
    if (a.amount >= 0.005) {
      assert.ok(a.owedToMe ? a.x > mine.x : a.x < mine.x, `wrong side: ${where}`);
      assert.ok(a.r >= 21, `too small to tap: ${where}`);
    }
    for (const b of circles.slice(i + 1)) assert.ok(Math.hypot(a.x - b.x, a.y - b.y) >= a.r + b.r - 1, `overlap: ${where}`);
  });
  return circles;
};

let seed = 1;
const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
for (let i = 0; i < 1500; i++) {
  const amounts = Array.from({ length: Math.floor(random() * 9) }, () => (random() < 0.3 ? 0 : (random() < 0.5 ? -1 : 1) * 10 ** (random() * 4)));
  check(amounts, [272, 327, 354, 392][i % 4], [300, 232, 300, 270, 176][i % 5]);
}

// Settled: everyone the same size.
for (let n = 0; n <= 9; n++) assert.equal(new Set(check(Array(n).fill(0), 354, 232).map((c) => c.r)).size, 1);
// More open money, larger circle.
const [large, small] = check([90, 30], 354, 232).filter((c) => !c.me).sort((a, b) => b.amount - a.amount);
assert.ok(large.r > small.r);
assert.deepEqual(circleLayout([], 354, 232), { circles: [], height: 0, hidden: 0 });
console.log('circle layout ok');
