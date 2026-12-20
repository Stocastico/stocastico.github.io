/* The wall clock in the TV room (D3). The illustration is drawn without hands;
   js/tv-intro.js lays two real ones over the dial, set to the visitor's local
   time. Pure helpers live here so they can be tested in Node. */

/* The dial in the TV's own pixels (see BOARD_Y in tv-intro.js): the hub, from
   the picture's ticks (312.2, 290.4 of 2400 px, ×3077/2400 and the photograph's
   offset), the face radius, and the hands' lengths (0.45 and 0.72 of it). */
export const CLOCK = { x: -834.8, y: -153.7, r: 109, hourLen: 49, minuteLen: 78 };

/* Degrees clockwise from 12 o'clock. */
export function handAngles(hours, minutes) {
  return { hour: ((hours % 12) * 30 + minutes * 0.5) % 360, minute: (minutes * 6) % 360 };
}

export const msToNextMinute = (now = new Date()) => 60000 - (now.getSeconds() * 1000 + now.getMilliseconds());
