/* The two photographs of the TV intro, and where things are in them.

   REPLACING A PHOTOGRAPH: put the new file at `src` (WebP; the set with a
   transparent background, cropped to its own edges), then re-measure the
   numbers below in that file's own pixels. `npm test` fails if `w`×`h` is not
   the file's size; the browser suite checks that the hands sit on the dial.
   The screen should face front, switched off, with a hand-less clock. */
export const ROOM_PHOTO = {
  src: '/img/tv-room.webp',
  w: 1280,
  h: 800,
  /* Hub of the dial and the face's radius. */
  clock: { x: 262.75, y: 172.5, r: 35 },
  /* Where the set stands: its middle, the surface under its feet, its width. */
  stand: { x: 640, y: 498, w: 384 },
  /* Middle of the light skirting board: the "Scroll" plate sits on it. */
  boardY: 688,
};

export const TV_PHOTO = {
  src: '/img/tv-set.webp',
  w: 758,
  h: 682,
  /* The dark glass, and its corner radius. */
  screen: { x: 72, y: 148, w: 471, h: 372, rx: 40, ry: 34 },
  /* The discs that turn with the scroll. */
  knobs: { channel: { x: 653, y: 189, r: 35 }, volume: { x: 653, y: 282, r: 34 } },
  /* Bottom of the front feet: how high, and how far apart. */
  feet: { y: 680, left: 80, right: 675 },
};

/* ── Everything below is derived. ──
   "TV pixels": the screen is 640 wide with its centre at (410, 260), the
   zoom's transform origin. */
export const SCREEN_W = 640;
const k = SCREEN_W / TV_PHOTO.screen.w; /* TV px per set-photo px */
export const SCREEN_H = TV_PHOTO.screen.h * k;
export const SCREEN = {
  x: 410 - SCREEN_W / 2, y: 260 - SCREEN_H / 2, w: SCREEN_W, h: SCREEN_H,
  rx: TV_PHOTO.screen.rx * k, ry: TV_PHOTO.screen.ry * k,
};

const left = SCREEN.x - TV_PHOTO.screen.x * k;
const top = SCREEN.y - TV_PHOTO.screen.y * k;
export const SET = { left, top, w: TV_PHOTO.w * k, h: TV_PHOTO.h * k, right: left + TV_PHOTO.w * k };
export const FEET = {
  y: top + TV_PHOTO.feet.y * k,
  left: left + TV_PHOTO.feet.left * k,
  right: left + TV_PHOTO.feet.right * k,
};

const u = SET.w / ROOM_PHOTO.stand.w; /* TV px per room-photo px */
export const ROOM = {
  x: left + SET.w / 2 - ROOM_PHOTO.stand.x * u,
  y: FEET.y - ROOM_PHOTO.stand.y * u,
  w: ROOM_PHOTO.w * u,
  h: ROOM_PHOTO.h * u,
};
export const BOARD_Y = ROOM.y + ROOM_PHOTO.boardY * u;

const r = ROOM_PHOTO.clock.r * u;
export const CLOCK = {
  x: ROOM.x + ROOM_PHOTO.clock.x * u,
  y: ROOM.y + ROOM_PHOTO.clock.y * u,
  r,
  hourLen: r * 0.45,
  minuteLen: r * 0.72,
};
