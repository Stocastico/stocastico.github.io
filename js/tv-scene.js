/* The photograph of the TV intro, and where the set's glass is in it.

   All numbers are in the pixels of the original photograph. It is shown as two
   files (AVIF, quality 54): the whole room, and a sharper close-up around the set for
   the zoom. The original is a grainy high-ISO frame: it is denoised (OpenCV
   fastNlMeansDenoisingColored, h 9, hColor 12) before either is cut. `npm test` fails if a file's size is not `pw`×`ph`. A different
   photograph needs new numbers, and its credit changed (index.html,
   LICENSE-CONTENT.md). */
export const PHOTO = {
  w: 6000,
  h: 4000,
  room: { src: '/img/tv-room.avif', pw: 2400, ph: 1600 },
  /* The part of the original the close-up is cut from. */
  detail: { src: '/img/tv-detail.avif', x: 1600, y: 1025, w: 2400, h: 1600, pw: 1800, ph: 1200 },
  /* Corners of the glass, clockwise from the top left, and its corner radius. */
  screen: [[2506, 1556], [3071, 1575], [3071, 2094], [2506, 2066]],
  radius: 33,
};
