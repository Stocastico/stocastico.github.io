/* The arithmetic of the TV intro (js/tv-intro.js), apart so Node can test it:
   that module imports its stylesheet. */

/* Geometry of the set, in the TV's own pixels: the screen is 640×400 with its
   centre at (410, 260), which is the zoom's transform origin. */
const SCREEN_W = 640;
const SCREEN_H = 400;
const ROOM_W = 3077;
const ROOM_H = 1925;
/* Where the TV sits at the start, from the screen's centre: on a wide window
   the room is framed (START_DX), on a narrow one the set itself is centred
   (SET_DX, half the control panel to the left), or a portrait tablet cuts the
   knobs off at the right edge. */
const START_DX = 106.5;
const SET_DX = -90;
const SET_HALF = 500;
const START_DY = -176;

/* The room's light skirting board, in the TV's pixels (y): where the scroll
   hint sits on the first screen. */
const BOARD_Y = 1068;

export const clamp01 = (x) => Math.max(0, Math.min(1, x));
const smooth = (x) => x * x * (3 - 2 * x);

/* Everything about one frame, as numbers. Pure, so the arithmetic is unit
   tested: p is scroll progress through the intro, 0..1. */
export function tvFrame(p, W, H) {
  const S = Math.max(W / SCREEN_W, H / SCREEN_H) * 1.03;      /* screen covers the window */
  const s0 = Math.max(W / ROOM_W, H / ROOM_H) * 1.02;          /* room covers the window */
  const k = smooth(Math.min(1, p / 0.85));
  const s = s0 * Math.pow(S / s0, k);
  /* Room either side of a centred set: under 300 it is centred, over 700 the
     room is framed, and in between it slides from one to the other. */
  const room = clamp01((W / (2 * s0) - SET_HALF - 300) / 400);
  const tx = (SET_DX + (START_DX - SET_DX) * room) * s * (1 - k);
  const ty = START_DY * s * (1 - k);
  /* The hero is fitted inside the screen (contain), never past full size. */
  const hs = Math.min(1, (SCREEN_W * s) / W, (SCREEN_H * s) / H);
  return {
    s, tx, ty, hs,
    /* Where the board crosses the window, kept a little above its bottom. */
    hintY: Math.min(H - 24, H / 2 + ty + (BOARD_Y - 260) * s),
    /* The navbar stays hidden until the TV has gone. */
    hideNav: p < 0.75,
    tvOpacity: 1 - clamp01((p - 0.5) / 0.25),
    scan: 1 - clamp01((p - 0.6) / 0.25),
    /* Volume turns up all the way through the zoom; the channel clicks over
       in steps of one numeral, four times. */
    volume: -120 + 240 * Math.min(1, p / 0.85),
    channel: -135 + (270 / 11) * Math.min(4, Math.floor(p * 5)),
  };
}
