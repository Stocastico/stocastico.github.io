/* The photograph of the TV intro, and where the set's glass is in it.

   REPLACING IT: put the new file at `src` (lossy WebP) and re-measure the
   numbers below in that file's own pixels; `npm test` fails if `w`×`h` is not
   the file's size. The same framing at a higher resolution only needs every
   number multiplied. A different photograph needs its credit changed too
   (index.html, LICENSE-CONTENT.md). */
export const PHOTO = {
  src: '/img/tv-room.webp',
  w: 2576,
  h: 1717,
  /* Corners of the glass, clockwise from the top left, and its corner radius. */
  screen: [[1076, 668], [1319, 676], [1319, 899], [1076, 887]],
  radius: 14,
};
