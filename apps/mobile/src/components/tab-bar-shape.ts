/**
 * The outline of the phone's bar: a straight edge, with a dip in the middle
 * that the clips button stands in.
 *
 * Numbers only, so the bar that draws it and the pages that leave room for it
 * read the same ones. Every y counts down from the bar's straight edge.
 */

/** Across the button where it stands in the dip. */
export const DISC = 56;
/** How much of it stands over the bar's edge. */
export const RISE = 24;

/** Clear space between the button and the dip. */
const RING = 6;
/** How softly the edge turns down into the dip. */
const SHOULDER = 12;
const CORNER = 20;

const DIP_RADIUS = DISC / 2 + RING;
const CENTRE_Y = DISC / 2 - RISE;
/** From the middle of the dip to where the edge is straight again. */
const HALF = Math.sqrt((DIP_RADIUS + SHOULDER) ** 2 - (SHOULDER - CENTRE_Y) ** 2);

/** How far the dip goes down into the bar. */
export const DIP = CENTRE_Y + DIP_RADIUS;
/** What the tabs leave free in the middle. */
export const GAP = Math.ceil(HALF * 2);

const n = (value: number) => Number(value.toFixed(2));

/** The top edge, left to right, as an SVG path. Closed along the foot it is the bar. */
export function topEdge(width: number, raised: boolean): string {
  // Two shoulders rounded into the dip they lead to: each meets it where the
  // line between the two centres crosses both circles.
  const meets = DIP_RADIUS / (DIP_RADIUS + SHOULDER);
  const middle = width / 2;
  const x = HALF * meets;
  const y = n(CENTRE_Y + (SHOULDER - CENTRE_Y) * meets);
  const dip = raised
    ? `H${n(middle - HALF)}A${SHOULDER} ${SHOULDER} 0 0 1 ${n(middle - x)} ${y}`
      + `A${DIP_RADIUS} ${DIP_RADIUS} 0 0 0 ${n(middle + x)} ${y}`
      + `A${SHOULDER} ${SHOULDER} 0 0 1 ${n(middle + HALF)} 0`
    : '';
  return `M0 ${CORNER}A${CORNER} ${CORNER} 0 0 1 ${CORNER} 0${dip}`
    + `H${n(width - CORNER)}A${CORNER} ${CORNER} 0 0 1 ${n(width)} ${CORNER}`;
}
