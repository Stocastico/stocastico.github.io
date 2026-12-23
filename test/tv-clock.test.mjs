/* D3: the clock on the TV room's wall shows the visitor's local time. The
   angles are pure; where the hands sit on the dial is checked in the browser
   (test/e2e/content.e2e.mjs). */
import test from 'node:test';
import assert from 'node:assert/strict';
import { handAngles, msToNextMinute, CLOCK } from '../js/tv-clock.js';

test('handAngles: known times', () => {
  assert.deepEqual(handAngles(15, 30), { hour: 105, minute: 180 });
  assert.deepEqual(handAngles(0, 0), { hour: 0, minute: 0 });
  assert.deepEqual(handAngles(12, 0), { hour: 0, minute: 0 });
  assert.deepEqual(handAngles(3, 0), { hour: 90, minute: 0 });
  assert.deepEqual(handAngles(6, 45), { hour: 202.5, minute: 270 });
});

test('handAngles: always inside [0, 360), hour hand creeps with the minutes', () => {
  for (let h = 0; h < 24; h++) for (let m = 0; m < 60; m++) {
    const a = handAngles(h, m);
    assert.ok(a.hour >= 0 && a.hour < 360 && a.minute >= 0 && a.minute < 360, `${h}:${m}`);
    if (m > 0) assert.ok(a.hour > handAngles(h, m - 1).hour);
  }
});

test('msToNextMinute: lands on the minute change', () => {
  assert.equal(msToNextMinute(new Date('2026-01-01T10:00:00.000Z')), 60000);
  assert.equal(msToNextMinute(new Date('2026-01-01T10:00:59.500Z')), 500);
  assert.equal(msToNextMinute(new Date('2026-01-01T10:00:30.000Z')), 30000);
});

test('the dial sits inside the room picture', () => {
  /* The room photograph is 3077×1925 with its corner at (-1235, -526). */
  assert.ok(CLOCK.x - CLOCK.r > -1235 && CLOCK.x + CLOCK.r < -1235 + 3077);
  assert.ok(CLOCK.y - CLOCK.r > -526 && CLOCK.y + CLOCK.r < -526 + 1925);
  assert.ok(CLOCK.r > 50);
  assert.ok(CLOCK.minuteLen < CLOCK.r && CLOCK.hourLen < CLOCK.minuteLen);
});
