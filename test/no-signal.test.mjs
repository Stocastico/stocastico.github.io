import test from 'node:test';
import assert from 'node:assert/strict';
import { tearOffsets, initNoSignal } from '../js/no-signal.js';

test('tearOffsets stays in range, moves at least two columns, never all', () => {
  for (let k = 0; k < 500; k++) {
    const o = tearOffsets(7);
    const moved = o.filter((y) => y !== 0);
    assert.equal(o.length, 7);
    assert.ok(moved.length >= 2 && moved.length <= 6, `moved ${moved.length}`);
    for (const y of moved) assert.ok(Math.abs(y) >= 15 && Math.abs(y) <= 84);
  }
});

test('initNoSignal does nothing without columns', () => {
  const bars = { querySelectorAll: () => [], querySelector: () => null };
  assert.equal(typeof initNoSignal(bars), 'function');
});

test('main.js loads it behind the .error-bars gate, not statically', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../js/main.js', import.meta.url), 'utf8');
  assert.match(src, /import\('\.\/no-signal\.js'\)/);
  assert.doesNotMatch(src, /^import .*no-signal/m);
});
