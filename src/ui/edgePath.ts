/**
 * The curve of a link: it leaves the cause's right dot and enters the effect's left ring, both
 * horizontally, so it never runs across either card.
 * - The effect stands to the right: a soft S.
 * - The effect stands above or below, with a gap between the cards: an S through that gap.
 * - The effect stands to the left on the same row (a link back, as in a loop): the curve swings
 *   around below the cards.
 */
export interface EdgeEnds {
  /** The cause's right dot. */
  sx: number;
  sy: number;
  /** The effect's left ring. */
  tx: number;
  ty: number;
  /** Half the height of the taller card: how far a link back has to swing to clear the cards. */
  clearance: number;
}

export interface EdgeCurve {
  path: string;
  /** The middle of the curve, where the sign sits. */
  labelX: number;
  labelY: number;
}

/** Below this horizontal gap the curve no longer fits as an S and swings around instead. */
const MIN_GAP = 24;

export function edgeCurve({ sx, sy, tx, ty, clearance }: EdgeEnds): EdgeCurve {
  const dx = tx - sx;
  let c1x: number;
  let c1y: number;
  let c2x: number;
  let c2y: number;
  const dy = ty - sy;
  if (dx >= MIN_GAP) {
    const k = Math.max(dx / 2, MIN_GAP);
    [c1x, c1y, c2x, c2y] = [sx + k, sy, tx - k, ty];
  } else if (Math.abs(dy) >= 2 * clearance + 16) {
    // Out to the right of the cause, back through the gap, into the effect from the left.
    const k = Math.min(Math.abs(dy) * 0.6, 160) + Math.min(-dx, 400) * 0.25;
    [c1x, c1y, c2x, c2y] = [sx + k, sy, tx - k, ty];
  } else {
    // A cubic dips three quarters of the way to its control points: put them far enough out that
    // the lowest (or highest) point clears the cards by a margin.
    const swing = (clearance + 40) / 0.75;
    const side = dy < -10 ? -1 : 1;
    const k = 48 + Math.min(-dx, 400) * 0.1;
    [c1x, c1y, c2x, c2y] = [sx + k, sy + side * swing, tx - k, ty + side * swing];
  }
  const f = (n: number) => Math.round(n * 10) / 10;
  return {
    path: `M ${f(sx)},${f(sy)} C ${f(c1x)},${f(c1y)} ${f(c2x)},${f(c2y)} ${f(tx)},${f(ty)}`,
    labelX: (sx + 3 * c1x + 3 * c2x + tx) / 8,
    labelY: (sy + 3 * c1y + 3 * c2y + ty) / 8,
  };
}
