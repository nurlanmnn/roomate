// Reused iOS text fields keep the old field's spacing, line height and alignment unless the new one resets them.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const src = path.join(__dirname, '../src');
const files = fs.readdirSync(src, { recursive: true }).filter((file) => file.endsWith('.tsx'))
  // The amount field sets its own spacing and alignment.
  .filter((file) => path.basename(file) !== 'AmountField.tsx')
  .filter((file) => /<TextInput\s/.test(fs.readFileSync(path.join(src, file), 'utf8')));

assert.ok(files.length > 0);
for (const file of files) {
  assert.match(fs.readFileSync(path.join(src, file), 'utf8'), /\.\.\.inputReset/, `${file} has a TextInput without inputReset`);
}
