/* A pan never rests half-way (js/pan-settle.js): where a stopped scroll goes. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { settleTarget } from '../js/pan-settle.js';

const pans = [{ start: 1000, end: 1500 }, { start: 4000, end: 4500 }];
test('outside a pan nothing moves', () => {
  for (const y of [0, 1000, 1500, 3000, 4500, 9000]) assert.equal(settleTarget(y, 1, pans), null, `at ${y}`);
});
test('inside one, it finishes in the direction of travel, and never turns back', () => {
  assert.equal(settleTarget(1100, 1, pans), 1500);
  assert.equal(settleTarget(1400, -1, pans), 1000);
  assert.equal(settleTarget(4450, 1, pans), 4500);
});
test('with no direction, the nearer end', () => {
  assert.equal(settleTarget(1100, 0, pans), 1000);
  assert.equal(settleTarget(1400, 0, pans), 1500);
});
