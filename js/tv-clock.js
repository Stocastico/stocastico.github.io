/* The wall clock in the TV room (D3). The photograph has a dial without hands;
   js/tv-intro.js lays two real ones over the dial, set to the visitor's local
   time, where js/tv-scene.js says. Pure helpers live here so they can be tested
   in Node. */

/* Degrees clockwise from 12 o'clock. */
export function handAngles(hours, minutes) {
  return { hour: ((hours % 12) * 30 + minutes * 0.5) % 360, minute: (minutes * 6) % 360 };
}

export const msToNextMinute = (now = new Date()) => 60000 - (now.getSeconds() * 1000 + now.getMilliseconds());
