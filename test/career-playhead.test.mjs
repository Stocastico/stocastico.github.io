import test from 'node:test';
import assert from 'node:assert/strict';
/* The module imports its CSS; Node cannot, so test the pure year maths via source. */
import fs from 'node:fs';
const src = fs.readFileSync(new URL('../js/career-playhead.js', import.meta.url), 'utf8')
  .replace("import '../css/career-playhead.css';", '');
const { yearAt } = await import('data:text/javascript,' + encodeURIComponent(src));

test('yearAt: the year whose slice of the ruler the playhead is in', () => {
  assert.equal(yearAt(0, 2000, 27), 2000);
  assert.equal(yearAt(1 / 27 - 1e-9, 2000, 27), 2000);
  assert.equal(yearAt(1 / 27 + 1e-9, 2000, 27), 2001);
  assert.equal(yearAt(14.5 / 27, 2000, 27), 2014);
  assert.equal(yearAt(1, 2000, 27), 2026, 'past the end stays on the last year');
  assert.equal(yearAt(-1, 2000, 27), 2000);
});
